import { expect, test } from "bun:test";
import { access, isBlocked, siteOf } from "../extension/policy.js";

test("siteOf reduces a host to the site a decision covers", () => {
  const cases: [string, string][] = [
    ["https://example.com/a", "example.com"],
    ["https://www.example.com", "example.com"],
    ["https://docs.api.example.com:8443/x?y#z", "example.com"],
    ["http://EXAMPLE.com./", "example.com"],
    ["https://bbc.co.uk/news", "bbc.co.uk"],
    ["https://www.news.bbc.co.uk", "bbc.co.uk"],
    ["https://shop.tokopedia.co.id", "tokopedia.co.id"],
    ["https://layanan.kemkes.go.id", "kemkes.go.id"],
    ["https://a.b.example.com.au", "example.com.au"],
    ["https://shop.example.de", "example.de"],
    ["https://me.github.io/repo", "me.github.io"],
    ["https://deep.me.github.io", "me.github.io"],
    ["https://github.io", "github.io"],
    ["https://my-app.pages.dev", "my-app.pages.dev"],
    ["https://x.y.workers.dev", "y.workers.dev"],
    ["https://bucket.s3.amazonaws.com", "s3.amazonaws.com"],
    ["https://lh3.googleusercontent.com/p", "lh3.googleusercontent.com"],
    ["http://127.0.0.1:5173/", "127.0.0.1"],
    ["http://localhost:3000", "localhost"],
    ["http://[::1]:8080/", "[::1]"],
  ];
  for (const [url, site] of cases) expect([url, siteOf(url)]).toEqual([url, site]);
});

test("siteOf has no site for about:blank and for addresses that are not http(s)", () => {
  for (const url of ["about:blank", "about:newtab", "chrome://settings", "file:///etc/passwd", "data:text/html,hi", "javascript:alert(1)", "", "not a url"])
    expect([url, siteOf(url)]).toEqual([url, ""]);
  // @ts-expect-error not a string
  expect(siteOf(undefined)).toBe("");
});

test("isBlocked keeps its behaviour", () => {
  expect(isBlocked("https://my.bank.com", ["bank.com"])).toBe(true);
  expect(isBlocked("https://notbank.com", ["bank.com"])).toBe(false);
  expect(isBlocked("https://github.com/settings/keys", ["github.com/settings"])).toBe(true);
  expect(isBlocked("https://github.com/azvyae", ["github.com/settings"])).toBe(false);
});

test("access answers blocked, allowed, denied, ask in that order of precedence", () => {
  const lists = { blocked: ["bank.com", "github.com/settings"], allowed: ["example.com"], sessionAllowed: ["localhost"], sessionDenied: ["evil.example", "example.com"] };
  expect(access("https://bank.com", { ...lists, allowed: ["bank.com"] })).toBe("blocked");
  expect(access("https://github.com/settings", { ...lists, allowed: ["github.com"] })).toBe("blocked");
  expect(access("https://github.com/azvyae", { ...lists, allowed: ["github.com"] })).toBe("allowed");
  expect(access("https://docs.example.com", lists)).toBe("allowed"); // allowed beats denied
  expect(access("http://localhost:3000", lists)).toBe("allowed");
  expect(access("https://www.evil.example/x", lists)).toBe("denied");
  expect(access("https://new.example", lists)).toBe("ask");
  expect(access("http://127.0.0.1:8080", lists)).toBe("ask");
});

test("access allows about:blank and blocks addresses without a site", () => {
  expect(access("about:blank", {})).toBe("allowed");
  expect(access("about:blank#x", {})).toBe("allowed");
  for (const url of ["chrome://settings", "file:///etc/passwd", "about:newtab", "data:text/html,hi", ""]) expect([url, access(url, {})]).toEqual([url, "blocked"]);
});

test("access works with missing lists", () => {
  expect(access("https://example.com")).toBe("ask");
  expect(access("https://example.com", { allowed: ["example.com"] })).toBe("allowed");
});
