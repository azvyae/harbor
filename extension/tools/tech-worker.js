// Does the heavy part of Tech in a thread of its own, which tech.js ends right after, so the list and its thousands of
// patterns leave the memory at once.
import { detect, questions, slim } from "./tech-match.js";

const SOURCE = "https://raw.githubusercontent.com/enthec/webappanalyzer/main/src";
const MONTH = 30 * 24 * 3600_000;
const KEY = "https://harbor.invalid/technologies"; // a name in the extension's own cache, never fetched
let list;

async function fetchList() {
  const get = async (path) => {
    const r = await fetch(`${SOURCE}/${path}.json`, { credentials: "omit", referrerPolicy: "no-referrer" });
    if (!r.ok) throw new Error(`GitHub answered ${r.status}.`);
    return r.json();
  };
  const [categories, ...parts] = await Promise.all([get("categories"), ...[..."_abcdefghijklmnopqrstuvwxyz"].map((c) => get(`technologies/${c}`))]);
  const cats = Object.fromEntries(Object.entries(categories).map(([id, c]) => [id, [c.name, c.priority]]));
  return { at: Date.now(), cats, list: slim(Object.assign({}, ...parts)) };
}

async function load() {
  const cache = await caches.open("tech");
  const stored = await cache.match(KEY).then((r) => r?.json()).catch(() => null);
  if (stored && Date.now() - stored.at < MONTH) return stored;
  postMessage({ type: "fetching" });
  try {
    const fresh = await fetchList();
    await cache.put(KEY, new Response(JSON.stringify(fresh)));
    return fresh;
  } catch (e) {
    if (stored) return stored; // an old list is better than none
    throw new Error(`Couldn't get the technology list from GitHub. ${e.message}`);
  }
}

onmessage = async ({ data }) => {
  try {
    if (data.type === "load") {
      list = await load();
      postMessage({ type: "questions", count: Object.keys(list.list).length, ...questions(list.list) });
    } else postMessage({ type: "found", cats: list.cats, found: detect(list.list, data.page) });
  } catch (e) {
    postMessage({ type: "error", error: e.message });
  }
};
