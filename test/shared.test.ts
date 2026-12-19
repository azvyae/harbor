import { expect, test } from "bun:test";
import { DEFAULTS, isBlocked } from "../extension/shared.js";
import { isBlocked as policyIsBlocked } from "../extension/policy.js";

test("shared.js re-exports isBlocked from policy.js", () => {
  expect(isBlocked).toBe(policyIsBlocked);
});

test("settings default to control and scripts off and empty site lists", () => {
  expect(DEFAULTS).toEqual({ controlEnabled: false, allowScripts: false, blocked: [], allowed: [] });
});

test("blocked sites cover subdomains and parts of a site, and nothing that only looks alike", () => {
  const blocked = ["bank.com", "https://www.Mail.example/", "*.corp.example", "github.com/settings/*", "", "  "];
  for (const url of ["https://bank.com", "http://my.bank.com:8080/x", "https://bank.com./", "https://mail.example/inbox", "https://corp.example", "https://github.com/settings", "https://github.com/Settings/keys?x", "https://github.com/%73ettings"])
    expect([url, isBlocked(url, blocked)]).toEqual([url, true]);
  for (const url of ["https://notbank.com", "https://bank.com.evil.example", "https://evil.example/bank.com", "https://github.com/settings-app", "https://github.com", "about:blank", ""])
    expect([url, isBlocked(url, blocked)]).toEqual([url, false]);
});
