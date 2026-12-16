import copy from "./copy.json";

export const ORIGIN = "https://harbor.azvya.dev";
export const REPO = "https://github.com/azvyae/harbor";
export const EMAIL = "hi@azvya.dev";

export const LANGS = ["id", "en"] as const;
export type Lang = (typeof LANGS)[number];
export type Slot = keyof typeof copy;

/** Indonesian sits at the root, English under /en/. */
export const ROOT: Record<Lang, string> = { id: "/", en: "/en/" };

export const otherLang = (lang: Lang): Lang => (lang === "id" ? "en" : "id");

export const raw = (lang: Lang, slot: Slot): string => copy[slot][lang];

export const escapeHtml = (text: string): string =>
    text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

/** Copy as HTML; text between backticks becomes code. */
export const html = (lang: Lang, slot: Slot): string =>
    escapeHtml(raw(lang, slot)).replace(/`([^`]+)`/g, "<code>$1</code>");

/** Copy for attributes and meta tags. */
export const plain = (lang: Lang, slot: Slot): string => escapeHtml(raw(lang, slot).replaceAll("`", ""));
