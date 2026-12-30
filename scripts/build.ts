// extension/manifest.json is the Chrome manifest, loaded unpacked as is.
// This script writes the Firefox build and packages both for the stores:
//   dist/firefox/                       unpacked Firefox add-on (about:debugging → Load Temporary Add-on → dist/firefox/manifest.json)
//   dist/harbor-<version>-chrome.zip   Chrome Web Store (and other Chrome-family browsers)
//   dist/harbor-<version>-firefox.zip  addons.mozilla.org
// The stores assign their own ids, so the development "key" is removed.
// Run: bun scripts/build.ts            both folders and zips
//      bun scripts/build.ts firefox    only dist/firefox/, no zip
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const src = join(root, "extension");
const out = join(root, "dist");

const source = await Bun.file(join(src, "manifest.json")).json();

const variants: Record<string, (m: any) => void> = {
  chrome() {},
  firefox(m) {
    // Firefox has no extension service workers: it runs the same module as an event page.
    m.background = { scripts: [m.background.service_worker], type: "module" };
    delete m.minimum_chrome_version;
    // Media (extension/media) needs Chrome's hidden page, so its tab isn't shown and its permissions go.
    m.sidebar_action = { default_title: "Harbor", default_panel: m.side_panel.default_path, default_icon: m.action.default_icon, open_at_install: false };
    delete m.side_panel;
    const chromeOnly = ["sidePanel", "debugger", "offscreen", "declarativeNetRequestWithHostAccess", "webRequest", "unlimitedStorage"];
    m.permissions = m.permissions.filter((p: string) => !chromeOnly.includes(p));
    delete m.optional_permissions;
    m.browser_specific_settings = {
      gecko: {
        id: "harbor@azvya.dev",
        strict_min_version: "140.0",
        data_collection_permissions: { required: ["websiteContent", "browsingActivity"] },
      },
    };
  },
};

const only = process.argv[2];
if (only && !variants[only]) throw new Error(`unknown browser "${only}" (chrome or firefox)`);

for (const [browser, adjust] of Object.entries(variants)) {
  if (only && browser !== only) continue;
  const stage = join(out, browser);
  rmSync(stage, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  cpSync(src, stage, { recursive: true, filter: (p) => !/(^|\/)\.|\.map$/.test(p.slice(src.length)) });
  const manifest = structuredClone(source);
  delete manifest.key;
  adjust(manifest);
  writeFileSync(join(stage, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  if (only) {
    console.log(`Built ${stage}`);
    continue;
  }

  const zipPath = join(out, `harbor-${manifest.version}-${browser}.zip`);
  rmSync(zipPath, { force: true });
  const zip = Bun.spawnSync(["zip", "-qr", "-X", zipPath, "."], { cwd: stage, stdout: "inherit", stderr: "inherit" });
  if (zip.exitCode !== 0) throw new Error("zip failed (is the zip command installed?)");
  console.log(`Built ${zipPath}`);
}
