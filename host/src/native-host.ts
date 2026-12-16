#!/usr/bin/env bun
/**
 * Chrome native messaging host. Chrome starts it when the extension calls
 * connectNative() and ends it when the extension disconnects, so it only lives
 * while Chrome does: there is no background service.
 *
 * It relays browser tool calls from local MCP servers (mcp-server.ts, one per
 * agent, from any harness) arriving on a unix socket to the extension over stdio,
 * and runs requests from the side panel for local harnesses that have no HTTP
 * API (herdr, Amp, Claude Code; see harnesses/).
 */
import type { Socket } from "bun";
import { existsSync, unlinkSync } from "node:fs";
import { SOCKET_PATH } from "./config";
import { callHarness } from "./harnesses";

type Client = { id: number; buf: string };
const clients = new Map<number, Socket<Client>>();
const pending = new Map<string, { client: number; id: unknown }>();
let nextClient = 1;
let nextCall = 1;

// ---------- Chrome side: 4-byte little-endian length + UTF-8 JSON ----------

function toChrome(msg: unknown) {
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
      fromChrome(JSON.parse(raw));
    } catch {}
  }
});
process.stdin.on("end", shutdown); // the extension disconnected or Chrome quit

function fromChrome(msg: any) {
  if (msg.type === "ping") return toChrome({ type: "pong" });
  if (msg.type === "rpc") return onRpc(msg);
  if (msg.type !== "result") return;
  const p = pending.get(msg.id);
  if (!p) return;
  pending.delete(msg.id);
  clients.get(p.client)?.write(JSON.stringify({ id: p.id, ok: msg.ok, result: msg.result, error: msg.error }) + "\n");
}

// Chrome drops the port if one message from the host is over 1 MB.
const MAX_REPLY = 900_000;
function fit(result: any) {
  if (!result || JSON.stringify(result).length <= MAX_REPLY) return result;
  if (Array.isArray(result.messages)) {
    result.messages = result.messages.map((m: any) => (m.text?.length > 20_000 ? { ...m, text: m.text.slice(0, 20_000) + "\n\n[…cut by Harbor]" } : m));
    while (result.messages.length > 1 && JSON.stringify(result).length > MAX_REPLY) result.messages.shift();
  }
  if (typeof result.terminal === "string") result.terminal = result.terminal.slice(-200_000);
  if (JSON.stringify(result).length > MAX_REPLY) throw new Error("The reply is too large to show.");
  return result;
}

async function onRpc(msg: any) {
  try {
    const result = fit(await callHarness(msg.harness, msg.method, msg.config, msg.params));
    toChrome({ type: "rpc-result", id: msg.id, ok: true, result: result ?? null });
  } catch (e: any) {
    toChrome({ type: "rpc-result", id: msg.id, ok: false, error: e?.message || String(e), code: e?.code || "error" });
  }
}

// ---------- MCP-server side: newline-delimited JSON on a unix socket ----------

function fromClient(sock: Socket<Client>, line: string) {
  let msg: any;
  try {
    msg = JSON.parse(line);
  } catch {
    return;
  }
  const callId = String(nextCall++);
  pending.set(callId, { client: sock.data.id, id: msg.id });
  toChrome({ type: "tool", id: callId, name: msg.name, args: msg.args ?? {} });
}

if (existsSync(SOCKET_PATH)) unlinkSync(SOCKET_PATH); // a newer Chrome session takes over
const server = Bun.listen<Client>({
  unix: SOCKET_PATH,
  socket: {
    open(sock) {
      sock.data = { id: nextClient++, buf: "" };
      clients.set(sock.data.id, sock);
    },
    data(sock, chunk) {
      sock.data.buf += chunk.toString();
      let i: number;
      while ((i = sock.data.buf.indexOf("\n")) >= 0) {
        const line = sock.data.buf.slice(0, i);
        sock.data.buf = sock.data.buf.slice(i + 1);
        if (line.trim()) fromClient(sock, line);
      }
    },
    close(sock) {
      clients.delete(sock.data.id);
      for (const [k, p] of pending) if (p.client === sock.data.id) pending.delete(k);
    },
  },
});

toChrome({ type: "ready", socket: SOCKET_PATH });

function shutdown() {
  server.stop(true);
  try {
    unlinkSync(SOCKET_PATH);
  } catch {}
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
