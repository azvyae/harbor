// Settings shared by the background script and Harbor's pages. Runs in Chrome and Firefox.
export { isBlocked } from "./policy.js";

export const api = globalThis.browser ?? globalThis.chrome;
export const isFirefox = !!api?.runtime?.getURL("").startsWith("moz-extension:");
export const BROWSER = isFirefox ? "Firefox" : "Chrome";

export const DEFAULTS = { controlEnabled: false, allowScripts: false, blocked: [], allowed: [] };
export const GROUP_TITLE = "Agent";
export const NATIVE_HOST = "io.github.azvyae.harbor";

/** Site access the browser tools need; optional, requested when the user turns them on. */
export const ALL_SITES = { origins: ["<all_urls>"] };

export async function getSettings() {
  return { ...DEFAULTS, ...(await api.storage.local.get(DEFAULTS)) };
}

export const hasSiteAccess = () => api.permissions.contains(ALL_SITES);
