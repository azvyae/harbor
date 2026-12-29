// Small helpers the menu and its tools share.
import { api } from "../shared.js";

export function make(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (Array.isArray(content)) node.append(...content.filter((c) => c != null && c !== false));
  else if (content !== undefined) node.textContent = content;
  return node;
}

export function button(label, className, onclick) {
  const node = make("button", className, label);
  node.type = "button";
  node.addEventListener("click", onclick);
  return node;
}

/** The tab the menu was opened on. Tests open the menu in a tab of its own and name the tab in the address. */
export async function currentTab() {
  const id = Number(new URLSearchParams(location.search).get("tab"));
  if (id) return api.tabs.get(id).catch(() => null);
  return (await api.tabs.query({ active: true, currentWindow: true }))[0] ?? null;
}

/** Runs a self-contained function in the page. The click on Harbor's button lets it into this tab only. */
export async function inPage(tabId, func, args = [], world = "ISOLATED") {
  const [r] = await api.scripting.executeScript({ target: { tabId }, func, args, world, injectImmediately: true });
  if (r?.error) throw new Error(r.error.message ?? String(r.error));
  return r?.result;
}

/** A button that copies text and says so. */
export function copyButton(label, className, text) {
  const node = button(label, className, async () => {
    await navigator.clipboard.writeText(typeof text === "function" ? text() : text);
    node.textContent = "Copied";
    setTimeout(() => (node.textContent = label), 1500);
  });
  return node;
}

/** One line of a checklist. state: ok, warn or bad. */
export function checkRow(state, title, detail) {
  const mark = make("span", `mark ${state}`, { ok: "✓", warn: "!", bad: "✕" }[state]);
  mark.setAttribute("aria-label", { ok: "Fine", warn: "Could be better", bad: "Missing or wrong" }[state]);
  return make("li", "check", [mark, make("div", "grow", [make("b", "", title), make("p", "muted", detail)])]);
}
