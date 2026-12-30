// A browser in a window of its own (host/src/browsers.ts) stays open when the sidebar closes. So its native host belongs
// to the background script, and every open sidebar listens in. Without a window and without a sidebar it ends.
import { api, NATIVE_HOST } from "./shared.js";

let host = null;
let open = false; // a window is there, or on its way
const panels = new Set();
const seen = new Map(); // the last message of each kind, for a sidebar that opens later
let log = [];

const tell = (msg) => {
  for (const p of panels) p.postMessage(msg);
};

function stop() {
  host?.disconnect();
  host = null;
  open = false;
  seen.clear();
  log = [];
}

function start() {
  host = api.runtime.connectNative(NATIVE_HOST);
  host.onMessage.addListener((msg) => {
    if (["engines", "opened", "page"].includes(msg.type)) seen.set(msg.type, msg);
    if (msg.type === "clear") log = [];
    if (msg.type === "console") log = [...log, msg].slice(-100);
    if (["left", "ended", "stuck", "closed"].includes(msg.type)) (open = false), seen.delete("opened"), seen.delete("page");
    tell(msg);
    if (!open && !panels.size) stop();
  });
  host.onDisconnect.addListener((p) => {
    const text = p?.error?.message || api.runtime.lastError?.message || "";
    stop();
    tell({ type: "gone", text });
  });
}

api.runtime.onConnect.addListener((panel) => {
  if (panel.name !== "window" || !panel.sender?.url?.startsWith(api.runtime.getURL(""))) return;
  panels.add(panel);
  for (const type of ["engines", "opened", "page"]) if (seen.has(type)) panel.postMessage(seen.get(type));
  for (const line of log) panel.postMessage(line);
  panel.postMessage({ type: "state", open });
  panel.onMessage.addListener((msg) => {
    if (msg.type === "browsers" && seen.has("engines")) return;
    if (msg.type === "open") open = true;
    if (!host) start(), host.postMessage({ type: "browsers" });
    host.postMessage(msg);
  });
  panel.onDisconnect.addListener(() => {
    panels.delete(panel);
    if (!open && !panels.size) stop();
  });
});
