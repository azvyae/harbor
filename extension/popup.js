// Harbor's toolbar menu: the tools for this page, then what agents may do: connection, the control switch, the tab
// button, sites, blocked sites, recent actions. A tool's code is only loaded when it is clicked, and all of it is gone
// again when the menu closes.
import { ALL_SITES, BROWSER, GROUP_TITLE, api, getSettings, hasSiteAccess, isFirefox } from "./shared.js";
import { currentTab, make } from "./tools/ui.js";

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
  // Ask right away, inside the click. Firefox closes this menu while it asks; background.js then finishes the job.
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

// ---------- tools ----------

const TOOLS = { opengraph: "Open Graph", tech: "Tech on this page", media: "Media on this page" };

async function openTool(name) {
  const tab = await currentTab();
  if (name === "browsers") {
    const url = /^https?:/.test(tab?.url ?? "") ? tab.url : "";
    await api.tabs.create({ url: api.runtime.getURL(`browsers.html${url && `?url=${encodeURIComponent(url)}`}`), index: tab ? tab.index + 1 : undefined });
    return window.close();
  }
  $("title").textContent = TOOLS[name];
  for (const id of ["home", "logo", "version"]) $(id).classList.add("hidden");
  for (const id of ["tool", "back"]) $(id).classList.remove("hidden");
  $("status").parentElement.classList.add("hidden");
  const root = $("tool");
  root.replaceChildren(make("p", "muted busy", "Looking at the page…"));
  try {
    if (!/^(https?|file):/.test(tab?.url ?? "")) throw new Error("This only works on web pages.");
    const { open } = await import(`./tools/${name}.js`);
    await open(root, tab);
  } catch (e) {
    root.replaceChildren(make("p", "card bad", /cannot access|permission/i.test(e?.message) ? "The browser doesn't let extensions look at this page." : e?.message || String(e)));
  }
}
for (const button of document.querySelectorAll("[data-tool]")) button.addEventListener("click", () => openTool(button.dataset.tool));
$("back").addEventListener("click", () => location.reload());
if (isFirefox) document.querySelector('[data-tool="media"]').remove(); // needs parts only Chrome has

async function renderTools() {
  const { media } = await api.storage.session.get("media");
  const label = document.querySelector('[data-tool="media"] span');
  if (label) label.textContent = media?.active ? `Saving ${media.active}` : "Media";
}

// ---------- everything ----------

function render() {
  renderTools();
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
const asked = new URLSearchParams(location.search).get("tool");
if (asked) openTool(asked);
