// Saves the video or audio a page plays (Chrome family only). background.js imports this, and it does nothing until the
// user opens Media in Harbor's sidebar: no listeners on requests, no scripts in pages. A click looks at the page once.
// Only when that isn't enough does the user have one tab watched or recorded, and everything goes again afterwards.
//
// The hidden page (offscreen.html) is open exactly as long as there is something to do: a tab being watched, a stream
// being looked at, a download. It calls "hold" every 20 s, which keeps this script alive and lets it clean up.
import { classify, dispositionName, extOf, safeName, totalSize, urlName, visible } from "./detect.js";

const MAX_ITEMS = 60;
const MAX_JOBS = 3;
const SMALL = 3e6; // files below this gain nothing from more connections
const WATCH_MS = 5 * 60_000; // a watched tab is let go this long after the sidebar last had it open

// ---------- state, kept while the browser is open ----------

let tabs = {}; // tab id -> { items: {url: item}, watched, seen, player: when, locked: when, record: job id, cookies: {host: did it get any} }
let jobs = []; // newest first
let loading = null;
/** Reads the state back on first use, and takes up watching again if the browser had stopped this script. */
const ready = () =>
  (loading ??= chrome.storage.session.get("media").then(async ({ media }) => {
    tabs = media?.tabs ?? {};
    jobs = media?.jobs ?? [];
    if (jobs.some(active)) chrome.downloads?.onChanged.addListener(downloadChanged);
    for (const [id, state] of Object.entries(tabs)) if (state.watched) listen(Number(id));
  }));

let saving = 0;
function save() {
  clearTimeout(saving);
  saving = setTimeout(() => chrome.storage.session.set({ media: { tabs, jobs, active: jobs.filter(active).length } }).catch((e) => console.warn(e)), 150);
}

function changed(tabId) {
  save();
  chrome.runtime.sendMessage({ to: "media-ui" }).catch(() => {}); // the sidebar is closed
  if (tabId !== undefined) badge(tabId);
}

const tabState = (id) => (tabs[id] ??= { items: {} });

function badge(tabId) {
  const recording = !!tabs[tabId]?.record;
  if (recording) chrome.action.setBadgeBackgroundColor({ tabId, color: "#b4232c" }).catch(() => {});
  if (recording) chrome.action.setBadgeTextColor({ tabId, color: "#ffffff" }).catch(() => {});
  chrome.action.setBadgeText({ tabId, text: recording ? "REC" : "" }).catch(() => {}); // the tab is gone
}

function addItem(tabId, item) {
  const { items } = tabState(tabId);
  const known = items[item.url];
  if (known) {
    const news = Object.entries(item).filter(([key, value]) => key !== "at" && value != null && value !== "");
    items[item.url] = { ...known, ...Object.fromEntries(news), via: known.via === "script" ? item.via : known.via, headers: item.guessed ? known.headers : (item.headers ?? known.headers) };
  } else items[item.url] = { at: Date.now(), ...item };
  const urls = Object.keys(items);
  if (urls.length > MAX_ITEMS) delete items[urls.find((u) => items[u].kind === "piece" || items[u].via === "script") ?? urls[0]];
  if (JSON.stringify(known) !== JSON.stringify(items[item.url])) changed(tabId);
}

// ---------- looking at a page once ----------

/** Runs in every frame: what its media elements play, and what the browser remembers it loaded. */
async function pageMedia() {
  const elements = [];
  let player = false;
  let locked = false;
  const find = function* (root) {
    for (const el of root.querySelectorAll("*")) {
      if (el instanceof HTMLMediaElement) yield el;
      const shadow = el.localName.includes("-") ? chrome.dom?.openOrClosedShadowRoot(el) : null;
      if (shadow) yield* find(shadow);
    }
  };
  for (const el of find(document)) {
    if (el.mediaKeys) locked = true;
    const url = el.currentSrc;
    if (el.srcObject || !url || url.startsWith("data:")) continue;
    const info = { url, duration: Number.isFinite(el.duration) ? el.duration : null, height: el.videoHeight || 0, media: el.videoHeight || el.localName === "video" ? "video" : "audio" };
    if (url.startsWith("blob:")) {
      // Either a finished file, which can be read, or a player that gets its parts from a script, which can't.
      const file = await fetch(url).catch(() => null);
      if (!file?.ok) {
        player = true;
        continue;
      }
      info.size = Number(file.headers.get("content-length")) || null;
      file.body?.cancel().catch(() => {});
    }
    elements.push(info);
  }
  const loaded = performance.getEntriesByType("resource").map((e) => ({ url: e.name, type: e.contentType || "", by: e.initiatorType, size: e.encodedBodySize || 0, at: performance.timeOrigin + e.startTime }));
  return { page: location.href, origin: location.origin, elements, player, locked, loaded: loaded.filter((e) => /^https?:/.test(e.url)).slice(-1500) };
}

/** The headers a page sends with a request like this one; a watched tab shows the real ones. */
function likelyHeaders(page, origin, url, stream) {
  if (!/^https?:/.test(page)) return {};
  const same = new URL(url).origin === origin;
  return { referer: same ? page.split("#")[0] : `${origin}/`, origin: stream && !same ? origin : undefined, extra: {} };
}

async function scan(tabId) {
  const results = await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func: pageMedia, injectImmediately: true });
  const state = tabState(tabId);
  const page = results.find((r) => r.frameId === 0)?.result?.page;
  if (state.page !== page && !state.watched) state.items = {}; // another page than last time
  state.page = page;
  for (const { frameId, result } of results) {
    if (!result) continue;
    if (result.player) state.player = Date.now();
    if (result.locked) state.locked = Date.now();
    for (const { url, type, by, size, at } of result.loaded) {
      const what = classify(url, type);
      if (!what || what.kind === "piece") continue;
      const stream = what.kind === "hls" || what.kind === "dash";
      addItem(tabId, { url, ...what, at, via: ["video", "audio", "source"].includes(by) ? "element" : "script", size: stream ? null : size > 50_000 ? size : null, name: urlName(url), headers: likelyHeaders(result.page, result.origin, url, stream), guessed: true });
    }
    for (const el of result.elements) {
      const known = state.items[el.url];
      if (el.url.startsWith("blob:")) addItem(tabId, { ...el, kind: "blob", frameId, via: "element" });
      else if (/^https?:/.test(el.url)) {
        const what = classify(el.url) ?? { kind: "file", ext: el.media === "audio" ? "mp3" : "mp4", media: el.media };
        addItem(tabId, { ...what, ...el, media: known && known.kind !== "file" ? known.media : el.media, name: urlName(el.url), via: "element", headers: likelyHeaders(result.page, result.origin, el.url, false), guessed: true });
      }
    }
  }
  save();
}

// ---------- watching one tab ----------

const TYPES = ["media", "xmlhttprequest", "object", "other", "main_frame", "sub_frame"];
const OWN = `chrome-extension://${chrome.runtime.id}`;
const SKIP = /^(cookie|host|connection|content-|accept|range|if-|user-agent|sec-|cache-control|pragma|upgrade|te$|priority|dnt|x-client-data|origin$|referer$)/i;
const SCRIPTS = [
  { id: "harbor-media-hook", js: ["media/hook.js"], world: "MAIN" },
  { id: "harbor-media-page", js: ["media/page.js"], world: "ISOLATED" },
].map((s) => ({ ...s, matches: ["<all_urls>"], runAt: "document_start", allFrames: true, matchOriginAsFallback: true, persistAcrossSessions: false }));

const listening = new Map(); // tab id -> stops listening to its requests

function listen(tabId) {
  if (listening.has(tabId)) return;
  const filter = { urls: ["http://*/*", "https://*/*"], types: TYPES, tabId };
  const sent = new Map(); // request id -> the headers worth repeating

  const onSend = ({ requestId, method, url, requestHeaders = [] }) => {
    if (method !== "GET") return;
    const headers = { extra: {} };
    noteCookies(tabId, new URL(url).host, requestHeaders.some((h) => h.name.toLowerCase() === "cookie"));
    for (const { name, value } of requestHeaders) {
      const key = name.toLowerCase();
      if (key === "referer" || key === "origin") headers[key] = value;
      else if (!SKIP.test(key)) headers.extra[key] = value;
    }
    sent.set(requestId, headers);
    if (sent.size > 500) sent.delete(sent.keys().next().value);
  };
  const onError = ({ requestId }) => void sent.delete(requestId);
  const onResponse = (details) => {
    const headers = sent.get(details.requestId);
    sent.delete(details.requestId);
    const { url, statusCode, type } = details;
    if (!headers || (statusCode !== 200 && statusCode !== 206)) return;
    const response = Object.fromEntries((details.responseHeaders ?? []).map((h) => [h.name.toLowerCase(), h.value ?? ""]));
    const what = classify(url, response["content-type"]);
    if (!what || what.kind === "piece") return;
    addItem(tabId, {
      url,
      ...what,
      at: details.timeStamp,
      via: type === "media" || type.endsWith("_frame") ? "element" : "script",
      size: what.kind === "file" || what.kind === "ts" ? totalSize(response) : null,
      name: dispositionName(response["content-disposition"]) || urlName(url),
      headers,
    });
  };
  chrome.webRequest.onSendHeaders.addListener(onSend, filter, ["requestHeaders", "extraHeaders"]);
  chrome.webRequest.onErrorOccurred.addListener(onError, filter);
  chrome.webRequest.onResponseStarted.addListener(onResponse, filter, ["responseHeaders", "extraHeaders"]);
  if (!listening.size) {
    chrome.webNavigation.onCommitted.addListener(newPage);
    chrome.tabs.onRemoved.addListener(tabGone);
  }
  listening.set(tabId, () => {
    chrome.webRequest.onSendHeaders.removeListener(onSend);
    chrome.webRequest.onErrorOccurred.removeListener(onError);
    chrome.webRequest.onResponseStarted.removeListener(onResponse);
  });
}

/** Hosts that never got a cookie from this tab can be asked over twice as many connections, see engine/net.js. */
function noteCookies(tabId, host, had) {
  const known = (tabState(tabId).cookies ??= {});
  if (known[host] === true || known[host] === had || (!(host in known) && Object.keys(known).length > 300)) return;
  known[host] = had;
  save();
}

function newPage({ tabId, frameId, documentLifecycle, timeStamp }) {
  const state = tabs[tabId];
  if (!state?.watched || frameId !== 0 || documentLifecycle === "prerender") return;
  // This can arrive after the new page's first finds, so only what is older than the page goes.
  state.items = Object.fromEntries(Object.entries(state.items).filter(([, item]) => item.at >= timeStamp));
  for (const key of ["player", "locked"]) if (!(state[key] >= timeStamp)) state[key] = 0;
  changed(tabId);
}

async function tabGone(tabId) {
  const job = jobs.find((j) => j.id === tabs[tabId]?.record);
  if (job?.status === "waiting") jobs = jobs.filter((j) => j !== job); // nothing was recorded yet
  await unwatch(tabId);
  delete tabs[tabId];
  changed();
}

/** Reloads the tab with Harbor listening from the first request on. */
async function watch(tabId) {
  await offscreen(); // keeps this script alive from here on
  const there = await chrome.scripting.getRegisteredContentScripts({ ids: SCRIPTS.map((s) => s.id) });
  if (!there.length) await chrome.scripting.registerContentScripts(SCRIPTS);
  Object.assign(tabState(tabId), { watched: true, seen: Date.now(), items: {}, player: 0, locked: 0 });
  listen(tabId);
  await chrome.tabs.reload(tabId);
  changed(tabId);
}

async function unwatch(tabId) {
  if (tabs[tabId]) tabs[tabId].watched = false;
  listening.get(tabId)?.();
  listening.delete(tabId);
  if (listening.size) return;
  chrome.webNavigation.onCommitted.removeListener(newPage);
  chrome.tabs.onRemoved.removeListener(tabGone);
  await chrome.scripting.unregisterContentScripts({ ids: SCRIPTS.map((s) => s.id) }).catch(() => {}); // not registered
}

// ---------- repeating the page's own headers ----------

const ruleHeaders = (headers = {}) =>
  Object.entries({ referer: headers.referer, origin: headers.origin }).map(([header, value]) => (value ? { header, operation: "set", value } : { header, operation: "remove" }));

const rule = (id, priority, condition, requestHeaders) => ({
  id,
  priority,
  condition: { initiatorDomains: [chrome.runtime.id], resourceTypes: ["xmlhttprequest"], ...condition },
  action: { type: "modifyHeaders", requestHeaders },
});

const extraHeaders = (headers) => Object.entries(headers?.extra ?? {}).map(([header, value]) => ({ header, operation: "set", value }));

/**
 * Each running download gets its page's headers on the hosts it uses. The newest one also gets the rest, because a
 * host can send it on to another one. Logins and custom headers only go to the site that got them before.
 */
let syncing = Promise.resolve();
const syncRules = () => (syncing = syncing.catch(() => {}).then(writeRules)); // one at a time, or the rule ids clash

async function writeRules() {
  const running = jobs.filter((j) => j.status === "running" && j.engine && j.kind !== "record");
  const addRules = running.flatMap((job, i) => {
    const extra = extraHeaders(job.headers);
    const own = /^https?:/.test(job.url) ? [new URL(job.url).hostname] : [];
    const hosts = [...new Set([...own, ...(job.hosts ?? [])])];
    return [
      ...(i === 0 ? [rule(1, 1, {}, ruleHeaders(job.headers))] : []),
      ...(hosts.length ? [rule(10 + i * 2, 2, { requestDomains: hosts }, ruleHeaders(job.headers))] : []),
      ...(extra.length && own.length ? [rule(11 + i * 2, 3, { requestDomains: own }, extra)] : []),
    ];
  });
  const old = await chrome.declarativeNetRequest.getSessionRules();
  await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: old.map((r) => r.id).filter((id) => id < 100), addRules });
}

let exactId = 100;
/** For one address, while a playlist is looked at. */
function allow(url, headers) {
  const id = (exactId = exactId >= 199 ? 100 : exactId + 1);
  return chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [id], addRules: [rule(id, 10, { urlFilter: `|${url}|` }, [...ruleHeaders(headers), ...extraHeaders(headers)])] });
}

// ---------- the hidden page ----------

let creating = null;
let lastAsk = 0;
async function offscreen(message) {
  lastAsk = Date.now();
  // hasDocument() already says yes while the page is still loading and can't hear anything, so everyone waits here.
  creating ??= (async () => {
    if (!(await chrome.offscreen.hasDocument()))
      await chrome.offscreen.createDocument({ url: "media/offscreen.html", reasons: ["BLOBS"], justification: "Downloads streams and builds one file from their parts." });
  })().finally(() => (creating = null));
  await creating;
  return message && chrome.runtime.sendMessage({ to: "off", ...message });
}

/** Lets go of what nobody uses any more; with nothing left, the hidden page closes and its memory is free. */
async function tidy() {
  const now = Date.now();
  for (const [id, state] of Object.entries(tabs)) {
    const busy = jobs.some((j) => j.tabId === Number(id) && active(j));
    if (state.watched && !busy && now - state.seen > WATCH_MS) await unwatch(Number(id));
  }
  if (jobs.some(active) || listening.size || looking.size || now - lastAsk < 30_000) return;
  await chrome.offscreen.closeDocument().catch(() => {}); // already closed
  chrome.downloads?.onChanged.removeListener(downloadChanged);
  tabs = {};
  save();
}

// ---------- downloads ----------

const active = (job) => !["done", "failed"].includes(job.status);

function update(id, change) {
  const job = jobs.find((j) => j.id === id);
  if (!job) return null;
  Object.assign(job, change);
  if (!active(job)) stopRecord(id);
  changed();
  return job;
}

/** The tab is no longer being recorded, so nothing listens to it any more and its next page loads normally. */
function stopRecord(id) {
  for (const [tabId, state] of Object.entries(tabs))
    if (state.record === id) {
      delete state.record;
      unwatch(Number(tabId));
      changed(Number(tabId));
    }
}

function newJob(change) {
  const job = { id: crypto.randomUUID(), at: Date.now(), status: "queued", ...change };
  if (!chrome.downloads.onChanged.hasListener(downloadChanged)) chrome.downloads.onChanged.addListener(downloadChanged);
  const old = jobs.filter((j) => !active(j)).slice(20);
  jobs = [job, ...jobs.filter((j) => !old.includes(j))];
  changed();
  return job;
}

async function pump() {
  // Live recordings can run for hours, so they don't hold up the rest.
  const busy = jobs.filter((j) => j.status === "running" && j.engine && !j.live && j.kind !== "record").length;
  const next = jobs.findLast((j) => j.status === "queued" && (j.live || busy < MAX_JOBS));
  if (!next) return;
  update(next.id, { status: "running", engine: true });
  try {
    await syncRules();
    await offscreen({ type: "run", job: next });
  } catch (error) {
    update(next.id, { status: "failed", error: error.message });
  }
  pump();
}

async function direct(job) {
  const filename = `${job.title}.${job.ext}`;
  update(job.id, { status: "running" }); // before any waiting, or pump() starts this one as well
  try {
    await offscreen(); // keeps this script alive until the download ends
    const downloadId = await chrome.downloads.download({ url: job.url, filename, conflictAction: "uniquify" });
    update(job.id, { downloadId });
    await follow(downloadId);
  } catch {
    retryInside(job.id);
  }
}

/** A download can end before we know its number, and then its event found no job. */
async function follow(id) {
  const [item] = await chrome.downloads.search({ id });
  if (item && item.state !== "in_progress") await downloadChanged({ id, state: { current: item.state }, error: { current: item.error }, mime: { current: item.mime } });
}

/**
 * Small files go to Chrome's own download first. It can't say which page it comes from, and some sites insist; ours
 * can. Bigger files start with ours, for its many connections, and fall back to Chrome's.
 */
function retryInside(id) {
  const job = jobs.find((j) => j.id === id);
  if (job?.tried) return update(id, { status: "failed", error: job.tried });
  update(id, { status: "queued", downloadId: undefined });
  pump();
}

async function downloadChanged({ id, state, error, mime }) {
  await ready();
  const job = jobs.find((j) => j.downloadId === id && active(j));
  if (!job) return;
  /** Chrome reports one failure in several events. Letting go of the id first makes sure only one starts the retry. */
  const instead = async (cleanUp) => {
    job.downloadId = undefined;
    await cleanUp().catch(() => {});
    await chrome.downloads.erase({ id });
    retryInside(job.id);
  };
  if (!job.engine && /^text\/html/.test(mime?.current ?? "")) {
    return instead(() => chrome.downloads.cancel(id));
  }
  if (state?.current === "interrupted") {
    const reason = error?.current ?? "";
    if (!job.engine && reason.startsWith("SERVER_")) return instead(async () => {});
    if (reason.startsWith("USER_")) jobs = jobs.filter((j) => j !== job);
    else update(job.id, { status: "failed", error: `Chrome could not save the file (${reason.toLowerCase().replaceAll("_", " ")}).` });
  } else if (state?.current === "complete") {
    const [item] = await chrome.downloads.search({ id });
    if (job.downloadId !== id) return;
    if (!job.engine && /^text\/html/.test(item?.mime ?? "")) {
      return instead(() => chrome.downloads.removeFile(id));
    }
    update(job.id, { status: "done", bytes: item?.fileSize || job.bytes, file: item?.filename.split(/[\\/]/).pop(), text: undefined });
  } else return;
  if (job.engine) offscreen({ type: "release", id: job.id }).catch(() => {});
  changed();
  pump();
}

async function start({ tabId, url, variant, audioOnly }) {
  const item = tabs[tabId]?.items[url];
  if (!item) return;
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  const title = titleFor(item, tab);
  if (item.kind === "blob") {
    const job = newJob({ kind: "blob", url, tabId, title, status: "running" });
    const frameId = item.frameId ?? 0;
    try {
      await chrome.scripting.executeScript({ target: { tabId, frameIds: [frameId] }, files: ["media/page.js"] }); // does nothing where it already runs
      await chrome.tabs.sendMessage(tabId, { to: "page", type: "save-blob", url, name: title }, { frameId });
    } catch {
      update(job.id, { status: "failed", error: "The page is gone. Open it again." });
    }
    return;
  }
  const picked = item.info?.variants?.find((v) => v.id === variant || v.url === variant) ?? item.info?.variants?.[0];
  const label = audioOnly ? "audio" : item.info?.variants?.length > 1 ? picked?.label : "";
  const job = newJob({
    kind: item.kind,
    url,
    text: item.text,
    base: item.base,
    ext: item.ext,
    headers: item.headers,
    bare: Object.entries(tabs[tabId].cookies ?? {}).filter(([, had]) => !had).map(([host]) => host),
    live: !!item.info?.live,
    tabId,
    title: safeName([title, label].filter(Boolean).join(" ")),
    label,
    audioOnly: !!audioOnly,
    variant: audioOnly && item.kind === "hls" ? soundOf(item.info?.variants) : picked && { id: picked.id, url: picked.url, audioUrl: picked.audioUrl },
  });
  if (item.kind === "file" && item.size && item.size < SMALL) direct(job);
  else pump();
}

/** For sound only: the separate sound track, or else a small quality that still has decent sound. */
function soundOf(variants) {
  if (!variants?.length) return undefined;
  const alone = variants.find((v) => v.audioOnly)?.url ?? variants[0].audioUrl;
  if (alone) return { url: alone };
  const small = variants.filter((v) => v.bandwidth >= 800_000).at(-1) ?? variants[0];
  return { url: small.url };
}

const GENERIC = /^(videoplayback|index|master|playlist|video|audio|media|stream|manifest|file|download|source|output|default|chunklist.*|main|hls|dash|[\da-f_-]{8,}|\d+p?)$/i;

function titleFor(item, tab) {
  const own = (item.name ?? "").replace(/\.[a-z0-9]{2,5}$/i, "");
  const page = (tab?.title ?? "").replace(/^\(\d+\)\s*/, "").replace(/\.(mp4|m4v|webm|mkv|mov|ts|mp3|m4a|ogg|wav|flac)$/i, "");
  const opened = tab?.url === item.url; // the file itself is open in the tab
  const files = Object.values(tabs[tab?.id]?.items ?? {}).filter((i) => i.kind === "file" && i.via !== "script").length;
  const meaningful = own && !GENERIC.test(own) && extOf(item.name);
  return safeName((opened || (item.kind === "file" && files > 1)) && meaningful ? own : page || own);
}

// ---------- recording what a blob: player gets ----------

async function record(tabId) {
  const tab = await chrome.tabs.get(tabId);
  const job = newJob({ kind: "record", tabId, title: safeName(tab.title ?? ""), status: "waiting" });
  tabState(tabId).record = job.id;
  await watch(tabId);
}

// ---------- messages ----------

const looking = new Set();
async function inspectAll(tabId) {
  const state = tabs[tabId];
  if (!state) return;
  // A failed look is tried again later: the site or the connection may just have been slow.
  const due = ({ info }) => !info || (info.error && Date.now() - info.at > 5000);
  const todo = Object.values(state.items).filter((i) => (i.kind === "hls" || i.kind === "dash") && due(i) && !looking.has(i.url));
  await Promise.all(
    todo.map(async (item) => {
      looking.add(item.url);
      const info = await offscreen({ type: "inspect", item }).catch((error) => ({ error: error.message }));
      looking.delete(item.url);
      if (tabs[tabId]?.items[item.url]) tabs[tabId].items[item.url].info = info && !info.error ? info : { error: info?.error ?? "No answer.", at: Date.now() };
      changed(tabId);
    }),
  );
}

const handlers = {
  // from pages
  player({ tabId }) {
    const state = tabState(tabId);
    state.player = Date.now();
    const job = jobs.find((j) => j.id === state.record);
    changed(tabId);
    return { record: job && active(job) ? job.id : null };
  },
  locked({ tabId }) {
    tabState(tabId).locked = Date.now();
    changed(tabId);
  },
  blob({ tabId, frameId, url, contentType, size }) {
    addItem(tabId, { url, kind: "blob", media: contentType.startsWith("audio") ? "audio" : "video", size, frameId, via: "element" });
  },
  playlist({ tabId, url, kind, text, base }, sender) {
    addItem(tabId, { url, kind, media: "video", ext: "mp4", text, base, via: "script", headers: { referer: `${new URL(base).origin}/`, origin: sender.origin } });
  },
  element({ tabId, frameId, url, duration, height, media, page }, sender) {
    const known = tabs[tabId]?.items[url];
    if (known) return addItem(tabId, { url, duration, height, media: known.kind === "file" ? media : known.media, via: "element" });
    if (url.startsWith("blob:")) return addItem(tabId, { url, kind: "blob", media, duration, height, frameId, via: "element" });
    if (!/^https?:/.test(url)) return;
    const what = classify(url) ?? { kind: "file", ext: media === "audio" ? "mp3" : "mp4", media };
    addItem(tabId, { url, ...what, duration, height, name: urlName(url), via: "element", headers: { referer: /^https?:/.test(page) ? `${new URL(page).origin}/` : undefined, origin: undefined, from: sender.origin } });
  },
  "blob-saved"({ tabId, url, ok }) {
    const job = jobs.find((j) => j.kind === "blob" && j.url === url && j.tabId === tabId && active(j));
    if (job) update(job.id, ok ? { status: "done" } : { status: "failed", error: "The page already threw this file away. Reload it and try again." });
  },

  // from the hidden page
  allow: ({ url, headers }) => allow(url, headers).then(() => true),
  progress({ id, bytes, fraction, time, stage, speed, connections }) {
    const job = jobs.find((j) => j.id === id);
    if (job && active(job) && job.status !== "saving") update(id, { status: "running", bytes, fraction, time, stage, speed, connections });
  },
  async hosts({ id, hosts }) {
    update(id, { hosts });
    await syncRules();
  },
  recorded({ id }) {
    stopRecord(id);
    return { title: jobs.find((j) => j.id === id)?.title };
  },
  async file({ id, url, ext, bytes }) {
    const job = update(id, { status: "saving", bytes, engine: true });
    if (!job) return void offscreen({ type: "release", id });
    if (job.kind === "record") {
      const tab = await chrome.tabs.get(job.tabId).catch(() => null);
      if (tab?.title) job.title = titleFor({}, tab); // the title from before the reload may have been "Loading…"
    }
    try {
      const downloadId = await chrome.downloads.download({ url, filename: `${job.title}.${ext}`, conflictAction: "uniquify" });
      update(id, { downloadId });
      await follow(downloadId);
    } catch (error) {
      update(id, { status: "failed", error: `Chrome could not save the file (${error.message}).` });
      offscreen({ type: "release", id });
    }
    return true;
  },
  failed({ id, error }) {
    const job = jobs.find((j) => j.id === id);
    if (job && active(job)) {
      if (job.kind === "file" && !job.tried) direct(update(id, { engine: false, tried: error, fraction: undefined, speed: 0 }));
      else update(id, { status: "failed", error });
    }
    pump();
  },
  hold: () => tidy(),

  // from the sidebar
  async list({ tab }) {
    if (!tabs[tab]?.watched) await scan(tab);
    const state = tabs[tab];
    if (state) state.seen = Date.now();
    inspectAll(tab);
    return {
      watched: !!state?.watched,
      items: state ? visible(Object.values(state.items), !!state.player).map(({ text, headers, ...item }) => item) : [],
      player: !!state?.player,
      locked: !!state?.locked,
      record: state?.record ?? null,
      jobs: jobs.map(({ text, headers, bare, hosts, ...job }) => job),
    };
  },
  start: (message) => start({ ...message, tabId: message.tab }),
  watch: ({ tab }) => watch(tab),
  async unwatch({ tab }) {
    await unwatch(tab);
    changed(tab);
  },
  record: ({ tab }) => record(tab),
  stop: ({ id }) => offscreen({ type: "stop", id }),
  async cancel({ id }) {
    const job = jobs.find((j) => j.id === id);
    if (!job) return;
    jobs = jobs.filter((j) => j !== job);
    stopRecord(id);
    if (job.downloadId !== undefined) await chrome.downloads.cancel(job.downloadId).catch(() => {});
    if (job.engine || job.kind === "record") offscreen({ type: "cancel", id }).catch(() => {});
    changed(job.tabId);
    pump();
  },
  clear({ id }) {
    jobs = jobs.filter((j) => (id ? j.id !== id : active(j)));
    changed();
  },
};

const FROM_PAGES = new Set(["player", "locked", "blob", "playlist", "element", "blob-saved"]);

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message.to !== "media" || !Object.hasOwn(handlers, message.type)) return;
  // Pages may only report what they found, and only in a tab that is watched; the rest comes from Harbor's own pages.
  const own = sender.url?.startsWith(OWN);
  if (own === FROM_PAGES.has(message.type)) return;
  if (!own) message = { ...message, tabId: sender.tab?.id, frameId: sender.frameId };
  if (!own && message.tabId === undefined) return;
  ready()
    .then(() => (own || tabs[message.tabId]?.watched || message.type === "blob-saved" ? handlers[message.type](message, sender) : null))
    .then((value) => reply(value ?? null))
    .catch((error) => {
      console.warn(message.type, error);
      reply({ error: error.message });
    });
  return true;
});
