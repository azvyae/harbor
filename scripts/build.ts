// Packages the extension for the Chrome Web Store: dist/harness-bridge-<version>.zip.
// The store assigns its own id, so the development "key" is removed from the manifest.
// Run: bun scripts/build.ts
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const src = join(root, "extension");
const out = join(root, "dist");
const stage = join(out, "extension");

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(src, stage, { recursive: true, filter: (p) => !/(^|\/)\.|\.map$/.test(p.slice(src.length)) });

const manifest = await Bun.file(join(src, "manifest.json")).json();
delete manifest.key;
writeFileSync(join(stage, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");

const zipPath = join(out, `harness-bridge-${manifest.version}.zip`);
const zip = Bun.spawnSync(["zip", "-qr", "-X", zipPath, "."], { cwd: stage, stdout: "inherit", stderr: "inherit" });
if (zip.exitCode !== 0) throw new Error("zip failed (is the zip command installed?)");
console.log(`Built ${zipPath}`);
