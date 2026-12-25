import { expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openBehind, repairBehind } from "../host/src/behind";

/** A gsettings that keeps the one value in a file, and a log of what was set. */
function desktop(value: string, extra: Record<string, string> = {}, onSet = "") {
  const dir = mkdtempSync(join(tmpdir(), "hb-"));
  const file = join(dir, "value");
  const log = join(dir, "log");
  writeFileSync(file, value);
  writeFileSync(log, "");
  writeFileSync(join(dir, "gsettings"), `#!/bin/sh\nif [ "$1" = get ]; then echo "'$(cat ${file})'"; else ${onSet || ":"}; printf %s "$4" > ${file}; echo "$4" >> ${log}; fi\n`);
  chmodSync(join(dir, "gsettings"), 0o755);
  const read = (f: string) => readFileSync(f, "utf8");
  const data = join(dir, "harbor");
  return { data, marker: join(data, "open-behind"), env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, WAYLAND_DISPLAY: "wayland-0", XDG_CURRENT_DESKTOP: "ubuntu:GNOME", ...extra }, value: () => read(file), log: () => read(log).trim().split("\n").filter(Boolean) };
}
const until = async (ok: () => boolean) => {
  for (let i = 0; i < 100 && !ok(); i++) await Bun.sleep(20);
  return ok();
};

const linux = test.skipIf(process.platform !== "linux");

linux("GNOME opens windows behind for a moment, then gets its setting back", async () => {
  const timed = desktop("smart");
  await openBehind(300, timed.data, timed.env);
  expect(timed.value()).toBe("strict");
  expect(await until(() => timed.value() === "smart")).toBe(true);

  const released = desktop("smart");
  const release = await openBehind(60_000, released.data, released.env);
  expect(released.value()).toBe("strict");
  release();
  expect(await until(() => released.value() === "smart")).toBe(true);
  expect(released.log()).toEqual(["strict", "smart"]);
});

linux("the last of several to leave puts the setting back", async () => {
  const d = desktop("smart");
  await openBehind(300, d.data, d.env);
  const release = await openBehind(60_000, d.data, d.env);
  await Bun.sleep(600); // the first one is gone
  expect(d.value()).toBe("strict");
  release();
  expect(await until(() => d.value() === "smart")).toBe(true);
});

linux("the setting comes back when the caller dies at any moment, and after a crash", async () => {
  await Promise.all(
    [5, 20, 40, 80, 150].map(async (ms) => {
      const d = desktop("smart", {}, "sleep 0.03");
      const code = `import { openBehind } from "${join(import.meta.dir, "../host/src/behind.ts")}"; openBehind(200, ${JSON.stringify(d.data)}); setTimeout(() => process.kill(process.pid, "SIGKILL"), ${ms});`;
      await Bun.spawn(["bun", "-e", code], { env: d.env, stderr: "ignore" }).exited;
      await Bun.sleep(700);
      expect(d.value()).toBe("smart");
    }),
  );
  const crashed = desktop("strict");
  mkdirSync(crashed.data);
  writeFileSync(crashed.marker, "strict\n");
  repairBehind(crashed.data, crashed.env);
  expect(await until(() => crashed.value() === "smart")).toBe(true);
  expect(await until(() => readFileSync(crashed.marker, "utf8") === "")).toBe(true);
});

linux("a setting that can't be written doesn't hold the window up", async () => {
  const d = desktop("smart", {}, "exit 1");
  const start = Date.now();
  await openBehind(10_000, d.data, d.env);
  expect(Date.now() - start).toBeLessThan(1500);
  expect(d.value()).toBe("smart");
});

test("a setting of the user's own, another desktop and X11 are left alone", async () => {
  for (const d of [desktop("strict"), desktop("smart", { XDG_CURRENT_DESKTOP: "KDE" }), desktop("smart", { WAYLAND_DISPLAY: "" }), desktop("smart", { PATH: "/nonexistent" })]) {
    (await openBehind(50, d.data, d.env))();
    await Bun.sleep(100);
    expect(d.log()).toEqual([]);
  }
});
