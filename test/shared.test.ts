import { expect, test } from "bun:test";
import { isBlocked, isSafeServer } from "../extension/shared.js";

test("plain http is only for this computer", () => {
  for (const url of ["http://127.0.0.1:3773", "http://localhost:4096", "http://[::1]:4096", "https://box.example"]) expect(isSafeServer(url)).toBe(true);
  for (const url of ["http://192.168.1.5:4096", "http://localhost.evil.example", "http://127.0.0.1.evil.example", "ftp://localhost"]) expect(isSafeServer(url)).toBe(false);
});

test("blocked sites cover subdomains and parts of a site, and nothing that only looks alike", () => {
  const blocked = ["bank.com", "https://www.Mail.example/", "*.corp.example", "github.com/settings/*", "", "  "];
  for (const url of ["https://bank.com", "http://my.bank.com:8080/x", "https://bank.com./", "https://mail.example/inbox", "https://corp.example", "https://github.com/settings", "https://github.com/Settings/keys?x", "https://github.com/%73ettings"])
    expect([url, isBlocked(url, blocked)]).toEqual([url, true]);
  for (const url of ["https://notbank.com", "https://bank.com.evil.example", "https://evil.example/bank.com", "https://github.com/settings-app", "https://github.com", "about:blank", ""])
    expect([url, isBlocked(url, blocked)]).toEqual([url, false]);
});
