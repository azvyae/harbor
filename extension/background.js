// Harbor background script (a service worker in Chrome, an event page in
// Firefox). It holds the native-messaging port that lets coding agents in any
// MCP harness (T3 Code, Claude Code, Codex, OpenCode…) use this browser, and
// runs their tool calls. The browser starts the native host when we connect and
// stops it when we disconnect: no background service. We only connect while the
// user lets agents use this browser; otherwise this script and the host are both
// out of memory. The other tools (tools/, media/, window.js) start on a click.
// Agents can only touch tabs in the "Agent" tab group, and only on sites the user allowed (docs/PROTOCOL.md).
import "./window.js";
import "./media/media.js";
import { access, siteOf } from "./policy.js";
import { EVALUATE_MAX_MS, EVALUATE_MS, PROTOCOL, RUN_STEPS, parseKey, validate } from "./protocol.js";
import { BROWSER, GROUP_TITLE, NATIVE_HOST, api, getSettings, hasSiteAccess, isBlocked } from "./shared.js";

const MAX_TEXT = 100_000;

// ---------- native host connection ----------

let port = null;
const HOST_MISSING = "Harbor's native host isn't installed. Run host/install.sh once (see the README).";

async function setBrowserLink(browserLink, browserError = "", profile = "") {
  await api.storage.session.set({ browserLink, browserError, profile });
}

function connectHost() {
  if (port) return;
  let p;
  try {
    p = api.runtime.connectNative(NATIVE_HOST);
  } catch (e) {
    return void setBrowserLink("disconnected", e.message);
  }
  port = p;
  setBrowserLink("connecting");
  p.onMessage.addListener((msg) => {
    if (msg.type === "ready") setBrowserLink("connected", "", msg.profile);
    else if (msg.type === "tool") onToolCall(p, msg);
    else if (msg.type === "file") pieces.get(`${msg.id} ${msg.offset}`)?.(msg);
    else if (msg.type === "open-behind") behindReady();
  });
  p.onDisconnect.addListener((gone) => {
    const reason = gone?.error?.message || api.runtime.lastError?.message || "Native host stopped";
    port = null;
    setBrowserLink("disconnected", /not found|no such native application/i.test(reason) ? HOST_MISSING : reason);
  });
  // In Chrome the host finds this marker on disk to learn which profile it serves (host/src/profiles.ts).
  const marker = crypto.randomUUID();
  api.storage.local
    .set({ marker })
    .then(() => p.postMessage({ type: "hello", marker, browser: BROWSER, version: api.runtime.getManifest().version, protocol: PROTOCOL }))
    .catch(() => {});
}

/** Connected while agents may use this browser, and not a moment longer. */
async function syncHost() {
  if ((await getSettings()).controlEnabled) {
    // The browser stops this script when the host is gone, so a timer wouldn't survive to reconnect; an alarm does.
    if (!(await api.alarms.get("connect"))) api.alarms.create("connect", { periodInMinutes: 0.5 });
    return connectHost();
  }
  await api.alarms.clear("connect");
  port?.disconnect();
  port = null;
  await setBrowserLink("off");
}
api.alarms.onAlarm.addListener(({ name }) => void (name === "connect" && syncHost()));

async function onToolCall(p, msg) {
  const name = String(msg.name ?? "");
  const args = msg.args ?? {};
  let reply;
  try {
    if (name === "_grant") reply = await grantCall(args);
    else if (name === "_request") reply = await requestCall(args);
    else if (name === "reload_extension") {
      // Answer first, then reload: the port closes with this script and the alarm connects the new one.
      reply = { ok: true, result: { content: [{ type: "text", text: `Reloading Harbor ${api.runtime.getManifest().version} from disk. Wait a few seconds before the next call.` }] } };
      logActivity({ name, summary: "reload", ok: true });
      setTimeout(() => api.runtime.reload(), 300);
    }
    else {
      reply = await callTool(name, args, undefined, msg.files);
      if (reply.needs) await addPending([reply.needs.site]);
      logTool(name, args, reply);
    }
  } catch (e) {
    reply = { ok: false, error: e?.message || String(e) };
  }
  try {
    p.postMessage({ type: "result", id: msg.id, ...reply });
  } catch {}
}

/** Runs what it is given one after another. */
function makeQueue() {
  let queue = Promise.resolve();
  return (fn) => {
    const run = queue.then(fn);
    queue = run.catch(() => {});
    return run;
  };
}
const serial = makeQueue(); // storage read-modify-writes
const inFront = makeQueue(); // steps that need a certain tab in front of its window, of all agents together

function logActivity(entry) {
  return serial(async () => {
    const { activity = [] } = await api.storage.session.get("activity");
    activity.unshift({ at: Date.now(), ...entry });
    await api.storage.session.set({ activity: activity.slice(0, 40) });
  });
}

function logTool(name, a, reply) {
  const args = a && typeof a === "object" && !Array.isArray(a) ? a : {};
  const summary =
    (args.expression ? String(args.expression).replace(/\s+/g, " ") : "") || (Array.isArray(args.files) ? args.files.map((f) => String(f).split(/[\\/]/).pop()).join(", ") : "") || args.url || args.query || args.key || args.ref || args.fromRef || args.label || args.value || (args.steps ? `${args.steps.length} steps` : "") || (args.text ? `${String(args.text).length} characters` : "");
  logActivity({ name, summary: String(summary).slice(0, 80), ok: !!reply.ok, error: reply.error });
  if (reply.needs) logActivity({ name: "site", summary: `asked ${reply.needs.site}`, ok: true });
}

// ---------- the gate ----------

const BLOCKED = "The user blocked this site for agents. Don't look for another way to reach it.";
const deniedText = (site) => `The user rejected ${site} for this session. Don't ask again and don't look for another way to reach it.`;

/** The agent needs the user's permission for a site; the MCP server asks and calls again. */
class Needs extends Error {
  constructor(site, url, done, message = `The user hasn't allowed ${site} yet.`) {
    super(message);
    this.needs = { site, url, done };
  }
}

async function lists() {
  const { blocked, allowed } = await getSettings();
  const { sessionAllowed = [], sessionDenied = [] } = await api.storage.session.get(["sessionAllowed", "sessionDenied"]);
  return { blocked, allowed, sessionAllowed, sessionDenied };
}

/** Throws unless the address may be used. done: whether the action already happened. */
async function gate(url, done) {
  const decision = access(url, await lists());
  if (decision === "allowed") return;
  if (decision === "blocked") throw new Error(BLOCKED);
  if (decision === "denied") throw new Error(deniedText(siteOf(url)));
  throw new Needs(siteOf(url), url, done);
}

/** After a tool: a click, a submit or a redirect can land elsewhere, so the result is withheld. */
async function gateAfter(tabId) {
  const tab = await api.tabs.get(tabId).catch(() => null); // closed
  if (!tab) return;
  for (const url of [tab.url, tab.pendingUrl]) {
    if (!url) continue;
    try {
      await gate(url, true);
    } catch (e) {
      if (e.message === BLOCKED) await api.storage.session.remove("currentTabId");
      throw e;
    }
  }
}

const DECISIONS = new Set(["session", "always", "reject"]);
const GRANT_NOTE = { always: (s) => `always allowed ${s}`, session: (s) => `allowed ${s} for this session`, reject: (s) => `rejected ${s}` };

/** Stores a decision. A grant takes the site off the rejected list and the other way round; "forget" takes it off all lists. */
async function grant(site, decision) {
  await serial(async () => {
    const { allowed = [] } = await api.storage.local.get("allowed");
    const { sessionAllowed = [], sessionDenied = [] } = await api.storage.session.get(["sessionAllowed", "sessionDenied"]);
    const drop = (list) => list.filter((s) => s !== site);
    const next = { allowed, sessionAllowed, sessionDenied: drop(sessionDenied) };
    if (decision === "always") (next.allowed = [...drop(allowed), site]), (next.sessionAllowed = drop(sessionAllowed));
    else if (decision === "session") next.sessionAllowed = [...drop(sessionAllowed), site];
    else {
      next.allowed = drop(allowed);
      next.sessionAllowed = drop(sessionAllowed);
      if (decision === "reject") next.sessionDenied.push(site);
    }
    await api.storage.local.set({ allowed: next.allowed });
    await api.storage.session.set({ sessionAllowed: next.sessionAllowed, sessionDenied: next.sessionDenied });
  });
  if (GRANT_NOTE[decision]) logActivity({ name: "site", summary: GRANT_NOTE[decision](site), ok: true });
}

const validSite = (site) => typeof site === "string" && site.length > 0 && site.length <= 253 && siteOf(`http://${site}/`) === site;

// Sites Harbor handed to an agent to ask the user about, with when the offer ends. Kept here, not in the MCP server,
// so the answer may come from any agent on this profile: a subagent hits the site, the agent that started it brings
// the user's answer. Since 0.8.4 nothing opens in the browser to ask: the question is always in the harness.
const PENDING_MS = 15 * 60_000;

async function addPending(sites) {
  await serial(async () => {
    const { pendingSites = {} } = await api.storage.session.get("pendingSites");
    const now = Date.now();
    const next = Object.fromEntries(Object.entries(pendingSites).filter(([, until]) => until > now));
    for (const site of sites) next[site] = now + PENDING_MS;
    await api.storage.session.set({ pendingSites: next });
  });
}

/** True once for a site Harbor asked about within the last 15 minutes; the offer is used up. */
function takePending(site) {
  return serial(async () => {
    const { pendingSites = {} } = await api.storage.session.get("pendingSites");
    const ok = pendingSites[site] > Date.now();
    delete pendingSites[site];
    await api.storage.session.set({ pendingSites });
    return ok;
  });
}

async function grantCall(a) {
  if (!validSite(a?.site)) return { ok: false, error: `${JSON.stringify(String(a?.site ?? ""))} isn't a site such as example.com. Use the site exactly as Harbor named it.` };
  if (!DECISIONS.has(a.decision)) return { ok: false, error: "decision must be session, always or reject." };
  if (!(await takePending(a.site)))
    return { ok: false, error: `Harbor didn't ask about ${a.site}, or the question expired. Call request_sites with it, or the tool that needs it; Harbor says when it needs the user's answer.` };
  await grant(a.site, a.decision);
  return { ok: true, result: { decision: a.decision } };
}

/** request_sites: what each address's site needs. Sites that need the user's answer become pending. */
async function requestCall(a) {
  const list = Array.isArray(a?.sites) ? a.sites.slice(0, 20) : [];
  const known = await lists();
  const seen = new Map();
  for (const entry of list) {
    const raw = String(entry).trim();
    const url = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}/`;
    const site = siteOf(url);
    if (!site) return { ok: false, error: `${JSON.stringify(raw.slice(0, 80))} isn't a web address or site such as example.com.` };
    if (!seen.has(site)) seen.set(site, { site, url, state: access(url, known) });
  }
  const sites = [...seen.values()];
  const asked = sites.filter((s) => s.state === "ask").map((s) => s.site);
  if (asked.length) {
    await addPending(asked);
    logActivity({ name: "site", summary: `asked ${asked.join(", ")}`.slice(0, 80), ok: true });
  }
  return { ok: true, result: { sites } };
}

// ---------- tab scope ----------

async function agentGroupIds() {
  const groups = await api.tabGroups.query({ title: GROUP_TITLE });
  return new Set(groups.map((g) => g.id));
}

/** Tabs in the Agent group, blocked ones included (callers leave them out). */
async function groupTabs() {
  const ids = await agentGroupIds();
  if (!ids.size) return [];
  return (await api.tabs.query({})).filter((t) => ids.has(t.groupId));
}

async function addToGroup(tab) {
  const groups = await api.tabGroups.query({ title: GROUP_TITLE, windowId: tab.windowId });
  if (groups.length) return api.tabs.group({ groupId: groups[0].id, tabIds: [tab.id] });
  const groupId = await api.tabs.group({ tabIds: [tab.id], createProperties: { windowId: tab.windowId } });
  await api.tabGroups.update(groupId, { title: GROUP_TITLE, color: "purple" });
  return groupId;
}

let behindReady = () => {};
/** Has the native host make the desktop open the next window behind the others (host/src/behind.ts). An older host doesn't answer. */
function openBehind() {
  return new Promise((resolve) => {
    behindReady = resolve;
    setTimeout(resolve, 500);
    try {
      port?.postMessage({ type: "open-behind" });
    } catch {}
  });
}

// Some things agents do still bring the window they work in to the front: a link that opens a new tab, and a click in a
// tab the user handed over that is in front of its window. If the user was in another window of this browser, that one
// gets the focus back. The user may also switch to the agent's window on their own, and then must stay there.
const returnTo = new Map(); // window an agent works in -> { to, raised, opened }: the user's window, and until when a raise and a new tab are the agent's doing
let lastFocus = { id: undefined, at: 0 };

/** Called before an agent does something in a window. raises: whether that itself brings the window to the front. */
async function keepFocus(windowId, raises) {
  const user = await api.windows.getLastFocused().catch(() => null);
  if (!user?.focused || user.id === windowId) return void returnTo.delete(windowId);
  const now = Date.now();
  returnTo.set(windowId, { to: user.id, raised: raises ? now + 300 : (returnTo.get(windowId)?.raised ?? 0), opened: now + 5000 });
}

async function returnFocus(windowId) {
  const { to } = returnTo.get(windowId);
  returnTo.delete(windowId);
  // The browser can take the window for focused before the desktop has moved the focus, so one try may come too early.
  for (const end = Date.now() + 400; Date.now() < end; await sleep(10)) {
    const win = await api.windows.get(windowId).catch(() => null);
    if (win?.focused) await api.windows.update(to, { focused: true }).catch(() => {}); // closed meanwhile
  }
}

api.windows.onFocusChanged.addListener((id) => {
  if (id === api.windows.WINDOW_ID_NONE) return;
  lastFocus = { id, at: Date.now() };
  if (Date.now() < (returnTo.get(id)?.raised ?? 0)) returnFocus(id);
});
api.tabs.onCreated.addListener(async (tab) => {
  if (tab.openerTabId === undefined) return;
  const { windowId } = tab;
  const entry = returnTo.get(windowId);
  if (tab.active && entry && Date.now() < entry.opened) {
    // The events of the new tab and of the focus come in either order, so nothing is awaited in between.
    if (lastFocus.id !== windowId) entry.raised = Date.now() + 1000;
    else if (Date.now() - lastFocus.at < 300) returnFocus(windowId);
  }
  // Chrome puts a tab opened from a page in the group of the tab in front, which may be the cover, so in none.
  if (!(await isAgentWindow(windowId))) return;
  const groups = await agentGroupIds();
  const [opener, opened] = await Promise.all([tab.openerTabId, tab.id].map((id) => api.tabs.get(id).catch(() => null)));
  if (opened && !groups.has(opened.groupId) && groups.has(opener?.groupId)) await addToGroup(opened).catch(() => {});
});

// Tabs the agent opens go to a window of their own that opens behind the user's, so the user's window keeps its tab and
// focus. A window that isn't drawn (minimized, or on another workspace) is not used: pages stand still there and
// screenshots hang. On Wayland the browser often can't tell, so a screenshot that hangs marks the window too.
let undrawnWindowId;
const isDrawn = (win) => win.state !== "minimized" && win.id !== undrawnWindowId;

async function agentWindows() {
  return (await api.storage.session.get("agentWindows")).agentWindows ?? [];
}
const isAgentWindow = async (windowId) => (await agentWindows()).includes(windowId);
const addAgentWindow = async (windowId) => api.storage.session.set({ agentWindows: [windowId, ...(await agentWindows())].slice(0, 10) });

async function agentWindowId() {
  for (const id of await agentWindows()) {
    const win = await api.windows.get(id).catch(() => null);
    if (win && isDrawn(win)) return id;
  }
  // One the browser restored after a restart, as long as the user isn't in it.
  for (const { windowId } of (await api.tabs.query({})).filter(isCover)) {
    const win = await api.windows.get(windowId);
    if (win.focused || !isDrawn(win) || (await isAgentWindow(windowId))) continue;
    await addAgentWindow(windowId);
    return windowId;
  }
  return undefined;
}

async function openAgentTab(url) {
  const id = await agentWindowId();
  if (id !== undefined) {
    // Created in front, the tab would bring the window to the front too when the user is in another window of this browser.
    const tab = await api.tabs.create({ url, active: false, windowId: id });
    return api.tabs.update(tab.id, { active: true });
  }
  await openBehind();
  let win;
  try {
    win = await api.windows.create({ url, focused: false, type: "normal" });
  } catch {
    win = await api.windows.create({ url, type: "normal" }); // a browser that refuses focused: false
  }
  await addAgentWindow(win.id);
  return win.tabs?.[0] ?? (await api.tabs.query({ windowId: win.id }))[0];
}

// Chrome focuses the window of a tab that is in front of it before a click lands there, so a user typing in another
// window of the browser would lose the focus on every click of an agent. It doesn't for a tab behind another one. So
// once an agent clicks, a page of Harbor's own stays in front of Harbor's window and agents work in the tabs behind
// it; keepAwake and agent.js have those tabs run as if they were in front.
const COVER = api.runtime.getURL("agent.html");
const isCover = (tab) => (tab.url || tab.pendingUrl) === COVER;

/** Puts the cover in front of a window of Harbor's own. True when it is there: not in the user's windows, nor while they are in this one. */
const cover = (windowId) =>
  inFront(async () => {
    if (!(await isAgentWindow(windowId))) return false;
    const groups = await agentGroupIds();
    const tabs = await api.tabs.query({ windowId });
    if (!tabs.every((t) => groups.has(t.groupId) || isCover(t))) return false; // the user put a tab of theirs in it
    const front = tabs.find((t) => t.active);
    if (!front) return false;
    if (!isCover(front)) {
      if ((await api.windows.get(windowId)).focused) return false; // the tab they look at stays
      // Goes on as if it were in front, unless it is on a site agents may not touch.
      if (access(front.url, await lists()) === "allowed") await attach(front.id).catch(() => {});
      const page = tabs.find(isCover) ?? (await api.tabs.create({ windowId, url: COVER, active: false, pinned: true, index: 0 }));
      await api.tabs.update(page.id, { active: true });
    }
    api.runtime.sendMessage({ type: "draw" }).catch(() => {}); // still loading, and then it starts by itself
    return true;
  });

/** The cover doesn't stay without agents' tabs, and doesn't keep the window open. */
async function removeIdleCover(windowId) {
  const groups = await agentGroupIds();
  const tabs = await api.tabs.query({ windowId });
  if (!tabs.some((t) => groups.has(t.groupId))) await api.tabs.remove(tabs.filter(isCover).map((t) => t.id)).catch(() => {});
}
api.tabs.onRemoved.addListener((_id, { windowId, isWindowClosing }) => {
  if (!isWindowClosing) removeIdleCover(windowId);
});

async function setCurrent(tabId) {
  await api.storage.session.set({ currentTabId: tabId });
}

/** Resolve the tab a tool targets; refuses tabs outside the Agent group and blocked sites. Unasked sites are the gate's job. */
async function resolveTab(tabId) {
  const tabs = await groupTabs();
  const { blocked } = await getSettings();
  if (tabId === undefined || tabId === null) {
    const usable = tabs.filter((t) => !isBlocked(t.url, blocked));
    const { currentTabId } = await api.storage.session.get("currentTabId");
    tabId = usable.some((t) => t.id === currentTabId) ? currentTabId : usable[0]?.id;
    if (tabId === undefined) throw new Error("You have no tabs yet. Use tab_open, or ask the user to hand you the page they mean from Harbor's sidebar.");
  }
  const tab = tabs.find((t) => t.id === Number(tabId));
  if (!tab) throw new Error(`Tab ${tabId} is not in the Agent tab group. Call tabs_list to see the tabs you may use.`);
  if (isBlocked(tab.url, blocked)) throw new Error(BLOCKED);
  await setCurrent(tab.id);
  return tab;
}

// An agent can always leave a site: these are never refused for the site the tab is on.
const NO_SITE_CHECK = new Set(["tab_close", "navigate", "wait"]);
// These still work while a dialog is open.
const DIALOG_OK = new Set(["dialog", "tab_close", "screenshot", "wait"]);

/** The tab a tool works on, checked against the gate and open dialogs. */
async function useTab(ctx, tabId) {
  const tab = await resolveTab(tabId ?? ctx.runTabId);
  ctx.tabId = tab.id;
  if (attached.has(tab.id)) used(tab.id);
  if (!NO_SITE_CHECK.has(ctx.name)) await gate(tab.url, false);
  const d = dialogs.get(tab.id);
  if (!tab.active && attached.has(tab.id)) await cover(tab.windowId); // draws it
  await keepFocus(tab.windowId, false);
  if (d && !DIALOG_OK.has(ctx.name)) throw new Error(`A ${d.type} dialog is open: "${d.message}". Answer it with the dialog tool.`);
  return tab;
}

function waitForLoad(tabId, timeoutMs = 15_000) {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      api.tabs.onUpdated.removeListener(listener);
      resolve();
    };
    const listener = (id, info) => id === tabId && info.status === "complete" && done();
    const timer = setTimeout(done, timeoutMs);
    api.tabs.onUpdated.addListener(listener);
    api.tabs.get(tabId).then((t) => t.status === "complete" && done(), done);
  });
}

/** After an action: waits for a load only if one starts within 250 ms. */
async function settle(tabId) {
  const started = await new Promise((resolve) => {
    let over = false;
    const finish = (v) => {
      if (over) return;
      over = true;
      clearTimeout(timer);
      api.tabs.onUpdated.removeListener(listener);
      resolve(v);
    };
    const listener = (id, info) => id === tabId && info.status === "loading" && finish(true);
    const timer = setTimeout(() => finish(false), 250);
    api.tabs.onUpdated.addListener(listener);
    api.tabs.get(tabId).then((t) => t.status === "loading" && finish(true), () => finish(false));
  });
  if (started) await waitForLoad(tabId, 8000);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function checkUrl(input) {
  let url = String(input).trim();
  if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = "https://" + url;
  if (!URL.canParse(url)) throw new Error(`${input} is not a web address.`);
  const scheme = new URL(url).protocol;
  if (!["http:", "https:"].includes(scheme) && url !== "about:blank") throw new Error(`Refusing to open ${scheme} URLs.`);
  return url;
}

// ---------- real input ----------

const attached = new Set();
const dialogs = new Map(); // tabId -> { type, message } of the open alert, confirm or prompt
const dialogWaiters = new Map(); // tabId -> Set of callbacks for a dialog that opens during input
// Chrome only: Firefox has no debugger API, so there the input is sent from inside the page (see the page scripts).
const hasDebugger = !!api.debugger;
if (hasDebugger) {
  api.debugger.onDetach.addListener(({ tabId }) => {
    attached.delete(tabId);
    dialogs.delete(tabId);
  });
  api.debugger.onEvent.addListener(({ tabId }, method, params) => {
    if (method === "Page.javascriptDialogOpening") {
      dialogs.set(tabId, { type: params.type, message: String(params.message ?? "").slice(0, 300) });
      for (const fn of dialogWaiters.get(tabId) ?? []) fn();
    } else if (method === "Page.javascriptDialogClosed") dialogs.delete(tabId);
    else if (method === "Page.fileChooserOpened" && pickers.has(tabId)) pickers.set(tabId, params);
  });
}
api.tabs.onRemoved.addListener((tabId) => {
  attached.delete(tabId);
  dialogs.delete(tabId);
});

async function releaseTab(tabId) {
  attached.delete(tabId);
  dialogs.delete(tabId);
  if (hasDebugger) await api.debugger.detach({ tabId }).catch(() => {}); // not attached
}

// Let go of a tab as soon as it leaves the Agent group, and of every tab when browser control goes off.
api.tabs.onUpdated.addListener(async (tabId, info) => {
  if (info.groupId !== undefined && !(await agentGroupIds()).has(info.groupId)) releaseTab(tabId);
});
api.storage.onChanged.addListener(async (changes, area) => {
  if (area !== "local" || !changes.controlEnabled) return;
  syncHost();
  if (!changes.controlEnabled.newValue) for (const t of await api.tabs.query({})) releaseTab(t.id);
});

// A tab under control is kept running as if it were in front, which costs memory and power. One no agent has touched for
// a while goes back to being an ordinary background tab, which the browser may put to sleep. The next command takes it back.
const IDLE_MS = 15 * 60_000;
const lastUsed = new Map();
let idleTimer = 0;
function used(tabId) {
  lastUsed.set(tabId, Date.now());
  idleTimer ||= setTimeout(letGo, IDLE_MS);
}
async function letGo() {
  idleTimer = 0;
  for (const tabId of attached) {
    if (dialogs.has(tabId)) continue; // letting go would answer it
    if (Date.now() - (lastUsed.get(tabId) ?? 0) >= IDLE_MS) await releaseTab(tabId);
  }
  for (const tabId of lastUsed.keys()) if (!attached.has(tabId)) lastUsed.delete(tabId);
  if (attached.size) idleTimer = setTimeout(letGo, 60_000);
}

async function attach(tabId) {
  used(tabId);
  if (attached.has(tabId)) return;
  try {
    await api.debugger.attach({ tabId }, "1.3");
  } catch (e) {
    if (!/already attached/i.test(e.message)) throw new Error(`Can't control this tab: ${e.message}`);
  }
  attached.add(tabId);
  // Page events tell us about dialogs. A page that is stuck, or has a dialog open, doesn't answer.
  const ready = api.debugger.sendCommand({ tabId }, "Page.enable").catch(() => {}).then(() => keepAwake(tabId, true));
  await Promise.race([ready, sleep(1000)]);
}

async function cdp(tabId, method, params = {}) {
  await attach(tabId);
  return api.debugger.sendCommand({ tabId }, method, params);
}

/**
 * On: the page takes itself for visible and focused, whichever tab or window the user is in. Chrome slows a page down to
 * one frame a second when its frames are never shown, and a screencast counts as showing them; nobody looks at this one,
 * so it is tiny and its frames are never acknowledged, which stops them after the first few.
 */
async function keepAwake(tabId, on) {
  const send = (method, params) => api.debugger.sendCommand({ tabId }, method, params).catch(() => {});
  if (!on) await send("Page.stopScreencast");
  await send("Emulation.setFocusEmulationEnabled", { enabled: on });
  if (on) await send("Page.startScreencast", { format: "jpeg", quality: 1, maxWidth: 16, maxHeight: 16 });
}

/** A page dialog opened in the middle of an action; the action stops there and the tool says so. */
class DialogOpened extends Error {
  constructor(tabId) {
    const d = dialogs.get(tabId) ?? { type: "page", message: "" };
    super(`A ${d.type} dialog opened: "${d.message}". Answer it with the dialog tool.`);
  }
}

/** One input command. An open dialog blocks the page, so the command would not return until it is answered. */
function input(tabId, method, params) {
  if (dialogs.has(tabId)) return Promise.reject(new DialogOpened(tabId));
  return new Promise((resolve, reject) => {
    const waiters = dialogWaiters.get(tabId) ?? new Set();
    dialogWaiters.set(tabId, waiters);
    const onDialog = () => (waiters.delete(onDialog), reject(new DialogOpened(tabId)));
    waiters.add(onDialog);
    cdp(tabId, method, params).then(
      (v) => (waiters.delete(onDialog), resolve(v)),
      (e) => (waiters.delete(onDialog), reject(e)),
    );
  });
}
const mouse = (tabId, params) => input(tabId, "Input.dispatchMouseEvent", params);
/** Moves and the wheel wait for the page's next frame, and a window that isn't drawn has none for seconds. What comes next pushes them through. */
const drift = (tabId, params) => Promise.race([mouse(tabId, params), sleep(250)]);

/** Presses the mouse button without the window taking the focus, or keeping it (see cover and keepFocus). */
async function press(tabId, params) {
  const { windowId } = await api.tabs.get(tabId);
  const covered = await cover(windowId);
  await keepFocus(windowId, !covered && (await api.tabs.get(tabId)).active);
  return mouse(tabId, { type: "mousePressed", ...params });
}

const COMMANDS = { a: "selectAll", c: "copy", x: "cut", v: "paste", z: "undo", y: "redo" };

async function pressKey(tabId, combo, frameId = 0) {
  const k = parseKey(combo);
  if (!hasDebugger) return void (await inFrame(tabId, frameId, pageKey, k));
  const modifiers = (k.alt ? 1 : 0) | (k.ctrl ? 2 : 0) | (k.meta ? 4 : 0) | (k.shift ? 8 : 0);
  const text = k.ctrl || k.alt || k.meta ? "" : k.text || "";
  const command = (k.ctrl || k.meta) && !k.alt && k.key.length === 1 ? COMMANDS[k.key.toLowerCase()] : undefined;
  const base = { modifiers, key: k.key, code: k.code, windowsVirtualKeyCode: k.keyCode, nativeVirtualKeyCode: k.keyCode };
  await input(tabId, "Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", ...base, ...(text ? { text, unmodifiedText: text } : {}), ...(command ? { commands: [command] } : {}) });
  await input(tabId, "Input.dispatchKeyEvent", { type: "keyUp", ...base });
}

/** p: { x, y, frameId }. With the debugger x and y are in the tab's viewport; without it, in frameId's. */
async function clickAt(tabId, p, button = "left", clickCount = 1) {
  if (!hasDebugger) return void (await inFrame(tabId, p.frameId, pageClick, p.x, p.y, button, clickCount));
  await drift(tabId, { type: "mouseMoved", x: p.x, y: p.y });
  for (let i = 1; i <= clickCount; i++) {
    await press(tabId, { x: p.x, y: p.y, button, clickCount: i });
    await mouse(tabId, { type: "mouseReleased", x: p.x, y: p.y, button, clickCount: i });
  }
}

async function hoverAt(tabId, p) {
  if (!hasDebugger) return void (await inFrame(tabId, p.frameId, pageHover, p.x, p.y));
  await drift(tabId, { type: "mouseMoved", x: p.x, y: p.y });
}

async function dragFromTo(tabId, from, to) {
  if (!hasDebugger) {
    if (from.frameId !== to.frameId) throw new Error("In Firefox a drag has to start and end in the same frame.");
    return void (await inFrame(tabId, from.frameId, pageDrag, from.x, from.y, to.x, to.y, 12));
  }
  await drift(tabId, { type: "mouseMoved", x: from.x, y: from.y });
  await press(tabId, { x: from.x, y: from.y, button: "left", buttons: 1, clickCount: 1 });
  for (let i = 1; i <= 12; i++) {
    await sleep(16);
    await drift(tabId, { type: "mouseMoved", x: from.x + ((to.x - from.x) * i) / 12, y: from.y + ((to.y - from.y) * i) / 12, button: "left", buttons: 1 });
  }
  await mouse(tabId, { type: "mouseReleased", x: to.x, y: to.y, button: "left", buttons: 0, clickCount: 1 });
}

// ---------- frames and refs ----------

/** "f12r3" -> { frameId: 12, ref: "r3" }; "r3" -> { frameId: 0, ref: "r3" }. Refuses a frame on a blocked address. */
async function frameRef(tabId, full) {
  const m = /^(?:f(\d+))?(r\d+)$/.exec(String(full ?? ""));
  if (!m) throw new Error("ref must look like r12 or f3r12 (from read_page or find).");
  const frameId = m[1] ? Number(m[1]) : 0;
  if (frameId) {
    const frame = await api.webNavigation.getFrame({ tabId, frameId }).catch(() => null);
    if (!frame) throw new Error(`Frame f${frameId} is gone. Call read_page again.`);
    if (isBlocked(frame.url, (await getSettings()).blocked)) throw new Error(BLOCKED);
  }
  return { frameId, ref: m[2] };
}

/** The centre of a ref, as a point clickAt, hoverAt and dragFromTo take. */
async function refPoint(tabId, full, scroll = "center") {
  const { frameId, ref } = await frameRef(tabId, full);
  const r = await inFrame(tabId, frameId, pagePrepareRef, ref, scroll, false, full);
  if (r?.error) throw new Error(r.error);
  if (!frameId || !hasDebugger) return { x: r.x, y: r.y, frameId };
  const off = await frameOffset(tabId, frameId);
  return { x: r.x + off.x, y: r.y + off.y, frameId: 0 };
}

/** A point from a ref, or from x and y in the tab's viewport. */
async function pointOf(tabId, ref, x, y, what = "", scroll = "center") {
  if (ref) {
    const p = await refPoint(tabId, ref, scroll);
    await sleep(100);
    return p;
  }
  if (typeof x === "number" && typeof y === "number") return { x, y, frameId: 0 };
  throw new Error(what ? `Give ${what}Ref, or ${what}X and ${what}Y.` : "Give ref, or x and y.");
}

/** Where a frame's viewport sits in the tab's viewport: each parent finds the <iframe> whose window posted a random token. */
async function frameOffset(tabId, frameId) {
  const fail = () => new Error(`Can't tell where frame f${frameId} sits on the page. Take a screenshot and use x and y instead of the ref.`);
  const frames = await api.webNavigation.getAllFrames({ tabId }).catch(() => null);
  if (!frames) throw fail();
  let x = 0;
  let y = 0;
  for (let id = frameId, hops = 0; id !== 0; hops++) {
    const frame = frames.find((f) => f.frameId === id);
    if (!frame || frame.parentFrameId < 0 || hops > 10) throw fail();
    const rect = await probeFrame(tabId, frame.parentFrameId, id);
    if (!rect) throw fail();
    x += rect.x;
    y += rect.y;
    id = frame.parentFrameId;
  }
  return { x, y };
}

async function probeFrame(tabId, parentId, childId) {
  const token = crypto.randomUUID();
  let over = false;
  const found = inFrame(tabId, parentId, pageFrameRect, token)
    .catch(() => null)
    .finally(() => (over = true));
  await sleep(30);
  // The parent gives up after 1 s; the child posts until then in case its first message came too early.
  while (!over) {
    await inFrame(tabId, childId, pageProbe, token).catch(() => {});
    await Promise.race([found, sleep(100)]);
  }
  return found;
}

/** Rejects with message after ms, unless the promise settles first. */
function within(promise, ms, message) {
  let timer;
  return Promise.race([promise, new Promise((_, reject) => (timer = setTimeout(() => reject(new Error(message)), ms)))]).finally(() => clearTimeout(timer));
}
const NOT_DRAWN = "The browser isn't drawing this tab, because its window is minimized or on another workspace. Open the page again with tab_open: it uses a window that is drawn, without disturbing the user. read_page and get_text still work here.";
const BUSY = "The page didn't answer in time; it may still be loading or busy. Try again, or take a screenshot.";

// injectImmediately: without it the browser waits for each frame to finish loading, and an ad frame that never does would hold the call forever.
async function inFrame(tabId, frameId, func, ...args) {
  const [res] = await within(api.scripting.executeScript({ target: { tabId, frameIds: [frameId] }, func, args, injectImmediately: true }), 15_000, BUSY);
  if (res?.error) throw new Error(String(res.error?.message ?? res.error));
  return res?.result;
}

/** Runs a page function in every frame; leaves out small frames and blocked ones. Top frame first. Frames that don't answer within 4 s are left out. */
async function inAllFrames(tabId, func, ...args) {
  let results = await within(api.scripting.executeScript({ target: { tabId, allFrames: true }, func, args, injectImmediately: true }), 4_000, BUSY).catch(() => null);
  // A stuck frame holds up the whole call, so read the top frame alone.
  if (!results) results = await within(api.scripting.executeScript({ target: { tabId, frameIds: [0] }, func, args, injectImmediately: true }), 10_000, BUSY);
  const { blocked } = await getSettings();
  return results
    .filter((r) => r?.result && (r.frameId === 0 || (!r.result.small && !isBlocked(r.result.href, blocked))))
    .sort((a, b) => a.frameId - b.frameId);
}

/** Top frame's text first, then each other frame under its own line, with its refs written f<id>r<n>. */
function composeFrames(results, maxChars) {
  const parts = [];
  for (const { frameId, result } of results) {
    if (frameId === 0) parts.push(result.text);
    else if (result.text) parts.push(`--- frame f${frameId}: ${result.href} ---\n${result.text.replace(/^\[r(\d+)\]/gm, `[f${frameId}r$1]`)}`);
  }
  let out = parts.join("\n\n");
  if (out.length > maxChars) out = out.slice(0, maxChars) + `\n… truncated at ${maxChars} chars`;
  return out;
}

// ---------- uploads ----------

const pickers = new Map(); // tabId -> the file picker that opened while an agent clicked, or null

/** Runs act without a file picker opening on the user's screen. Returns the picker the page asked for, or null. */
async function withoutPicker(tabId, act) {
  if (!hasDebugger) return void (await act());
  pickers.set(tabId, null);
  const intercept = (enabled) => cdp(tabId, "Page.setInterceptFileChooserDialog", { enabled });
  try {
    await intercept(true);
    await act();
    return pickers.get(tabId);
  } finally {
    pickers.delete(tabId);
    await Promise.race([intercept(false).catch(() => {}), sleep(500)]); // the tab may be gone
  }
}

const pieces = new Map(); // "<file id> <offset>" -> who waits for that piece
/** One piece of a file the native host opened for this call, as base64; empty past the end. */
function piece(id, offset) {
  return within(
    new Promise((resolve, reject) => {
      const key = `${id} ${offset}`;
      pieces.set(key, (msg) => (pieces.delete(key), msg.error ? reject(new Error(msg.error)) : resolve(msg.data)));
      port.postMessage({ type: "file", id, offset });
    }),
    30_000,
    "Harbor's native host didn't send the file.",
  );
}

/** Finds where the files go: a file field, the field behind a button, or an area that takes drops. */
async function uploadTarget(tabId, frameId, ref, shown, key) {
  const found = await inFrame(tabId, frameId, pageUploadTarget, ref, shown, key, false);
  if (found.error) throw new Error(found.error);
  if (found.field) return { frameId, ...found };
  const picker = await withoutPicker(tabId, async () => {
    if (frameId && hasDebugger) return; // a frame of another site opens a picker this debugger can't catch
    await clickAt(tabId, await refPoint(tabId, shown));
    await sleep(600);
  });
  if (picker?.backendNodeId) {
    // Often a field the page never puts in the document, so it is lent a place there until it has the files.
    const { object } = await cdp(tabId, "DOM.resolveNode", { backendNodeId: picker.backendNodeId });
    await cdp(tabId, "Runtime.callFunctionOn", {
      objectId: object.objectId,
      functionDeclaration: `function (key) {
        if (!this.isConnected) (this.style.display = "none"), this.setAttribute("data-harbor-lent", ""), document.documentElement.append(this);
        this.setAttribute("data-harbor-upload", key);
      }`,
      arguments: [{ value: key }],
    });
    for (const { frameId: id, result } of await inAllFrames(tabId, pageUploadMarked, key)) if (result.field) return { frameId: id, ...result };
  }
  // No picker opened: a drop on the element if it takes one, or else the only file field in the same frame.
  return { frameId, ...(await inFrame(tabId, frameId, pageUploadTarget, ref, shown, key, true)) };
}

async function uploadFiles(tabId, shown, files) {
  const { frameId, ref } = await frameRef(tabId, shown);
  const key = crypto.randomUUID();
  const target = await uploadTarget(tabId, frameId, ref, shown, key);
  try {
    if (target.field && !target.multiple && files.length > 1) throw new Error("This field takes one file at a time. Call upload_file once per file.");
    for (const [i, file] of files.entries()) {
      let next = file.size ? piece(file.id, 0) : null;
      for (let offset = 0; next; ) {
        const data = await next;
        if (!data) break;
        offset += (data.length / 4) * 3 - (data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0);
        next = offset < file.size ? piece(file.id, offset) : null; // on its way while the page takes this one
        next?.catch(() => {});
        await inFrame(tabId, target.frameId, pageUploadPiece, key, i, data);
      }
    }
    const done = await inFrame(tabId, target.frameId, pageUploadFinish, key, files.map(({ name, type, size }) => ({ name, type, size })));
    if (done?.error) throw new Error(done.error);
    return { ...done, dropped: !target.field };
  } catch (e) {
    inFrame(tabId, target.frameId, pageUploadFinish, key, null).catch(() => {}); // lets go of what it already has
    throw e;
  }
}

const sizeText = (b) => (b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} kB`);

// ---------- evaluate ----------

const SCRIPTS_OFF = 'Scripts are off in this browser. Ask the user to turn on "Let agents run scripts" in Harbor\'s sidebar, or use the other tools.';

/** A CDP RemoteObject (returnByValue) as text: strings as they are, everything else as JSON. */
function describeRemote(o) {
  if (!o || o.type === "undefined") return "undefined";
  if (o.unserializableValue !== undefined) return String(o.unserializableValue);
  if ("value" in o) return typeof o.value === "string" ? o.value : JSON.stringify(o.value);
  return o.description ?? o.type;
}

/** Chrome: the console's own evaluation, so the page's Content-Security-Policy doesn't apply and top-level await works. */
async function evaluateCdp(tabId, expression, limit) {
  const call = input(tabId, "Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, replMode: true, userGesture: true, timeout: limit });
  let r;
  try {
    r = await within(call, limit, `The script ran longer than ${limit} ms and was stopped.`);
  } catch (e) {
    if (/ran longer/.test(e.message)) cdp(tabId, "Runtime.terminateExecution").catch(() => {});
    throw e;
  }
  if (r.exceptionDetails) {
    const d = r.exceptionDetails;
    throw new Error(`The script threw: ${d.exception?.description || d.exception?.value || d.text}`);
  }
  return describeRemote(r.result);
}

/** Firefox: the page's main world. The page's Content-Security-Policy may forbid it; code with await needs an explicit return. */
async function evaluateMain(tabId, expression, limit) {
  const [res] = await within(
    api.scripting.executeScript({ target: { tabId, frameIds: [0] }, world: "MAIN", injectImmediately: true, func: pageEvaluate, args: [expression] }),
    limit,
    `The script ran longer than ${limit} ms and was stopped waiting for.`,
  );
  const r = res?.result;
  if (!r) throw new Error(String(res?.error?.message ?? res?.error ?? "The script gave no answer."));
  if (r.error) throw new Error(`The script threw: ${r.error}`);
  return r.text;
}

// ---------- page scripts (run inside a frame; must be self-contained) ----------

async function pageEvaluate(code) {
  const show = (v) => (v === undefined ? "undefined" : typeof v === "string" ? v : JSON.stringify(v) ?? String(v));
  try {
    let v;
    try {
      v = (0, eval)(code);
    } catch (e) {
      if (!(e instanceof SyntaxError) || !/await/.test(String(e.message) + code)) throw e;
      v = (0, eval)(`(async () => {\n${code}\n})()`);
    }
    return { text: show(await v) };
  } catch (e) {
    return { error: e?.stack || String(e) };
  }
}

function pageOutline(mode, maxChars, query) {
  let counter = window.__harborRefs || 0;
  const INTERACTIVE =
    'a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=link],[role=checkbox],[role=radio],[role=tab],[role=menuitem],[role=switch],[role=combobox],[role=textbox],[role=option],[contenteditable=""],[contenteditable=true]';
  const TEXT = "h1,h2,h3,h4,h5,h6,p,li,td,th,blockquote,pre,figcaption,dt,dd";
  const clean = (s, n = 100) => (s || "").replace(/\s+/g, " ").trim().slice(0, n);
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    const s = getComputedStyle(el);
    return s.visibility !== "hidden" && s.display !== "none" && s.opacity !== "0";
  };
  const ref = (el) => {
    let r = el.getAttribute("data-harbor-ref");
    if (!r) el.setAttribute("data-harbor-ref", (r = "r" + ++counter));
    return r;
  };
  const role = (el) =>
    el.getAttribute("role") ||
    { A: "link", BUTTON: "button", SELECT: "select", TEXTAREA: "textarea", SUMMARY: "summary" }[el.tagName] ||
    (el.tagName === "INPUT" ? `input:${el.type}` : el.isContentEditable ? "editable" : el.tagName.toLowerCase());
  const secret = (el) => el.type === "password" || /password|one-time-code|cc-/.test(el.autocomplete || "");
  const label = (el) =>
    clean(
      el.getAttribute("aria-label") ||
        el.labels?.[0]?.innerText ||
        el.getAttribute("placeholder") ||
        el.getAttribute("title") ||
        el.getAttribute("alt") ||
        el.innerText ||
        (secret(el) ? "" : el.value),
    );
  const describe = (el) => {
    let line = `[${ref(el)}] ${role(el)} "${label(el)}"`;
    if (el.tagName === "A") line += ` -> ${clean(el.getAttribute("href"), 80)}`;
    if (el.tagName === "SELECT") line += ` selected="${clean(el.selectedOptions?.[0]?.label, 60)}"`;
    else if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") {
      if (secret(el)) line += el.value ? " value=[hidden]" : "";
      else if (el.type === "checkbox" || el.type === "radio") line += el.checked ? " checked" : " unchecked";
      else if (el.value) line += ` value="${clean(el.value, 60)}"`;
    }
    if (el.disabled || el.getAttribute("aria-disabled") === "true") line += " disabled";
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) line += " (off-screen)";
    return line;
  };

  const lines = [];
  if (query !== undefined) {
    const q = query.toLowerCase();
    const seen = new Set();
    for (const el of document.querySelectorAll(INTERACTIVE)) {
      if (lines.length >= 25) break;
      if (visible(el) && label(el).toLowerCase().includes(q)) lines.push(describe(el)), seen.add(el);
    }
    for (const el of document.querySelectorAll(TEXT + ",span,div,label")) {
      if (lines.length >= 25) break;
      const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(" ");
      if (!own.toLowerCase().includes(q) || !visible(el)) continue;
      const target = el.closest(INTERACTIVE) || el;
      if (seen.has(target)) continue;
      seen.add(target);
      lines.push(target === el ? `[${ref(el)}] text "${clean(el.innerText, 160)}"` : describe(target));
    }
  } else {
    const selector = mode === "all" ? `${INTERACTIVE},${TEXT}` : INTERACTIVE;
    for (const el of document.querySelectorAll(selector)) {
      if (!visible(el)) continue;
      if (el.matches(INTERACTIVE)) {
        const outer = el.parentElement?.closest(INTERACTIVE);
        if (outer && outer.tagName !== "LABEL") continue;
        lines.push(describe(el));
      } else {
        if (el.closest(INTERACTIVE) || el.querySelector(TEXT)) continue;
        const text = clean(el.innerText, 300);
        if (!text) continue;
        lines.push(/^H\d$/.test(el.tagName) ? `${"#".repeat(+el.tagName[1])} ${text}` : text);
      }
    }
  }
  window.__harborRefs = counter;
  const top = window === window.top;
  let text = lines.join("\n");
  if (top) {
    const head = `${document.title}\n${location.href}\nviewport ${innerWidth}x${innerHeight}, scrolled ${Math.round(scrollY)}/${Math.max(0, document.documentElement.scrollHeight - innerHeight)}`;
    text = `${head}\n\n${text}`;
  }
  if (text.length > maxChars) text = text.slice(0, maxChars) + `\n… truncated at ${maxChars} chars`;
  return { href: location.href, small: innerWidth < 40 || innerHeight < 40, text, count: lines.length };
}

function pageText(maxChars) {
  const body = (document.body?.innerText ?? "").trim();
  let text = window === window.top ? `${document.title}\n${location.href}\n\n${body}` : body;
  if (text.length > maxChars) text = text.slice(0, maxChars) + `\n… truncated at ${maxChars} chars`;
  return { href: location.href, small: innerWidth < 40 || innerHeight < 40, text };
}

function pageHasText(text, gone) {
  const body = document.body?.innerText ?? "";
  return (text === null || body.includes(text)) && (gone === null || !body.includes(gone));
}

function pagePrepareRef(ref, action, clear, shown) {
  const el = document.querySelector(`[data-harbor-ref="${ref}"]`);
  if (!el) return { error: `No element ${shown} on this page. Call read_page or find again.` };
  const where = action === "near" ? "nearest" : "center";
  el.scrollIntoView({ block: where, inline: where, behavior: "instant" });
  if (action === "focus") {
    el.focus();
    if (clear) {
      if (typeof el.select === "function") el.select();
      else if (el.isContentEditable) {
        const range = document.createRange();
        range.selectNodeContents(el);
        getSelection().removeAllRanges();
        getSelection().addRange(range);
      }
    }
    const inside = document.activeElement === el || el.contains(document.activeElement);
    return { ok: true, focused: inside && (window === window.top || document.hasFocus()) };
  }
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

function pageSelect(ref, shown, value, label) {
  const el = document.querySelector(`[data-harbor-ref="${ref}"]`);
  if (!el) return { error: `No element ${shown} on this page. Call read_page or find again.` };
  if (el.tagName !== "SELECT") return { error: `${shown} is not a <select>. Click it and then click the option instead.` };
  const norm = (s) => (s || "").replace(/\s+/g, " ").trim();
  const options = [...el.options];
  const opt =
    value !== null
      ? options.find((o) => o.value === value)
      : options.find((o) => norm(o.label) === norm(label)) ?? options.find((o) => norm(o.label).toLowerCase() === norm(label).toLowerCase());
  if (!opt) {
    const names = options.slice(0, 20).map((o) => `"${norm(o.label)}"`);
    if (options.length > 20) names.push("…");
    return { error: `${shown} has no option with ${value !== null ? `value "${value}"` : `label "${label}"`}. Its options: ${names.join(", ") || "none"}.` };
  }
  if (opt.disabled) return { error: `The option "${norm(opt.label)}" is disabled.` };
  el.scrollIntoView({ block: "center", behavior: "instant" });
  el.focus();
  if (el.multiple) opt.selected = true;
  else el.selectedIndex = opt.index;
  el.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
  return { label: norm(opt.label), value: opt.value };
}

function pageScroll(direction, amount, ref, shown) {
  if (ref) {
    const el = document.querySelector(`[data-harbor-ref="${ref}"]`);
    if (!el) return `No element ${shown}.`;
    el.scrollIntoView({ block: "center", behavior: "instant" });
  } else if (direction === "top") scrollTo(0, 0);
  else if (direction === "bottom") scrollTo(0, document.documentElement.scrollHeight);
  else scrollBy(0, (direction === "up" ? -1 : 1) * (amount || innerHeight * 0.8));
  return `scrolled to ${Math.round(scrollY)} of ${Math.max(0, document.documentElement.scrollHeight - innerHeight)}`;
}

/** Marks the field or drop area for an upload. settle: nothing better was found, so take what there is. */
function pageUploadTarget(ref, shown, key, settle) {
  const el = document.querySelector(`[data-harbor-ref="${ref}"]`);
  if (!el) return { error: `No element ${shown} on this page. Call read_page or find again.` };
  const isField = (e) => e?.tagName === "INPUT" && e.type === "file";
  let field = isField(el) ? el : isField(el.control) ? el.control : el.querySelector("input[type=file]");
  if (!field && settle) {
    const over = new DragEvent("dragover", { bubbles: true, cancelable: true, composed: true, dataTransfer: new DataTransfer() });
    const all = document.querySelectorAll("input[type=file]");
    if (el.dispatchEvent(over) && all.length === 1) field = all[0]; // it doesn't take drops
  }
  if (field?.disabled) return { error: `The file field at ${shown} is disabled.` };
  if (field || settle) (field ?? el).setAttribute("data-harbor-upload", key);
  return { field: !!field, multiple: !!field?.multiple || !!field?.webkitdirectory };
}

function pageUploadMarked(key) {
  const el = document.querySelector(`[data-harbor-upload="${key}"]`);
  return { field: !!el, multiple: !!el?.multiple };
}

/** Keeps a piece as a Blob, so the browser holds it outside the page's memory. */
function pageUploadPiece(key, i, data) {
  const all = (window.__harborUploads ??= {});
  ((all[key] ??= [])[i] ??= []).push(new Blob([Uint8Array.fromBase64 ? Uint8Array.fromBase64(data) : Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]));
}

function pageUploadFinish(key, files) {
  const parts = window.__harborUploads?.[key] ?? [];
  if (window.__harborUploads) delete window.__harborUploads[key];
  const el = document.querySelector(`[data-harbor-upload="${key}"]`);
  if (!el) return { error: "The page changed during the upload. Call read_page and try again." };
  el.removeAttribute("data-harbor-upload");
  const lent = el.hasAttribute("data-harbor-lent");
  try {
    if (!files) return {};
    const dt = new DataTransfer();
    for (const [i, f] of files.entries()) {
      const file = new File(parts[i] ?? [], f.name, { type: f.type, lastModified: Date.now() });
      if (file.size !== f.size) return { error: `${f.name} didn't arrive whole. Try again.` };
      dt.items.add(file);
    }
    if (el.tagName === "INPUT" && el.type === "file") {
      el.files = dt.files;
      el.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      return { accept: el.accept };
    }
    el.scrollIntoView({ block: "center", behavior: "instant" });
    const r = el.getBoundingClientRect();
    const at = { bubbles: true, cancelable: true, composed: true, dataTransfer: dt, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    const goal = document.elementFromPoint(at.clientX, at.clientY) ?? el;
    goal.dispatchEvent(new DragEvent("dragenter", at));
    const over = !goal.dispatchEvent(new DragEvent("dragover", at));
    const took = !goal.dispatchEvent(new DragEvent("drop", at));
    return over || took ? {} : { error: "No file picker opened there, and the page didn't take the dropped files. Find the file field or the upload button and use its ref." };
  } finally {
    if (lent) el.remove(), el.removeAttribute("data-harbor-lent"), (el.style.display = "");
  }
}

// The frame probe: the parent waits for a token from one of its frames and reports that <iframe>'s content box.
function pageFrameRect(token) {
  return new Promise((resolve) => {
    const done = (v) => {
      removeEventListener("message", onMessage);
      clearTimeout(timer);
      resolve(v);
    };
    const onMessage = (event) => {
      if (event.data?.harborProbe !== token) return;
      const el = [...document.querySelectorAll("iframe,frame")].find((f) => f.contentWindow === event.source);
      if (!el) return done(null);
      el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      done({ x: r.left + el.clientLeft + (parseFloat(s.paddingLeft) || 0), y: r.top + el.clientTop + (parseFloat(s.paddingTop) || 0) });
    };
    addEventListener("message", onMessage);
    const timer = setTimeout(() => done(null), 1000);
  });
}

function pageProbe(token) {
  window.parent.postMessage({ harborProbe: token }, "*");
}

// Firefox has no debugger API: these send the events from inside the page instead.
// Sites see them as script events (isTrusted is false), which a few sites ignore.

function pageClick(x, y, button, clickCount) {
  const el = document.elementFromPoint(x, y);
  if (!el) return;
  const b = { left: 0, middle: 1, right: 2 }[button] ?? 0;
  const at = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: b, buttons: 1 << b, view: window };
  for (let i = 1; i <= clickCount; i++) {
    el.dispatchEvent(new PointerEvent("pointerdown", { ...at, pointerType: "mouse", isPrimary: true }));
    el.dispatchEvent(new MouseEvent("mousedown", { ...at, detail: i }));
    if (typeof el.focus === "function") el.focus();
    el.dispatchEvent(new PointerEvent("pointerup", { ...at, pointerType: "mouse", isPrimary: true, buttons: 0 }));
    el.dispatchEvent(new MouseEvent("mouseup", { ...at, detail: i, buttons: 0 }));
    if (b === 2) el.dispatchEvent(new MouseEvent("contextmenu", { ...at, detail: i }));
    else if (b === 0) el.click();
  }
  if (b === 0 && clickCount === 2) el.dispatchEvent(new MouseEvent("dblclick", { ...at, detail: 2 }));
}

function pageHover(x, y) {
  const el = document.elementFromPoint(x, y);
  if (!el) return;
  const at = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, view: window };
  const pointer = { ...at, pointerType: "mouse", isPrimary: true };
  el.dispatchEvent(new PointerEvent("pointerover", pointer));
  el.dispatchEvent(new PointerEvent("pointerenter", { ...pointer, bubbles: false }));
  el.dispatchEvent(new MouseEvent("mouseover", at));
  el.dispatchEvent(new MouseEvent("mouseenter", { ...at, bubbles: false }));
  el.dispatchEvent(new PointerEvent("pointermove", pointer));
  el.dispatchEvent(new MouseEvent("mousemove", at));
}

function pageDrag(fromX, fromY, toX, toY, steps) {
  const start = document.elementFromPoint(fromX, fromY);
  if (!start) return;
  const at = (x, y, buttons) => ({ bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: 0, buttons, view: window, pointerType: "mouse", isPrimary: true });
  start.dispatchEvent(new PointerEvent("pointerdown", at(fromX, fromY, 1)));
  start.dispatchEvent(new MouseEvent("mousedown", at(fromX, fromY, 1)));
  for (let i = 1; i <= steps; i++) {
    const x = fromX + ((toX - fromX) * i) / steps;
    const y = fromY + ((toY - fromY) * i) / steps;
    const el = document.elementFromPoint(x, y) || start;
    el.dispatchEvent(new PointerEvent("pointermove", at(x, y, 1)));
    el.dispatchEvent(new MouseEvent("mousemove", at(x, y, 1)));
  }
  const end = document.elementFromPoint(toX, toY) || start;
  end.dispatchEvent(new PointerEvent("pointerup", at(toX, toY, 0)));
  end.dispatchEvent(new MouseEvent("mouseup", at(toX, toY, 0)));
}

function pageWheel(x, y, deltaY) {
  const el = document.elementFromPoint(x, y) || document.documentElement;
  const go = el.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, deltaY, deltaMode: 0, view: window }));
  if (!go) return;
  let box = el;
  while (box && box !== document.documentElement) {
    const s = getComputedStyle(box);
    if (/(auto|scroll|overlay)/.test(s.overflowY) && box.scrollHeight > box.clientHeight) break;
    box = box.parentElement;
  }
  (box && box !== document.documentElement ? box : document.scrollingElement || document.documentElement).scrollBy(0, deltaY);
}

function pageInsertText(text) {
  const el = document.activeElement;
  if (document.execCommand("insertText", false, text)) return;
  if (el && "value" in el) {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el, el.value.slice(0, start) + text + el.value.slice(end));
    el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }
}

/** k comes from parseKey: { key, code, keyCode, text, alt, ctrl, meta, shift }. */
function pageKey(k) {
  const el = document.activeElement || document.body;
  const chord = k.ctrl || k.alt || k.meta;
  const init = { key: k.key, code: k.code, ctrlKey: k.ctrl, shiftKey: k.shift, altKey: k.alt, metaKey: k.meta, bubbles: true, cancelable: true, composed: true };
  const printable = k.key.length === 1;
  const go = el.dispatchEvent(new KeyboardEvent("keydown", init));
  if (go && printable && !chord) el.dispatchEvent(new KeyboardEvent("keypress", init));
  if (go) {
    const field = !!el.matches?.('input,textarea,[contenteditable=""],[contenteditable=true]');
    const name = k.key;
    if (chord) {
      const command = (k.ctrl || k.meta) && !k.alt && { a: "selectAll", z: "undo", y: "redo" }[name.toLowerCase()];
      if (command) document.execCommand(command);
    } else if (name === "Enter" && el.tagName === "INPUT" && el.form) el.form.requestSubmit();
    else if (name === "Enter" && field) document.execCommand("insertParagraph");
    else if ((name === "Enter" || name === " ") && el.matches?.("button,a[href],summary,[role=button],[role=link],input[type=checkbox],input[type=radio]")) el.click();
    else if (name === "Backspace" && field) document.execCommand("delete");
    else if (name === "Delete" && field) document.execCommand("forwardDelete");
    else if (name === "Tab") {
      const all = [...document.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,[tabindex]:not([tabindex="-1"]),[contenteditable=""],[contenteditable=true]')].filter(
        (e) => !e.disabled && e.getClientRects().length,
      );
      all[(all.indexOf(el) + (k.shift ? all.length - 1 : 1)) % all.length]?.focus();
    } else if (printable && field) {
      const text = k.text || name;
      if (!document.execCommand("insertText", false, text) && "value" in el) {
        const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const start = el.selectionStart ?? el.value.length;
        const end = el.selectionEnd ?? el.value.length;
        Object.getOwnPropertyDescriptor(proto, "value").set.call(el, el.value.slice(0, start) + text + el.value.slice(end));
        el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
      }
    } else if (!field) {
      const page = innerHeight * 0.8;
      const by = { ArrowDown: 40, ArrowUp: -40, PageDown: page, PageUp: -page, " ": k.shift ? -page : page }[name];
      if (by) scrollBy(0, by);
      if (name === "Home") scrollTo(0, 0);
      if (name === "End") scrollTo(0, document.documentElement.scrollHeight);
    }
  }
  el.dispatchEvent(new KeyboardEvent("keyup", init));
}

// ---------- tools ----------

const text = (t) => ({ content: [{ type: "text", text: String(t) }] });

async function checkControl() {
  const { controlEnabled } = await getSettings();
  if (!controlEnabled) throw new Error("Browser control is off. Ask the user to turn on \"Let agents use this browser\" in Harbor's sidebar.");
  if (!(await hasSiteAccess())) throw new Error("Harbor doesn't have site access. Ask the user to turn \"Let agents use this browser\" off and on again in Harbor's sidebar to grant it.");
}

/**
 * One tool call: validation, the gate before, the tool, the gate after.
 * runTabId: the tab of the `run` this call is a step of. Returns { ok, result?, error?, needs? }.
 */
async function callTool(name, a, runTabId, files) {
  const bad = validate(name, a);
  if (bad) return { ok: false, error: bad };
  const ctx = { name, runTabId, tabId: null, files };
  try {
    await checkControl();
    let result;
    try {
      result = await runTool(name, a, ctx);
    } catch (e) {
      if (!(e instanceof DialogOpened)) throw e;
      result = text(e.message);
    }
    if (ctx.tabId !== null && name !== "tab_close") await gateAfter(ctx.tabId);
    return { ok: true, result };
  } catch (e) {
    if (e instanceof Needs) return { ok: false, needs: e.needs, error: e.message };
    return { ok: false, error: e?.message || String(e) };
  }
}

async function runTool(name, a, ctx) {
  switch (name) {
    case "tabs_list": {
      const L = await lists();
      const tabs = (await groupTabs()).filter((t) => !isBlocked(t.url, L.blocked));
      if (!tabs.length) return text("No tabs in the Agent group yet. Use tab_open, or ask the user to hand you the page they mean from Harbor's sidebar.");
      const { currentTabId } = await api.storage.session.get("currentTabId");
      return text(
        tabs
          .map((t) => {
            const decision = access(t.url, L);
            if (decision === "ask" || decision === "denied") return `${t.id}  (not allowed yet) ${siteOf(t.url)}`;
            return `${t.id}${t.id === currentTabId ? " (current)" : ""}  ${t.title}\n    ${t.url}`;
          })
          .join("\n"),
      );
    }
    case "tab_open": {
      const url = checkUrl(a.url);
      await gate(url, false);
      const tab = await serial(() => openAgentTab(url)); // agents that start together share one window
      ctx.tabId = tab.id;
      await addToGroup(tab);
      await setCurrent(tab.id);
      await waitForLoad(tab.id);
      const t = await api.tabs.get(tab.id);
      return text(`Opened tab ${t.id}: ${t.title}\n${t.url}`);
    }
    case "tab_close": {
      const tab = await useTab(ctx, a.tabId);
      await api.tabs.remove(tab.id);
      return text(`Closed tab ${tab.id}.`);
    }
    case "navigate": {
      const tab = await useTab(ctx, a.tabId);
      if (a.url === "back") await api.tabs.goBack(tab.id);
      else if (a.url === "forward") await api.tabs.goForward(tab.id);
      else {
        const url = checkUrl(a.url);
        await gate(url, false);
        await api.tabs.update(tab.id, { url });
      }
      await sleep(300);
      await waitForLoad(tab.id);
      const t = await api.tabs.get(tab.id);
      return text(`${t.title}\n${t.url}`);
    }
    case "read_page": {
      const tab = await useTab(ctx, a.tabId);
      const maxChars = Math.min(a.maxChars || 20_000, MAX_TEXT);
      return text(composeFrames(await inAllFrames(tab.id, pageOutline, a.filter === "all" ? "all" : "interactive", maxChars), maxChars));
    }
    case "find": {
      const tab = await useTab(ctx, a.tabId);
      const results = await inAllFrames(tab.id, pageOutline, "find", 20_000, String(a.query));
      const out = composeFrames(results, 20_000);
      return text(results.some((r) => r.result.count) ? out : `${out}\nNo visible element matches "${a.query}".`);
    }
    case "get_text": {
      const tab = await useTab(ctx, a.tabId);
      const maxChars = Math.min(a.maxChars || 30_000, MAX_TEXT);
      return text(composeFrames(await inAllFrames(tab.id, pageText, maxChars), maxChars));
    }
    case "click": {
      const tab = await useTab(ctx, a.tabId);
      const p = await pointOf(tab.id, a.ref, a.x, a.y);
      const picker = await withoutPicker(tab.id, async () => {
        await clickAt(tab.id, p, a.button || "left", Math.min(a.clickCount || 1, 3));
        await settle(tab.id);
      });
      const t = await api.tabs.get(tab.id);
      const hint = picker ? ` It asks for ${picker.mode === "selectMultiple" ? "files" : "a file"}: call upload_file with ${a.ref ? `ref ${a.ref}` : "the ref of this element"} and the paths.` : "";
      return text(`Clicked ${a.ref ?? `(${Math.round(p.x)}, ${Math.round(p.y)})`}.${hint} Page: ${t.title}\n${t.url}`);
    }
    case "hover": {
      const tab = await useTab(ctx, a.tabId);
      const p = await pointOf(tab.id, a.ref, a.x, a.y);
      await hoverAt(tab.id, p);
      await sleep(100);
      return text(`Moved the mouse to ${a.ref ?? `(${Math.round(p.x)}, ${Math.round(p.y)})`}.`);
    }
    case "drag": {
      const tab = await useTab(ctx, a.tabId);
      // Scroll only as far as needed, and measure the start again in case bringing the end into view moved it.
      let from = await pointOf(tab.id, a.fromRef, a.fromX, a.fromY, "from", "near");
      const to = await pointOf(tab.id, a.toRef, a.toX, a.toY, "to", "near");
      if (a.fromRef) from = await pointOf(tab.id, a.fromRef, undefined, undefined, "from", "near");
      await dragFromTo(tab.id, from, to);
      await settle(tab.id);
      const at = (ref, p) => ref ?? `(${Math.round(p.x)}, ${Math.round(p.y)})`;
      return text(`Dragged from ${at(a.fromRef, from)} to ${at(a.toRef, to)}.`);
    }
    case "type": {
      const tab = await useTab(ctx, a.tabId);
      let frameId = 0;
      if (a.ref) {
        const r = await frameRef(tab.id, a.ref);
        frameId = r.frameId;
        const res = await inFrame(tab.id, frameId, pagePrepareRef, r.ref, "focus", !!a.clear, a.ref);
        if (res?.error) throw new Error(res.error);
        // A frame may not take focus from a script; a real click gives it.
        if (!res.focused && hasDebugger) {
          await clickAt(tab.id, await refPoint(tab.id, a.ref));
          if (a.clear) await pressKey(tab.id, "Ctrl+A");
        }
      }
      if (a.clear && !a.ref) await pressKey(tab.id, "Backspace");
      if (hasDebugger) await input(tab.id, "Input.insertText", { text: String(a.text) });
      else await inFrame(tab.id, frameId, pageInsertText, String(a.text));
      if (a.submit) {
        await pressKey(tab.id, "Enter", frameId);
        await settle(tab.id);
      }
      return text(`Typed ${String(a.text).length} characters${a.submit ? " and pressed Enter" : ""}.`);
    }
    case "press_key": {
      const tab = await useTab(ctx, a.tabId);
      await pressKey(tab.id, String(a.key));
      await settle(tab.id);
      return text(`Pressed ${a.key}.`);
    }
    case "select": {
      const tab = await useTab(ctx, a.tabId);
      if (a.value === undefined && a.label === undefined) throw new Error("Give value or label.");
      const { frameId, ref } = await frameRef(tab.id, a.ref);
      const r = await inFrame(tab.id, frameId, pageSelect, ref, a.ref, a.value === undefined ? null : String(a.value), a.label === undefined ? null : String(a.label));
      if (r?.error) throw new Error(r.error);
      await settle(tab.id);
      return text(`Selected "${r.label}" (value "${r.value}") in ${a.ref}.`);
    }
    case "upload_file": {
      const tab = await useTab(ctx, a.tabId);
      const files = ctx.files;
      if (!files?.length) throw new Error("Harbor's native host is older than the extension. Ask the user to update Harbor and restart the browser.");
      const done = await uploadFiles(tab.id, a.ref, files);
      await settle(tab.id);
      const what = files.length === 1 ? files[0].name : `${files.length} files (${files.map((f) => f.name).join(", ")})`;
      const note = done.accept && !done.dropped ? ` The field says it takes ${done.accept}.` : "";
      return text(`${done.dropped ? "Dropped" : "Put"} ${what}, ${sizeText(files.reduce((n, f) => n + f.size, 0))}, ${done.dropped ? "on" : "into"} ${a.ref}.${note} Check that the page took ${files.length === 1 ? "it" : "them"} before you go on.`);
    }
    case "scroll": {
      const tab = await useTab(ctx, a.tabId);
      if (a.ref) {
        const { frameId, ref } = await frameRef(tab.id, a.ref);
        return text(await inFrame(tab.id, frameId, pageScroll, a.direction || "down", a.amount || 0, ref, a.ref));
      }
      if (typeof a.x === "number" && typeof a.y === "number") {
        const deltaY = (a.direction === "up" ? -1 : 1) * (a.amount || 400);
        if (hasDebugger) await drift(tab.id, { type: "mouseWheel", x: a.x, y: a.y, deltaX: 0, deltaY });
        else await inFrame(tab.id, 0, pageWheel, a.x, a.y, deltaY);
        await sleep(150);
        return text(`Turned the wheel by ${deltaY} at (${Math.round(a.x)}, ${Math.round(a.y)}).`);
      }
      return text(await inFrame(tab.id, 0, pageScroll, a.direction || "down", a.amount || 0, null, null));
    }
    case "evaluate": {
      const tab = await useTab(ctx, a.tabId);
      if (!(await getSettings()).allowScripts) throw new Error(SCRIPTS_OFF);
      const limit = Math.min(Math.max(Number(a.timeoutMs) || EVALUATE_MS, 1), EVALUATE_MAX_MS);
      const maxChars = Math.min(a.maxChars || 20_000, MAX_TEXT);
      let out = hasDebugger ? await evaluateCdp(tab.id, String(a.expression), limit) : await evaluateMain(tab.id, String(a.expression), limit);
      if (out.length > maxChars) out = out.slice(0, maxChars) + `\n… truncated at ${maxChars} chars`;
      return text(out);
    }
    case "screenshot": {
      const tab = await useTab(ctx, a.tabId);
      if ((await api.windows.get(tab.windowId)).state === "minimized") throw new Error(NOT_DRAWN);
      // A tab behind another one in its window: Chrome draws it through the debugger without bringing it to the front.
      if (!tab.active && hasDebugger) {
        const d = dialogs.get(tab.id); // the page is stopped, so nothing draws it
        if (d) throw new Error(`A ${d.type} dialog is open: "${d.message}". Answer it with the dialog tool, then take the screenshot.`);
        await attach(tab.id);
        const covered = await cover(tab.windowId);
        // Behind a tab of the user's nothing draws it, and a page that takes itself for visible would wait for that.
        if (!covered) await keepAwake(tab.id, false);
        const shot = await Promise.race([cdp(tab.id, "Page.captureScreenshot", { format: "jpeg", quality: 60 }).catch(() => null), sleep(covered ? 6000 : 4000).then(() => null)]);
        if (!covered) await keepAwake(tab.id, true);
        if (shot?.data)
          return {
            content: [
              { type: "image", mimeType: "image/jpeg", data: shot.data },
              { type: "text", text: `${tab.title}\n${tab.url}` },
            ],
          };
        if (covered) {
          undrawnWindowId = tab.windowId;
          throw new Error(NOT_DRAWN);
        }
      }
      const dataUrl = await inFront(async () => {
        if (!(await api.tabs.get(tab.id)).active) {
          await api.tabs.update(tab.id, { active: true });
          await sleep(300);
        }
        return within(api.tabs.captureVisibleTab(tab.windowId, { format: "jpeg", quality: 60 }), 6000, NOT_DRAWN);
      }).catch((e) => {
        if (e.message === NOT_DRAWN) undrawnWindowId = tab.windowId;
        throw e;
      });
      if (undrawnWindowId === tab.windowId) undrawnWindowId = undefined; // the user brought it back
      // Chrome captures whichever tab is in front, so drop the image if the user switched meanwhile.
      if (!(await api.tabs.get(tab.id)).active) throw new Error("The user switched tabs during the screenshot. Try again.");
      return {
        content: [
          { type: "image", mimeType: "image/jpeg", data: dataUrl.split(",")[1] },
          { type: "text", text: `${tab.title}\n${tab.url}` },
        ],
      };
    }
    case "wait": {
      const ms = Math.min(Math.max(Number(a.ms) || 0, 0), 10_000);
      await sleep(ms);
      return text(`Waited ${ms} ms.`);
    }
    case "wait_for": {
      const tab = await useTab(ctx, a.tabId);
      if (a.text === undefined && a.gone === undefined && a.url === undefined) throw new Error("Give text, gone or url.");
      const limit = Math.min(Math.max(Number(a.timeoutMs) || 5000, 0), 15_000);
      const wanted = [
        a.text !== undefined && `"${a.text}" to show`,
        a.gone !== undefined && `"${a.gone}" to go away`,
        a.url !== undefined && `the address to contain "${a.url}"`,
      ]
        .filter(Boolean)
        .join(" and ");
      const start = Date.now();
      for (;;) {
        const t = await api.tabs.get(tab.id).catch(() => null);
        if (!t) throw new Error("The tab was closed while waiting.");
        let met = a.url === undefined || (t.url ?? "").includes(a.url);
        if (met && (a.text !== undefined || a.gone !== undefined)) {
          const check = inFrame(tab.id, 0, pageHasText, a.text ?? null, a.gone ?? null).catch(() => false); // loading
          met = (await Promise.race([check, sleep(1000).then(() => false)])) === true;
        }
        const took = Date.now() - start;
        if (met) return text(`Waited ${took} ms for ${wanted}.`);
        if (took >= limit) throw new Error(`Waited ${limit} ms for ${wanted}, and it didn't happen.`);
        await sleep(Math.min(200, limit - took));
      }
    }
    case "dialog": {
      const tab = await useTab(ctx, a.tabId);
      if (!hasDebugger) throw new Error("The dialog tool isn't available in Firefox.");
      const d = dialogs.get(tab.id);
      try {
        await cdp(tab.id, "Page.handleJavaScriptDialog", { accept: !!a.accept, ...(a.text !== undefined ? { promptText: String(a.text) } : {}) });
      } catch {
        throw new Error("No dialog is open in this tab.");
      }
      dialogs.delete(tab.id);
      await settle(tab.id);
      return text(`${a.accept ? "Accepted" : "Dismissed"} the ${d ? `${d.type} dialog "${d.message}"` : "dialog"}.`);
    }
    case "run": {
      const tab = await useTab(ctx, a.tabId);
      const n = a.steps.length;
      const lines = [];
      for (let i = 0; i < n; i++) {
        const { do: step, ...args } = a.steps[i];
        const res = RUN_STEPS.has(step) ? await callTool(step, args, tab.id) : { ok: false, error: `${step} can't be a step of run.` };
        if (res.needs) {
          const done = res.needs.done ? i + 1 : i;
          throw new Needs(res.needs.site, res.needs.url, true, `${res.error} Step ${i + 1} needs it; ${done} of ${n} steps were done.`);
        }
        const out = res.ok ? res.result.content.filter((c) => c.type === "text").map((c) => c.text).join("\n") : res.error;
        lines.push(`${i + 1}. ${step}${res.ok ? "" : " failed"}: ${out}`);
        if (!res.ok) {
          const rest = n - i - 1;
          const skipped = rest === 0 ? "" : rest === 1 ? `; step ${n} did not run` : `; steps ${i + 2} to ${n} did not run`;
          throw new Error(`${lines.join("\n")}\nStopped at step ${i + 1}${skipped}.`);
        }
      }
      return text(lines.join("\n"));
    }
    default:
      throw new Error(`Unknown tool ${name}`);
  }
}

// ---------- the sidebar and the question window ----------

api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.to || !sender.url?.startsWith(api.runtime.getURL(""))) return; // the media tool's, or not from Harbor's own pages
  (async () => {
    switch (msg.type) {
      case "connect":
        await syncHost();
        return { ok: true };
      case "share-tab": {
        // The user hands a tab to agents: it joins the Agent group, becomes their current tab, and its site is allowed for the session.
        const tab = await api.tabs.get(msg.tabId);
        if (!/^https?:/.test(tab.url ?? "")) return { error: "Agents can only use web pages." };
        const L = await lists();
        if (isBlocked(tab.url, L.blocked)) return { error: "You blocked this site for agents." };
        await addToGroup(tab);
        await setCurrent(tab.id);
        if (access(tab.url, L) !== "allowed") await grant(siteOf(tab.url), "session");
        return { ok: true };
      }
      case "release-tab":
        await api.tabs.ungroup([msg.tabId]);
        await releaseTab(msg.tabId);
        await removeIdleCover((await api.tabs.get(msg.tabId)).windowId);
        return { ok: true };
      case "forget-site":
        if (typeof msg.site !== "string" || !msg.site) return { error: "No site given." };
        await grant(msg.site, "forget");
        return { ok: true };
      default:
        return { error: "unknown message" };
    }
  })().then(sendResponse, (e) => sendResponse({ error: e?.message || String(e) }));
  return true;
});

// Firefox may close the sidebar while it asks for site access, so the answer is handled here too.
api.permissions.onAdded.addListener(async () => {
  if ((await api.storage.local.get("wantControl")).wantControl && (await hasSiteAccess())) api.storage.local.set({ controlEnabled: true, wantControl: false });
});
api.permissions.onRemoved.addListener(async () => {
  if (!(await hasSiteAccess())) api.storage.local.set({ controlEnabled: false });
});

api.runtime.onStartup.addListener(syncHost);
api.runtime.onInstalled.addListener(syncHost);

syncHost();

// Harbor's button opens and closes the sidebar. Chrome could do that by itself, but then the click wouldn't let Harbor
// look at the page. One that is open already hears the click and closes itself; a new one opens too late to hear it.
api.action.onClicked.addListener(({ windowId }) => {
  if (api.sidebarAction) return void api.sidebarAction.toggle();
  api.runtime.sendMessage({ to: "panel", pressed: windowId }).catch(() => {});
  api.sidePanel.open({ windowId }).catch(() => {});
});
