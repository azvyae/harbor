// Tech: what a page is built with, like Wappalyzer. The page is read once and matched on this computer; nothing about
// it is sent anywhere.
import { copyButton, inPage, make } from "./ui.js";

/** Runs in the page: everything the rules look at except script variables. */
async function pageEvidence(selectors) {
  const cap = (s, n) => (s.length > n ? s.slice(0, n) : s);
  const loaded = performance.getEntriesByType("resource");
  const unique = (a) => [...new Set(a)];
  const meta = {};
  for (const m of document.querySelectorAll("meta")) {
    const key = m.getAttribute("name") || m.getAttribute("property") || m.getAttribute("http-equiv");
    if (key) (meta[key.toLowerCase()] ??= []).push(m.getAttribute("content") ?? "");
  }
  const cookies = {};
  try {
    for (const c of document.cookie.split("; ")) if (c) cookies[c.split("=")[0]] = c.slice(c.indexOf("=") + 1);
  } catch {} // a sandboxed page
  let css = "";
  for (const s of document.querySelectorAll("style")) if (css.length < 200_000) css += s.textContent;
  for (const sheet of document.styleSheets) {
    if (css.length >= 200_000) break;
    try {
      if (sheet.href) for (const r of sheet.cssRules) if (css.length < 200_000) css += r.cssText;
    } catch {} // of another site
  }
  const dom = {};
  for (const [selector, want] of Object.entries(selectors)) {
    let els;
    try {
      els = document.querySelectorAll(selector);
    } catch {
      continue; // a selector this browser can't read
    }
    if (els.length)
      dom[selector] = [...els].slice(0, 20).map((el) => ({
        text: want.text ? cap(el.textContent ?? "", 2000) : undefined,
        attributes: Object.fromEntries(want.attributes.filter((a) => el.hasAttribute(a)).map((a) => [a, el.getAttribute(a)])),
      }));
  }
  let headers = {};
  if (/^https?:/.test(location.protocol))
    try {
      const r = await fetch(location.href, { cache: "force-cache", signal: AbortSignal.timeout(6000) });
      headers = Object.fromEntries(r.headers);
      r.body?.cancel().catch(() => {});
    } catch {}
  return {
    url: location.href,
    html: cap(document.documentElement.outerHTML, 500_000),
    text: cap(document.body?.innerText ?? "", 50_000),
    css: cap(css, 200_000),
    scripts: cap([...document.scripts].filter((s) => !s.src).map((s) => s.textContent).join("\n"), 300_000),
    scriptSrc: unique([...[...document.scripts].map((s) => s.src), ...loaded.filter((e) => e.initiatorType === "script" || /\.m?js($|\?)/.test(e.name)).map((e) => e.name)].filter(Boolean)).slice(0, 300),
    xhr: unique(loaded.filter((e) => e.initiatorType === "fetch" || e.initiatorType === "xmlhttprequest" || e.initiatorType === "beacon").map((e) => new URL(e.name).hostname)).slice(0, 100),
    meta,
    cookies,
    headers,
    dom,
  };
}

/** Runs among the page's own scripts: which of their variables exist, and their value when it can hold a version. */
function pageVariables(chains) {
  const out = {};
  for (const chain of chains)
    try {
      let v = window;
      for (const part of chain.split(".")) {
        if (v == null || !(part in Object(v))) throw 0;
        v = v[part];
      }
      if (v == null || (v instanceof Element && !chain.includes("."))) continue; // window.foo of an element with id foo
      out[chain] = typeof v === "string" || typeof v === "number" || typeof v === "boolean" ? String(v).slice(0, 200) : "";
    } catch {}
  return out;
}

export async function open(root, tab) {
  const worker = new Worker(new URL("tech-worker.js", import.meta.url), { type: "module" });
  const answer = (type) =>
    new Promise((resolve, reject) => {
      worker.onerror = (e) => reject(new Error(e.message || "The list couldn't be read."));
      worker.onmessage = ({ data }) => {
        if (data.type === "error") reject(new Error(data.error));
        else if (data.type === "fetching") root.replaceChildren(make("p", "muted busy", "Getting the technology list from GitHub. This happens once a month."));
        else if (data.type === type) resolve(data);
      };
    });
  try {
    worker.postMessage({ type: "load" });
    const { selectors, chains, count } = await answer("questions");
    const [page, js] = await Promise.all([inPage(tab.id, pageEvidence, [selectors]), inPage(tab.id, pageVariables, [chains], "MAIN").catch(() => ({}))]);
    worker.postMessage({ type: "match", page: { ...page, js } });
    const { found, cats } = await answer("found");
    draw(root, found, cats, count);
  } finally {
    worker.terminate();
  }
}

function draw(root, found, cats, count) {
  const note = make("p", "muted foot", `Checked against ${count.toLocaleString("en")} technologies from the open webappanalyzer list. Only what the page shows can be found, so what runs on the server may be missing.`);
  if (!found.length) return root.replaceChildren(make("p", "card", "Nothing known found on this page."), note);
  // Each technology once, under its most telling category.
  const groups = new Map();
  for (const f of found.toSorted((a, b) => b.confidence - a.confidence || a.name.localeCompare(b.name))) {
    const cat = f.cats.toSorted((a, b) => (cats[a]?.[1] ?? 99) - (cats[b]?.[1] ?? 99))[0];
    const name = cats[cat]?.[0] ?? "Other";
    if (!groups.has(name)) groups.set(name, { order: cats[cat]?.[1] ?? 99, items: [] });
    groups.get(name).items.push(f);
  }
  const sorted = [...groups].sort(([a, x], [b, y]) => x.order - y.order || a.localeCompare(b));
  const row = (f) => {
    const link = make("a", "grow cut", f.name);
    link.href = f.website;
    link.target = "_blank";
    link.rel = "noreferrer";
    const li = make("li", "row", [link, f.version && make("span", "mono", f.version)]);
    if (f.confidence < 100 || f.implied) li.append(make("span", "pill rejected", f.implied ? "Comes with it" : `${f.confidence}% sure`));
    return li;
  };
  const text = sorted.map(([name, g]) => `${name}: ${g.items.map((f) => [f.name, f.version].filter(Boolean).join(" ")).join(", ")}`).join("\n");
  root.replaceChildren(
    ...sorted.map(([name, g]) => make("section", "card tight", [make("h2", "", name), make("ul", "list", g.items.map(row))])),
    copyButton("Copy the list", "btn plain", text),
    note,
  );
}
