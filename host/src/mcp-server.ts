#!/usr/bin/env bun
/**
 * MCP stdio server that an agent harness (T3 Code, OpenCode, Claude Code, Codex…) spawns for each agent. It answers
 * initialize/tools/list itself, checks every tools/call, and sends it to the native host of the browser profile this
 * agent uses. That host exists only while the profile is open. When the extension says a site needs the user's
 * permission, it asks the user through the harness (elicitation), or through the browser when the harness can't.
 */
import { connect } from "node:net";
import { createInterface } from "node:readline";
import { replyTimeout, validate } from "../../extension/protocol.js";
import { createMcp, errorResult, type ToolResult } from "./mcp";
import { listProfiles, matchProfile, openProfile, type Profile, socketPath } from "./profiles";

const TIMEOUT_MS = 90_000;
/** The question in the browser closes itself after 120 s; leave room for the reply. */
const ASK_TIMEOUT_MS = 130_000;
const ELICIT_TIMEOUT_MS = 120_000;
/** A decline faster than this came from a client with no one to ask. */
const TOO_QUICK_MS = 1_500;
/** How long the call waits on the browser's question before it hands the question to the agent (allow_site). */
const ASK_WAIT_MS = Number(process.env.HARBOR_ASK_WAIT_MS) || 20_000;
/** How long the agent has to bring the user's answer through allow_site. */
const PENDING_MS = 15 * 60_000;

/** Set by the user, per project or harness: this agent may use no other profile. */
const PINNED = process.env.HARBOR_PROFILE || process.env.HARBOR_BROWSER || ""; // HARBOR_BROWSER: name used before 0.6
let chosen = PINNED;

const text = (t: string): ToolResult => ({ content: [{ type: "text", text: t }] });
const browserOf = (p: Pick<Profile, "browser">) => (p.browser === "firefox" ? "Firefox" : "Chrome");
const names = (ps: Profile[]) => ps.map((p) => `"${p.name}" (${browserOf(p)})`).join(", ");
const SETUP =
  "Ask the user to open Chrome or Firefox with the Harbor extension. If Harbor's toolbar menu says the native host is missing, they need to run host/install.sh once.";

/** The profile this agent's tools go to. It sticks, so a task never moves to another profile halfway. */
async function currentProfile(): Promise<Profile> {
  const all = await listProfiles();
  if (chosen) {
    const p = matchProfile(all, chosen);
    if (!p) throw new Error(`No browser profile named "${chosen}" has connected to Harbor yet. ${SETUP}`);
    if (!p.open) throw new Error(`The ${browserOf(p)} profile "${p.name}" isn't open. Call the profile tool with name "${p.name}" to open it.`);
    return p;
  }
  const open = all.filter((p) => p.open);
  if (open.length > 1)
    throw new Error(`Harbor runs in several browser profiles: ${names(open)}. Call the profile tool with the one to use. Ask the user if you can't tell.`);
  if (!open.length)
    throw new Error(all.length ? `No browser is connected to Harbor. Call the profile tool to open one of: ${names(all)}.` : `No browser is connected to Harbor. ${SETUP}`);
  chosen = open[0].id;
  return open[0];
}

async function profileTool(name?: unknown): Promise<ToolResult> {
  const all = await listProfiles();
  const pinned = PINNED ? matchProfile(all, PINNED) : undefined;
  if (!name) {
    const shown = PINNED ? (pinned ? [pinned] : []) : all;
    if (!shown.length) return errorResult(`No browser profile${PINNED ? ` named "${PINNED}"` : ""} has connected to Harbor yet. ${SETUP}`);
    const current = chosen ? matchProfile(all, chosen)?.id : undefined;
    return text(shown.map((p) => `${p.name} (${browserOf(p)}): ${p.open ? "open" : "closed"}${p.id === current ? " (yours)" : ""}`).join("\n"));
  }
  const p = matchProfile(all, String(name));
  if (PINNED && p?.id !== pinned?.id) return errorResult(`The user set this agent to the browser profile "${PINNED}". It can't use another one.`);
  if (!p) return errorResult(`No profile "${name}". Harbor knows: ${names(all) || "none yet"}. ${SETUP}`);
  const open = p.open ? p : await openProfile(p);
  if (!open) return errorResult(`Couldn't connect to the ${browserOf(p)} profile "${p.name}". Ask the user to open it and check that Harbor is enabled there.`);
  // A pinned agent keeps the user's own words, which still match if the profile is renamed later.
  if (!PINNED) chosen = open.id;
  return text(`Using the ${browserOf(open)} profile "${open.name}".`);
}

type Needs = { site: string; url: string; done: boolean };
type Reply = { ok: boolean; result?: any; error?: string; needs?: Needs };
let nextId = 1;

/** One request to the profile's native host. Always resolves, once; a late answer is dropped with the socket. */
function relay(p: Profile, name: string, args: Record<string, unknown>, timeoutMs = TIMEOUT_MS): Promise<Reply> {
  return new Promise((resolve) => {
    let buf = "";
    let done = false;
    const sock = connect(socketPath(p.id)).setEncoding("utf8");
    const finish = (r: Reply) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(r);
      sock.destroy();
    };
    const timer = setTimeout(() => finish({ ok: false, error: `Browser tool ${name} timed out after ${timeoutMs / 1000}s.` }), timeoutMs);
    sock.on("connect", () => sock.write(JSON.stringify({ id: nextId++, name, args }) + "\n"));
    sock.on("data", (chunk) => {
      buf += chunk;
      const i = buf.indexOf("\n");
      if (i < 0) return;
      try {
        finish(JSON.parse(buf.slice(0, i)));
      } catch {
        finish({ ok: false, error: "The browser sent a reply Harbor can't read." });
      }
    });
    sock.on("error", () => {});
    sock.on("close", () => finish({ ok: false, error: `${browserOf(p)} disconnected before the tool finished.` }));
  });
}

const asResult = (r: Reply): ToolResult => (r.ok ? r.result : errorResult(String(r.error ?? "Browser tool failed")));

const DECISION = {
  type: "string",
  title: "Access",
  enum: ["session", "always", "reject"],
  enumNames: ["Allow until the browser closes", "Always allow", "Reject"],
};
/** "harness": no answer yet; the agent asks the user in its harness and calls allow_site. */
type Decision = "session" | "always" | "reject" | "none" | "harness";
const isDecision = (d: unknown): d is "session" | "always" | "reject" => d === "session" || d === "always" || d === "reject";

/** Asks the user about a site: in the harness when it can, else in the browser. */
async function decide(p: Profile, needs: Needs): Promise<Decision | { error: string }> {
  if (mcp.supports("elicitation")) {
    const started = Date.now();
    try {
      const r = await mcp.request(
        "elicitation/create",
        {
          message: `Harbor: the agent wants to use ${needs.site} in the ${browserOf(p)} profile "${p.name}".`,
          requestedSchema: { type: "object", properties: { decision: DECISION }, required: ["decision"] },
        },
        ELICIT_TIMEOUT_MS,
      );
      if (r?.action === "accept" && isDecision(r.content?.decision)) return r.content.decision;
      if ((r?.action === "decline" || r?.action === "cancel") && Date.now() - started >= TOO_QUICK_MS) return "reject";
      // A quick decline, or an accept without a decision: no one answered there. Ask in the browser.
    } catch (e: any) {
      if (e?.timeout) return "none"; // the user was asked and let it be
    }
  }
  // The browser asks too. If no one answers there soon, the agent asks in its harness while the window stays open;
  // an answer in the window still counts then.
  const asking = relay(p, "_ask", { site: needs.site, url: needs.url }, ASK_TIMEOUT_MS);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const first = await Promise.race([asking, new Promise<null>((r) => (timer = setTimeout(() => r(null), ASK_WAIT_MS)))]);
  clearTimeout(timer);
  if (!first) {
    asking.then((late) => {
      const d = late.ok ? late.result?.decision : undefined;
      if (isDecision(d) && pending.has(needs.site)) {
        pending.delete(needs.site);
        void relay(p, "_grant", { site: needs.site, decision: d });
      }
    });
    return "harness";
  }
  const d = first.ok ? first.result?.decision : undefined;
  return isDecision(d) ? d : "harness";
}

/** Sites Harbor handed to the agent to ask about, by site: profile id and when the offer ends. */
const pending = new Map<string, { profile: string; until: number }>();

function handToAgent(p: Profile, needs: Needs): ToolResult {
  pending.set(needs.site, { profile: p.id, until: Date.now() + PENDING_MS });
  const where = needs.done ? ` The action already happened and the tab is on ${needs.url}; read the page once it is allowed.` : " Then repeat your call.";
  return errorResult(
    `Harbor needs the user's permission for ${needs.site} in the ${browserOf(p)} profile "${p.name}". Ask the user now in your harness (a question card if you have one): allow until the browser closes, always allow, or reject. Pass their answer to allow_site with site "${needs.site}" and decision session, always or reject; never decide for them.${where}`,
  );
}

async function allowSite(site: string, decision: "session" | "always" | "reject"): Promise<ToolResult> {
  const offer = pending.get(site);
  if (!offer || offer.until < Date.now())
    return errorResult(`Harbor didn't ask about ${site}, or the question expired. Call the tool that needs the site again; Harbor will say when it needs the user's answer.`);
  const all = await listProfiles();
  const p = all.find((x) => x.id === offer.profile && x.open);
  if (!p) return errorResult("The browser profile Harbor asked about isn't open anymore.");
  pending.delete(site);
  const granted = await relay(p, "_grant", { site, decision });
  if (!granted.ok) return asResult(granted);
  if (decision === "reject") return text(`Recorded: the user rejected ${site} for this session. Don't ask again and don't look for another way to reach it.`);
  return text(`Allowed ${site} ${decision === "always" ? "from now on" : "until the browser closes"}. Repeat the call that needed it.`);
}

async function onNeeds(p: Profile, name: string, args: Record<string, unknown>, first: Reply): Promise<ToolResult> {
  const needs: Needs = { site: String(first.needs!.site), url: String(first.needs!.url ?? ""), done: !!first.needs!.done };
  const decision = await decide(p, needs);
  if (typeof decision === "object") return errorResult(decision.error);
  if (decision === "none") return errorResult(`The user didn't answer the question about ${needs.site}.`);
  if (decision === "harness") return handToAgent(p, needs);
  const granted = await relay(p, "_grant", { site: needs.site, decision });
  if (!granted.ok) return asResult(granted);
  if (decision === "reject") return errorResult(`The user rejected ${needs.site} for this session. Don't ask again and don't look for another way to reach it.`);
  if (needs.done) return text(`Access to ${needs.site} granted. The tab is on ${needs.url}. Read the page to go on.`);
  return asResult(await relay(p, name, args, replyTimeout(name, args))); // once: a second question would be a new site, for the next call
}

async function callTool(name: string, args: Record<string, unknown>): Promise<ToolResult> {
  const bad = validate(name, args);
  if (bad) return errorResult(bad);
  if (name === "profile") return profileTool(args.name);
  if (name === "allow_site") return allowSite(String(args.site), args.decision as "session" | "always" | "reject");
  const p = await currentProfile();
  const reply = await relay(p, name, args, replyTimeout(name, args));
  if (reply.needs && !reply.ok) return onNeeds(p, name, args, reply);
  return asResult(reply);
}

const write = (msg: object) => process.stdout.write(JSON.stringify(msg) + "\n");
const mcp = createMcp({ send: write, callTool });

// Each line is handled on its own, so the client's answer to a question arrives while the tool call waits for it.
// The process ends by itself once stdin closes and the last reply is written.
createInterface({ input: process.stdin }).on("line", async (line) => {
  if (!line.trim()) return;
  let msg: any;
  try {
    msg = JSON.parse(line);
  } catch {
    write({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
    return;
  }
  const out = await mcp.handle(msg);
  if (out) write(out);
});
