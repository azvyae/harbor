/** Pages that answer one search each. A guide exists in one language, so it has no alternate. */
import { type Lang, ROOT } from "../site";
import { EN } from "./en";
import { ID } from "./id";
import type { Guide } from "./types";

export type { Guide, Section } from "./types";

export const GUIDES: Record<Lang, readonly Guide[]> = { id: ID, en: EN };

export const guidePath = (lang: Lang, slug: string): string => ROOT[lang] + slug;
