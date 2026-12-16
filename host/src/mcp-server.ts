#!/usr/bin/env bun
/**
 * MCP stdio server that an agent harness (T3 Code, OpenCode, Claude Code, Codex…) spawns for each agent. It answers
 * initialize/tools/list itself and sends tools/call to the native host of the
 * Chrome profile this agent uses. That host exists only while the profile is open.
 */
import { connect } from "node:net";
import { createInterface } from "node:readline";
import { errorResult, handleRpc, type ToolResult } from "./mcp";
import { listProfiles, matchProfile, openProfile, type Profile, socketPath } from "./profiles";

const TIMEOUT_MS = 90_000;
/** Set by the user, per project or harness: this agent may use no other profile. */
const PINNED = process.env.HARBOR_PROFILE || process.env.HARBOR_BROWSER || ""; // HARBOR_BROWSER: name used before 0.6
let chosen = PINNED;

const text = (t: string): ToolResult => ({ content: [{ type: "text", text: t }] });
const names = (ps: Profile[]) => ps.map((p) => `"${p.name}"`).join(", ");
const SETUP = "Ask the user to open Chrome with the Harbor extension. If its settings say the native host is missing, they need to run host/install.sh once.";

/** The profile this agent's tools go to. It sticks, so a task never moves to another profile halfway. */
async function currentProfile(): Promise<Profile> {
  const all = await listProfiles();
  if (chosen) {
    const p = matchProfile(all, chosen);
    if (!p) throw new Error(`No Chrome profile named "${chosen}" has connected to Harbor yet. ${SETUP}`);
    if (!p.open) throw new Error(`The Chrome profile "${p.name}" isn't open. Call the profile tool with name "${p.name}" to open it.`);
    return p;
  }
  const open = all.filter((p) => p.open);
  if (open.length > 1) throw new Error(`Harbor runs in several Chrome profiles: ${names(open)}. Call the profile tool with the one to use. Ask the user if you can't tell.`);
  if (!open.length) throw new Error(all.length ? `Chrome isn't connected. Call the profile tool to open one of: ${names(all)}.` : `Chrome isn't connected. ${SETUP}`);
  chosen = open[0].id;
  return open[0];
}

async function profileTool(name?: unknown): Promise<ToolResult> {
  const all = await listProfiles();
  const pinned = PINNED ? matchProfile(all, PINNED) : undefined;
  if (!name) {
    const shown = PINNED ? (pinned ? [pinned] : []) : all;
    if (!shown.length) return errorResult(`No Chrome profile${PINNED ? ` named "${PINNED}"` : ""} has connected to Harbor yet. ${SETUP}`);
    const current = chosen ? matchProfile(all, chosen)?.id : undefined;
    return text(shown.map((p: any) => `${p.name}: ${p.open ? "open" : "closed"}${p.id === current ? " (yours)" : ""}`).join("\n"));
  }
  const p = matchProfile(all, String(name));
  if (PINNED && p?.id !== pinned?.id) return errorResult(`The user set this agent to the Chrome profile "${PINNED}". It can't use another one.`);
  if (!p) return errorResult(`No profile "${name}". Harbor knows: ${names(all) || "none yet"}. ${SETUP}`);
  const open = p.open ? p : await openProfile(p);
  if (!open) return errorResult(`Couldn't connect to the Chrome profile "${p.name}". Ask the user to open it and check that Harbor is enabled there.`);
  // A pinned agent keeps the user's own words, which still match if the profile is renamed later.
  if (!PINNED) chosen = open.id;
  return text(`Using the Chrome profile "${open.name}".`);
}

let nextId = 1;

async function callTool(name: string, args: Record<string, unknown>): Promise<ToolResult> {
  if (name === "profile") return profileTool(args.name);
  const { id: profile } = await currentProfile();
  return new Promise((resolve) => {
    let buf = "";
    const sock = connect(socketPath(profile)).setEncoding("utf8");
    const finish = (r: ToolResult) => {
      clearTimeout(timer);
      resolve(r); // only the first call counts
      sock.destroy();
    };
    const timer = setTimeout(() => finish(errorResult(`Browser tool ${name} timed out after ${TIMEOUT_MS / 1000}s.`)), TIMEOUT_MS);
    sock.on("connect", () => sock.write(JSON.stringify({ id: nextId++, name, args }) + "\n"));
    sock.on("data", (chunk) => {
      buf += chunk;
      const i = buf.indexOf("\n");
      if (i < 0) return;
      const msg = JSON.parse(buf.slice(0, i));
      finish(msg.ok ? msg.result : errorResult(String(msg.error ?? "Browser tool failed")));
    });
    sock.on("error", () => {});
    sock.on("close", () => finish(errorResult("Chrome disconnected before the tool finished.")));
  });
}

// The process ends by itself once stdin closes and the last reply is written.
createInterface({ input: process.stdin }).on("line", async (line) => {
  if (!line.trim()) return;
  let msg: any;
  try {
    msg = JSON.parse(line);
  } catch {
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }) + "\n");
    return;
  }
  const out = await handleRpc(msg, callTool);
  if (out) process.stdout.write(JSON.stringify(out) + "\n");
});
