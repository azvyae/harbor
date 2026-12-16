import manifest from "../../extension/manifest.json";
import copy from "./copy.json";

export const ORIGIN = "https://harbor.azvya.dev";
export const REPO = "https://github.com/azvyae/harbor";
export const EMAIL = "hi@azvya.dev";
export const KOFI = "https://ko-fi.com/azvyae";
/** The feedback form, made with PingPolls. */
export const FORM = "5JgKZ5";
export const VERSION = manifest.version;

export const LANGS = ["id", "en"] as const;
export type Lang = (typeof LANGS)[number];
export type Slot = keyof typeof copy;

/** Indonesian sits at the root, English under /en/. */
export const ROOT: Record<Lang, string> = { id: "/", en: "/en/" };
export const AZVYA: Record<Lang, string> = { id: "https://azvya.dev/", en: "https://azvya.dev/en" };

export const otherLang = (lang: Lang): Lang => (lang === "id" ? "en" : "id");

export const raw = (lang: Lang, slot: Slot): string => copy[slot][lang];

export const escapeHtml = (text: string): string =>
    text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

/** Text as HTML; what stands between backticks becomes code. */
export const inline = (text: string): string => escapeHtml(text).replace(/`([^`]+)`/g, "<code>$1</code>");

/** Text for attributes, meta tags and structured data. */
export const bare = (text: string): string => text.replaceAll("`", "");

export const html = (lang: Lang, slot: Slot): string => inline(raw(lang, slot));
export const plain = (lang: Lang, slot: Slot): string => escapeHtml(bare(raw(lang, slot)));
