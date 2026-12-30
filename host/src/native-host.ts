#!/usr/bin/env bun
/**
 * Native messaging host for Chrome-family browsers and Firefox. The browser
 * starts it when the extension calls connectNative() and ends it when the
 * extension disconnects, so it only lives while the browser does: there is no
 * background service.
 *
 * The first message says what this process is for:
 * - "hello" (background.js): relay browser tool calls from local MCP servers (mcp-server.ts, one per agent, from any
 *   harness), arriving on a unix socket, to the extension over stdio, and the extension's replies back.
 * - "browsers" (the Browsers page): run Safari's, Chrome's or Firefox's engine for that page (browsers.ts). It ends
 *   with the page.
 */
import { rmSync, statSync } from "node:fs";
import { createServer, type Server, type Socket } from "node:net";
import { openBehind, repairBehind } from "./behind";
import { dropFiles, pickFiles, readPiece } from "./files";
import { type Browser, DATA, registerProfile, socketPath } from "./profiles";

type Files = ReturnType<typeof pickFiles>;
const pending = new Map<string, { client: Socket; id: unknown; files?: Files }>();
let nextCall = 1;

// ---------- Browser side: 4-byte little-endian length + UTF-8 JSON ----------

function toBrowser(msg: unknown) {
  const body = Buffer.from(JSON.stringify(msg));
  const head = Buffer.alloc(4);
  head.writeUInt32LE(body.length);
  process.stdout.write(Buffer.concat([head, body]));
}

let inbox = Buffer.alloc(0);
process.stdin.on("data", (chunk: Buffer) => {
  inbox = Buffer.concat([inbox, chunk]);
  while (inbox.length >= 4) {
    const len = inbox.readUInt32LE(0);
    if (inbox.length < 4 + len) break;
    const raw = inbox.subarray(4, 4 + len).toString("utf8");
    inbox = inbox.subarray(4 + len);
    try {
      fromBrowser(JSON.parse(raw));
    } catch {}
  }
});
process.stdin.on("end", shutdown); // the extension disconnected or the browser quit

let browsers: Promise<{ message(msg: any): void; end(): Promise<void> }> | undefined;

function fromBrowser(msg: any) {
  if (msg.type === "browsers") browsers ??= import("./browsers").then((m) => m.serveBrowsers(toBrowser));
  if (browsers) return void browsers.then((b) => b.message(msg));
  if (msg.type === "hello") return listen(String(msg.marker ?? ""), String(msg.browser ?? ""));
  // The extension is about to open a window that must not take the focus.
  if (msg.type === "open-behind") return void openBehind(2000, DATA).then(() => toBrowser({ type: "open-behind" }));
  if (msg.type === "file") {
    const answer = (more: object) => toBrowser({ type: "file", id: msg.id, offset: msg.offset, ...more });
    return void readPiece(String(msg.id), Number(msg.offset) || 0).then((data) => answer({ data }), (e) => answer({ error: e.message }));
  }
  if (msg.type !== "result") return;
  const p = pending.get(msg.id);
  if (!p) return;
  pending.delete(msg.id);
  dropFiles(p.files);
  p.client.write(JSON.stringify({ id: p.id, ok: msg.ok, result: msg.result, error: msg.error, needs: msg.needs }) + "\n");
}

// ---------- MCP-server side: newline-delimited JSON on a unix socket ----------

function fromClient(client: Socket, line: string) {
  let msg: any;
  try {
    msg = JSON.parse(line);
  } catch {
    return;
  }
  let files: Files | undefined;
  if (msg.name === "upload_file")
    try {
      files = pickFiles(msg.args?.files);
    } catch (e: any) {
      return void client.write(JSON.stringify({ id: msg.id, ok: false, error: e.message }) + "\n");
    }
  const callId = String(nextCall++);
  pending.set(callId, { client, id: msg.id, files });
  toBrowser({ type: "tool", id: callId, name: msg.name, args: msg.args ?? {}, files });
}

let server: Server | undefined;
let path = "";
let inode = 0;

const FIREFOX_ID = "harbor@azvya.dev";

/**
 * Which browser started this host, from its arguments: Chrome-family browsers pass the extension's origin, Firefox
 * passes the manifest path and the add-on id. The hello message's browser is the fallback.
 */
function browserFrom(argv: string[], hello = ""): { browser: Browser; extensionId: string } {
  for (const a of argv) {
    const id = /^chrome-extension:\/\/([a-p]{32})\/?$/.exec(a)?.[1];
    if (id) return { browser: "chrome", extensionId: id };
  }
  if (argv.includes(FIREFOX_ID)) return { browser: "firefox", extensionId: "" };
  return { browser: hello.toLowerCase() === "firefox" ? "firefox" : "chrome", extensionId: "" };
}

/** Starts listening once the extension has left the marker that tells which browser profile this is. */
function listen(marker: string, hello: string) {
  if (server) return;
  const { browser, extensionId } = browserFrom(process.argv.slice(2), hello);
  const profile = registerProfile(extensionId, marker, browser);
  path = socketPath(profile.id);
  rmSync(path, { force: true }); // left by a crash, or an older session of this profile
  server = createServer((client) => {
    let buf = "";
    client.setEncoding("utf8");
    client.on("data", (chunk) => {
      const lines = (buf + chunk).split("\n");
      buf = lines.pop()!;
      for (const line of lines) if (line.trim()) fromClient(client, line);
    });
    client.on("error", () => {});
    client.on("close", () => {
      for (const [k, p] of pending) if (p.client === client) pending.delete(k), dropFiles(p.files);
    });
  });
  server.listen(path, () => {
    inode = statSync(path).ino;
    toBrowser({ type: "ready", profile: profile.name });
    repairBehind(DATA);
  });
}

async function shutdown() {
  await (await browsers)?.end();
  // Leave the socket file alone if a newer session of this profile took it over.
  try {
    if (statSync(path).ino === inode) rmSync(path);
  } catch {}
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
