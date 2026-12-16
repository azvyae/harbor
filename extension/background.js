// Harbor service worker: holds the native-messaging port that lets
// coding agents (T3 Code, OpenCode, Claude Code, Codex…) use this browser, and
// runs their tool calls. The same port carries side-panel requests for local
// harnesses without an HTTP API (herdr, Amp, Claude Code). Chrome starts the native
// host when we connect and stops it when we disconnect: no background service.
// Agents can only touch tabs in the "Agent" tab group.
import { GROUP_TITLE, NATIVE_HOST, getSettings, hasSiteAccess, isBlocked } from "./shared.js";

const MAX_TEXT = 100_000;

// Content scripts can read chrome.storage.local unless told otherwise, and it holds sign-in tokens.
chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });

// ---------- native host connection ----------

let port = null;
let hostReady = false;
const readyWaiters = [];
const rpcWaiters = new Map();
let nextRpc = 1;
const HOST_MISSING = "Harbor's native host isn't installed. Run host/install.sh once (see the README).";

/** Ask the native host to run a local-harness method (herdr, Amp, Claude Code). */
async function hostRpc(harness, method, config, params) {
  if (!hostReady) {
    connectHost();
    const ok = await new Promise((resolve) => {
      const t = setTimeout(() => resolve(false), 4000);
      readyWaiters.push(() => (clearTimeout(t), resolve(true)));
    });
    if (!ok || !port) {
      const { browserError } = await chrome.storage.session.get("browserError");
      return { ok: false, error: browserError || HOST_MISSING, code: "host" };
    }
  }
  const id = String(nextRpc++);
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      rpcWaiters.delete(id);
      resolve({ ok: false, error: `${harness} took too long to answer.`, code: "timeout" });
    }, 120_000);
    rpcWaiters.set(id, { resolve, timer });
    port.postMessage({ type: "rpc", id, harness, method, config, params });
  });
}

async function setBrowserLink(browserLink, browserError = "", profile = "") {
  await chrome.storage.session.set({ browserLink, browserError, profile });
}

function connectHost() {
  if (port) return;
  let p;
  try {
    p = chrome.runtime.connectNative(NATIVE_HOST);
  } catch (e) {
    return void setBrowserLink("disconnected", e.message);
  }
  port = p;
  setBrowserLink("connecting");
  p.onMessage.addListener((msg) => {
    if (msg.type === "ready") {
      hostReady = true;
      setBrowserLink("connected", "", msg.profile);
      for (const fn of readyWaiters.splice(0)) fn();
    } else if (msg.type === "tool") onToolCall(p, msg);
    else if (msg.type === "rpc-result") {
      const w = rpcWaiters.get(msg.id);
      if (!w) return;
      rpcWaiters.delete(msg.id);
      clearTimeout(w.timer);
      w.resolve(msg.ok ? { ok: true, result: msg.result } : { ok: false, error: msg.error, code: msg.code });
    }
  });
  p.onDisconnect.addListener(() => {
    const reason = chrome.runtime.lastError?.message || "Native host stopped";
    const err = /not found/i.test(reason) ? HOST_MISSING : reason;
    port = null;
    hostReady = false;
    for (const [id, w] of rpcWaiters) {
      clearTimeout(w.timer);
      w.resolve({ ok: false, error: err, code: "host" });
      rpcWaiters.delete(id);
    }
    setBrowserLink("disconnected", err);
  });
  // The host finds this marker on disk to learn which Chrome profile it serves (host/src/profiles.ts).
  const marker = crypto.randomUUID();
  chrome.storage.local.set({ marker }).then(() => p.postMessage({ type: "hello", marker })).catch(() => {});
}

// Chrome stops this worker when the host is gone, so a timer wouldn't survive to reconnect; an alarm does.
chrome.alarms.create("connect", { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener(connectHost);

async function onToolCall(p, msg) {
  let reply;
  try {
    const result = await runTool(msg.name, msg.args || {});
    await assertNotBlocked();
    reply = { type: "result", id: msg.id, ok: true, result };
    logActivity(msg.name, msg.args || {}, true);
  } catch (e) {
    reply = { type: "result", id: msg.id, ok: false, error: e?.message || String(e) };
    logActivity(msg.name, msg.args || {}, false, reply.error);
  }
  try {
    p.postMessage(reply);
  } catch {}
}

async function logActivity(name, args, ok, error) {
  const summary = args.url || args.query || args.key || args.ref || (args.text ? `${String(args.text).length} characters` : "");
  const { activity = [] } = await chrome.storage.session.get("activity");
  activity.unshift({ at: Date.now(), name, summary: String(summary).slice(0, 80), ok, error });
  await chrome.storage.session.set({ activity: activity.slice(0, 40) });
}

// ---------- tab scope ----------

async function agentGroupIds() {
  const groups = await chrome.tabGroups.query({ title: GROUP_TITLE });
  return new Set(groups.map((g) => g.id));
}

async function scopedTabs() {
  const ids = await agentGroupIds();
  if (!ids.size) return [];
  const { blocked } = await getSettings();
  const tabs = await chrome.tabs.query({});
  return tabs.filter((t) => ids.has(t.groupId) && !isBlocked(t.url, blocked));
}

async function addToGroup(tab) {
  const groups = await chrome.tabGroups.query({ title: GROUP_TITLE, windowId: tab.windowId });
  if (groups.length) return chrome.tabs.group({ groupId: groups[0].id, tabIds: [tab.id] });
  const groupId = await chrome.tabs.group({ tabIds: [tab.id], createProperties: { windowId: tab.windowId } });
  await chrome.tabGroups.update(groupId, { title: GROUP_TITLE, color: "purple" });
  return groupId;
}

/** A click or redirect can land on a blocked site, or the page can change while a tool reads it. */
async function assertNotBlocked() {
  const { currentTabId } = await chrome.storage.session.get("currentTabId");
  const tab = currentTabId && (await chrome.tabs.get(currentTabId).catch(() => null)); // closed
  if (!tab || !isBlocked(tab.url, (await getSettings()).blocked)) return;
  await chrome.storage.session.remove("currentTabId");
  throw new Error(BLOCKED);
}
const BLOCKED = "The user blocked this site for agents. Don't look for another way to reach it.";

async function setCurrent(tabId) {
  await chrome.storage.session.set({ currentTabId: tabId });
}

/** Resolve the tab a tool targets; refuses tabs outside the Agent group and blocked sites. */
async function resolveTab(tabId) {
  const tabs = await scopedTabs();
  if (tabId === undefined || tabId === null) {
    const { currentTabId } = await chrome.storage.session.get("currentTabId");
    tabId = tabs.some((t) => t.id === currentTabId) ? currentTabId : tabs[0]?.id;
    if (tabId === undefined) throw new Error("You have no tabs yet. Use tab_open, or ask the user to send a message from the page they mean.");
  }
  const tab = tabs.find((t) => t.id === Number(tabId));
  if (!tab) throw new Error(`Tab ${tabId} is not in the Agent tab group, or the user blocked its site. Call tabs_list to see the tabs you may use.`);
  await setCurrent(tab.id);
  return tab;
}

function waitForLoad(tabId, timeoutMs = 15_000) {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(listener);
      resolve();
    };
    const listener = (id, info) => id === tabId && info.status === "complete" && done();
    const timer = setTimeout(done, timeoutMs);
    chrome.tabs.onUpdated.addListener(listener);
    chrome.tabs.get(tabId).then((t) => t.status === "complete" && done(), done);
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function checkUrl(input) {
  let url = String(input).trim();
  if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = "https://" + url;
  const scheme = new URL(url).protocol;
  if (!["http:", "https:"].includes(scheme) && url !== "about:blank") throw new Error(`Refusing to open ${scheme} URLs.`);
  if (isBlocked(url, (await getSettings()).blocked)) throw new Error(BLOCKED);
  return url;
}

// ---------- debugger (real input) ----------

const attached = new Set();
chrome.debugger.onDetach.addListener(({ tabId }) => attached.delete(tabId));
chrome.tabs.onRemoved.addListener((tabId) => attached.delete(tabId));

async function releaseTab(tabId) {
  attached.delete(tabId);
  await chrome.debugger.detach({ tabId }).catch(() => {}); // not attached
}

// Let go of a tab as soon as it leaves the Agent group, and of every tab when browser control goes off.
chrome.tabs.onUpdated.addListener(async (tabId, info) => {
  if (info.groupId !== undefined && !(await agentGroupIds()).has(info.groupId)) releaseTab(tabId);
});
chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area === "local" && changes.controlEnabled?.newValue === false) for (const t of await chrome.tabs.query({})) releaseTab(t.id);
});

async function cdp(tabId, method, params = {}) {
  if (!attached.has(tabId)) {
    try {
      await chrome.debugger.attach({ tabId }, "1.3");
    } catch (e) {
      if (!/already attached/i.test(e.message)) throw new Error(`Can't control this tab: ${e.message}`);
    }
    attached.add(tabId);
  }
  return chrome.debugger.sendCommand({ tabId }, method, params);
}

const KEYS = {
  Enter: { keyCode: 13, code: "Enter", text: "\r" },
  Tab: { keyCode: 9, code: "Tab" },
  Escape: { keyCode: 27, code: "Escape" },
  Backspace: { keyCode: 8, code: "Backspace" },
  Delete: { keyCode: 46, code: "Delete" },
  ArrowUp: { keyCode: 38, code: "ArrowUp" },
  ArrowDown: { keyCode: 40, code: "ArrowDown" },
  ArrowLeft: { keyCode: 37, code: "ArrowLeft" },
  ArrowRight: { keyCode: 39, code: "ArrowRight" },
  PageUp: { keyCode: 33, code: "PageUp" },
  PageDown: { keyCode: 34, code: "PageDown" },
  Home: { keyCode: 36, code: "Home" },
  End: { keyCode: 35, code: "End" },
  Space: { keyCode: 32, code: "Space", text: " ", key: " " },
};

async function pressKey(tabId, name) {
  const k = KEYS[name];
  if (!k) throw new Error(`Unsupported key ${name}. Use one of: ${Object.keys(KEYS).join(", ")}`);
  const base = { key: k.key ?? name, code: k.code, windowsVirtualKeyCode: k.keyCode, nativeVirtualKeyCode: k.keyCode };
  await cdp(tabId, "Input.dispatchKeyEvent", { type: k.text ? "keyDown" : "rawKeyDown", text: k.text, ...base });
  await cdp(tabId, "Input.dispatchKeyEvent", { type: "keyUp", ...base });
}

async function clickAt(tabId, x, y, button = "left", clickCount = 1) {
  await cdp(tabId, "Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
  for (let i = 1; i <= clickCount; i++) {
    await cdp(tabId, "Input.dispatchMouseEvent", { type: "mousePressed", x, y, button, clickCount: i });
    await cdp(tabId, "Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button, clickCount: i });
  }
}

// ---------- page scripts (run inside the tab; must be self-contained) ----------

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
    if (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT") {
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
    if (!lines.length) lines.push(`No visible element matches "${query}".`);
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
  let out = `${document.title}\n${location.href}\nviewport ${innerWidth}x${innerHeight}, scrolled ${Math.round(scrollY)}/${Math.max(0, document.documentElement.scrollHeight - innerHeight)}\n\n${lines.join("\n")}`;
  if (out.length > maxChars) out = out.slice(0, maxChars) + `\n… truncated at ${maxChars} chars`;
  return out;
}

function pageText(maxChars) {
  let text = `${document.title}\n${location.href}\n\n${document.body?.innerText ?? ""}`;
  if (text.length > maxChars) text = text.slice(0, maxChars) + `\n… truncated at ${maxChars} chars`;
  return text;
}

function pagePrepareRef(ref, action, clear) {
  const el = document.querySelector(`[data-harbor-ref="${ref}"]`);
  if (!el) return { error: `No element ${ref} on this page. Call read_page or find again.` };
  el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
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
    return { ok: true, focused: document.activeElement === el || el.contains(document.activeElement) };
  }
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

function pageScroll(direction, amount, ref) {
  if (ref) {
    const el = document.querySelector(`[data-harbor-ref="${ref}"]`);
    if (!el) return `No element ${ref}.`;
    el.scrollIntoView({ block: "center", behavior: "instant" });
  } else if (direction === "top") scrollTo(0, 0);
  else if (direction === "bottom") scrollTo(0, document.documentElement.scrollHeight);
  else scrollBy(0, (direction === "up" ? -1 : 1) * (amount || innerHeight * 0.8));
  return `scrolled to ${Math.round(scrollY)} of ${Math.max(0, document.documentElement.scrollHeight - innerHeight)}`;
}

function pageContext() {
  return { title: document.title, url: location.href, selection: String(getSelection() || "").trim().slice(0, 10_000) };
}

async function inPage(tabId, func, ...args) {
  const [res] = await chrome.scripting.executeScript({ target: { tabId }, func, args });
  return res?.result;
}

// ---------- tools ----------

const text = (t) => ({ content: [{ type: "text", text: String(t) }] });
const checkRef = (ref) => {
  if (!/^r\d+$/.test(ref ?? "")) throw new Error("ref must look like r12 (from read_page or find).");
  return ref;
};

async function runTool(name, a) {
  const { controlEnabled, allowJs } = await getSettings();
  if (!controlEnabled) throw new Error("Browser control is off. Ask the user to turn on \"Let agents use the browser\" in the Harbor side panel.");
  if (!(await hasSiteAccess())) throw new Error("Harbor doesn't have site access. Ask the user to turn browser control off and on again in the side panel to grant it.");
  if (name === "javascript" && !allowJs) throw new Error("Running JavaScript is off. The user can allow it in the Harbor side panel settings; use read_page, find or get_text instead.");

  switch (name) {
    case "tabs_list": {
      const tabs = await scopedTabs();
      if (!tabs.length) return text("No tabs in the Agent group yet. Use tab_open, or ask the user to send a message from the page they mean.");
      const { currentTabId } = await chrome.storage.session.get("currentTabId");
      return text(tabs.map((t) => `${t.id}${t.id === currentTabId ? " (current)" : ""}  ${t.title}\n    ${t.url}`).join("\n"));
    }
    case "tab_open": {
      const url = await checkUrl(a.url);
      const win = await chrome.windows.getLastFocused({ windowTypes: ["normal"] }).catch(() => null);
      const tab = await chrome.tabs.create({ url, active: true, ...(win ? { windowId: win.id } : {}) });
      await addToGroup(tab);
      await setCurrent(tab.id);
      await waitForLoad(tab.id);
      const t = await chrome.tabs.get(tab.id);
      return text(`Opened tab ${t.id}: ${t.title}\n${t.url}`);
    }
    case "tab_close": {
      const tab = await resolveTab(a.tabId);
      await chrome.tabs.remove(tab.id);
      return text(`Closed tab ${tab.id}.`);
    }
    case "navigate": {
      const tab = await resolveTab(a.tabId);
      if (a.url === "back") await chrome.tabs.goBack(tab.id);
      else if (a.url === "forward") await chrome.tabs.goForward(tab.id);
      else await chrome.tabs.update(tab.id, { url: await checkUrl(a.url) });
      await sleep(300);
      await waitForLoad(tab.id);
      const t = await chrome.tabs.get(tab.id);
      return text(`${t.title}\n${t.url}`);
    }
    case "read_page": {
      const tab = await resolveTab(a.tabId);
      return text(await inPage(tab.id, pageOutline, a.filter === "all" ? "all" : "interactive", a.maxChars || 20_000));
    }
    case "find": {
      const tab = await resolveTab(a.tabId);
      return text(await inPage(tab.id, pageOutline, "find", 20_000, String(a.query)));
    }
    case "get_text": {
      const tab = await resolveTab(a.tabId);
      return text(await inPage(tab.id, pageText, Math.min(a.maxChars || 30_000, MAX_TEXT)));
    }
    case "click": {
      const tab = await resolveTab(a.tabId);
      let { x, y } = a;
      if (a.ref) {
        const r = await inPage(tab.id, pagePrepareRef, checkRef(a.ref), "point");
        if (r?.error) throw new Error(r.error);
        await sleep(100);
        ({ x, y } = r);
      }
      if (typeof x !== "number" || typeof y !== "number") throw new Error("Give ref, or x and y.");
      await clickAt(tab.id, x, y, a.button || "left", Math.min(a.clickCount || 1, 3));
      await sleep(400);
      await waitForLoad(tab.id, 8000);
      const t = await chrome.tabs.get(tab.id);
      return text(`Clicked ${a.ref ?? `(${Math.round(x)}, ${Math.round(y)})`}. Page: ${t.title}\n${t.url}`);
    }
    case "type": {
      const tab = await resolveTab(a.tabId);
      if (a.ref) {
        const r = await inPage(tab.id, pagePrepareRef, checkRef(a.ref), "focus", !!a.clear);
        if (r?.error) throw new Error(r.error);
      }
      if (a.clear && !a.ref) await pressKey(tab.id, "Backspace");
      await cdp(tab.id, "Input.insertText", { text: String(a.text) });
      if (a.submit) {
        await pressKey(tab.id, "Enter");
        await sleep(400);
        await waitForLoad(tab.id, 8000);
      }
      return text(`Typed ${String(a.text).length} characters${a.submit ? " and pressed Enter" : ""}.`);
    }
    case "press_key": {
      const tab = await resolveTab(a.tabId);
      await pressKey(tab.id, String(a.key));
      return text(`Pressed ${a.key}.`);
    }
    case "scroll": {
      const tab = await resolveTab(a.tabId);
      return text(await inPage(tab.id, pageScroll, a.direction || "down", a.amount || 0, a.ref ? checkRef(a.ref) : null));
    }
    case "screenshot": {
      const tab = await resolveTab(a.tabId);
      if (!tab.active) {
        await chrome.tabs.update(tab.id, { active: true });
        await sleep(300);
      }
      const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "jpeg", quality: 60 });
      // Chrome captures whichever tab is in front, so drop the image if the user switched meanwhile.
      if (!(await chrome.tabs.get(tab.id)).active) throw new Error("The user switched tabs during the screenshot. Try again.");
      return {
        content: [
          { type: "image", mimeType: "image/jpeg", data: dataUrl.split(",")[1] },
          { type: "text", text: `${tab.title}\n${tab.url}` },
        ],
      };
    }
    case "javascript": {
      const tab = await resolveTab(a.tabId);
      const res = await cdp(tab.id, "Runtime.evaluate", {
        expression: String(a.code),
        returnByValue: true,
        awaitPromise: true,
        userGesture: true,
        timeout: 20_000,
      });
      if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
      const v = res.result?.value;
      let out = v === undefined ? String(res.result?.description ?? "undefined") : JSON.stringify(v, null, 2);
      if (out.length > MAX_TEXT) out = out.slice(0, MAX_TEXT) + "\n… truncated";
      return text(out);
    }
    case "wait": {
      const ms = Math.min(Math.max(Number(a.ms) || 0, 0), 10_000);
      await sleep(ms);
      return text(`Waited ${ms} ms.`);
    }
    default:
      throw new Error(`Unknown tool ${name}`);
  }
}

// ---------- side panel messages ----------

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!sender.url?.startsWith(chrome.runtime.getURL(""))) return; // only Harbor's own pages
  (async () => {
    switch (msg.type) {
      case "host-rpc":
        return await hostRpc(msg.harness, msg.method, msg.config, msg.params);
      case "sync-rules":
        await syncOriginRule();
        return { ok: true };
      case "share-page": {
        // The page a message is about: what the agent gets to know, and its tab joins the Agent group.
        const tab = await chrome.tabs.get(msg.tabId);
        if (isBlocked(tab.url, (await getSettings()).blocked)) return { error: BLOCKED };
        const page = await inPage(tab.id, pageContext);
        await addToGroup(tab);
        await setCurrent(tab.id);
        return page;
      }
      default:
        return { error: "unknown message" };
    }
  })().then(sendResponse, (e) => sendResponse({ error: e?.message || String(e) }));
  return true;
});

// T3 Code's /mcp refuses requests that carry an Origin header (it only expects
// non-browser MCP clients), and Chrome adds one to every extension request.
// Remove it for our own requests to the configured T3 Code server.
const ORIGIN_RULE_ID = 1;
async function syncOriginRule() {
  const stored = (await chrome.storage.local.get("url:t3"))["url:t3"];
  const origin = new URL(stored || "http://127.0.0.1:3773").origin;
  const escaped = origin.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [ORIGIN_RULE_ID],
    addRules: [
      {
        id: ORIGIN_RULE_ID,
        priority: 1,
        action: { type: "modifyHeaders", requestHeaders: [{ header: "origin", operation: "remove" }] },
        condition: {
          regexFilter: `^${escaped}/mcp([?#].*)?$`,
          initiatorDomains: [chrome.runtime.id],
          resourceTypes: ["xmlhttprequest", "other"],
        },
      },
    ],
  });
}
chrome.storage.onChanged.addListener((changes, area) => area === "local" && changes["url:t3"] && syncOriginRule());
syncOriginRule().catch((e) => console.warn("origin rule", e));

// Clicking the toolbar button opens the side panel next to the page.
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
chrome.runtime.onStartup.addListener(connectHost);
chrome.runtime.onInstalled.addListener(connectHost);

connectHost();
