// Packages the extension for the stores, one zip per browser:
//   dist/harbor-<version>-chrome.zip   Chrome Web Store (and other Chrome-family browsers)
//   dist/harbor-<version>-firefox.zip  addons.mozilla.org
// The stores assign their own ids, so the development "key" is removed, and each zip drops what only the other browser needs.
// Run: bun scripts/build.ts
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const src = join(root, "extension");
const out = join(root, "dist");

const source = await Bun.file(join(src, "manifest.json")).json();

const variants: Record<string, (m: any) => void> = {
  chrome(m) {
    delete m.background.scripts;
    delete m.browser_specific_settings;
  },
  firefox(m) {
    delete m.background.service_worker;
    delete m.minimum_chrome_version;
    m.permissions = m.permissions.filter((p: string) => p !== "debugger");
  },
};

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

for (const [browser, adjust] of Object.entries(variants)) {
  const stage = join(out, browser);
  cpSync(src, stage, { recursive: true, filter: (p) => !/(^|\/)\.|\.map$/.test(p.slice(src.length)) });
  const manifest = structuredClone(source);
  delete manifest.key;
  adjust(manifest);
  writeFileSync(join(stage, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");

  const zipPath = join(out, `harbor-${manifest.version}-${browser}.zip`);
  const zip = Bun.spawnSync(["zip", "-qr", "-X", zipPath, "."], { cwd: stage, stdout: "inherit", stderr: "inherit" });
  if (zip.exitCode !== 0) throw new Error("zip failed (is the zip command installed?)");
  console.log(`Built ${zipPath}`);
}
