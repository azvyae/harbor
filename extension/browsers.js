// The Browsers page: one web page, in the real engine of Safari, Chrome or Firefox. The engines run in Harbor's native
// host (host/src/browsers.ts), which this page starts for itself; closing the page ends them and frees their memory.
import { api, NATIVE_HOST } from "./shared.js";
import { button, copyButton, make } from "./tools/ui.js";

const $ = (id) => document.getElementById(id);
const canvas = $("picture");
const NAMES = { safari: "Safari", chrome: "Chrome", firefox: "Firefox" };

let browser = NAMES[localStorage.browser] ? localStorage.browser : "safari";
let shape = ["desktop", "tablet", "phone"].includes(localStorage.shape) ? localStorage.shape : "desktop";
let address = new URLSearchParams(location.search).get("url") ?? "";
let engines = null;
let size = { width: 1280, height: 800 }; // of the page in the engine
let touch = false;
let running = false; // an engine shows its page
let windows = false; // engines can open windows of their own on this computer
let own = localStorage.own !== "no"; // the chosen place: a window of its own, or this tab
let apart = false; // the engine that runs now is in its own window
let onMac = ""; // the real Apple device in view

// ---------- the native host ----------

const port = api.runtime.connectNative(NATIVE_HOST);
const send = (msg) => port.postMessage(msg);
let gone = false;
port.onMessage.addListener((msg) => on[msg.type]?.(msg));
port.onDisconnect.addListener((p) => {
  gone = true;
  const why = p?.error?.message || api.runtime.lastError?.message || "";
  screen(false);
  note(/not found|no such native|forbidden/i.test(why) ? "Harbor's helper isn't installed" : "Harbor's helper stopped", /not found|no such native|forbidden/i.test(why) ? "Browsers run in a small program on this computer. Run host/install.sh once (see the README), then reload this page." : why || "Reload this page to start it again.", button("Reload", "btn", () => location.reload()));
});
send({ type: "browsers" });

const on = {
  engines(m) {
    engines = m.engines;
    windows = m.windows;
    $("own").classList.toggle("hidden", !windows);
    for (const [name, e] of Object.entries(engines)) setVersion(name, e.version);
    $("mac").classList.toggle("hidden", !m.lab);
    if (Object.values(engines).every((e) => e.ready)) {
      note();
      open();
    } else offerSetup();
  },
  setup(m) {
    if (m.error) return offerSetup(m.error);
    if (m.text) $("setupText").textContent = m.text;
    if (m.part !== undefined) ($("setupBar").value = m.part), ($("setupSize").textContent = `of ${m.size}`);
  },
  opened(m) {
    setVersion(m.browser, m.version);
    size = { width: m.width, height: m.height };
    touch = m.touch;
    $("screen").classList.remove("tablet", "phone");
    if (touch) $("screen").classList.add(shape);
    if (m.own) screen(false), (running = apart = true), note();
    else if (apart) screen(false), note(); // back in this tab: the first picture shows it
    canvas.title = "";
    canvas.setAttribute("aria-label", `The page in ${NAMES[m.browser]}${m.device && ` on ${m.device}`}`);
    fit();
  },
  size(m) {
    size = { width: m.width, height: m.height };
    fit();
  },
  frame: (m) => picture(m),
  loading: () => $("bar").classList.remove("hidden"),
  page(m) {
    if (/^(https?|file):/.test(m.url)) address = m.url;
    if (document.activeElement !== $("url")) $("url").value = address;
    document.title = `${m.title || address || "Browsers"} · ${NAMES[browser]}`;
    $("bar").classList.toggle("hidden", !m.loading);
    closeSelect();
  },
  failed(m) {
    $("bar").classList.add("hidden");
    log("error", m.text);
    note("The page didn't open", m.text, button("Try again", "btn", () => (note(), send({ type: "go", to: address }))), button("Close", "btn plain", () => note()));
  },
  stuck(m) {
    screen(false);
    note(`${NAMES[m.browser]} didn't start`, m.text, m.command && make("pre", "code", m.command), m.command && copyButton("Copy the command", "btn plain", m.command), button("Try again", "btn", () => (note(), open())));
  },
  ended: (m) => m.browser === browser && (screen(false), note(`${NAMES[m.browser]} stopped`, "The page may have been too heavy for it.", button("Start it again", "btn", () => (note(), open())))),
  left(m) {
    if (m.browser !== browser) return;
    screen(false);
    $("bar").classList.add("hidden");
    note(`You closed ${NAMES[browser]}'s window`, "It takes no memory any more.", button("Open it again", "btn", () => (note(), open())), button("Show it in this tab", "btn plain", () => place(false)));
  },
  asleep: () => screen(false),
  error: (m) => log("error", m.text),
  clear: () => $("console").firstElementChild.replaceChildren(),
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
    note();
    $("frame").src = m.page;
    $("frame").classList.remove("hidden");
  },
};

// ---------- what is on the page ----------

function note(title, text, ...more) {
  if (!title && apart) {
    title = `${NAMES[browser]} is in its own window`;
    text = "There it is as smooth as your screen. This page is its remote control: pick another browser, screen or address above. Closing this page or that window ends it.";
    more = [button("Show it in this tab", "btn plain", () => place(false))];
    // Safari's engine can't draw at a scale such as 133%: it is either smooth or sharp there.
    if (browser === "safari" && shape === "desktop" && devicePixelRatio % 1 && devicePixelRatio < 1.6) more.unshift(button(sharp() ? "Smoother, less sharp" : "Sharper, less smooth", "btn plain", () => ((localStorage.sharp = sharp() ? "no" : "yes"), open())));
  }
  $("note").replaceChildren(...(title ? [make("h2", "", title), text && make("p", "", text), ...more].filter(Boolean) : []));
}
const sharp = () => localStorage.sharp === "yes";
const setVersion = (name, version) => (document.querySelector(`[data-browser="${name}"] .mono`).textContent = String(version ?? "").split(".").slice(0, name === "safari" ? 2 : 1).join("."));

function screen(show) {
  running = show;
  apart = false;
  $("screen").classList.toggle("hidden", !show);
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
    send({ type: "setup" });
  };
  note(error ? "The setup stopped" : "Set up the browsers, once", error || "Harbor downloads the engines of Safari (WebKit) and Firefox, about 200 MB, and uses the Chrome you have. They only run while this page is open.", button(error ? "Try again" : "Download", "btn", start));
}

function log(level, text, where) {
  const list = $("console").firstElementChild;
  list.querySelector(".none")?.remove();
  const row = make("li", level === "error" ? "error" : level === "warning" ? "warning" : "", [make("span", "", text), where && make("small", "", where)]);
  list.append(row);
  while (list.children.length > 300) list.firstChild.remove();
  if (!$("console").classList.contains("hidden")) row.scrollIntoView({ block: "nearest" });
}
new MutationObserver(() => {
  const errors = $("console").querySelectorAll(".error").length;
  $("consoleButton").textContent = errors ? `Console (${errors})` : "Console";
}).observe($("console").firstElementChild, { childList: true });

function mark() {
  for (const b of document.querySelectorAll("[data-browser]")) b.setAttribute("aria-pressed", String(b.dataset.browser === browser && !onMac));
  for (const b of document.querySelectorAll("[data-shape]")) b.setAttribute("aria-pressed", String(b.dataset.shape === shape));
  $("mac").value = onMac;
  $("own").setAttribute("aria-pressed", String(own));
  $("own").title = own ? "In a window of its own, as smooth as your screen. Click to show it in this tab." : "In this tab, as pictures. Click for a window of its own, as smooth as your screen.";
  $("own").setAttribute("aria-label", "In a window of its own");
}

/** Moves the page to a window of its own, or back into this tab. */
function place(inWindow) {
  localStorage.own = inWindow ? "yes" : "no";
  own = inWindow;
  if (running && !apart) screen(false); // the tab would show a picture that stands still
  note();
  open();
}

// ---------- opening ----------

const view = () => {
  const pad = shape === "desktop" ? 0 : 28;
  return { width: Math.max(320, Math.floor($("stage").clientWidth - pad)), height: Math.max(240, Math.floor($("stage").clientHeight - pad)), scale: devicePixelRatio, sharp: sharp() };
};

function complete(text) {
  const t = text.trim();
  if (!t || /^[a-z][a-z0-9+.-]*:\/\//i.test(t) || t.startsWith("about:")) return t;
  return `${/^(localhost|\d+\.\d+\.\d+\.\d+|\[|[^/]+\.(local|test|localhost)\b)/i.test(t) ? "http" : "https"}://${t}`;
}

function open() {
  mark();
  $("url").value = address;
  if (!engines || gone || onMac) return;
  if (!address) {
    note("Which page?", "Type its address above. Pages on this computer, such as localhost:5173, work too.");
    return $("url").focus();
  }
  $("bar").classList.remove("hidden");
  closeSelect();
  send({ type: "open", browser, shape, own: own && windows, url: address, view: view(), ua: navigator.userAgent });
}

for (const b of document.querySelectorAll("[data-browser]"))
  b.addEventListener("click", () => {
    leaveMac();
    if (browser === b.dataset.browser && running) return;
    localStorage.browser = browser = b.dataset.browser;
    note();
    open();
  });
for (const b of document.querySelectorAll("[data-shape]"))
  b.addEventListener("click", () => {
    if (shape === b.dataset.shape) return;
    localStorage.shape = shape = b.dataset.shape;
    open();
  });
for (const b of document.querySelectorAll("[data-go]")) b.addEventListener("click", () => (note(), send({ type: "go", to: b.dataset.go })));
$("address").addEventListener("submit", (e) => {
  e.preventDefault();
  address = complete($("url").value);
  if (!address) return;
  note();
  if (running && !onMac) send({ type: "go", to: address });
  else if (onMac) startMac(onMac);
  else open();
  canvas.focus();
});
$("own").addEventListener("click", () => (leaveMac(), place(!own)));
$("url").addEventListener("focus", () => $("url").select());
$("consoleButton").addEventListener("click", () => {
  const shut = $("console").classList.toggle("hidden");
  $("consoleButton").setAttribute("aria-expanded", String(!shut));
  if (!shut && !$("console").querySelector("li")) $("console").firstElementChild.append(make("li", "none", "Nothing yet. Messages and errors of the page show up here."));
});

// ---------- real Apple devices, for those who have the device lab ----------

$("mac").addEventListener("change", () => ($("mac").value ? startMac($("mac").value) : leaveMac()));
function startMac(device) {
  if (!address) return leaveMac(), open();
  if (onMac && onMac !== device) send({ type: "lab-stop", device: onMac });
  onMac = device;
  mark();
  screen(false);
  $("bar").classList.add("hidden");
  $("frame").classList.add("hidden");
  send({ type: "hide", after: 0 }); // the engine isn't needed meanwhile
  const text = make("p", "muted", "Asking for a machine…");
  text.id = "macText";
  note("Starting a real Apple device", "One of GitHub's Macs starts for you. A Mac takes 1 to 2 minutes, an iPhone or iPad 4 minutes or more.", text, button("Stop", "btn plain", () => (leaveMac(), open())));
  send({ type: "lab", device, url: address });
}
function leaveMac() {
  if (!onMac) return;
  send({ type: "lab-stop", device: onMac });
  onMac = "";
  running = false;
  $("frame").src = "about:blank";
  $("frame").classList.add("hidden");
  note();
  mark();
}

// ---------- the picture ----------

const paper = canvas.getContext("bitmaprenderer");
let parts = [];
let drawing = Promise.resolve();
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
      if (!running && !onMac) screen(true), fit(), document.activeElement === document.body && canvas.focus();
    } catch (e) {
      console.warn(e);
    }
    send({ type: "ack" });
  });
}

/** Shows the picture at the page's own size, or smaller when it doesn't fit. */
function fit() {
  const room = view();
  const zoom = Math.min(1, room.width / size.width, room.height / size.height);
  canvas.style.width = `${size.width * zoom}px`;
  canvas.style.height = `${size.height * zoom}px`;
}

let resizing = 0;
new ResizeObserver(() => {
  clearTimeout(resizing);
  fit();
  resizing = setTimeout(() => running && send({ type: "view", view: view() }), 200);
}).observe($("stage"));

document.addEventListener("visibilitychange", () => {
  if (!engines || onMac || gone) return;
  send({ type: document.hidden ? "hide" : "show" });
});

// ---------- mouse, touch and keys ----------

const input = (k, more) => send({ type: "input", k, ...more });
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
canvas.addEventListener("blur", () => ["Shift", "Control", "Alt", "Meta"].forEach((key) => !gone && running && input("keyup", { key })));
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

mark();
$("url").value = address;
