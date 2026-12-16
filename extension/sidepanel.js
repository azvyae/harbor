import { ALL_SITES, getSettings } from "./shared.js";
import { AuthRequired, PROVIDERS, ThreadGone, getConfig, getUrl, providerById } from "./providers/index.js";

const $ = (id) => document.getElementById(id);
const state = {
  provider: PROVIDERS[0],
  projects: [],
  project: null,
  threads: [],
  thread: null,
  pollTimer: null,
  lastRender: "",
  pending: null, // optimistic user message while sending
  activeTab: null,
  files: [],
  includeTab: true,
  models: [],
};

// ---------- helpers ----------

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const icon = (name, cls = "ico") => `<svg class="${cls}"><use href="#i-${name}"/></svg>`;
const formatSize = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`);
const memoKey = (k) => `${k}:${state.provider.id}`;

function option(value, label) {
  const o = document.createElement("option");
  o.value = value;
  o.textContent = label;
  return o;
}

let toastTimer;
function showError(msg) {
  clearTimeout(toastTimer);
  $("error").textContent = msg || "";
  $("error").classList.toggle("hidden", !msg);
  if (msg) toastTimer = setTimeout(() => showError(""), 8000);
}

function setHarnessDot(kind, title = "") {
  $("harnessDot").className = `dot ${kind}`;
  $("harnessDot").title = title;
}

/** Run a provider call; on an auth failure show the sign-in screen. */
async function call(fn) {
  try {
    const out = await fn(state.provider);
    setHarnessDot("connected", `${state.provider.label} connected`);
    return out;
  } catch (e) {
    if (e instanceof AuthRequired) showSignIn(e.message);
    else setHarnessDot("disconnected", e.message);
    throw e;
  }
}

// ---------- views ----------

function showView(view) {
  $("signIn").classList.toggle("hidden", view !== "signIn");
  $("empty").classList.toggle("hidden", view !== "empty");
  $("messages").classList.toggle("hidden", view !== "messages");
  $("composer").classList.toggle("hidden", view === "signIn");
}

function showSignIn(message) {
  clearTimeout(state.pollTimer);
  const p = state.provider;
  setHarnessDot("no-token", "Not connected");
  $("threadTitle").textContent = "Not connected";
  if (p.signIn) {
    showView("signIn");
    $("signInTitle").textContent = `Connect ${p.label}`;
    $("signInText").textContent = `Chat with your ${p.label} conversations right next to the page.`;
    $("signInBtn").textContent = p.signInLabel ?? `Sign in to ${p.label}`;
    $("signInHelp").innerHTML = p.signInHelp ?? "";
    showError(message && !/^Sign in/.test(message) ? message : "");
  } else {
    openSheet("settings");
    showError(message);
  }
}

// ---------- sheets ----------

function openSheet(id) {
  closeSheets();
  $(id).classList.remove("hidden");
  $("scrim").classList.remove("hidden");
  if (id === "settings") fillSettings();
  if (id === "drawer") {
    renderThreadList();
    $("search").focus();
  }
}
function closeSheets() {
  for (const id of ["drawer", "settings", "scrim"]) $(id).classList.add("hidden");
}
$("scrim").onclick = closeSheets;
document.querySelectorAll("[data-close]").forEach((b) => (b.onclick = closeSheets));
document.addEventListener("keydown", (e) => e.key === "Escape" && closeSheets());
$("historyBtn").onclick = $("titleBtn").onclick = () => openSheet("drawer");
$("settingsBtn").onclick = () => openSheet("settings");

// ---------- harness + sign-in ----------

$("harness").replaceChildren(...PROVIDERS.map((p) => option(p.id, p.label)));
$("harness").onchange = async () => {
  await chrome.storage.local.set({ harness: $("harness").value });
  start();
};

$("signInBtn").onclick = async () => {
  $("signInBtn").disabled = true;
  try {
    await state.provider.signIn();
    showError("");
    await loadProjects();
  } catch (e) {
    showError(e.message);
  } finally {
    $("signInBtn").disabled = false;
  }
};

// ---------- settings ----------

async function fillSettings() {
  const p = state.provider;
  $("serverHeading").textContent = p.fields ? p.label : `${p.label} server`;
  $("httpFields").classList.toggle("hidden", !!p.fields);
  await renderFields(p);
  $("url").value = await getUrl(p.id, p.defaultUrl);
  $("url").placeholder = p.defaultUrl;
  $("passwordRow").classList.toggle("hidden", !p.passwordLabel);
  $("passwordLabel").textContent = p.passwordLabel ?? "";
  $("password").value = (await chrome.storage.local.get(`password:${p.id}`))[`password:${p.id}`] ?? "";
  $("signOut").classList.toggle("hidden", !p.signOut);
  const s = await getSettings();
  $("allowJs").checked = s.allowJs;
  $("control").checked = s.controlEnabled && (await chrome.permissions.contains(ALL_SITES));
  $("settingsNote").textContent = "";
  renderActivity();
  renderBrowserLink();
}

/** Settings for local harnesses (folders, socket path…), kept under cfg:<id>. */
async function renderFields(p) {
  const box = $("localFields");
  box.replaceChildren();
  box.classList.toggle("hidden", !p.fields);
  if (!p.fields) return;
  const cfg = await getConfig(p.id);
  for (const f of p.fields) {
    const id = `field-${f.key}`;
    box.append(htmlEl(`<label class="label" for="${id}">${esc(f.label)}</label>`));
    let el;
    if (f.kind === "select") {
      el = document.createElement("select");
      el.className = "input";
      el.append(...f.options.map(([v, l]) => option(v, l)));
      el.value = cfg[f.key] ?? f.options[0][0];
    } else if (f.kind === "lines") {
      el = document.createElement("textarea");
      el.className = "input";
      el.rows = 3;
      el.value = (cfg[f.key] ?? []).join("\n");
    } else {
      el = document.createElement("input");
      el.className = "input";
      el.value = cfg[f.key] ?? "";
    }
    el.id = id;
    el.dataset.key = f.key;
    el.dataset.kind = f.kind;
    if (f.placeholder) el.placeholder = f.placeholder;
    box.append(el);
    if (f.help) box.append(htmlEl(`<p class="muted small">${esc(f.help)}</p>`));
  }
}

async function saveFields(p) {
  const cfg = {};
  for (const el of $("localFields").querySelectorAll("[data-key]")) {
    const v = el.value.trim();
    if (el.dataset.kind === "lines") cfg[el.dataset.key] = v.split("\n").map((l) => l.trim()).filter(Boolean);
    else if (v) cfg[el.dataset.key] = v;
  }
  await chrome.storage.local.set({ [`cfg:${p.id}`]: cfg });
  $("settingsNote").textContent = "Saved.";
  start();
}

$("saveUrl").onclick = () => {
  const p = state.provider;
  if (p.fields) return void saveFields(p);
  const value = $("url").value.trim() || p.defaultUrl;
  let origin;
  try {
    origin = new URL(value).origin;
  } catch {
    $("settingsNote").textContent = "Enter a full URL, like http://127.0.0.1:4096.";
    return;
  }
  // Localhost is in the manifest; any other server needs its own permission (asked within the click).
  chrome.permissions.request({ origins: [`${origin}/*`] }).then(async (granted) => {
    if (!granted) return void ($("settingsNote").textContent = `Needs access to ${origin}.`);
    await chrome.storage.local.set({ [`url:${p.id}`]: value, [`password:${p.id}`]: $("password").value });
    $("settingsNote").textContent = "Saved.";
    start();
  });
};

$("signOut").onclick = async () => {
  await state.provider.signOut?.();
  closeSheets();
  showSignIn();
};

$("allowJs").onchange = () => chrome.storage.local.set({ allowJs: $("allowJs").checked });

/** Turn browser tools on or off; site access is optional and requested within the click. */
function setControl(on) {
  if (!on) return chrome.storage.local.set({ controlEnabled: false });
  chrome.permissions.request(ALL_SITES).then((granted) => {
    chrome.storage.local.set({ controlEnabled: granted });
    if (!granted) showError("Browser tools need site access so agents can read and click pages.");
  });
}
$("control").onchange = () => setControl($("control").checked);
$("browserBtn").onclick = async () => setControl(!(await getSettings()).controlEnabled);

async function renderBrowserLink() {
  const { browserLink = "connecting", browserError = "" } = await chrome.storage.session.get(["browserLink", "browserError"]);
  const { controlEnabled } = await getSettings();
  const on = controlEnabled && browserLink === "connected";
  const text = !controlEnabled
    ? "Off. Agents can't see or use your tabs."
    : browserLink === "connected"
      ? "On. Agents can use tabs in the Agent group."
      : browserLink === "connecting"
        ? "Connecting to the native host…"
        : `Native host not connected${browserError ? `: ${browserError}` : ""}.`;
  $("browserStatus").textContent = text;
  $("browserDot").className = `mini-dot ${on ? "connected" : controlEnabled ? "disconnected" : ""}`;
  $("browserBtn").classList.toggle("on", on);
  $("browserBtn").title = `Browser tools: ${text} Click to turn ${controlEnabled ? "off" : "on"}.`;
  $("control").checked = controlEnabled;
}

async function renderActivity() {
  const { activity = [] } = await chrome.storage.session.get("activity");
  $("activity").replaceChildren(
    ...activity.map((a) => {
      const li = document.createElement("li");
      li.className = a.ok ? "" : "bad";
      li.textContent = `${new Date(a.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} ${a.name} ${a.summary}${a.error ? ` · ${a.error}` : ""}`;
      return li;
    }),
  );
  if (!activity.length) $("activity").innerHTML = "<li>No agent actions yet.</li>";
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "session" && (changes.browserLink || changes.browserError)) renderBrowserLink();
  if (area === "session" && changes.activity) renderActivity();
  if (area === "local" && changes.controlEnabled) renderBrowserLink();
});
chrome.permissions.onRemoved.addListener(async () => {
  if (!(await chrome.permissions.contains(ALL_SITES))) chrome.storage.local.set({ controlEnabled: false });
});

// ---------- current tab chip ----------

async function renderTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  state.activeTab = tab ?? null;
  $("tabTitle").textContent = tab?.title || "This tab";
  const fav = tab?.favIconUrl && /^https?:|^data:/.test(tab.favIconUrl) ? tab.favIconUrl : "";
  $("tabIcon").classList.toggle("hidden", !fav);
  $("tabFallback").classList.toggle("hidden", !!fav);
  if (fav) $("tabIcon").src = fav;
  $("tabChip").classList.toggle("on", state.includeTab);
  $("tabChip").title = state.includeTab
    ? "This tab is included: the agent gets its URL, title and your selection, and can use it. Click to leave it out."
    : "Click to include this tab in your next message.";
}
$("tabChip").onclick = () => {
  state.includeTab = !state.includeTab;
  chrome.storage.local.set({ includeTab: state.includeTab });
  renderTab();
};
chrome.tabs.onActivated.addListener(renderTab);
chrome.tabs.onUpdated.addListener((_id, info) => (info.title || info.favIconUrl) && renderTab());

// ---------- projects + conversations ----------

async function loadModels() {
  state.models = [];
  if (state.provider.listModels) state.models = await call((p) => p.listModels()).catch(() => []);
  const groups = new Map();
  for (const m of state.models) {
    if (!groups.has(m.group)) groups.set(m.group, Object.assign(document.createElement("optgroup"), { label: m.group }));
    groups.get(m.group).append(option(m.id, `${m.favorite ? "★ " : ""}${m.label}`));
  }
  $("model").replaceChildren(...groups.values());
  const saved = (await chrome.storage.local.get(memoKey("model")))[memoKey("model")];
  $("model").value = state.models.some((m) => m.id === saved) ? saved : (state.models[0]?.id ?? "");
  renderModelChip();
}

function renderModelChip() {
  const m = state.models.find((x) => x.id === $("model").value);
  $("modelLabel").textContent = m?.label ?? "Model";
  $("modelChip").title = state.provider.modelLabel ?? "Model for the new conversation";
  $("modelChip").classList.toggle("hidden", !state.models.length || !!state.thread);
}
$("model").onchange = () => {
  chrome.storage.local.set({ [memoKey("model")]: $("model").value });
  renderModelChip();
};

async function loadProjects() {
  state.projects = await call((p) => p.listProjects());
  loadModels();
  const opts = () => state.projects.map((p) => option(p.id, p.title));
  $("project").replaceChildren(...opts());
  $("drawerProject").replaceChildren(...opts());
  const last = (await chrome.storage.local.get(memoKey("lastProject")))[memoKey("lastProject")];
  await selectProject(state.projects.some((p) => p.id === last) ? last : state.projects[0].id);
}

async function selectProject(id, keepThread) {
  state.project = id;
  $("project").value = $("drawerProject").value = id;
  $("projectLabel").textContent = state.projects.find((p) => p.id === id)?.title ?? "Project";
  chrome.storage.local.set({ [memoKey("lastProject")]: id });
  await loadThreads(keepThread);
}

async function loadThreads(keep) {
  state.threads = await call((p) => p.listThreads(state.project));
  const last = (await chrome.storage.local.get(memoKey("lastThread")))[memoKey("lastThread")];
  const wanted = keep === undefined ? last : keep;
  renderThreadList();
  await selectThread(state.threads.some((t) => t.id === wanted) ? wanted : null);
}

function renderThreadList() {
  const q = $("search").value.trim().toLowerCase();
  const items = state.threads.filter((t) => !q || (t.title || "").toLowerCase().includes(q));
  $("threadList").replaceChildren(
    ...items.map((t) => {
      const li = document.createElement("li");
      li.innerHTML = `<button class="list-item${t.id === state.thread ? " active" : ""}">${t.busy ? '<i class="busy"></i>' : ""}<span>${esc(t.title || "Untitled")}</span></button>`;
      li.firstChild.onclick = () => {
        closeSheets();
        selectThread(t.id).catch((e) => showError(e.message));
      };
      return li;
    }),
  );
  if (!items.length) $("threadList").innerHTML = `<li class="list-empty">${q ? "No matches." : "No conversations yet."}</li>`;
}
$("search").oninput = renderThreadList;

async function selectThread(id) {
  state.thread = id;
  state.lastRender = "";
  state.pending = null;
  clearTimeout(state.pollTimer);
  chrome.storage.local.set({ [memoKey("lastThread")]: id });
  const t = state.threads.find((x) => x.id === id);
  $("threadTitle").textContent = t?.title || "New conversation";
  renderThreadList();
  renderModelChip();
  renderKeys();
  if (!id) {
    const where = state.projects.find((p) => p.id === state.project)?.title ?? "";
    $("emptyWhere").textContent = where ? `New conversation · ${where}` : "";
    showView("empty");
    $("messages").replaceChildren();
    $("input").focus();
    return;
  }
  showView("messages");
  $("messages").innerHTML = `<div class="msg assistant"><div class="typing"><i></i><i></i><i></i></div></div>`;
  await refreshThread();
}

const newConversation = () => {
  closeSheets();
  selectThread(null);
};
$("newBtn").onclick = $("drawerNew").onclick = newConversation;
$("project").onchange = () => selectProject($("project").value, null).catch((e) => showError(e.message));
$("drawerProject").onchange = () => selectProject($("drawerProject").value, null).catch((e) => showError(e.message));

// The harness deleted this conversation: drop it and show a fresh chat, no error.
function forgetThread(id) {
  state.threads = state.threads.filter((t) => t.id !== id);
  if (state.thread === id) selectThread(null);
  else renderThreadList();
}

async function refreshThread() {
  clearTimeout(state.pollTimer);
  const id = state.thread;
  if (!id) return;
  let t;
  try {
    t = await call((p) => p.readThread(id, state.project));
  } catch (e) {
    if (e instanceof ThreadGone) return forgetThread(id);
    if (!(e instanceof AuthRequired)) {
      showError(e.message);
      state.pollTimer = setTimeout(refreshThread, 10_000);
    }
    return;
  }
  if (id !== state.thread) return;
  renderMessages(t);
  state.pollTimer = setTimeout(refreshThread, t.busy || state.pending ? 2000 : state.provider.terminal ? 3000 : 15_000);
}

// ---------- rendering ----------

/** Small, escape-first Markdown: code blocks, inline code, bold, italics, links, headings, lists, quotes. */
function markdown(src) {
  const blocks = [];
  let s = esc(src).replace(/```[^\n]*\n([\s\S]*?)```/g, (_, code) => {
    blocks.push(`<pre><code>${code.replace(/\n$/, "")}</code></pre>`);
    return `\u0000${blocks.length - 1}\u0000`;
  });
  const inline = (t) =>
    t
      .replace(/`([^`\n]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?]|$)/g, "$1<em>$2</em>")
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
  return s
    .split(/\n{2,}/)
    .map((para) => {
      const p = para.trim();
      if (/^\u0000\d+\u0000$/.test(p)) return p;
      if (/^-{3,}$/.test(p)) return "<hr>";
      const lines = p.split("\n");
      const h = /^(#{1,4})\s+(.*)$/.exec(p);
      if (h && lines.length === 1) return `<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`;
      if (lines.every((l) => /^\s*[-*] /.test(l))) return `<ul>${lines.map((l) => `<li>${inline(l.replace(/^\s*[-*] /, ""))}</li>`).join("")}</ul>`;
      if (lines.every((l) => /^\s*\d+\. /.test(l))) return `<ol>${lines.map((l) => `<li>${inline(l.replace(/^\s*\d+\. /, ""))}</li>`).join("")}</ol>`;
      if (lines.every((l) => /^&gt; ?/.test(l))) return `<blockquote>${inline(lines.map((l) => l.replace(/^&gt; ?/, "")).join("<br>"))}</blockquote>`;
      return `<p>${inline(lines.join("<br>"))}</p>`;
    })
    .join("")
    .replace(/\u0000(\d+)\u0000/g, (_, i) => blocks[+i]);
}

/** Hide the browser-context block we append to messages; show it as a small note instead. */
function splitContext(text) {
  const i = text.search(/\n\n---\nBrowser context from (Harbor|Harness Bridge):/);
  if (i < 0) return { body: text, page: null };
  const page = /\nPage: (.*)\n/.exec(text.slice(i))?.[1] ?? "page";
  return { body: text.slice(0, i), page };
}

let lastMessages = []; // latest server messages, so an optimistic message can be drawn under them

let lastTerminal = null;

function renderMessages(t) {
  if (!t.optimistic) {
    lastMessages = t.messages;
    lastTerminal = t.terminal ?? null;
  } else if (lastTerminal !== null && t.terminal === undefined) t.terminal = lastTerminal;
  if (typeof t.terminal === "string") return renderTerminal(t);
  let messages = t.messages.filter((m) => m.text || m.files?.length);
  // Drop the optimistic message once the server has it.
  if (state.pending && messages.some((m) => m.role === "user" && splitContext(m.text).body.trim() === state.pending.text.trim()))
    state.pending = null;
  const key = JSON.stringify([messages.map((m) => [m.id, m.text.length]), t.busy, t.status, !!state.pending]);
  if (key === state.lastRender) return;
  state.lastRender = key;

  const chat = $("chat");
  const atBottom = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 80;
  const out = messages.map((m) => renderMessage(m));
  if (state.pending) out.push(renderMessage({ role: "user", text: state.pending.text, files: state.pending.files, pending: true }));
  if (t.busy || state.pending) out.push(htmlEl(`<div class="msg assistant"><div class="typing"><i></i><i></i><i></i></div></div>`));

  const status = document.createElement("div");
  status.className = "status-line";
  if (t.waiting) status.innerHTML = `<span>Waiting for your answer in ${esc(state.provider.label)}.</span>`;
  else if (t.status === "failed") status.innerHTML = `<span style="color:var(--bad)">The last run failed.</span>`;
  if (t.link) status.insertAdjacentHTML("beforeend", `<a href="${esc(t.link)}">${icon("open", "ico sm")} Open in ${esc(state.provider.label)}</a>`);
  if (t.model) status.insertAdjacentHTML("beforeend", `<span>${esc(t.model)}</span>`);
  if (status.childElementCount) out.push(status);

  if (!out.length) out.push(htmlEl(`<p class="muted" style="text-align:center">No messages yet.</p>`));
  $("messages").replaceChildren(...out);
  if (atBottom || !chat.dataset.seen) chat.scrollTop = chat.scrollHeight;
  chat.dataset.seen = "1";
}

/** Terminal harnesses (herdr): show the pane's text and a row of keys. */
function renderTerminal(t) {
  // The sent text shows up in the terminal itself, so drop the bubble on the next read.
  if (state.pending && !t.optimistic) state.pending = null;
  const key = JSON.stringify(["term", t.terminal, t.status, !!state.pending]);
  if (key === state.lastRender) return;
  state.lastRender = key;
  const chat = $("chat");
  const atBottom = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 80;
  const pre = document.createElement("pre");
  pre.className = "terminal";
  pre.textContent = t.terminal || "(empty pane)";
  const out = [pre];
  if (state.pending) out.push(renderMessage({ role: "user", text: state.pending.text, files: state.pending.files, pending: true }));
  const status = document.createElement("div");
  status.className = "status-line";
  if (t.waiting) status.innerHTML = `<span style="color:var(--warn)">${esc(t.waiting)}</span>`;
  else if (t.busy) status.innerHTML = `<span>Working…</span>`;
  if (t.model) status.insertAdjacentHTML("beforeend", `<span>${esc(t.model)}</span>`);
  if (status.childElementCount) out.push(status);
  $("messages").replaceChildren(...out);
  if (atBottom || !chat.dataset.seen) chat.scrollTop = chat.scrollHeight;
  chat.dataset.seen = "1";
}

const KEYS = [
  ["enter", "Enter"],
  ["esc", "Esc"],
  ["ctrl+c", "Ctrl+C"],
  ["up", "↑"],
  ["down", "↓"],
  ["tab", "Tab"],
  ["shift+tab", "⇧Tab"],
];
$("keys").replaceChildren(
  ...KEYS.map(([k, label]) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "key";
    b.textContent = label;
    b.title = `Send ${label} to the terminal`;
    b.onclick = async () => {
      if (!state.thread) return;
      try {
        await state.provider.keys(state.thread, [k]);
        setTimeout(refreshThread, 300);
      } catch (e) {
        showError(e.message);
      }
    };
    return b;
  }),
);
function renderKeys() {
  $("keys").classList.toggle("hidden", !(state.provider.keys && state.thread));
}

const htmlEl = (html) => {
  const d = document.createElement("div");
  d.innerHTML = html;
  return d.firstElementChild;
};

function renderMessage(m) {
  if (m.role === "user") {
    const { body, page } = splitContext(m.text || "");
    const el = document.createElement("div");
    el.className = `msg user${m.pending ? " pending" : ""}`;
    el.textContent = body;
    const chips = [...(m.files ?? []).map((f) => `${icon("file", "ico sm")}${esc(f)}`), ...(page ? [`${icon("tab", "ico sm")}${esc(page)}`] : [])];
    if (!chips.length) return el;
    const wrap = document.createElement("div");
    wrap.style.cssText = "align-self:flex-end;max-width:88%;display:flex;flex-direction:column;align-items:flex-end";
    wrap.append(el, htmlEl(`<div class="files">${chips.map((c) => `<span>${c}</span>`).join("")}</div>`));
    if (!body.trim()) el.remove();
    return wrap;
  }
  const el = document.createElement("div");
  el.className = "msg assistant";
  el.innerHTML = `<div class="who"><img src="icons/32.png" alt="">${esc(state.provider.label)}</div><div class="md">${markdown(m.text)}</div><div class="actions"><button>${icon("copy", "ico sm")} Copy</button></div>`;
  el.querySelector(".actions button").onclick = (e) => {
    navigator.clipboard.writeText(m.text);
    e.currentTarget.lastChild.textContent = " Copied";
  };
  return el;
}

// ---------- attachments ----------

function addFiles(list) {
  const p = state.provider;
  for (const file of list) {
    if (state.files.length >= (p.maxFiles ?? 8)) {
      showError(`You can attach up to ${p.maxFiles ?? 8} files.`);
      break;
    }
    const max = p.maxFileBytes?.(file) ?? 20 * 1048576;
    if (file.size > max) {
      showError(`${file.name} is larger than ${formatSize(max)}.`);
      continue;
    }
    if (file.size === 0) continue;
    state.files.push({ file, url: file.type.startsWith("image/") ? URL.createObjectURL(file) : null });
  }
  renderAttachments();
  updateSend();
}

function renderAttachments() {
  $("attachments").classList.toggle("hidden", !state.files.length);
  $("attachments").replaceChildren(
    ...state.files.map((f, i) => {
      const el = htmlEl(
        `<div class="att">${f.url ? `<img class="thumb" src="${f.url}" alt="">` : `<div class="thumb">${icon("file")}</div>`}<div class="meta"><span class="name">${esc(f.file.name)}</span><span class="size">${formatSize(f.file.size)}</span></div><button type="button" class="remove" aria-label="Remove ${esc(f.file.name)}">${icon("x")}</button></div>`,
      );
      el.querySelector(".remove").onclick = () => {
        if (f.url) URL.revokeObjectURL(f.url);
        state.files.splice(i, 1);
        renderAttachments();
        updateSend();
      };
      return el;
    }),
  );
}

$("attachBtn").onclick = () => $("fileInput").click();
$("fileInput").onchange = () => {
  addFiles($("fileInput").files);
  $("fileInput").value = "";
};
$("input").addEventListener("paste", (e) => {
  const files = [...(e.clipboardData?.files ?? [])];
  if (files.length) {
    e.preventDefault();
    addFiles(files);
  }
});

let dragDepth = 0;
const hasFiles = (e) => [...(e.dataTransfer?.types ?? [])].includes("Files");
window.addEventListener("dragenter", (e) => {
  if (!hasFiles(e) || $("composer").classList.contains("hidden")) return;
  e.preventDefault();
  dragDepth++;
  $("dropzone").classList.remove("hidden");
});
window.addEventListener("dragover", (e) => hasFiles(e) && e.preventDefault());
window.addEventListener("dragleave", () => {
  if (--dragDepth <= 0) {
    dragDepth = 0;
    $("dropzone").classList.add("hidden");
  }
});
window.addEventListener("drop", (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth = 0;
  $("dropzone").classList.add("hidden");
  if (!$("composer").classList.contains("hidden")) addFiles(e.dataTransfer.files);
});

// ---------- composer ----------

function autosize() {
  const ta = $("input");
  ta.style.height = "auto";
  ta.style.height = Math.min(ta.scrollHeight, 200) + "px";
}
function updateSend() {
  $("send").disabled = !$("input").value.trim() && !state.files.length;
}
$("input").addEventListener("input", () => {
  autosize();
  updateSend();
});
$("input").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    $("composer").requestSubmit();
  }
});

document.querySelectorAll(".suggest").forEach((b) => {
  b.onclick = () => {
    $("input").value = b.dataset.prompt;
    state.includeTab = true;
    renderTab();
    $("composer").requestSubmit();
  };
});

async function withTabContext(message, canRead) {
  const tab = state.activeTab;
  if (!state.includeTab || !tab || !canRead) return message;
  const ctx = await chrome.runtime.sendMessage({ type: "page-context", tabId: tab.id, includeText: false }).catch(() => null);
  if (!ctx || ctx.error) return message; // chrome:// pages and the like can't be read
  await chrome.runtime.sendMessage({ type: "share-tab", tabId: tab.id }).catch(() => {});
  const { controlEnabled } = await getSettings();
  let out = `${message}\n\n---\nBrowser context from Harbor:\nPage: ${ctx.title}\nURL: ${ctx.url}\n`;
  if (controlEnabled)
    out += `Tab id: ${tab.id}. It is shared with you: use the Harbor browser MCP tools (screenshot, read_page, get_text, find, click, type…) to see and act on it.\n`;
  if (ctx.selection) out += `\nSelected text:\n${ctx.selection.split("\n").map((l) => `> ${l}`).join("\n")}\n`;
  return out;
}

$("composer").onsubmit = (e) => {
  e.preventDefault();
  if ($("send").disabled) return;
  // Reading the tab needs site access; ask while we still have the user gesture.
  const access = state.includeTab ? chrome.permissions.request(ALL_SITES).catch(() => false) : Promise.resolve(false);
  send(access);
};

async function send(accessPromise) {
  const text = $("input").value.trim();
  const files = state.files.map((f) => f.file);
  if ((!text && !files.length) || !state.project) return;
  $("send").disabled = true;
  state.pending = { text, files: files.map((f) => f.name) };
  $("input").value = "";
  autosize();
  const sentFiles = state.files;
  state.files = [];
  renderAttachments();
  if (state.thread) {
    state.lastRender = "";
    renderMessages({ messages: lastMessages, busy: false, status: "", optimistic: true });
  } else {
    showView("messages");
    $("messages").replaceChildren(renderMessage({ role: "user", text, files: state.pending.files, pending: true }));
  }
  try {
    const message = await withTabContext(text, await accessPromise);
    if (state.thread) {
      await call((p) => p.send(state.thread, message, state.project, files));
      await refreshThread();
    } else {
      const id = await call((p) => p.startThread(state.project, message, files, $("model").value || undefined));
      await loadThreads(id);
    }
    sentFiles.forEach((f) => f.url && URL.revokeObjectURL(f.url));
  } catch (err) {
    // Put the draft back so nothing is lost.
    state.pending = null;
    $("input").value = text;
    state.files = sentFiles;
    renderAttachments();
    autosize();
    if (err instanceof ThreadGone) forgetThread(state.thread);
    else if (!(err instanceof AuthRequired)) showError(err.message);
    if (state.thread) refreshThread();
    else showView("empty");
  } finally {
    updateSend();
  }
}

document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && refreshThread());

// ---------- start ----------

async function start() {
  clearTimeout(state.pollTimer);
  showError("");
  closeSheets();
  const { harness } = await chrome.storage.local.get("harness");
  state.provider = providerById(harness);
  $("input").placeholder = state.provider.terminal ? "Type into the terminal… (Enter sends)" : "Message the agent…";
  $("harness").value = state.provider.id;
  state.files = [];
  renderAttachments();
  updateSend();
  if (!(await state.provider.isSignedIn())) return showSignIn();
  try {
    await loadProjects();
  } catch (e) {
    if (!(e instanceof AuthRequired)) {
      showError(e.message);
      showView("empty");
    }
  }
}

(async () => {
  state.includeTab = (await chrome.storage.local.get({ includeTab: true })).includeTab;
  renderBrowserLink();
  renderTab();
  autosize();
  start();
})();
