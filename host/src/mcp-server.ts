#!/usr/bin/env bun
/**
 * MCP stdio server that an agent harness (T3 Code, OpenCode, Claude Code, Codex…) spawns for each agent. It answers
 * initialize/tools/list itself and sends tools/call to the native host's socket,
 * which exists only while Chrome runs the Harness Bridge extension.
 */
import { createInterface } from "node:readline";
import { SOCKET_PATH } from "./config";
import { errorResult, handleRpc, type ToolResult } from "./mcp";

const TIMEOUT_MS = 90_000;
const NOT_RUNNING =
  "Chrome isn't connected. Ask the user to open Chrome with the Harness Bridge extension enabled (its side panel shows \"Browser tools on\"). If it says the native host is missing, they need to run host/install.sh once.";

let nextId = 1;

function callTool(name: string, args: Record<string, unknown>): Promise<ToolResult> {
  const id = nextId++;
  return new Promise((resolve) => {
    let buf = "";
    let done = false;
    const finish = (r: ToolResult, sock?: { end(): void }) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      sock?.end();
      resolve(r);
    };
    const timer = setTimeout(() => finish(errorResult(`Browser tool ${name} timed out after ${TIMEOUT_MS / 1000}s.`)), TIMEOUT_MS);
    Bun.connect({
      unix: SOCKET_PATH,
      socket: {
        open(sock) {
          sock.write(JSON.stringify({ id, name, args }) + "\n");
        },
        data(sock, chunk) {
          buf += chunk.toString();
          const i = buf.indexOf("\n");
          if (i < 0) return;
          const msg = JSON.parse(buf.slice(0, i));
          finish(msg.ok ? msg.result : errorResult(String(msg.error ?? "Browser tool failed")), sock);
        },
        close() {
          finish(errorResult("Chrome disconnected before the tool finished."));
        },
        error() {
          finish(errorResult(NOT_RUNNING));
        },
      },
    }).catch(() => finish(errorResult(NOT_RUNNING)));
  });
}

let inFlight = 0;
let closed = false;
const maybeExit = () => closed && inFlight === 0 && process.exit(0);

const rl = createInterface({ input: process.stdin });
rl.on("line", async (line) => {
  if (!line.trim()) return;
  inFlight++;
  try {
    let msg: any;
    try {
      msg = JSON.parse(line);
    } catch {
      process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }) + "\n");
      return;
    }
    const out = await handleRpc(msg, callTool);
    if (out) process.stdout.write(JSON.stringify(out) + "\n");
  } finally {
    inFlight--;
    maybeExit();
  }
});
rl.on("close", () => {
  closed = true;
  maybeExit();
});
