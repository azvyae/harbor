// Open Graph: how a page looks when it is shared, and what is missing. Reads the page once, in the menu, on a click.
import { button, checkRow, copyButton, inPage, make } from "./ui.js";

/** Runs in the page: what is in its head now, and what a crawler that runs no scripts gets from the server. */
async function pageHead() {
  const read = (doc) => ({
    title: doc.querySelector("title")?.textContent.trim() ?? "",
    metas: [...doc.querySelectorAll("meta")].map((m) => [(m.getAttribute("property") || m.getAttribute("name") || "").toLowerCase(), m.getAttribute("content") ?? ""]).filter(([k]) => k),
  });
  const abs = (el, name) => (el?.getAttribute(name) ? new URL(el.getAttribute(name), document.baseURI).href : "");
  const types = [];
  for (const s of document.querySelectorAll('script[type="application/ld+json"]'))
    try {
      const walk = (v) => (Array.isArray(v) ? v.forEach(walk) : v && typeof v === "object" && (v["@graph"] ? walk(v["@graph"]) : v["@type"] && types.push([].concat(v["@type"]).join(", "))));
      walk(JSON.parse(s.textContent));
    } catch {
      types.push("(broken JSON)");
    }
  const icon = [...document.querySelectorAll("link[rel]")].find((l) => /(^|\s)icon(\s|$)/i.test(l.rel));
  const page = {
    ...read(document),
    url: location.href,
    lang: document.documentElement.lang,
    canonical: abs(document.querySelector('link[rel="canonical"]'), "href"),
    icon: abs(icon, "href"),
    h1: [...document.querySelectorAll("h1")].map((h) => h.innerText.trim()).filter(Boolean),
    types,
  };
  if (!/^https?:/.test(location.protocol)) return page;
  try {
    const r = await fetch(location.href, { credentials: "omit", cache: "no-store", headers: { accept: "text/html" }, signal: AbortSignal.timeout(8000) });
    page.status = r.status;
    page.robotsHeader = r.headers.get("x-robots-tag") ?? "";
    page.raw = read(new DOMParser().parseFromString(await r.text(), "text/html"));
  } catch {}
  return page;
}

const first = (metas, ...keys) => {
  for (const key of keys) {
    const hit = metas.find(([k, v]) => k === key && v.trim());
    if (hit) return hit[1].trim();
  }
  return "";
};
const host = (url) => (URL.canParse(url) ? new URL(url).hostname.replace(/^www\./, "") : url);
const absolute = (url, base) => (url && URL.canParse(url, base) ? new URL(url, base).href : "");

const TAGS = [
  ["og:title", "Required: the title shown in shares.", true],
  ["og:description", "Required: the description shown in shares.", true],
  ["og:image", "Required: the picture shown in shares.", true],
  ["og:url", "Recommended: the one address for this content.", false],
  ["og:type", 'Recommended: such as "website" or "article".', false],
  ["og:site_name", "Recommended: your site or brand name.", false],
];

/** Loads the picture as the preview shows it, for its real size. */
const loadImage = (url) =>
  new Promise((resolve) => {
    if (!url) return resolve(null);
    const img = new Image();
    img.referrerPolicy = "no-referrer";
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve(null);
    setTimeout(() => resolve(null), 10_000);
    img.src = url;
  });

export function audit(page, image) {
  const m = page.metas;
  const imageTag = first(m, "og:image", "og:image:url", "og:image:secure_url");
  const share = {
    title: first(m, "og:title", "twitter:title") || page.title,
    description: first(m, "og:description", "twitter:description", "description"),
    image: absolute(imageTag || first(m, "twitter:image", "twitter:image:src"), page.url),
    site: first(m, "og:site_name") || host(page.url),
    url: first(m, "og:url") || page.canonical || page.url,
    card: first(m, "twitter:card"),
  };
  const groups = [];
  const has = (tag) => (tag === "og:image" ? imageTag : first(m, tag));

  const present = TAGS.filter(([t]) => has(t)).length;
  groups.push({ name: "Open Graph tags", count: [present, TAGS.length], rows: TAGS.map(([tag, why, need]) => (has(tag) ? ["ok", tag, has(tag)] : [need ? "bad" : "warn", tag, why])) });

  const picture = [];
  if (!share.image) picture.push(["bad", "No picture", "Shares show a plain link. Add og:image."]);
  else {
    if (imageTag && !/^https?:\/\//i.test(imageTag)) picture.push(["bad", "Address isn't absolute", `${imageTag} doesn't work outside the page. Write the whole address, with https.`]);
    else if (/^http:/i.test(imageTag)) picture.push(["warn", "Address isn't https", "Some apps leave out pictures from http addresses."]);
    if (!image) picture.push(["bad", "Picture doesn't load", share.image]);
    else {
      const { width, height } = image;
      const ratio = width / height;
      const size = `${width} × ${height}`;
      if (width < 200 || height < 200) picture.push(["bad", `Too small, ${size}`, "Facebook leaves out pictures under 200 × 200. Use 1200 × 630."]);
      else if (width < 600) picture.push(["warn", `Small, ${size}`, "Under 600 pixels wide, shares show a small thumbnail beside the text. Use 1200 × 630."]);
      else picture.push(["ok", `Size ${size}`, width >= 1200 ? "Sharp on every screen." : "Fine. 1200 × 630 is sharper on phones."]);
      if (Math.abs(ratio - 1.91) > 0.12) picture.push(["warn", `Shape ${ratio.toFixed(2)}:1`, "Large cards are 1.91:1, so the edges get cut off."]);
      else picture.push(["ok", "Shape 1.91:1", "Fits the large card without cutting."]);
    }
    if (!first(m, "og:image:alt", "twitter:image:alt")) picture.push(["warn", "og:image:alt", "Describes the picture to people who can't see it."]);
  }
  groups.push({ name: "Picture", rows: picture });

  const cards = ["summary", "summary_large_image", "app", "player"];
  const from = (own, og, name) => (first(m, own) ? ["ok", own, first(m, own)] : first(m, og) ? ["ok", own, `Not set. X uses ${name} instead.`] : ["bad", own, `Not set, and there is no ${name} either.`]);
  groups.push({
    name: "X card",
    rows: [
      share.card ? (cards.includes(share.card) ? ["ok", "twitter:card", share.card] : ["bad", "twitter:card", `"${share.card}" isn't a card X knows.`]) : ["warn", "twitter:card", "Set it to summary_large_image for a large picture."],
      from("twitter:title", "og:title", "og:title"),
      from("twitter:description", "og:description", "og:description"),
      from("twitter:image", "og:image", "og:image"),
    ],
  });

  const description = first(m, "description");
  const robots = [first(m, "robots"), first(m, "googlebot"), page.robotsHeader].filter(Boolean).join(", ");
  const len = (text, low, high, name) =>
    !text ? ["bad", name, "Missing."] : text.length < low ? ["warn", `${name}, ${text.length} characters`, `Short. ${low} to ${high} says more.`] : text.length > high ? ["warn", `${name}, ${text.length} characters`, `Google cuts it off after about ${high}.`] : ["ok", `${name}, ${text.length} characters`, text];
  groups.push({
    name: "Search",
    rows: [
      len(page.title, 15, 60, "Title"),
      len(description, 50, 160, "Description"),
      !page.canonical ? ["warn", "Canonical address", "Missing. It tells search engines which address counts."] : page.canonical.split("#")[0] === page.url.split("#")[0] ? ["ok", "Canonical address", "Points to this page."] : ["warn", "Canonical address", `Points elsewhere: ${page.canonical}`],
      /noindex|none/i.test(robots) ? ["bad", "Hidden from search", `robots says ${robots}.`] : ["ok", "Open to search", robots || "No robots rule against it."],
      page.h1.length === 1 ? ["ok", "One main heading", page.h1[0]] : ["warn", page.h1.length ? `${page.h1.length} main headings` : "No main heading", "Use one h1 that says what the page is."],
      page.lang ? ["ok", "Language", page.lang] : ["warn", "Language", 'Missing. Add lang to <html>, such as lang="id".'],
      first(m, "viewport") ? ["ok", "Phone layout", first(m, "viewport")] : ["bad", "Phone layout", "No viewport tag, so phones show a shrunken desktop page."],
      page.icon ? ["ok", "Icon", page.icon] : ["warn", "Icon", "No icon link. Browsers fall back to /favicon.ico."],
      page.types.length ? [page.types.includes("(broken JSON)") ? "bad" : "ok", "Structured data", page.types.join(", ")] : ["warn", "Structured data", "None. It can add prices, ratings or breadcrumbs to a result."],
    ],
  });

  const crawler = [];
  if (!page.raw) crawler.push(["warn", "Couldn't check", "The page can't be read without your login, so apps that fetch it may see something else."]);
  else {
    if (page.status >= 400) crawler.push(["bad", `The server answers ${page.status}`, "Without your login, apps that fetch this page get an error."]);
    const late = TAGS.map(([t]) => t).filter((t) => has(t) && !first(page.raw.metas, t, ...(t === "og:image" ? ["og:image:url", "og:image:secure_url"] : [])));
    if (late.length) crawler.push(["bad", "Added by JavaScript", `${late.join(", ")}. WhatsApp, Facebook and X don't run scripts, so they never see these. Put them in the HTML the server sends.`]);
    else if (present) crawler.push(["ok", "In the server's HTML", "Apps see these tags without running scripts."]);
    const changed = ["og:title", "og:description", "og:image"].filter((t) => first(page.raw.metas, t) && has(t) && first(page.raw.metas, t) !== has(t));
    if (changed.length) crawler.push(["warn", "Changed by JavaScript", `${changed.join(", ")} differ from what the server sends. Apps use the server's version.`]);
  }
  for (const [tag] of TAGS) {
    const all = [...new Set(m.filter(([k, v]) => k === tag && v.trim()).map(([, v]) => v))];
    if (all.length > 1 && tag !== "og:image") crawler.push(["warn", `${tag} is there ${all.length} times`, "Apps pick one of them. Keep one."]);
  }
  if (crawler.length) groups.push({ name: "What apps get", rows: crawler });
  return { share, groups };
}

const attr = (text) => text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");

/** The tags that are missing, filled in from what the page already says. */
export function missingTags(page, share) {
  const m = page.metas;
  const want = [
    ["property", "og:title", share.title],
    ["property", "og:description", share.description || "Say in one or two sentences what this page is about."],
    ["property", "og:image", share.image || `${new URL(page.url).origin}/share.jpg`],
    ["property", "og:url", page.canonical || page.url.split(/[?#]/)[0]],
    ["property", "og:type", "website"],
    ["property", "og:site_name", share.site],
    ["name", "twitter:card", "summary_large_image"],
  ];
  return want.filter(([, key]) => !first(m, key)).map(([kind, key, value]) => `<meta ${kind}="${key}" content="${attr(value)}">`);
}

// ---------- previews ----------

const picture = (share, className = "") => {
  if (!share.image || !share.loaded) return make("div", `pic none ${className}`, share.image ? "Picture doesn't load" : "No image");
  const img = make("img", `pic ${className}`);
  img.src = share.image;
  img.alt = "";
  img.referrerPolicy = "no-referrer";
  return img;
};

const PREVIEWS = {
  Facebook: (s) => make("div", "share fb", [picture(s), make("div", "words", [make("small", "", host(s.url).toUpperCase()), make("b", "", s.title), make("p", "", s.description)])]),
  WhatsApp: (s) => make("div", "share wa", [picture(s), make("div", "words", [make("b", "", s.title), make("p", "", s.description), make("small", "", host(s.url))])]),
  X: (s) =>
    s.card === "summary_large_image"
      ? make("div", "share x", [make("div", "over", [picture(s), make("span", "", s.title)]), make("small", "", `From ${host(s.url)}`)])
      : make("div", "share x small", [picture(s, "square"), make("div", "words", [make("small", "", host(s.url)), make("b", "", s.title), make("p", "", s.description)])]),
  LinkedIn: (s) => make("div", "share li", [picture(s), make("div", "words", [make("b", "", s.title), make("small", "", host(s.url))])]),
  Slack: (s) => make("div", "share sl", [make("small", "", s.site), make("b", "", s.title), make("p", "", s.description), picture(s)]),
  Google: (s, page) => make("div", "share go", [make("small", "", s.url), make("b", "", page.title || s.title), make("p", "", first(page.metas, "description") || s.description)]),
};

export async function open(root, tab) {
  const page = await inPage(tab.id, pageHead);
  const wanted = first(page.metas, "og:image", "og:image:url", "og:image:secure_url", "twitter:image", "twitter:image:src");
  const image = await loadImage(absolute(wanted, page.url));
  const { share, groups } = audit(page, image);
  share.loaded = !!image;

  const stage = make("div", "stage");
  const picks = make("div", "picks");
  picks.setAttribute("role", "group");
  picks.setAttribute("aria-label", "Preview for");
  const show = (name) => {
    stage.replaceChildren(PREVIEWS[name](share, page));
    for (const b of picks.children) b.setAttribute("aria-pressed", String(b.textContent === name));
  };
  for (const name of Object.keys(PREVIEWS)) picks.append(button(name, "", () => show(name)));
  show("Facebook");

  const cards = groups.map(({ name, count, rows }) => {
    const bad = rows.filter(([s]) => s === "bad").length;
    const warn = rows.filter(([s]) => s === "warn").length;
    const label = count ? `${count[0]}/${count[1]} present` : bad ? `${bad} to fix` : warn ? `${warn} to improve` : "All good";
    const pill = make("span", `pill ${bad ? "bad" : warn ? "warn" : "ok"}`, label);
    return make("section", "card", [make("div", "row", [make("h2", "grow", name), pill]), make("ul", "list", rows.map((r) => checkRow(...r)))]);
  });
  const missing = missingTags(page, share);
  if (missing.length) cards.splice(1, 0, make("section", "card", [make("h2", "", "Tags to add"), make("pre", "code", missing.join("\n")), copyButton("Copy these tags", "btn", missing.join("\n"))]));
  root.replaceChildren(picks, stage, ...cards);
}
