// Settings shared by the service worker and the side panel.
export const DEFAULTS = { controlEnabled: false, allowJs: false };
export const GROUP_TITLE = "Agent";
export const NATIVE_HOST = "io.github.azvyae.harbor";

/** Site access the browser tools need; optional, requested when the user turns them on. */
export const ALL_SITES = { origins: ["<all_urls>"] };

export async function getSettings() {
  return { ...DEFAULTS, ...(await chrome.storage.local.get(DEFAULTS)) };
}

export const hasSiteAccess = () => chrome.permissions.contains(ALL_SITES);

/** Chats and passwords only travel encrypted, or stay on this computer. */
export function isSafeServer(url) {
  const { protocol, hostname } = new URL(url);
  return protocol === "https:" || (protocol === "http:" && /^(localhost|127(\.\d+){3}|\[::1\])$/.test(hostname));
}
