import { expect, test } from "bun:test";
import { explain } from "../host/src/browsers";

const BOX = `browserType.launch:
╔══════════════════════════════════════════════════════╗
║ Host system is missing dependencies to run browsers. ║
║ Please install them with the following command:      ║
║                                                      ║
║     sudo npx playwright install-deps                 ║
║                                                      ║
║ Alternatively, use apt:                              ║
║     sudo apt-get install libevent-2.1-7t64\\          ║
║         libavif16\\                                   ║
║         libmanette-0.2-0                             ║
║                                                      ║
║ <3 Playwright Team                                   ║
╚══════════════════════════════════════════════════════╝`;

test("missing libraries come with the whole command to install them", () => {
  expect(explain(new Error(BOX), "safari")).toEqual({ text: expect.stringContaining("Safari's engine needs a few libraries"), command: "sudo apt-get install libevent-2.1-7t64 libavif16 libmanette-0.2-0" });
});

test("another failure is told in one line", () => {
  expect(explain(new Error("browserType.launch: Executable doesn't exist\nmore"), "firefox")).toEqual({ text: "Executable doesn't exist" });
});
