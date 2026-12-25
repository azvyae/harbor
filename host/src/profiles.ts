/**
 * Browser profiles (Chrome family and Firefox) that run Harbor. Each profile starts its own native host,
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
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { openBehind } from "./behind";

export type Browser = "chrome" | "firefox";

export type Profile = {
  id: string;
  name: string;
  /** Records written before 0.8 have none: those are Chrome. */
  browser: Browser;
  /**
   * Profile folder inside userData, such as "Profile 1" (Chrome) or "abcd1234.default-release" (Firefox, where
   * userData is the folder that holds profiles.ini). Empty when Harbor couldn't tell which profile this is.
   */
  dir: string;
  userData: string;
  /** The browser's own program, and the display settings it was started with, to open this profile later. */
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
const FIREFOX_ROOTS = process.env.HARBOR_FIREFOX_HOME
  ? [process.env.HARBOR_FIREFOX_HOME]
  : mac
    ? [join(homedir(), "Library/Application Support/Firefox")]
    : [".mozilla/firefox", "snap/firefox/common/.mozilla/firefox", ".var/app/org.mozilla.firefox/.mozilla/firefox"].map((d) => join(homedir(), d));
export const DATA = process.env.HARBOR_HOME || (mac ? join(config, "harbor") : join(process.env.XDG_DATA_HOME || join(homedir(), ".local/share"), "harbor"));
const FOLDER = join(DATA, "profiles");

export const slug = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").slice(0, 24).replace(/^-|-$/g, "");
export const socketPath = (id: string) => join(FOLDER, `${id}.sock`);
const recordPath = (id: string) => join(FOLDER, `${id}.json`);

type Place = Pick<Profile, "dir" | "userData"> & { browser?: Browser };
const sameProfile = (a: Place, b: Place) => (a.browser ?? "chrome") === (b.browser ?? "chrome") && a.dir === b.dir && a.userData === b.userData;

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
  const args = ps("args");
  return { bin, args, userData: /--user-data-dir=(.+?)(?= --|$)/.exec(args)?.[1] };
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

type IniSection = { section: string; values: Record<string, string> };

function readIni(file: string): IniSection[] {
  let raw = "";
  try {
    raw = readFileSync(file, "utf8");
  } catch {
    return [];
  }
  const out: IniSection[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const head = /^\s*\[(.+)\]\s*$/.exec(line);
    if (head) out.push({ section: head[1], values: {} });
    else {
      const kv = /^\s*([^=;#]+?)\s*=\s*(.*?)\s*$/.exec(line);
      if (kv && out.length) out[out.length - 1].values[kv[1]] = kv[2];
    }
  }
  return out;
}

/** Where a Firefox profile folder sits: inside a root that has profiles.ini when it can, so dir stays short. */
function firefoxPlace(folder: string, roots: string[]) {
  const root = roots.find((r) => folder.startsWith(r + "/"));
  if (root) return { userData: root, dir: relative(root, folder) };
  return { userData: dirname(folder), dir: basename(folder) };
}

/**
 * Firefox can't be found by a marker (its storage is a SQLite file), so the profile comes from the command line the
 * browser was started with, else from profiles.ini: the default of an [Install…] section, else the one with Default=1.
 */
export function findFirefoxProfile(args: string, roots: string[], bin = ""): { name: string; dir: string; userData: string } | null {
  // Snap and Flatpak builds keep their own root; look there first when the program says which one it is.
  const ordered = [...roots].sort((a, b) => Number(hint(b, bin)) - Number(hint(a, bin)));
  const withIni = ordered.filter((r) => existsSync(join(r, "profiles.ini")));
  const profilesOf = (root: string) =>
    readIni(join(root, "profiles.ini"))
      .filter((s) => /^Profile/i.test(s.section) && s.values.Path)
      .map((s) => ({ name: s.values.Name || basename(s.values.Path), folder: s.values.IsRelative === "0" ? resolve(s.values.Path) : resolve(root, s.values.Path), isDefault: s.values.Default === "1" }));
  const named = (folder: string) => {
    for (const root of withIni) {
      const p = profilesOf(root).find((x) => x.folder === folder);
      if (p) return p.name;
    }
    return basename(folder).replace(/^[a-z0-9]{8}\./, "");
  };

  const path = /(?:^|\s)--?profile[ =](.+?)(?=\s-|$)/.exec(args)?.[1]?.replace(/^(["'])(.*)\1$/, "$2");
  if (path && isAbsolute(path)) {
    const folder = resolve(path);
    return { name: named(folder), ...firefoxPlace(folder, withIni.length ? withIni : ordered) };
  }
  const wanted = /(?:^|\s)-P\s+(.+?)(?=\s-|$)/.exec(args)?.[1]?.replace(/^(["'])(.*)\1$/, "$2");
  for (const root of withIni) {
    const all = profilesOf(root);
    let p = wanted ? all.find((x) => x.name === wanted) : undefined;
    if (!p && !wanted) {
      const install = readIni(join(root, "profiles.ini")).find((s) => /^Install/i.test(s.section) && s.values.Default)?.values.Default;
      if (install) {
        const folder = isAbsolute(install) ? resolve(install) : resolve(root, install);
        p = all.find((x) => x.folder === folder) ?? { name: basename(folder), folder, isDefault: false };
      }
      p ??= all.find((x) => x.isDefault) ?? (all.length === 1 ? all[0] : undefined);
    }
    if (p) return { name: p.name, ...firefoxPlace(p.folder, withIni) };
  }
  return null;
}
const hint = (root: string, bin: string) =>
  (root.includes("/snap/") && bin.includes("/snap/")) || (root.includes("org.mozilla.firefox") && /flatpak|\/app\//.test(bin));

/** Works out which profile this native host serves and records it. */
export function registerProfile(extensionId: string, marker: string, browserName: Browser = "chrome"): Profile {
  mkdirSync(FOLDER, { recursive: true });
  chmodSync(DATA, 0o700);
  const parent = parentBrowser();
  const firefox = browserName === "firefox";
  const found =
    (firefox ? findFirefoxProfile(parent.args, FIREFOX_ROOTS, parent.bin) : findProfile(extensionId, marker, parent.userData ? [parent.userData] : USER_DATA)) ??
    { name: firefox ? "Firefox" : "Chrome", dir: "", userData: "" };
  const place = { ...found, browser: browserName };
  let id = slug(found.name) || slug(basename(found.dir)) || browserName;
  const taken = readJson(recordPath(id));
  if (taken && !sameProfile(taken, place)) {
    // Two profiles with one name, perhaps one in each browser.
    const otherBrowser = (taken.browser ?? "chrome") !== browserName;
    id = `${id}-${slug(basename(found.dir)) || (otherBrowser ? browserName : "other")}`;
  }
  for (const p of savedProfiles()) if (p.id !== id && sameProfile(p, place)) unlinkSync(recordPath(p.id)); // renamed
  const env = Object.fromEntries(
    ["DISPLAY", "WAYLAND_DISPLAY", "XAUTHORITY", "XDG_RUNTIME_DIR", "XDG_CURRENT_DESKTOP", "DBUS_SESSION_BUS_ADDRESS"].flatMap((k) => (process.env[k] ? [[k, process.env[k]!]] : [])),
  );
  const profile: Profile = { id, name: found.name, browser: browserName, dir: found.dir, userData: found.userData, bin: parent.bin, env };
  writeFileSync(recordPath(id), JSON.stringify(profile, null, 2), { mode: 0o600 });
  return profile;
}

// ---------- MCP server side ----------

const savedProfiles = (): Profile[] =>
  list(FOLDER)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => readJson(join(FOLDER, f)))
    .filter((p) => p?.id && (!p.dir || existsSync(join(p.userData, p.dir))))
    .map((p) => ({ ...p, browser: p.browser === "firefox" ? "firefox" : "chrome" }));

const isOpen = (id: string) =>
  new Promise<boolean>((resolve) => {
    const sock = connect(socketPath(id));
    sock.on("connect", () => (sock.destroy(), resolve(true)));
    sock.on("error", () => resolve(false));
  });

export const listProfiles = () => Promise.all(savedProfiles().map(async (p) => ({ ...p, open: await isOpen(p.id) })));

/**
 * Finds a profile by name, folder ("Profile 1"), the word "chrome" or "firefox" when only one profile of that browser
 * exists, or the start of its name when only one matches.
 */
export function matchProfile<T extends Profile>(profiles: T[], wanted: string): T | undefined {
  const w = slug(wanted);
  if (!w) return undefined;
  const exact = profiles.find((p) => p.id === w) ?? profiles.find((p) => slug(p.dir) === w);
  if (exact) return exact;
  if (w === "chrome" || w === "firefox") {
    const ofBrowser = profiles.filter((p) => (p.browser ?? "chrome") === w);
    if (ofBrowser.length === 1) return ofBrowser[0];
  }
  const starts = profiles.filter((p) => p.id.startsWith(w));
  return starts.length === 1 ? starts[0] : undefined;
}

/** Opens a profile's window, behind the user's where the desktop allows it, and waits until Harbor answers there. Its name, and so its id, may be new by then. */
export async function openProfile(p: Profile, timeoutMs = 25_000): Promise<Profile | undefined> {
  if (!p.dir || !p.bin) return undefined;
  const custom = USER_DATA.includes(p.userData) ? [] : [`--user-data-dir=${p.userData}`];
  const args = p.browser === "firefox" ? ["--profile", join(p.userData, p.dir)] : [...custom, `--profile-directory=${p.dir}`];
  const env = { ...p.env, ...process.env };
  const release = await openBehind(15_000, DATA, env);
  const child = spawn(p.bin, args, { detached: true, stdio: "ignore", env });
  child.on("error", () => {});
  child.unref();
  try {
    for (const end = Date.now() + timeoutMs; Date.now() < end; ) {
      const opened = (await listProfiles()).find((o) => o.open && sameProfile(o, p));
      if (opened) return opened;
      await Bun.sleep(300);
    }
  } finally {
    release();
  }
}
