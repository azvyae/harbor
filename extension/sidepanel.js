import { ALL_SITES, getSettings } from "./shared.js";
import { AuthRequired, PROVIDERS, getUrl, providerById } from "./providers/index.js";

const $ = (id) => document.getElementById(id);
const NEW = "__new__";
const state = { provider: PROVIDERS[0], project: null, thread: null, pollTimer: null, lastRender: "", activeTabId: null };

// ---------- status ----------

function setHarnessDot(kind, title = "") {
  $("harnessDot").className = `dot ${kind}`;
  $("harnessDot").title = title;
}

async function renderBrowserLink() {
  const { browserLink = "connecting", browserError = "" } = await chrome.storage.session.get(["browserLink", "browserError"]);
  const { controlEnabled } = await getSettings();
  const on = browserLink === "connected" && controlEnabled;
  $("browserDot").className = `dot ${on ? "connected" : browserLink === "connected" ? "" : browserLink}`;
  $("browserStatus").textContent = on ? "Browser tools on" : browserLink === "connected" ? "Browser tools paused" : "Browser tools off";
  $("browserDot").title = $("browserStatus").title = browserError;
}

async function renderActivity() {
  const { activity = [] } = await chrome.storage.session.get("activity");
  $("activity").replaceChildren(
    ...activity.map((a) => {
      const li = document.createElement("li");
      li.className = a.ok ? "" : "bad";
      li.textContent = `${new Date(a.at).toLocaleTimeString()} ${a.name} ${a.summary}${a.error ? ` (${a.error})` : ""}`;
      return li;
    }),
  );
  if (!activity.length) $("activity").innerHTML = "<li class='muted'>No agent actions yet.</li>";
}

async function renderTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  state.activeTabId = tab?.id ?? null;
  $("tabTitle").textContent = tab?.title || "(no tab)";
  if (!tab) return;
  const res = await chrome.runtime.sendMessage({ type: "is-shared", tabId: tab.id }).catch(() => ({}));
  $("share").textContent = res?.shared ? "Shared ✓ (stop)" : "Share with agent";
  $("share").classList.toggle("active", !!res?.shared);
  $("share").dataset.shared = res?.shared ? "1" : "";
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "session" && (changes.browserLink || changes.browserError)) renderBrowserLink();
  if (area === "session" && changes.activity) renderActivity();
  if (area === "local" && changes.controlEnabled) {
    $("control").checked = !!changes.controlEnabled.newValue;
    renderBrowserLink();
  }
});
chrome.tabs.onActivated.addListener(renderTab);
chrome.tabs.onUpdated.addListener((_id, info) => (info.title || info.groupId !== undefined) && renderTab());
chrome.permissions.onRemoved.addListener(async () => {
  if (!(await chrome.permissions.contains(ALL_SITES))) chrome.storage.local.set({ controlEnabled: false });
});

$("share").onclick = async () => {
  if (state.activeTabId == null) return;
  const type = $("share").dataset.shared ? "unshare-tab" : "share-tab";
  const res = await chrome.runtime.sendMessage({ type, tabId: state.activeTabId });
  if (res?.error) showError(res.error);
  renderTab();
};

// Site access is optional: ask for it when the user turns browser control on.
$("control").onchange = () => {
  if (!$("control").checked) return chrome.storage.local.set({ controlEnabled: false });
  chrome.permissions.request(ALL_SITES).then((granted) => {
    $("control").checked = granted;
    chrome.storage.local.set({ controlEnabled: granted });
    if (!granted) showError("Browser tools need access to sites so agents can read and click pages.");
  });
};

function showError(msg) {
  $("error").textContent = msg || "";
  $("error").classList.toggle("hidden", !msg);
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

// ---------- harness, sign-in and settings ----------

$("harness").replaceChildren(...PROVIDERS.map((p) => option(p.id, p.label)));
$("harness").onchange = async () => {
  await chrome.storage.local.set({ harness: $("harness").value });
  start();
};

function showSignIn(message) {
  clearTimeout(state.pollTimer);
  const p = state.provider;
  setHarnessDot("no-token", "Signed out");
  $("pickers").classList.add("hidden");
  $("threadMeta").classList.add("hidden");
  $("messages").replaceChildren();
  if (p.signIn) {
    $("signInBox").classList.remove("hidden");
    $("signInText").textContent = `Sign in so this panel can read and message your ${p.label} conversations.`;
    $("signIn").textContent = p.signInLabel ?? `Sign in to ${p.label}`;
    $("signInHelp").innerHTML = p.signInHelp ?? "";
    showError(message && !/^Sign in/.test(message) ? message : "");
  } else {
    $("settings").classList.remove("hidden");
    showError(message);
  }
}

$("signIn").onclick = async () => {
  $("signIn").disabled = true;
  try {
    await state.provider.signIn();
    $("signInBox").classList.add("hidden");
    showError("");
    await loadProjects();
  } catch (e) {
    showError(e.message);
  } finally {
    $("signIn").disabled = false;
  }
};

async function fillSettings() {
  const p = state.provider;
  $("url").value = await getUrl(p.id, p.defaultUrl);
  $("url").placeholder = p.defaultUrl;
  $("passwordRow").classList.toggle("hidden", !p.passwordLabel);
  $("passwordLabel").textContent = p.passwordLabel ?? "";
  $("password").value = (await chrome.storage.local.get(`password:${p.id}`))[`password:${p.id}`] ?? "";
  $("signOut").classList.toggle("hidden", !p.signOut);
  $("allowJs").checked = (await getSettings()).allowJs;
  $("settingsNote").textContent = "";
}

$("settingsBtn").onclick = () => {
  $("settings").classList.toggle("hidden");
  fillSettings();
};

$("saveUrl").onclick = () => {
  const p = state.provider;
  const value = $("url").value.trim() || p.defaultUrl;
  let origin;
  try {
    origin = new URL(value).origin;
  } catch {
    $("settingsNote").textContent = "Enter a full URL, like http://127.0.0.1:4096.";
    return;
  }
  // Localhost is in the manifest; any other server needs its own permission.
  chrome.permissions.request({ origins: [`${origin}/*`] }).then(async (granted) => {
    if (!granted) return void ($("settingsNote").textContent = `Harness Bridge needs access to ${origin}.`);
    await chrome.storage.local.set({ [`url:${p.id}`]: value, [`password:${p.id}`]: $("password").value });
    $("settingsNote").textContent = "Saved.";
    start();
  });
};

$("allowJs").onchange = () => chrome.storage.local.set({ allowJs: $("allowJs").checked });

$("signOut").onclick = async () => {
  await state.provider.signOut?.();
  $("settingsNote").textContent = "Signed out.";
  showSignIn();
};

// ---------- projects + conversations ----------

function option(value, label) {
  const o = document.createElement("option");
  o.value = value;
  o.textContent = label;
  return o;
}

const memoKey = (k) => `${k}:${state.provider.id}`;

async function loadProjects() {
  const projects = await call((p) => p.listProjects());
  $("project").replaceChildren(...projects.map((p) => option(p.id, p.title)));
  const last = (await chrome.storage.local.get(memoKey("lastProject")))[memoKey("lastProject")];
  $("project").value = projects.some((p) => p.id === last) ? last : projects[0].id;
  $("pickers").classList.remove("hidden");
  $("signInBox").classList.add("hidden");
  await selectProject($("project").value);
}

async function selectProject(value) {
  state.project = value;
  chrome.storage.local.set({ [memoKey("lastProject")]: value });
  await loadThreads();
}

async function loadThreads(keep) {
  const threads = await call((p) => p.listThreads(state.project));
  const last = (await chrome.storage.local.get(memoKey("lastThread")))[memoKey("lastThread")];
  const wanted = keep ?? last;
  $("thread").replaceChildren(
    option(NEW, "＋ New conversation"),
    ...threads.map((t) => option(t.id, `${t.busy ? "● " : ""}${t.title || "Untitled"}`)),
  );
  $("thread").value = threads.some((t) => t.id === wanted) ? wanted : NEW;
  await selectThread($("thread").value);
}

async function selectThread(id) {
  state.thread = id === NEW ? null : id;
  state.lastRender = "";
  delete $("messages").dataset.scrolled;
  chrome.storage.local.set({ [memoKey("lastThread")]: state.thread });
  clearTimeout(state.pollTimer);
  if (!state.thread) {
    $("threadMeta").classList.add("hidden");
    $("messages").innerHTML =
      "<p class='empty'>Your next message starts a new conversation.<br>Or pick an existing one above.</p>";
    return;
  }
  await refreshThread();
}

async function refreshThread() {
  clearTimeout(state.pollTimer);
  const id = state.thread;
  if (!id) return;
  let t;
  try {
    t = await call((p) => p.readThread(id, state.project));
    showError("");
  } catch (e) {
    if (!(e instanceof AuthRequired)) {
      showError(e.message);
      state.pollTimer = setTimeout(refreshThread, 10_000);
    }
    return;
  }
  if (id !== state.thread) return;
  $("threadMeta").classList.remove("hidden");
  $("threadStatus").textContent = t.status;
  $("threadStatus").className = `pill ${t.waiting ? "waiting" : t.busy ? "running" : t.status}`;
  $("threadModel").textContent = t.model ?? "";
  $("openLink").classList.toggle("hidden", !t.link);
  if (t.link) $("openLink").href = t.link;
  renderMessages(t.messages);
  state.pollTimer = setTimeout(refreshThread, t.busy ? 2500 : 15_000);
}

// ---------- rendering ----------

const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** Tiny, escape-first Markdown: code blocks, inline code, bold, links, lists, paragraphs. */
function markdown(src) {
  const blocks = [];
  let s = esc(src).replace(/```[^\n]*\n([\s\S]*?)```/g, (_, code) => {
    blocks.push(`<pre><code>${code}</code></pre>`);
    return `\u0000${blocks.length - 1}\u0000`;
  });
  s = s
    .replace(/`([^`\n]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
  const html = s
    .split(/\n{2,}/)
    .map((para) => {
      if (/^\u0000\d+\u0000$/.test(para.trim())) return para.trim();
      const lines = para.split("\n");
      if (lines.every((l) => /^\s*[-*] /.test(l))) return `<ul>${lines.map((l) => `<li>${l.replace(/^\s*[-*] /, "")}</li>`).join("")}</ul>`;
      if (lines.every((l) => /^\s*\d+\. /.test(l))) return `<ol>${lines.map((l) => `<li>${l.replace(/^\s*\d+\. /, "")}</li>`).join("")}</ol>`;
      return `<p>${lines.join("<br>")}</p>`;
    })
    .join("");
  return html.replace(/\u0000(\d+)\u0000/g, (_, i) => blocks[+i]);
}

function renderMessages(messages) {
  const shown = messages.filter((m) => m.text);
  const key = JSON.stringify(shown.map((m) => [m.id, m.text.length]));
  if (key === state.lastRender) return;
  state.lastRender = key;
  const box = $("messages");
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
  box.replaceChildren(
    ...shown.map((m) => {
      const div = document.createElement("div");
      div.className = `msg ${m.role}`;
      div.innerHTML = `<div class="who">${m.role === "user" ? "You" : esc(state.provider.label)}</div>${markdown(m.text)}`;
      return div;
    }),
  );
  if (!shown.length) box.innerHTML = "<p class='empty'>No messages yet.</p>";
  if (atBottom || !box.dataset.scrolled) box.scrollTop = box.scrollHeight;
  box.dataset.scrolled = "1";
}

// ---------- sending ----------

async function withTabContext(message, canRead) {
  if (!$("attach").checked || state.activeTabId == null || !canRead) return message;
  const ctx = await chrome.runtime
    .sendMessage({ type: "page-context", tabId: state.activeTabId, includeText: $("attachText").checked })
    .catch(() => null);
  if (!ctx || ctx.error) return message; // chrome:// pages and the like can't be read
  if (!$("share").dataset.shared) {
    await chrome.runtime.sendMessage({ type: "share-tab", tabId: state.activeTabId }).catch(() => {});
    renderTab();
  }
  const { controlEnabled } = await getSettings();
  let out = `${message}\n\n---\nBrowser context from Harness Bridge:\nPage: ${ctx.title}\nURL: ${ctx.url}\n`;
  if (controlEnabled)
    out += `Tab id: ${state.activeTabId}. It is shared with you: use the Harness Bridge browser MCP tools (screenshot, read_page, find, click, type…) to see and act on it.\n`;
  if (ctx.selection) out += `\nSelected text:\n${ctx.selection.split("\n").map((l) => `> ${l}`).join("\n")}\n`;
  if (ctx.text) out += `\nPage text (truncated):\n${ctx.text}\n`;
  return out;
}

$("composer").onsubmit = (e) => {
  e.preventDefault();
  // Reading the tab needs site access; ask while we still have the click's user gesture.
  const access = $("attach").checked ? chrome.permissions.request(ALL_SITES).catch(() => false) : Promise.resolve(false);
  send(access);
};

async function send(accessPromise) {
  const raw = $("input").value.trim();
  if (!raw || !state.project) return;
  $("send").disabled = true;
  try {
    const message = await withTabContext(raw, await accessPromise);
    if (state.thread) {
      await call((p) => p.send(state.thread, message, state.project));
      $("input").value = "";
      await refreshThread();
    } else {
      const id = await call((p) => p.startThread(state.project, message));
      $("input").value = "";
      await loadThreads(id);
    }
    showError("");
  } catch (err) {
    if (!(err instanceof AuthRequired)) showError(err.message);
  } finally {
    $("send").disabled = false;
  }
}

$("input").onkeydown = (e) => {
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) $("composer").requestSubmit();
};
$("project").onchange = () => selectProject($("project").value).catch((e) => showError(e.message));
$("thread").onchange = () => selectThread($("thread").value).catch((e) => showError(e.message));
$("refresh").onclick = () => {
  chrome.runtime.sendMessage({ type: "reconnect" });
  start();
};
document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && refreshThread());

// ---------- start ----------

async function start() {
  clearTimeout(state.pollTimer);
  showError("");
  const { harness } = await chrome.storage.local.get("harness");
  state.provider = providerById(harness);
  $("harness").value = state.provider.id;
  $("signInBox").classList.add("hidden");
  if (!$("settings").classList.contains("hidden")) fillSettings();
  if (!(await state.provider.isSignedIn())) return showSignIn();
  try {
    await loadProjects();
  } catch (e) {
    if (!(e instanceof AuthRequired)) showError(e.message);
  }
}

(async () => {
  $("control").checked = (await getSettings()).controlEnabled && (await chrome.permissions.contains(ALL_SITES));
  renderBrowserLink();
  renderActivity();
  renderTab();
  start();
})();
