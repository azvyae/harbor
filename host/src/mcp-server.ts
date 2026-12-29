#!/usr/bin/env bun
/**
 * MCP stdio server that an agent harness (T3 Code, OpenCode, Claude Code, Codex…) spawns for each agent. It answers
 * initialize/tools/list itself, checks every tools/call, and sends it to the native host of the browser profile this
 * agent uses. That host exists only while the profile is open. When the extension says a site needs the user's
 * permission, it asks the user through the harness (elicitation), or hands the question to the agent, which asks in
 * its harness and brings the answer with allow_site. Nothing opens in the browser to ask.
 */
import { connect } from "node:net";
import { createInterface } from "node:readline";
import { replyTimeout, validate } from "../../extension/protocol.js";
import { createMcp, errorResult, type ToolResult } from "./mcp";
import { listProfiles, matchProfile, openProfile, type Profile, socketPath } from "./profiles";

const TIMEOUT_MS = 90_000;
const ELICIT_TIMEOUT_MS = 120_000;
/** A decline faster than this came from a client with no one to ask. */
const TOO_QUICK_MS = 1_500;

/** Set by the user, per project or harness: this agent may use no other profile. */
const PINNED = process.env.HARBOR_PROFILE || process.env.HARBOR_BROWSER || ""; // HARBOR_BROWSER: name used before 0.6
let chosen = PINNED;

const text = (t: string): ToolResult => ({ content: [{ type: "text", text: t }] });
const browserOf = (p: Pick<Profile, "browser">) => (p.browser === "firefox" ? "Firefox" : "Chrome");
const names = (ps: Profile[]) => ps.map((p) => `"${p.name}" (${browserOf(p)})`).join(", ");
const SETUP =
  "Ask the user to open Chrome or Firefox with the Harbor extension and to turn on \"Let agents use this browser\" in its toolbar menu. If Harbor's toolbar menu says the native host is missing, they need to run host/install.sh once.";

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
  if (!open) return errorResult(`Couldn't connect to the ${browserOf(p)} profile "${p.name}". Ask the user to open it and check that Harbor is enabled there, with "Let agents use this browser" on in its toolbar menu.`);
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
type Choice = "session" | "always" | "reject";
const isDecision = (d: unknown): d is Choice => d === "session" || d === "always" || d === "reject";
const where = (p: Profile) => `the ${browserOf(p)} profile "${p.name}"`;

/**
 * Asks the user in the harness (elicitation): one field per site. "harness" when the client can't ask (no elicitation,
 * an error, or a decline faster than anyone could answer): the agent then asks in its harness. "none" when the user
 * let the question time out. A slow decline rejects every site.
 */
async function elicit(message: string, sites: string[]): Promise<Record<string, Choice> | "none" | "harness"> {
  if (!mcp.supports("elicitation")) return "harness";
  const key = (i: number) => (sites.length === 1 ? "decision" : `site${i + 1}`);
  const properties = Object.fromEntries(sites.map((s, i) => [key(i), sites.length === 1 ? DECISION : { ...DECISION, title: s }]));
  const started = Date.now();
  try {
    const r = await mcp.request("elicitation/create", { message, requestedSchema: { type: "object", properties, required: sites.map((_, i) => key(i)) } }, ELICIT_TIMEOUT_MS);
    if (r?.action === "accept" && sites.every((_, i) => isDecision(r.content?.[key(i)])))
      return Object.fromEntries(sites.map((s, i) => [s, r.content[key(i)] as Choice]));
    if ((r?.action === "decline" || r?.action === "cancel") && Date.now() - started >= TOO_QUICK_MS)
      return Object.fromEntries(sites.map((s) => [s, "reject" as Choice]));
  } catch (e: any) {
    if (e?.timeout) return "none";
  }
  return "harness";
}

/** Stores the user's answers in the extension. Only sites it handed out for a question in the last 15 minutes. */
async function grantAll(p: Profile, decisions: Record<string, Choice>) {
  const done: Record<Choice, string[]> = { session: [], always: [], reject: [] };
  const failed: string[] = [];
  for (const [site, decision] of Object.entries(decisions)) {
    const r = await relay(p, "_grant", { site, decision });
    if (r.ok) done[decision].push(site);
    else failed.push(String(r.error ?? `Couldn't store the answer for ${site}.`));
  }
  return { done, failed };
}

function grantedText({ done, failed }: Awaited<ReturnType<typeof grantAll>>, after: string): ToolResult {
  const lines = [];
  if (done.session.length) lines.push(`Allowed ${done.session.join(", ")} until the browser closes.`);
  if (done.always.length) lines.push(`Allowed ${done.always.join(", ")} from now on.`);
  if (done.reject.length) lines.push(`The user rejected ${done.reject.join(", ")} for this session. Don't ask again and don't look for another way to reach ${done.reject.length > 1 ? "them" : "it"}.`);
  lines.push(...failed);
  if (done.session.length || done.always.length) lines.push(after);
  const result = text(lines.join("\n"));
  return failed.length && !done.session.length && !done.always.length && !done.reject.length ? { ...result, isError: true } : result;
}

const SUBAGENT = (p: Profile, sites: string[]) =>
  `If you are a subagent and can't ask the user yourself, stop and report to the agent that started you: "Harbor needs the user's permission for ${sites.join(", ")} in ${where(p)}." That agent asks the user and calls allow_site; the question stays open for 15 minutes, for any agent on this browser profile.`;

function handToAgent(p: Profile, needs: Needs): ToolResult {
  const then = needs.done ? ` The action already happened and the tab is on ${needs.url}; read the page once it is allowed.` : " Then repeat your call.";
  return errorResult(
    `Harbor needs the user's permission for ${needs.site} in ${where(p)}. Ask the user now in your harness with a question card: allow until the browser closes, always allow, or reject. Pass their answer to allow_site with site "${needs.site}" and decision session, always or reject; never decide for them.${then} ${SUBAGENT(p, [needs.site])} If the task needs more sites, list them all with request_sites so the user answers once.`,
  );
}

async function onNeeds(p: Profile, name: string, args: Record<string, unknown>, first: Reply): Promise<ToolResult> {
  const needs: Needs = { site: String(first.needs!.site), url: String(first.needs!.url ?? ""), done: !!first.needs!.done };
  const answer = await elicit(`Harbor: the agent wants to use ${needs.site} in ${where(p)}.`, [needs.site]);
  if (answer === "none") return errorResult(`The user didn't answer the question about ${needs.site}.`);
  if (answer === "harness") return handToAgent(p, needs);
  const decision = answer[needs.site];
  const granted = await relay(p, "_grant", { site: needs.site, decision });
  if (!granted.ok) return asResult(granted);
  if (decision === "reject") return errorResult(`The user rejected ${needs.site} for this session. Don't ask again and don't look for another way to reach it.`);
  if (needs.done) return text(`Access to ${needs.site} granted. The tab is on ${needs.url}. Read the page to go on.`);
  return asResult(await relay(p, name, args, replyTimeout(name, args))); // once: a second question would be a new site, for the next call
}

type SiteState = { site: string; url: string; state: "allowed" | "blocked" | "denied" | "ask" };

async function requestSites(sites: string[], reason?: string): Promise<ToolResult> {
  const p = await currentProfile();
  const r = await relay(p, "_request", { sites });
  if (!r.ok) return asResult(r);
  const all: SiteState[] = Array.isArray(r.result?.sites) ? r.result.sites : [];
  const of = (state: SiteState["state"]) => all.filter((s) => s.state === state).map((s) => s.site);
  const known = [
    of("allowed").length ? `Already allowed: ${of("allowed").join(", ")}.` : "",
    of("blocked").length ? `Blocked by the user, never reachable: ${of("blocked").join(", ")}. Don't look for another way to reach them.` : "",
    of("denied").length ? `Rejected by the user for this session: ${of("denied").join(", ")}. Don't ask again.` : "",
  ].filter(Boolean);
  const ask = of("ask");
  if (!ask.length) return text(known.join("\n") || "Nothing to ask.");
  const why = reason ? ` (${reason.trim()})` : "";
  const answer = await elicit(`Harbor: the agent wants to use ${ask.length > 1 ? "these sites" : ask[0]} in ${where(p)}${why}.`, ask);
  if (answer === "none") return errorResult(`The user didn't answer the question about ${ask.join(", ")}.`);
  if (answer !== "harness") {
    const res = grantedText(await grantAll(p, answer), "Go on with the task.");
    return known.length ? text([...(res.content as any[]).map((c) => c.text), ...known].join("\n")) : res;
  }
  const listed = all.filter((s) => s.state === "ask").map((s) => `- ${s.site} (${s.url})`).join("\n");
  const how =
    ask.length > 1
      ? `Ask the user now in your harness with one question card: a checklist (multi-select) of these sites${why}, and a second question: allow until the browser closes, or always. Then call allow_site with the checked sites in "sites" and decision session or always, and once more with the unchecked sites and decision reject.`
      : `Ask the user now in your harness with a question card${why}: allow until the browser closes, always allow, or reject. Then call allow_site with site "${ask[0]}" and their decision.`;
  return text(
    [`These sites need the user's answer in ${where(p)}:`, listed, `${how} Never decide for them.`, SUBAGENT(p, ask), ...known].join("\n"),
  );
}

async function allowSite(args: Record<string, unknown>): Promise<ToolResult> {
  const sites = (Array.isArray(args.sites) ? args.sites : [args.site]).map((s) => String(s).trim().toLowerCase());
  const decision = args.decision as Choice;
  const p = await currentProfile();
  return grantedText(await grantAll(p, Object.fromEntries(sites.map((s) => [s, decision]))), "Repeat the call that needed it.");
}

async function callTool(name: string, args: Record<string, unknown>): Promise<ToolResult> {
  const bad = validate(name, args);
  if (bad) return errorResult(bad);
  if (name === "profile") return profileTool(args.name);
  if (name === "allow_site") return allowSite(args);
  if (name === "request_sites") return requestSites(args.sites as string[], args.reason as string | undefined);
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
