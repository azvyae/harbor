import { expect, test } from "bun:test";
import { isSafeServer } from "../extension/shared.js";

test("plain http is only for this computer", () => {
  for (const url of ["http://127.0.0.1:3773", "http://localhost:4096", "http://[::1]:4096", "https://box.example"]) expect(isSafeServer(url)).toBe(true);
  for (const url of ["http://192.168.1.5:4096", "http://localhost.evil.example", "http://127.0.0.1.evil.example", "ftp://localhost"]) expect(isSafeServer(url)).toBe(false);
});
