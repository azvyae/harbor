import { expect, test } from "bun:test";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dir, "..");

/** Starts the native host the way Chrome does and plays the extension's side. */
function fakeChrome(socket: string) {
  const host = Bun.spawn(["bun", join(root, "host/src/native-host.ts")], {
    stdin: "pipe",
    stdout: "pipe",
    env: { ...process.env, HARBOR_SOCKET: socket },
  });
  const send = (m: unknown) => {
    const body = Buffer.from(JSON.stringify(m));
    const head = Buffer.alloc(4);
    head.writeUInt32LE(body.length);
    host.stdin.write(Buffer.concat([head, body]));
    host.stdin.flush();
  };
  const seen: any[] = [];
  const ready = (async () => {
    let buf = Buffer.alloc(0);
    for await (const chunk of host.stdout) {
      buf = Buffer.concat([buf, Buffer.from(chunk)]);
      while (buf.length >= 4 && buf.length >= 4 + buf.readUInt32LE(0)) {
        const msg = JSON.parse(buf.subarray(4, 4 + buf.readUInt32LE(0)).toString());
        buf = buf.subarray(4 + buf.readUInt32LE(0));
        seen.push(msg);
        if (msg.type === "tool")
          send(
            msg.name === "click"
              ? { type: "result", id: msg.id, ok: false, error: "No element r9" }
              : { type: "result", id: msg.id, ok: true, result: { content: [{ type: "text", text: `did ${msg.name}` }] } },
          );
      }
    }
  })();
  return { host, seen, ready, send };
}

async function mcp(socket: string, lines: object[]) {
  const proc = Bun.spawn(["bun", join(root, "host/src/mcp-server.ts")], {
    stdin: new Blob([lines.map((l) => JSON.stringify(l)).join("\n") + "\n"]),
    stdout: "pipe",
    env: { ...process.env, HARBOR_SOCKET: socket },
  });
  const out = await new Response(proc.stdout).text();
  return out.trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
}

const call = (id: number, name: string, args = {}) => ({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } });

test("tool calls reach the extension and errors come back as tool errors", async () => {
  const socket = join(mkdtempSync(join(tmpdir(), "hb-")), "test.sock");
  const chrome = fakeChrome(socket);
  for (let i = 0; i < 50 && !existsSync(socket); i++) await Bun.sleep(50);

  const replies = await mcp(socket, [call(1, "screenshot"), call(2, "click", { ref: "r9" })]);
  const byId = Object.fromEntries(replies.map((r) => [r.id, r.result]));
  expect(byId[1]).toEqual({ content: [{ type: "text", text: "did screenshot" }] });
  expect(byId[2]).toEqual({ content: [{ type: "text", text: "No element r9" }], isError: true });
  expect(chrome.seen[0].type).toBe("ready");

  chrome.host.stdin.end(); // Chrome closes the port
  await chrome.host.exited;
  expect(existsSync(socket)).toBe(false);

  const [offline] = await mcp(socket, [call(3, "tabs_list")]);
  expect(offline.result.isError).toBe(true);
  expect(offline.result.content[0].text).toContain("Chrome isn't connected");
}, 20_000);

test("side-panel RPCs run local harness methods and return errors with a code", async () => {
  const dir = mkdtempSync(join(tmpdir(), "hb-"));
  const chrome = fakeChrome(join(dir, "test.sock"));
  for (let i = 0; i < 50 && !chrome.seen.length; i++) await Bun.sleep(50);
  chrome.send({ type: "rpc", id: "1", harness: "herdr", method: "listModels" });
  chrome.send({ type: "rpc", id: "2", harness: "herdr", method: "check", config: { url: join(dir, "missing.sock") } });
  chrome.send({ type: "rpc", id: "3", harness: "nope", method: "check" });
  for (let i = 0; i < 100 && chrome.seen.filter((m) => m.type === "rpc-result").length < 3; i++) await Bun.sleep(50);
  const byId = Object.fromEntries(chrome.seen.filter((m) => m.type === "rpc-result").map((m) => [m.id, m]));
  expect(byId["1"].ok).toBe(true);
  expect(byId["1"].result[0]).toEqual({ id: "shell", label: "Shell", group: "Terminal" });
  expect(byId["2"]).toMatchObject({ ok: false, code: "unreachable" });
  expect(byId["3"]).toMatchObject({ ok: false, error: "Unknown harness nope" });
  chrome.host.stdin.end();
  await chrome.host.exited;
}, 20_000);
