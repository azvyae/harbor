// Which sites agents may use. Pure: no browser API, so it runs in Bun tests too.

// Hosts under these suffixes belong to different people, so the site keeps one more label.
const SHARED = ["github.io", "pages.dev", "workers.dev", "vercel.app", "netlify.app", "web.app", "firebaseapp.com", "blogspot.com", "herokuapp.com", "azurewebsites.net", "cloudfront.net", "amazonaws.com", "googleusercontent.com"];

/**
 * The site a decision covers: "docs.example.com" -> "example.com", "a.b.co.id" -> "b.co.id",
 * "me.github.io" -> "me.github.io", an IP address or localhost as is. "" for about:blank and
 * anything that is not http(s).
 */
export function siteOf(url) {
  if (typeof url !== "string" || !URL.canParse(url)) return "";
  const u = new URL(url);
  if (u.protocol !== "http:" && u.protocol !== "https:") return "";
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  if (!host) return "";
  if (host.startsWith("[") || /^\d+(\.\d+){3}$/.test(host) || host === "localhost") return host;
  const labels = host.replace(/^www\./, "").split(".");
  if (labels.length <= 2) return labels.join(".");
  const name = labels.join(".");
  const shared = SHARED.find((s) => name.endsWith(`.${s}`));
  if (shared) return labels.slice(-(shared.split(".").length + 1)).join(".");
  const [prev, last] = labels.slice(-2);
  return labels.slice(last.length === 2 && prev.length <= 3 ? -3 : -2).join(".");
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

/**
 * "blocked", "allowed", "denied" or "ask", in that order of precedence.
 * about:blank is always allowed; any other address without a site (a browser page, a file) is blocked.
 */
export function access(url, { blocked = [], allowed = [], sessionAllowed = [], sessionDenied = [] } = {}) {
  if (isBlocked(url, blocked)) return "blocked";
  const site = siteOf(url);
  if (!site) return /^about:blank([?#]|$)/.test(url ?? "") ? "allowed" : "blocked";
  if (allowed.includes(site) || sessionAllowed.includes(site)) return "allowed";
  if (sessionDenied.includes(site)) return "denied";
  return "ask";
}
