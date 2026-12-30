// Matches what a page shows against the technology list. Pure functions, no browser calls.
// The list is the open one of github.com/enthec/webappanalyzer (GPL-3.0), in Wappalyzer's format. Harbor doesn't ship
// it: tech-worker.js fetches it when the user first opens Tech.

const KEEP = ["cats", "website", "scriptSrc", "scripts", "js", "dom", "meta", "headers", "cookies", "html", "url", "text", "css", "xhr", "implies", "requires", "requiresCategory", "excludes"];

/** Only what matching needs: a third of the list. */
export const slim = (list) => Object.fromEntries(Object.entries(list).map(([name, t]) => [name, Object.fromEntries(KEEP.filter((k) => t[k] !== undefined).map((k) => [k, t[k]]))]));

const listOf = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

/** "nginx(?:/([\\d.]+))?\\;version:\\1\\;confidence:50" -> { regex, version, confidence }. An empty pattern matches anything. */
export function parsePattern(pattern) {
  const [source, ...tags] = String(pattern).split("\\;");
  const out = { regex: null, version: "", confidence: 100 };
  for (const tag of tags) {
    const at = tag.indexOf(":");
    if (tag.slice(0, at) === "version") out.version = tag.slice(at + 1);
    else if (tag.slice(0, at) === "confidence") out.confidence = Number(tag.slice(at + 1)) || 0;
  }
  if (source)
    try {
      out.regex = new RegExp(source, "i");
    } catch {
      return null; // a pattern this engine can't read
    }
  return out;
}

/** Fills \1 and \1?yes:no with what the pattern caught. */
export function versionOf(template, match) {
  if (!template) return "";
  let out = template;
  for (let i = 1; i < 10; i++) {
    const got = match?.[i] ?? "";
    out = out.replace(new RegExp(`\\\\${i}\\?([^:]*):(.*)$`), got ? "$1" : "$2").replaceAll(`\\${i}`, got);
  }
  out = out.trim();
  return /^\d[\w.+-]*$/.test(out) && out.length <= 20 ? out : "";
}

/** dom rules come as a selector, a list of selectors, or { selector: { exists, text, attributes, properties } }. */
export const domRules = (dom) => listOf(dom).flatMap((d) => (typeof d === "string" ? [[d, { exists: "" }]] : Object.entries(d)));

/** What the page has to be asked for: the selectors, with the attributes and properties their rules look at, and the script variables. */
export function questions(list) {
  const selectors = {};
  const chains = new Set();
  for (const t of Object.values(list)) {
    for (const [selector, rule] of domRules(t.dom)) {
      const q = (selectors[selector] ??= { attributes: [], properties: [] });
      if (rule.text !== undefined) q.text = true;
      q.attributes = [...new Set([...q.attributes, ...Object.keys(rule.attributes ?? {})])];
      q.properties = [...new Set([...q.properties, ...Object.keys(rule.properties ?? {})])];
    }
    for (const chain of Object.keys(t.js ?? {})) chains.add(chain);
  }
  return { selectors, chains: [...chains] };
}

/**
 * page: { url, html, text, css, scripts, scriptSrc: [], xhr: [], meta: { name: [] }, headers: { name: value },
 * cookies: { name: value }, js: { chain: value }, dom: { selector: [{ text, attributes, properties }] } }
 * Returns [{ name, version, confidence, website, cats, implied }].
 */
export function detect(list, page) {
  const found = new Map();
  const counted = new Set(); // a rule counts once, however many scripts or elements fit it
  const hit = (name, confidence, version = "", implied = false, rule = "") => {
    const f = found.get(name) ?? { name, version: "", confidence: 0, implied };
    if (!counted.has(`${name} ${rule}`)) f.confidence = Math.min(100, f.confidence + confidence);
    counted.add(`${name} ${rule}`);
    if (version.length > f.version.length) f.version = version;
    f.implied &&= implied;
    found.set(name, f);
  };
  const test = (name, pattern, value) => {
    if (value === undefined || value === null) return;
    const p = parsePattern(pattern);
    if (!p) return;
    const match = p.regex ? p.regex.exec(value) : [];
    if (match) hit(name, p.confidence, versionOf(p.version, match), false, pattern);
  };
  const lower = (o) => Object.fromEntries(Object.entries(o ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
  const headers = lower(page.headers);
  const meta = lower(page.meta);
  const cookieNames = Object.keys(page.cookies ?? {});

  for (const [name, t] of Object.entries(list)) {
    for (const key of ["url", "html", "text", "css", "scripts"]) if (t[key] && page[key]) for (const p of listOf(t[key])) test(name, p, page[key]);
    for (const key of ["scriptSrc", "xhr"]) if (t[key]) for (const p of listOf(t[key])) for (const v of page[key] ?? []) test(name, p, v);
    for (const [k, p] of Object.entries(t.headers ?? {})) test(name, p, headers[k.toLowerCase()]);
    for (const [k, p] of Object.entries(t.meta ?? {})) for (const one of listOf(p)) for (const v of meta[k.toLowerCase()] ?? []) test(name, one, v);
    for (const [k, p] of Object.entries(t.cookies ?? {})) {
      // Names may end in a star, such as _ga_*.
      const keys = k.includes("*") ? cookieNames.filter((c) => c.startsWith(k.split("*")[0])) : [k];
      for (const c of keys) test(name, p, page.cookies?.[c]);
    }
    for (const [chain, p] of Object.entries(t.js ?? {})) if (Object.hasOwn(page.js ?? {}, chain)) test(name, p, page.js[chain]);
    for (const [selector, rule] of domRules(t.dom))
      for (const el of page.dom?.[selector] ?? []) {
        if (rule.exists !== undefined) test(name, rule.exists, "");
        if (rule.text !== undefined) test(name, rule.text, el.text);
        for (const kind of ["attributes", "properties"]) for (const [k, p] of Object.entries(rule[kind] ?? {})) test(name, p, el[kind]?.[k]);
      }
  }

  const drop = (name) => found.delete(name);
  for (const name of [...found.keys()]) for (const x of listOf(list[name].excludes)) drop(x.split("\\;")[0]);
  // Some rules only count next to another technology or kind of technology, such as a theme next to its shop.
  const has = (name) => found.has(name);
  for (const name of [...found.keys()]) {
    const { requires, requiresCategory } = list[name];
    if (requires && !listOf(requires).some((r) => has(r.split("\\;")[0]))) drop(name);
    else if (requiresCategory && !listOf(requiresCategory).some((c) => [...found.keys()].some((f) => f !== name && list[f].cats.includes(Number(c))))) drop(name);
  }
  for (let again = true; again; ) {
    again = false;
    for (const f of [...found.values()])
      for (const implied of listOf(list[f.name]?.implies)) {
        const { confidence, version } = parsePattern("\\;" + implied.split("\\;").slice(1).join("\\;")) ?? {};
        const name = implied.split("\\;")[0];
        if (has(name) || !list[name]) continue;
        hit(name, Math.min(f.confidence, confidence ?? 100), versionOf(version ?? "", []), true);
        again = true;
      }
  }
  return [...found.values()].map((f) => ({ ...f, website: list[f.name].website, cats: list[f.name].cats }));
}
