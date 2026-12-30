// Browsers: the page of this tab, in the real engine of Safari, Chrome or Firefox. A phone or a tablet shows up right here
// in the sidebar, as pictures; a desktop gets a window of its own. The engines run in Harbor's native host
// (host/src/browsers.ts). The one behind the sidebar ends with it; the one behind a window belongs to window.js.
import { api, NATIVE_HOST } from "../shared.js";
import { button, copyButton, currentTab, make } from "./ui.js";

const NAMES = { safari: "Safari", chrome: "Chrome", firefox: "Firefox" };
const $ = (id) => document.getElementById(id);
const canvas = $("picture");
const forTests = new URLSearchParams(location.search);

let browser = NAMES[localStorage.browser] ? localStorage.browser : "safari";
let shape = ["desktop", "tablet", "phone"].includes(localStorage.shape) ? localStorage.shape : "phone";
let page = ""; // the address of the tab in view
let address = ""; // the address in the engine
let engines = null;
let windows = localStorage.windows !== "no"; // engines can open windows of their own on this computer
let size = { width: 402, height: 681 }; // of the page in the engine
let touch = false;
let running = ""; // "here", "window" or nothing
let starting = false;
let from = 0; // the tab the page came from
let onMac = ""; // the real Apple device in view
let shown = false; // this tab of the sidebar is in view

/** A desktop doesn't fit in a sidebar. A phone does, but can have a window too. */
const wantsWindow = () => windows && (shape === "desktop" || localStorage.apart === "yes");

// ---------- the native host: one for the sidebar, one for windows ----------

const links = { here: null, window: null };
const waiting = new Set(); // [type, resolve]
const next = (type, ms) => new Promise((resolve) => (waiting.add([type, resolve]), setTimeout(resolve, ms)));

function link(place) {
  if (links[place]) return links[place];
  const port = place === "window" ? api.runtime.connect({ name: "window" }) : api.runtime.connectNative(NATIVE_HOST);
  links[place] = port;
  port.onMessage.addListener((msg) => {
    for (const w of waiting) if (w[0] === msg.type) waiting.delete(w), w[1](msg);
    if (place === "window" && !["state", "engines", "opened", "setup"].includes(msg.type) && running !== "window" && !starting) return;
    on[msg.type]?.(msg, place);
  });
  port.onDisconnect.addListener((p) => {
    const why = p?.error?.message || api.runtime.lastError?.message || "";
    if (links[place] !== port) return; // let go on purpose
    links[place] = null;
    if (place === "here" || running === "window") gone(why);
  });
  if (place === "here") port.postMessage({ type: "browsers" });
  return port;
}
/** Starts the native host for one place, which answers with "engines". */
const wake = (place) => (place === "window" ? link(place).postMessage({ type: "browsers" }) : link(place));
const send = (msg) => link(running || (wantsWindow() ? "window" : "here")).postMessage(msg);

function gone(why = "") {
  rest();
  const missing = /not found|no such native|forbidden/i.test(why);
  note(missing ? "Harbor's helper isn't installed" : "Harbor's helper stopped", missing ? "These browsers run through a small program on this computer. Run host/install.sh once (see the README), then try again." : why || "Pick a browser to start it again.");
}

/** Ends what runs in one place, so its memory and its profile are free for the other. */
async function part(place) {
  const port = links[place];
  if (!port) return;
  const done = next("closed", 2500);
  port.postMessage({ type: "close" });
  await done;
  if (place === "window") return;
  links[place] = null;
  port.disconnect();
}

const on = {
  gone: (m) => gone(m.text),
  state(m) {
    if (!m.open && running === "window") rest(), note();
  },
  engines(m) {
    engines = m.engines;
    windows = m.windows;
    localStorage.windows = windows ? "yes" : "no";
    for (const [name, e] of Object.entries(engines)) setVersion(name, e.version);
    $("mac").classList.toggle("hidden", !m.lab);
    if (Object.values(engines).every((e) => e.ready)) $("setupText") && note();
  },
  setup(m) {
    if (m.error) return offerSetup(m.error);
    if (m.text && $("setupText")) $("setupText").textContent = m.text;
    if (m.part !== undefined && $("setupBar")) ($("setupBar").value = m.part), ($("setupSize").textContent = `of ${m.size}`);
  },
  opened(m, place) {
    ({ browser, shape, touch } = m);
    setVersion(m.browser, m.version);
    size = { width: m.width, height: m.height };
    running = place;
    $("screen").className = place === "here" ? shape : "hidden";
    fresh = true;
    if (place === "here" && !hasPicture) $("screen").classList.add("waiting");
    canvas.title = "";
    canvas.setAttribute("aria-label", `The page in ${NAMES[browser]}${m.device && ` on ${m.device}`}`);
    if (place === "window") starting = false;
    note();
    mark();
    fit();
  },
  size(m) {
    size = { width: m.width, height: m.height };
    fit();
  },
  frame: (m) => picture(m),
  loading: () => busy(true),
  page(m) {
    if (/^(https?|file):/.test(m.url)) address = m.url;
    if (document.activeElement !== $("url")) $("url").value = address;
    busy(m.loading);
    closeSelect();
    mark();
  },
  failed(m) {
    busy(false);
    log("error", m.text);
    note("The page didn't open", m.text, button("Try again", "btn", () => (note(), send({ type: "go", to: address }))), button("Close", "btn plain", () => note()));
  },
  stuck(m) {
    rest();
    note(`${NAMES[m.browser]} didn't start`, m.text, m.command && make("pre", "code", m.command), m.command && copyButton("Copy the command", "btn plain", m.command), button("Try again", "btn", () => openIn(m.browser)));
  },
  ended(m) {
    if (m.browser !== browser) return;
    rest();
    note(`${NAMES[m.browser]} stopped`, "The page may have been too heavy for it.", button("Start it again", "btn", () => openIn(m.browser, address)));
  },
  left(m) {
    if (m.browser === browser) rest(), note();
  },
  closed: () => (rest(), note()),
  asleep: () => running === "here" && !onMac && ($("screen").classList.add("waiting"), busy(false)),
  forgotten: () => (rest(), note("Cleared", "You are signed out in all three, and their cache is empty.", button("Close", "btn plain", () => note()))),
  error: (m) => log("error", m.text),
  clear: () => $("console").querySelector("ul").replaceChildren(),
  console: (m) => log(m.level, m.text, m.where),
  cursor: (m) => (canvas.style.cursor = m.value),
  copied: (m) => m.text && navigator.clipboard.writeText(m.text).catch(() => {}),
  select: (m) => showSelect(m),
  dialog(m) {
    const field = m.kind === "prompt" ? make("input", "input") : null;
    if (field) field.value = m.value;
    const answer = (accept) => (note(), send({ type: "answer", accept, text: field?.value }), canvas.focus());
    note(`${URL.canParse(address) ? new URL(address).host : "The page"} says`, m.message, field, button("OK", "btn", () => answer(true)), m.kind !== "alert" && button("Cancel", "btn plain", () => answer(false)));
    (field ?? $("note").querySelector(".btn")).focus();
  },
  files(m) {
    const field = make("input");
    field.type = "file";
    field.multiple = m.multiple;
    const give = (files) => (note(), send({ type: "files", files }), canvas.focus());
    field.addEventListener("change", async () => give(await Promise.all([...field.files].map(async (f) => ({ name: f.name, type: f.type, data: new Uint8Array(await f.arrayBuffer()).toBase64() })))));
    note("The page asks for a file", "", field, button("Cancel", "btn plain", () => give([])));
  },
  lab(m) {
    if (m.device !== onMac) return;
    if (m.error) return leaveMac(), note("The Mac didn't start", m.error, button("Close", "btn plain", () => note()));
    if (!m.page) return void ($("macText").textContent = m.text);
    note("Your device is ready", "It stays yours until you stop it or close the sidebar.", button("Open it larger, in a tab", "btn", () => api.tabs.create({ url: m.page })), button("Stop", "btn plain", () => leaveMac()));
    $("frame").src = m.page;
    $("frame").classList.remove("hidden");
  },
};

// ---------- what is on the page ----------

const busy = (yes) => document.getElementById("busy").classList.toggle("hidden", !yes || !shown);
const setVersion = (name, version) => (document.querySelector(`[data-browser="${name}"] small`).textContent = String(version ?? "").split(".").slice(0, name === "safari" ? 2 : 1).join("."));
const short = (url) => (URL.canParse(url) ? `${new URL(url).host}${new URL(url).pathname.replace(/\/$/, "")}` : url);
const sharp = () => localStorage.sharp === "yes";

function note(title, text, ...more) {
  if (!title && running === "window") {
    title = `${NAMES[browser]} is in its own window`;
    text = "It stays open when you close this sidebar.";
    // Safari's engine can't draw at a scale such as 133%: it is either smooth or sharp there.
    if (browser === "safari" && shape === "desktop" && devicePixelRatio % 1 && devicePixelRatio < 1.6) more = [button(sharp() ? "Smoother, less sharp" : "Sharper, less smooth", "btn plain", () => ((localStorage.sharp = sharp() ? "no" : "yes"), openIn(browser, address)))];
  }
  $("note").replaceChildren(...(title ? [make("h2", "", title), text && make("p", "muted", text), ...more].filter(Boolean) : []));
}

/** Nothing runs any more. */
function rest() {
  running = "";
  starting = hasPicture = false;
  $("screen").className = "hidden";
  busy(false);
  mark();
}

function log(level, text, where) {
  const list = $("console").querySelector("ul");
  list.querySelector(".none")?.remove();
  list.append(make("li", level === "error" ? "error" : level === "warning" ? "warning" : "", [make("span", "grow", text), where && make("small", "", where)]));
  while (list.children.length > 200) list.firstChild.remove();
}
new MutationObserver(() => {
  const errors = $("console").querySelectorAll(".error").length;
  $("errors").textContent = errors === 1 ? "1 error" : `${errors} errors`;
  $("errors").classList.toggle("hidden", !errors);
}).observe($("console").querySelector("ul"), { childList: true });

function mark() {
  const on = (running || starting) && !onMac;
  for (const b of document.querySelectorAll("[data-browser]")) {
    b.setAttribute("aria-pressed", String(!!on && b.dataset.browser === browser));
    b.toggleAttribute("data-starting", starting && b.dataset.browser === browser);
  }
  for (const b of document.querySelectorAll("[data-shape]")) b.setAttribute("aria-pressed", String(b.dataset.shape === shape));
  const elsewhere = on && page && !starting && short(page) !== short(address);
  $("launch").classList.toggle("small", !!on);
  $("lead").classList.toggle("hidden", !!on && !elsewhere);
  $("lead").firstElementChild.replaceChildren(...(page ? [on ? "This tab: " : "Open ", make("b", "", short(page)), on ? "" : " in"] : ["Open a web page in this window, then pick a browser."]));
  $("here").classList.toggle("hidden", !elsewhere);
  for (const b of document.querySelectorAll("[data-browser]")) b.disabled = !page && !address;
  $("running").classList.toggle("hidden", !on);
  $("more").classList.toggle("hidden", !on);
  $("extras").classList.toggle("hidden", !!on);
  if (!on) $("console").classList.add("hidden");
  $("own").classList.toggle("hidden", !windows || shape === "desktop");
  $("own").title = running === "window" ? "Show it here in the sidebar" : "Open it in a window of its own";
  $("own").setAttribute("aria-label", $("own").title);
  $("own").setAttribute("aria-pressed", String(running === "window"));
  $("mac").value = onMac;
}

function offerSetup(error) {
  const start = () => {
    const bar = make("progress");
    bar.id = "setupBar";
    const text = make("p", "", "Starting");
    text.id = "setupText";
    const of = make("small", "muted");
    of.id = "setupSize";
    note("Setting up the browsers", "", text, bar, of);
    const port = link("here");
    port.postMessage({ type: "setup" });
    next("engines", 1e9).then(() => (note(), openIn(browser)));
  };
  rest();
  note(error ? "The setup stopped" : "Set up the browsers, once", error || "Harbor downloads the engines of Safari and Firefox, about 200 MB, and uses the Chrome you have. They only run when you open one.", button(error ? "Try again" : "Download", "btn", start));
}

// ---------- opening ----------

function view() {
  const width = $("browsers").clientWidth - 20;
  // A desktop without a window: its page as large as usual, its picture as wide as the sidebar.
  if (shape === "desktop" && !wantsWindow()) return { width: 1280, height: 800, scale: (width / 1280) * devicePixelRatio };
  if (wantsWindow()) return { width: Math.round(screen.availWidth * 0.8), height: Math.round(screen.availHeight * 0.8) - 80, scale: devicePixelRatio, sharp: sharp() };
  return { width, height: Math.max(420, $("browsers").clientHeight - 142), scale: devicePixelRatio };
}

function complete(text) {
  const t = text.trim();
  if (!t || /^[a-z][a-z0-9+.-]*:\/\//i.test(t) || t.startsWith("about:")) return t;
  return `${/^(localhost|\d+\.\d+\.\d+\.\d+|\[|[^/]+\.(local|test|localhost)\b)/i.test(t) ? "http" : "https"}://${t}`;
}

let turn = 0;
async function openIn(name, url = page || address) {
  if (!url) return;
  leaveMac();
  const same = running && !starting && name === browser && (running === "window") === wantsWindow();
  address = url;
  from = (await currentTab())?.id ?? 0;
  localStorage.browser = browser = name;
  note();
  if (same) return void (busy(true), send({ type: "go", to: url }), mark());
  const mine = ++turn;
  starting = true;
  $("url").value = address;
  mark();
  busy(true);
  if (!engines) {
    const answer = next("engines", 8000);
    wake(wantsWindow() ? "window" : "here");
    await answer;
    if (!engines) return; // gone() has said why
  }
  if (mine !== turn) return;
  if (!Object.values(engines).every((e) => e.ready)) return offerSetup();
  const place = wantsWindow() ? "window" : "here";
  if (running && running !== place) {
    await part(running);
    starting = true;
    mark();
    busy(true);
  }
  if (place === "window" && links.here) await part("here"), (starting = true), mark(), busy(true);
  if (mine !== turn) return;
  running = running && place;
  $("console").querySelector("ul").replaceChildren();
  link(place).postMessage({ type: "open", browser, shape, own: place === "window", url: address, view: view(), ua: navigator.userAgent });
}

for (const b of document.querySelectorAll("[data-browser]")) b.addEventListener("click", () => openIn(b.dataset.browser, running || starting ? address : page || address));
$("here").addEventListener("click", () => openIn(browser, page));
$("consoleButton").addEventListener("click", () => {
  const shut = $("console").classList.toggle("hidden");
  $("consoleButton").setAttribute("aria-expanded", String(!shut));
  const list = $("console").querySelector("ul");
  if (!shut && !list.children.length) list.append(make("li", "none", "Nothing yet. Messages and errors of the page show up here."));
  if (!shut) $("console").scrollIntoView({ block: "end" });
});
for (const b of document.querySelectorAll("[data-shape]"))
  b.addEventListener("click", () => {
    if (shape === b.dataset.shape) return;
    const was = running || starting;
    localStorage.shape = shape = b.dataset.shape;
    mark();
    if (was) hasPicture && $("screen").classList.add("waiting"), reopen();
  });
/** Again, in another place or on another screen. */
function reopen() {
  const url = address;
  starting = true; // so it isn't taken for the same
  openIn(browser, url);
}
$("own").addEventListener("click", () => {
  localStorage.apart = running === "window" ? "no" : "yes";
  reopen();
});
$("quit").addEventListener("click", () => (turn++, part(running || "here").then(() => (rest(), note()))));
for (const b of document.querySelectorAll("[data-go]")) b.addEventListener("click", () => (note(), send({ type: "go", to: b.dataset.go })));
$("address").addEventListener("submit", (e) => {
  e.preventDefault();
  const to = complete($("url").value);
  if (!to) return;
  address = to;
  note();
  send({ type: "go", to });
  canvas.focus();
});
$("url").addEventListener("focus", () => $("url").select());
$("follow").checked = localStorage.follow === "yes";
$("follow").addEventListener("change", () => (localStorage.follow = $("follow").checked ? "yes" : "no"));
$("forget").addEventListener("click", async () => {
  if (running) await part(running);
  link("here").postMessage({ type: "forget" });
});

// ---------- real Apple devices, for those who have the device lab ----------

$("mac").addEventListener("change", () => ($("mac").value ? startMac($("mac").value) : leaveMac()));
async function startMac(device) {
  const url = page || address;
  if (!url) return void ($("mac").value = "");
  leaveMac();
  if (running) await part(running);
  onMac = device;
  address = url;
  mark();
  const text = make("p", "muted", "Asking for a machine…");
  text.id = "macText";
  note("Starting a real Apple device", "One of GitHub's Macs starts for you. A Mac takes 1 to 2 minutes, an iPhone or iPad 4 minutes or more. Keep this sidebar open.", text, button("Stop", "btn plain", () => leaveMac()));
  link("here").postMessage({ type: "lab", device, url });
}
function leaveMac() {
  if (!onMac) return;
  links.here?.postMessage({ type: "lab-stop", device: onMac });
  onMac = "";
  $("frame").src = "about:blank";
  $("frame").classList.add("hidden");
  note();
  mark();
}

// ---------- the picture ----------

const paper = canvas.getContext("bitmaprenderer");
let parts = [];
let drawing = Promise.resolve();
let hasPicture = false;
let fresh = false; // the next picture is the first of another engine
function picture({ data, more }) {
  parts.push(data);
  if (more) return;
  const whole = parts.length > 1 ? parts.join("") : data;
  parts = [];
  drawing = drawing.then(async () => {
    try {
      const bitmap = await createImageBitmap(new Blob([Uint8Array.fromBase64(whole)], { type: "image/jpeg" }));
      if (canvas.width !== bitmap.width || canvas.height !== bitmap.height) (canvas.width = bitmap.width), (canvas.height = bitmap.height);
      paper.transferFromImageBitmap(bitmap);
      if (running === "here" && (fresh || $("screen").classList.contains("waiting"))) {
        hasPicture = true;
        fresh = starting = false;
        $("screen").classList.remove("waiting");
        fit();
        mark();
        if (document.activeElement === document.body) canvas.focus();
      }
    } catch (e) {
      console.warn(e);
    }
    links.here?.postMessage({ type: "ack" });
  });
}

/** Shows the picture at the page's own size, or smaller when it doesn't fit. */
function fit() {
  if (running !== "here") return;
  const room = view();
  const zoom = shape === "desktop" ? ($("browsers").clientWidth - 20) / size.width : Math.min(1, room.width / size.width, room.height / size.height);
  canvas.style.width = `${size.width * zoom}px`;
  canvas.style.height = `${size.height * zoom}px`;
}

let resizing = 0;
new ResizeObserver(() => {
  clearTimeout(resizing);
  fit();
  resizing = setTimeout(() => running === "here" && shown && links.here?.postMessage({ type: "view", view: view() }), 200);
}).observe(document.body);

const inView = () => shown && !document.hidden;
let wasInView = false;
function look() {
  if (inView() === wasInView) return;
  wasInView = inView();
  if (running === "here") links.here?.postMessage({ type: wasInView ? "show" : "hide" });
}
document.addEventListener("visibilitychange", look);

// ---------- mouse, touch and keys ----------

const input = (k, more) => running === "here" && links.here?.postMessage({ type: "input", k, ...more });
const BUTTONS = ["left", "middle", "right"];
const at = (e) => {
  const r = canvas.getBoundingClientRect();
  return { x: ((e.clientX - r.left) / r.width) * size.width, y: ((e.clientY - r.top) / r.height) * size.height };
};

let move = null;
let finger = null; // on a phone or tablet the mouse is a finger: a press is a tap, a drag scrolls
let wheel = null;
let frame = 0;
function soon() {
  frame ||= requestAnimationFrame(() => {
    frame = 0;
    if (move) input("move", move);
    if (wheel) input("wheel", wheel);
    move = wheel = null;
  });
}
function scroll(point, dx, dy) {
  wheel = { ...point, dx: (wheel?.dx ?? 0) + dx, dy: (wheel?.dy ?? 0) + dy };
  soon();
}

canvas.addEventListener("mousedown", (e) => {
  e.preventDefault();
  canvas.focus();
  closeSelect();
  if (touch) return void (e.button === 0 && (finger = { ...at(e), start: at(e), moved: false }));
  input("down", { ...at(e), button: BUTTONS[e.button] ?? "left", clicks: Math.min(e.detail || 1, 3) });
});
addEventListener("mousemove", (e) => {
  if (finger) {
    const p = at(e);
    if (!finger.moved && Math.hypot(p.x - finger.start.x, p.y - finger.start.y) < 6) return;
    finger.moved = true;
    scroll(finger.start, finger.x - p.x, finger.y - p.y);
    Object.assign(finger, p);
  } else if (!touch && (e.target === canvas || e.buttons)) (move = at(e)), soon();
});
addEventListener("mouseup", (e) => {
  if (finger) {
    if (!finger.moved) input("tap", finger.start);
    finger = null;
  } else if (!touch && running) input("up", { ...at(e), button: BUTTONS[e.button] ?? "left", clicks: Math.min(e.detail || 1, 3) });
});
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
canvas.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? size.height : 1;
    scroll(at(e), e.deltaX * unit, e.deltaY * unit);
  },
  { passive: false },
);

const mod = (e) => e.ctrlKey || e.metaKey;
canvas.addEventListener("keydown", (e) => {
  if (e.isComposing || e.key === "Dead" || e.key === "Process") return;
  const key = e.key.toLowerCase();
  if (mod(e) && key === "v") return; // comes in as a paste
  if (mod(e) && (key === "c" || key === "x")) input("copy");
  if (/^F\d+$/.test(e.key) || (mod(e) && "ltwnr".includes(key) && !e.shiftKey)) return; // this browser's own
  e.preventDefault();
  input("key", { key: e.key });
});
canvas.addEventListener("keyup", (e) => input("keyup", { key: e.key }));
canvas.addEventListener("blur", () => ["Shift", "Control", "Alt", "Meta"].forEach((key) => input("keyup", { key })));
document.addEventListener("paste", (e) => {
  if (document.activeElement !== canvas) return;
  const text = e.clipboardData.getData("text/plain");
  if (text) input("text", { text });
});

// ---------- lists of a <select>, which a browser draws outside the page ----------

function closeSelect() {
  $("select").classList.add("hidden");
}
function showSelect({ x, y, width, value, options }) {
  const box = $("select");
  const zoom = canvas.clientWidth / size.width;
  let group = "";
  const rows = [];
  options.forEach((o, i) => {
    if (o.group !== group) rows.push(make("small", "", (group = o.group)));
    const b = button(o.label, "", () => (closeSelect(), send({ type: "pick", index: i }), canvas.focus()));
    b.disabled = o.off;
    b.setAttribute("role", "option");
    b.setAttribute("aria-selected", String(i === value));
    rows.push(b);
  });
  box.replaceChildren(...rows);
  box.classList.remove("hidden");
  box.style.minWidth = `${width * zoom}px`;
  box.style.left = `${Math.max(4, Math.min(x * zoom, canvas.clientWidth - box.offsetWidth - 4))}px`;
  const below = y * zoom + 4;
  box.style.top = `${below + box.offsetHeight > canvas.clientHeight ? Math.max(4, canvas.clientHeight - box.offsetHeight - 4) : below}px`;
  (box.querySelector('[aria-selected="true"]') ?? box.querySelector("button"))?.focus();
}
$("select").addEventListener("keydown", (e) => {
  const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (e.key === "Escape") return closeSelect(), canvas.focus();
  if (!step) return;
  e.preventDefault();
  const all = [...$("select").querySelectorAll("button:not(:disabled)")];
  all[(all.indexOf(document.activeElement) + step + all.length) % all.length]?.focus();
});


// ---------- for the sidebar ----------

async function readTab() {
  const tab = await currentTab();
  page = /^(https?|file):/.test(tab?.url ?? "") ? tab.url : (forTests.get("url") ?? "");
  mark();
  return tab;
}

export function open() {
  mark();
  return {
    /** Starting the helper takes a moment, so it is there by the time a browser is picked. The engines wait for that. */
    async show() {
      shown = true;
      look();
      await readTab();
      const state = next("state", 1000);
      link("window");
      await state;
      if (!running && !links.here) wake(wantsWindow() ? "window" : "here");
    },
    hide() {
      shown = false;
      look();
    },
    /** The tab went to another page, or another tab is in view. `loaded`: it has just loaded, maybe again. */
    async pageChanged(loaded) {
      const tab = await readTab();
      if (loaded && running && !starting && tab?.id === from && $("follow").checked && page) send({ type: "go", to: page === address ? "reload" : page });
    },
  };
}
