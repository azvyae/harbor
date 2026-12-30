// Harbor's sidebar. One tab for each tool, and one for what agents may do. A tool's code is only loaded when its tab is
// chosen, and all of it is gone again when the sidebar closes.
import { ALL_SITES, BROWSER, GROUP_TITLE, api, getSettings, hasSiteAccess, isFirefox } from "./shared.js";
import { button, currentTab, make } from "./tools/ui.js";

const $ = (id) => document.getElementById(id);

$("version").textContent = api.runtime.getManifest().version;

const send = (msg) => api.runtime.sendMessage(msg).catch((e) => ({ error: e?.message || String(e) }));

// ---------- status ----------

async function renderStatus() {
  const { browserLink, browserError, profile } = await api.storage.session.get(["browserLink", "browserError", "profile"]);
  const status = $("status");
  status.classList.toggle("bad", browserLink === "disconnected");
  $("dot").className = `dot ${browserLink === "connected" ? "on" : browserLink === "disconnected" ? "off" : ""}`;
  if (browserLink === "off") status.textContent = "Agents are off";
  else if (browserLink === "connected") status.textContent = `Connected · ${BROWSER} profile "${profile || "?"}"`;
  else if (browserLink === "disconnected") status.textContent = browserError || "Not connected.";
  else status.textContent = "Connecting…";
  $("retry").classList.toggle("hidden", browserLink !== "disconnected");
}
$("retry").addEventListener("click", () => send({ type: "connect" }));

// ---------- control switch ----------

async function renderControl() {
  const { controlEnabled } = await getSettings();
  $("control").checked = !!controlEnabled && (await hasSiteAccess());
}

$("control").addEventListener("change", async (event) => {
  const on = event.target.checked;
  if (!on) return void api.storage.local.set({ controlEnabled: false, wantControl: false });
  // Ask right away, inside the click. Firefox may close this while it asks; background.js then finishes the job.
  api.storage.local.set({ wantControl: true });
  let granted = false;
  try {
    granted = await api.permissions.request(ALL_SITES);
  } catch {}
  await api.storage.local.set(granted ? { controlEnabled: true, wantControl: false } : { wantControl: false });
  renderControl();
});

// ---------- scripts switch ----------

async function renderScripts() {
  $("scripts").checked = !!(await getSettings()).allowScripts;
}
$("scripts").addEventListener("change", (event) => api.storage.local.set({ allowScripts: event.target.checked }));

// ---------- this tab ----------

let activeTab = null;
let tabShared = false;

async function renderTab() {
  activeTab = await currentTab();
  tabShared = false;
  if (activeTab?.groupId >= 0) {
    const group = await api.tabGroups.get(activeTab.groupId).catch(() => null);
    tabShared = group?.title === GROUP_TITLE;
  }
  const button = $("tabButton");
  button.textContent = tabShared ? "Take this tab back" : "Hand this tab to agents";
  button.disabled = !activeTab || (!tabShared && !/^https?:/.test(activeTab.url ?? ""));
}

$("tabButton").addEventListener("click", async () => {
  if (!activeTab) return;
  const reply = await send({ type: tabShared ? "release-tab" : "share-tab", tabId: activeTab.id });
  $("tabError").textContent = reply?.error ?? "";
  $("tabError").classList.toggle("hidden", !reply?.error);
  renderTab();
});

// ---------- sites ----------

async function renderSites() {
  const { allowed } = await getSettings();
  const { sessionAllowed = [], sessionDenied = [] } = await api.storage.session.get(["sessionAllowed", "sessionDenied"]);
  const rows = [
    ...allowed.map((s) => [s, "Always", "always"]),
    ...sessionAllowed.map((s) => [s, "Until closed", "session"]),
    ...sessionDenied.map((s) => [s, "Rejected", "rejected"]),
  ];
  const list = $("sites");
  list.replaceChildren();
  if (!rows.length) list.append(make("li", "muted", "No sites yet."));
  for (const [site, state, kind] of rows) {
    const row = make("li", "row");
    const forget = make("button", "iconbtn", "×");
    forget.type = "button";
    forget.title = `Forget ${site}`;
    forget.setAttribute("aria-label", `Forget ${site}`);
    forget.addEventListener("click", () => send({ type: "forget-site", site }));
    const pill = make("span", `pill ${kind}`, state);
    if (kind === "session") pill.title = "Allowed until the browser closes";
    row.append(make("span", "grow cut mono", site), pill, forget);
    list.append(row);
  }
}

// ---------- blocked sites ----------

async function renderBlocked() {
  if (document.activeElement === $("blocked")) return; // don't overwrite while the user types
  $("blocked").value = (await getSettings()).blocked.join("\n");
}
$("blocked").addEventListener("change", (event) => {
  const blocked = event.target.value
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  api.storage.local.set({ blocked });
});

// ---------- recent actions ----------

async function renderActivity() {
  const { activity = [] } = await api.storage.session.get("activity");
  const list = $("activity");
  list.replaceChildren();
  if (!activity.length) list.append(make("li", "muted", "Nothing yet."));
  for (const a of activity.slice(0, 10)) {
    const row = make("li", "row");
    const time = new Date(a.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    row.append(make("span", "time", time), make("span", "mono", a.name), make("span", "grow cut muted", a.summary || ""));
    if (!a.ok) {
      const mark = make("span", "bad", "failed");
      if (a.error) mark.title = a.error;
      row.append(mark);
    }
    list.append(row);
  }
}

// ---------- the tools ----------

const asked = new URLSearchParams(location.search).get("tool");
const PAGE_TOOLS = ["opengraph", "tech", "media"]; // they look at the page in view, and again when that changes
let tool = "";
let seen = ""; // the page the open tool shows
let turn = 0;
let left = new AbortController(); // tells the open tool that it is over
let browsers; // stays loaded once used: its page keeps its place while you look at another tab

if (isFirefox) document.querySelector('[data-tool="media"]').remove(); // needs parts only Chrome has

async function choose(name) {
  if (name === tool) return;
  if (tool === "browsers") browsers?.then((b) => b.hide());
  tool = name;
  seen = "";
  localStorage.tool = name;
  for (const b of document.querySelectorAll("[data-tool]")) b.setAttribute("aria-selected", String(b.dataset.tool === name));
  $("agents").classList.toggle("hidden", name !== "agents");
  $("browsers").classList.toggle("hidden", name !== "browsers");
  $("tool").classList.toggle("hidden", !PAGE_TOOLS.includes(name));
  $("tool").replaceChildren();
  $("busy").classList.add("hidden");
  left.abort();
  turn++;
  if (PAGE_TOOLS.includes(name)) return look();
  if (name === "browsers") {
    browsers ??= import("./tools/browsers.js").then((m) => m.open($("browsers")));
    (await browsers).show();
  }
}

/** Runs the open tool on the page in view. What it showed before stays until it is done. */
async function look() {
  const mine = ++turn;
  const tab = await currentTab();
  const page = `${tab?.id} ${tab?.url}`;
  if (mine !== turn || page === seen) return;
  seen = page;
  left.abort();
  left = new AbortController();
  const { signal } = left;
  const root = make("div", "col");
  if (!$("tool").children.length) $("tool").replaceChildren(root);
  $("busy").classList.remove("hidden");
  try {
    if (!/^(https?|file):/.test(tab?.url ?? "")) throw new Error("This works on web pages. Open one, and it shows up here.");
    const { open } = await import(`./tools/${tool}.js`);
    await open(root, tab, signal);
  } catch (e) {
    const closed = /cannot access|permission|activeTab/i.test(e?.message);
    root.replaceChildren(
      closed && !(await hasSiteAccess())
        ? make("section", "card", [make("h2", "", "Harbor can't see this page yet"), make("p", "muted", "Let it look at the page you have open, whenever you use a tool here. It never looks at any other time."), button("Allow", "btn", async () => (await api.permissions.request(ALL_SITES)) && ((seen = ""), look()))])
        : make("p", "card muted", closed ? "The browser doesn't let extensions look at this page." : e?.message || String(e)),
    );
  }
  if (mine !== turn) return;
  if (root.parentNode !== $("tool")) $("tool").replaceChildren(root), ($("tool").scrollTop = 0);
  $("busy").classList.add("hidden");
}

let soon = 0;
let loaded = false;
const later = (load) => {
  loaded ||= load;
  clearTimeout(soon);
  soon = setTimeout(() => {
    renderTab();
    if (PAGE_TOOLS.includes(tool)) look();
    const was = loaded;
    loaded = false;
    browsers?.then((b) => b.pageChanged(was));
  }, 250);
};
api.tabs.onActivated.addListener(() => later(false));
api.tabs.onUpdated.addListener((id, change, tab) => tab.active && (change.status === "complete" || change.url) && later(change.status === "complete"));

for (const b of document.querySelectorAll("[data-tool]")) b.addEventListener("click", () => choose(b.dataset.tool));
$("tabs").addEventListener("keydown", (e) => {
  const all = [...document.querySelectorAll("[data-tool]")];
  const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (step) all[(all.indexOf(document.activeElement) + step + all.length) % all.length].focus();
});

// ---------- everything ----------

const myWindow = api.windows.getCurrent();
api.runtime.onMessage.addListener((msg) => void (msg.to === "panel" && myWindow.then((w) => w.id === msg.pressed && window.close())));

function render() {
  renderStatus();
  renderControl();
  renderScripts();
  renderTab();
  renderSites();
  renderBlocked();
  renderActivity();
}
api.storage.onChanged.addListener(render);
render();
const start = asked || localStorage.tool || ((await getSettings()).controlEnabled ? "browsers" : "agents");
choose(document.querySelector(`[data-tool="${start}"]`) ? start : "browsers");
