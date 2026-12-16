// Settings shared by the service worker and the side panel.
export const DEFAULTS = { controlEnabled: false, allowJs: false, blocked: [] };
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

/**
 * Whether the user blocked this address. "bank.com" covers the site and its
 * subdomains, "github.com/settings" only that part of the site.
 */
export function isBlocked(url, blocked) {
  if (!URL.canParse(url)) return false;
  const { hostname, pathname } = new URL(url);
  const host = hostname.replace(/\.$/, "");
  const path = safeDecode(pathname).toLowerCase() + "/";
  return blocked.some((entry) => {
    const [, site, part] = /^(?:[a-z]+:\/\/)?(?:\*\.)?(?:www\.)?([^/:?#]+)(?::\d+)?([^?#]*)/.exec(entry.trim().toLowerCase()) ?? [];
    if (!site) return false;
    const inSite = host === site || host.endsWith(`.${site}`);
    return inSite && path.startsWith(safeDecode(part).replace(/[/*]+$/, "") + "/");
  });
}
const safeDecode = (s) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};
