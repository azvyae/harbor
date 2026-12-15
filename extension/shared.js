// Settings shared by the service worker and the side panel.
export const DEFAULTS = { controlEnabled: false, allowJs: false };
export const GROUP_TITLE = "Agent";
export const NATIVE_HOST = "io.github.azvyae.harness_bridge";

/** Site access the browser tools need; optional, requested when the user turns them on. */
export const ALL_SITES = { origins: ["<all_urls>"] };

export async function getSettings() {
  return { ...DEFAULTS, ...(await chrome.storage.local.get(DEFAULTS)) };
}

export const hasSiteAccess = () => chrome.permissions.contains(ALL_SITES);
