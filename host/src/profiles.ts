/**
 * Chrome profiles that run Harbor. Each profile starts its own native host,
 * which listens on its own socket and leaves a small record, so agents can list
 * the profiles, pick one, and open it when it is closed. Both live in Harbor's
 * data folder, which only your user can enter:
 *   profiles/<id>.sock   while that profile is open
 *   profiles/<id>.json   name and folder of the profile
 */
import { spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, readlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";

export type Profile = {
  id: string;
  name: string;
  /** Profile folder inside userData, such as "Profile 1". Empty when Harbor couldn't tell which profile this is. */
  dir: string;
  userData: string;
  /** Chrome's own program, and the display settings it was started with, to open this profile later. */
  bin: string;
  env: Record<string, string>;
};

const mac = process.platform === "darwin";
const config = mac ? join(homedir(), "Library/Application Support") : process.env.XDG_CONFIG_HOME || join(homedir(), ".config");
// Same browsers and data folder as host/install.sh.
const USER_DATA = (
  mac
    ? ["Google/Chrome", "Google/Chrome Beta", "Google/Chrome Canary", "Chromium", "BraveSoftware/Brave-Browser", "Microsoft Edge", "Vivaldi"]
    : ["google-chrome", "google-chrome-beta", "google-chrome-unstable", "chromium", "BraveSoftware/Brave-Browser", "microsoft-edge", "vivaldi"]
).map((b) => join(config, b));
const DATA = process.env.HARBOR_HOME || (mac ? join(config, "harbor") : join(process.env.XDG_DATA_HOME || join(homedir(), ".local/share"), "harbor"));
const FOLDER = join(DATA, "profiles");

export const slug = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").slice(0, 24).replace(/^-|-$/g, "");
export const socketPath = (id: string) => join(FOLDER, `${id}.sock`);
const recordPath = (id: string) => join(FOLDER, `${id}.json`);

type Place = Pick<Profile, "dir" | "userData">;
const sameProfile = (a: Place, b: Place) => a.dir === b.dir && a.userData === b.userData;

const readJson = (file: string) => {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
};
const list = (dir: string) => (existsSync(dir) ? readdirSync(dir) : []);

// ---------- native host side ----------

/** The browser that started this native host. */
function parentBrowser() {
  const ps = (field: string) => Bun.spawnSync(["ps", "-ww", "-o", `${field}=`, "-p", String(process.ppid)]).stdout.toString().trim();
  let bin = "";
  try {
    bin = mac ? ps("comm") : readlinkSync(`/proc/${process.ppid}/exe`).replace(/ \(deleted\)$/, "");
  } catch {}
  return { bin, userData: /--user-data-dir=(.+?)(?= --|$)/.exec(ps("args"))?.[1] };
}

/**
 * Extensions can't see which profile they are in. So the extension saves a
 * random marker in its own storage, and the profile folder that holds the
 * marker is the one.
 */
export function findProfile(extensionId: string, marker: string, roots: string[]) {
  if (!/^[a-p]{32}$/.test(extensionId) || marker.length < 32) return null;
  for (const userData of roots) {
    for (const dir of list(userData)) {
      const store = join(userData, dir, "Local Extension Settings", extensionId);
      const found = list(store).some((f) => f.endsWith(".log") && readFileSync(join(store, f)).includes(marker));
      if (!found) continue;
      const name = readJson(join(userData, "Local State"))?.profile?.info_cache?.[dir]?.name;
      return { name: String(name || dir), dir, userData };
    }
  }
  return null;
}

/** Works out which profile this native host serves and records it. */
export function registerProfile(extensionId: string, marker: string): Profile {
  mkdirSync(FOLDER, { recursive: true });
  chmodSync(DATA, 0o700);
  const browser = parentBrowser();
  const found = findProfile(extensionId, marker, browser.userData ? [browser.userData] : USER_DATA) ?? { name: "Chrome", dir: "", userData: "" };
  let id = slug(found.name) || slug(found.dir) || "chrome";
  const taken = readJson(recordPath(id));
  if (taken && !sameProfile(taken, found)) id = `${id}-${slug(found.dir) || "other"}`; // two profiles with one name
  for (const p of savedProfiles()) if (p.id !== id && sameProfile(p, found)) unlinkSync(recordPath(p.id)); // renamed
  const env = Object.fromEntries(
    ["DISPLAY", "WAYLAND_DISPLAY", "XAUTHORITY", "XDG_RUNTIME_DIR", "DBUS_SESSION_BUS_ADDRESS"].flatMap((k) => (process.env[k] ? [[k, process.env[k]!]] : [])),
  );
  const profile: Profile = { id, ...found, bin: browser.bin, env };
  writeFileSync(recordPath(id), JSON.stringify(profile, null, 2), { mode: 0o600 });
  return profile;
}

// ---------- MCP server side ----------

const savedProfiles = (): Profile[] =>
  list(FOLDER)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => readJson(join(FOLDER, f)))
    .filter((p) => p?.id && (!p.dir || existsSync(join(p.userData, p.dir))));

const isOpen = (id: string) =>
  new Promise<boolean>((resolve) => {
    const sock = connect(socketPath(id));
    sock.on("connect", () => (sock.destroy(), resolve(true)));
    sock.on("error", () => resolve(false));
  });

export const listProfiles = () => Promise.all(savedProfiles().map(async (p) => ({ ...p, open: await isOpen(p.id) })));

/** Finds a profile by name, folder ("Profile 1"), or the start of its name when only one matches. */
export function matchProfile<T extends Profile>(profiles: T[], wanted: string): T | undefined {
  const w = slug(wanted);
  if (!w) return undefined;
  const exact = profiles.find((p) => p.id === w) ?? profiles.find((p) => slug(p.dir) === w);
  if (exact) return exact;
  const starts = profiles.filter((p) => p.id.startsWith(w));
  return starts.length === 1 ? starts[0] : undefined;
}

/** Opens a profile's window and waits until Harbor answers there. Its name, and so its id, may be new by then. */
export async function openProfile(p: Profile, timeoutMs = 25_000): Promise<Profile | undefined> {
  if (!p.dir || !p.bin) return undefined;
  const custom = USER_DATA.includes(p.userData) ? [] : [`--user-data-dir=${p.userData}`];
  const child = spawn(p.bin, [...custom, `--profile-directory=${p.dir}`], { detached: true, stdio: "ignore", env: { ...p.env, ...process.env } });
  child.on("error", () => {});
  child.unref();
  for (const end = Date.now() + timeoutMs; Date.now() < end; ) {
    const opened = (await listProfiles()).find((o) => o.open && sameProfile(o, p));
    if (opened) return opened;
    await Bun.sleep(300);
  }
}
