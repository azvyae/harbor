/**
 * The engines behind Harbor's Browsers page (extension/browsers.html): WebKit, which is what Safari runs on, Chrome
 * and Firefox. Each one runs for real, without a window, and its picture goes to the page; mouse and keys come back.
 *
 * Memory is the point of most choices here. Only one engine runs at a time: when the user switches, the old one ends as
 * soon as the new one shows its first picture, and what the user had there (address, login, scroll position) is kept
 * for when they come back. A page out of sight stops sending pictures at once and its engine ends a minute later. This
 * whole process ends when the page closes.
 *
 * The engines come from Playwright, which is downloaded into Harbor's data folder the first time, on a click.
 */
import { spawn } from "node:child_process";
import { accessSync, constants, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { DATA } from "./profiles";

const PLAYWRIGHT = "1.65.1";
const HOME = join(DATA, "browsers");
const PACKAGE = join(HOME, "node_modules/playwright-core");
const SLEEP_MS = Number(process.env.HARBOR_SLEEP_MS) || 60_000; // shorter in the tests
/** A message to the browser can hold 1 MB. */
const PART = 900_000;
/** The height of a browser window's own bars, about. */
const WINDOW_BARS = 80;

type Name = "safari" | "chrome" | "firefox";
type Shape = "desktop" | "tablet" | "phone";
const NAMES: Name[] = ["safari", "chrome", "firefox"];
const DEVICES: Record<Name, Record<Exclude<Shape, "desktop">, string>> = {
  safari: { phone: "iPhone 17 Pro", tablet: "iPad Pro 11" },
  chrome: { phone: "Pixel 10", tablet: "Galaxy Tab S9" },
  firefox: { phone: "Pixel 10", tablet: "Galaxy Tab S9" },
};
const CHROME = [
  "/opt/google/chrome/chrome",
  "/usr/bin/google-chrome-stable",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  join(homedir(), "Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
].find((p) => existsSync(p));

/** The room the page has for the picture, in its own pixels, and how many real pixels each of those is. */
type View = { width: number; height: number; scale: number; sharp?: boolean };
type Saved = { url: string; scroll: number; cookies: any[] };

/** Playwright, or undefined while it isn't there or is another version. */
function playwright(): any {
  try {
    if (JSON.parse(readFileSync(join(PACKAGE, "package.json"), "utf8")).version === PLAYWRIGHT) return require(PACKAGE);
  } catch {}
  return undefined;
}

function engines() {
  const pw = playwright();
  const versions: Record<string, string> = {};
  try {
    for (const b of JSON.parse(readFileSync(join(PACKAGE, "browsers.json"), "utf8")).browsers) versions[b.name] = b.browserVersion;
  } catch {}
  const there = (type: string) => !!pw && existsSync(pw[type].executablePath());
  return {
    safari: { ready: there("webkit"), version: versions.webkit ?? "" },
    chrome: { ready: !!pw && (!!CHROME || there("chromium")), version: CHROME ? "" : (versions.chromium ?? "") },
    firefox: { ready: there("firefox"), version: versions.firefox ?? "" },
  };
}

/**
 * Whether Safari's engine and Chrome are told to use the graphics card. On Linux they don't by themselves without a
 * window, and on a large screen the processor can't keep up. Off once Safari's engine went down with it.
 */
let graphics = (() => {
  try {
    const card = process.platform === "linux" && readdirSync("/dev/dri").find((f) => f.startsWith("renderD"));
    if (!card) return false;
    accessSync(join("/dev/dri", card), constants.R_OK | constants.W_OK);
    return true;
  } catch {
    return false;
  }
})();

/**
 * Each browser keeps a profile, so a page opens from its cache and you stay signed in. Only one engine can use it: a
 * second one, from another browser profile with Harbor, gets an empty one that is gone afterwards.
 */
const PROFILES = join(HOME, "profiles");
const lockOf = (name: Name) => join(PROFILES, `${name}.lock`);
function claimProfile(name: Name): string {
  mkdirSync(PROFILES, { recursive: true, mode: 0o700 });
  try {
    const pid = Number(readFileSync(lockOf(name), "utf8"));
    if (pid && pid !== process.pid) process.kill(pid, 0); // throws when that process is gone
    if (pid) return "";
  } catch {}
  writeFileSync(lockOf(name), String(process.pid));
  return join(PROFILES, name);
}
const freeProfile = (name: Name) => rmSync(lockOf(name), { force: true });

/** Whether an engine can open a window of its own here. */
const canOpenWindows = process.platform !== "linux" || !!(process.env.WAYLAND_DISPLAY || process.env.DISPLAY);

/**
 * One running engine with one page in view: as pictures in Harbor's page, or in a window of its own (`own`). There the
 * engine draws straight to the screen, as often as the screen can, and mouse, keys, lists and dialogs are its own.
 */
class Session {
  browser: any;
  context: any;
  pages: any[] = [];
  casting = false;
  private last = Buffer.alloc(0);
  private makeRoom = () => {};
  private inFlight = 0;
  private newest: Buffer | null = null;
  private stillTimer: ReturnType<typeof setTimeout> | undefined;
  private starting = Promise.resolve();
  private where = "";
  private select: any;
  private chooser: any;
  private dialog: any;
  private shown = false;
  private hoverAt = 0;
  private pressed = false;
  private told = 0;
  private url = "";
  private leaving = false;
  private since = Date.now();
  private profile = "";
  private launching: Promise<any> | undefined;
  private scale = 1;
  onFirst = () => {};
  onRetry = () => {};
  /** The user closed the engine's own window. */
  onLeave = (_: Saved) => {};
  closed = false;

  constructor(
    readonly name: Name,
    readonly shape: Shape,
    private view: View,
    readonly own: boolean,
    private send: (msg: object) => void,
  ) {}

  get page() {
    return this.pages.at(-1);
  }
  get touch() {
    return this.shape !== "desktop";
  }

  async start(ua: string, saved?: Saved) {
    const pw = playwright();
    const scale = (this.scale = Math.min(Math.max(this.view.scale || 1, 1), 3));
    let launch: any;
    if (this.own) launch = this.windowOptions();
    // Chrome only draws its pictures sharp when the whole browser is scaled, not just the page, and sends none at all
    // when that scale isn't a whole number.
    else if (this.name === "chrome") launch = { ...(CHROME ? { executablePath: CHROME } : {}), args: [`--force-device-scale-factor=${Math.ceil(scale)}`, ...(graphics ? ["--enable-gpu", "--use-angle=gl-egl", "--ignore-gpu-blocklist"] : [])] };
    else launch = this.name === "safari" ? { env: this.safariEnv(scale) } : {};
    const options: any = { acceptDownloads: false };
    if (this.own && this.shape === "desktop") options.viewport = null; // the page follows the window
    else if (this.shape === "desktop") {
      Object.assign(options, { viewport: { width: this.view.width, height: this.view.height }, deviceScaleFactor: scale });
      if (this.name === "chrome") options.userAgent = ua.replace("HeadlessChrome", "Chrome") || undefined;
    } else {
      const { defaultBrowserType, ...device } = pw.devices[DEVICES[this.name][this.shape]];
      Object.assign(options, device);
      // A tablet is taller than most screens.
      if (this.own) options.viewport = { width: device.viewport.width, height: Math.min(device.viewport.height, this.view.height) };
      if (this.name === "firefox") {
        // Firefox has no phone mode, so it gets the size, the touch screen and the name of Firefox for Android.
        delete options.isMobile;
        const v = engines().firefox.version.split(".")[0];
        options.userAgent = `Mozilla/5.0 (Android 16; ${this.shape === "phone" ? "Mobile" : "Tablet"}; rv:${v}.0) Gecko/${v}.0 Firefox/${v}.0`;
      }
    }
    this.profile = claimProfile(this.name);
    try {
      this.launching = pw[{ safari: "webkit", chrome: "chromium", firefox: "firefox" }[this.name]].launchPersistentContext(this.profile, { headless: !this.own, ...launch, ...options });
      this.context = await this.launching;
    } catch (e) {
      this.release();
      throw e;
    }
    this.browser = this.context.browser();
    if (this.closed) return this.shut(); // the user went on while it started
    this.context.on("close", () => this.died());
    if (saved?.cookies.length) await this.context.addCookies(saved.cookies).catch(() => {}); // those that end with the browser aren't in the profile
    // Safari's engine on Linux and Mac has touch events but says it has no touch screen.
    if (this.touch && this.name === "safari") await this.context.addInitScript(() => Object.defineProperty(Navigator.prototype, "maxTouchPoints", { get: () => 5, configurable: true }));
    // A page can come both ways, and must not be taken in twice.
    let adding = Promise.resolve();
    const add = (p: any) => (adding = adding.then(() => (this.pages.includes(p) ? undefined : this.add(p))).catch(() => {}));
    this.context.on("page", add);
    await add(this.context.pages()[0] ?? (await this.context.newPage()));
    const size = this.page.viewportSize() ?? this.view;
    this.send({ type: "opened", browser: this.name, shape: this.shape, own: this.own, version: this.browser.version(), width: size.width, height: size.height, touch: this.touch, device: this.shape === "desktop" ? "" : DEVICES[this.name][this.shape] });
  }

  /** Starts the engine with a window on the user's screen, as large as the room in Harbor's page. Firefox picks its own size. */
  private windowOptions() {
    const wayland = process.platform === "linux" && !!process.env.WAYLAND_DISPLAY;
    const { width, height } = this.view;
    if (this.name === "chrome")
      return {
        ...(CHROME ? { executablePath: CHROME, chromiumSandbox: true } : {}),
        args: [`--window-size=${width},${height + WINDOW_BARS}`, ...(wayland ? ["--ozone-platform=wayland"] : [])],
        ignoreDefaultArgs: ["--enable-automation"], // the bar about being controlled
      };
    if (this.name === "firefox") return { env: { ...process.env, ...(wayland ? { MOZ_ENABLE_WAYLAND: "1" } : {}) } };
    // GTK's OpenGL renderer: with its usual one, Vulkan, a full window gets 80 pictures a second on a screen of 100 Hz.
    // It draws all of the window every time, or thin lines stay behind on a phone's page.
    return { env: { ...process.env, ...(wayland ? { GDK_BACKEND: "wayland" } : {}), GSK_RENDERER: process.env.GSK_RENDERER || "ngl", GSK_DEBUG: "full-redraw", ...(graphics || process.platform !== "linux" ? {} : { LIBGL_ALWAYS_SOFTWARE: "1" }) } };
  }

  /**
   * Sizes a window of Safari's engine, and sets how many pixels it draws on a screen with a scale such as 133%. There the
   * engine only knows whole numbers: at 200% it is sharp but draws twice what the screen shows, at 30 to 60 pictures a
   * second. At 100% it is as smooth as the screen and a little soft. (A scale in between leaves lines behind what moves.)
   * Only Playwright's own protocol can set it, along with a size, which the window then can't go below. So that size is
   * small, and the page asks for the rest.
   */
  private async fitWindow(page: any, first: boolean) {
    if (this.name !== "safari" || this.shape !== "desktop") return;
    const [width, height] = first ? [this.view.width, this.view.height + WINDOW_BARS] : await page.evaluate(() => [outerWidth, outerHeight]);
    if (process.platform === "linux" && this.scale % 1 && this.scale < 1.6 && !this.view.sharp)
      await playwright()._connection.toImpl(page).delegate._pageProxySession.send("Emulation.setDeviceMetricsOverride", { width: 320, height: 240, fixedLayout: false, deviceScaleFactor: 1 });
    await page.evaluate(([w, h]: number[]) => resizeTo(w, h), [width, height]);
  }

  /**
   * On Linux Safari's engine draws on the processor unless told otherwise, which on a large screen takes several cores
   * and still lags. With so many pixels it also draws 30 times a second instead of 60, so there is time left for input.
   */
  private safariEnv(scale: number) {
    if (!graphics) return process.env;
    const pixels = this.shape === "desktop" ? this.view.width * this.view.height * scale * scale : 0;
    return { ...process.env, LIBGL_ALWAYS_SOFTWARE: "0", ...(pixels > 2.2e6 ? { WEBKIT_DISPLAY_REFRESH_THROTTLE_FPS: "30" } : {}) };
  }

  private died() {
    if (this.closed) return;
    if (this.own && !this.page) return void this.leave();
    if (this.name === "safari" && graphics) (graphics = false), this.onRetry(); // the graphics card may be what it can't stand
    else this.send({ type: "ended", browser: this.name });
  }

  /** The newest page is the one in view; one that closes gives way to the page before it. */
  private async add(page: any) {
    const before = this.page;
    this.pages.push(page);
    if (this.own) await this.fitWindow(page, !before).catch(() => {}); // it then has the size the engine gave it
    this.where = "";
    const here = () => page === this.page;
    page.on("close", () => {
      const was = here();
      this.pages = this.pages.filter((p) => p !== page);
      if (was && this.page) this.cast(), this.tell();
      if (this.own && !this.page) this.leave();
    });
    page.on("framenavigated", (f: any) => f === page.mainFrame() && here() && this.tell());
    page.on("request", (r: any) => {
      if (here() && r.isNavigationRequest() && r.frame() === page.mainFrame() && !r.redirectedFrom()) this.send({ type: "clear" }), this.send({ type: "loading" });
    });
    page.on("load", () => here() && this.tell());
    page.on("console", (m: any) => {
      const { url, lineNumber } = m.location();
      this.send({ type: "console", level: m.type(), text: m.text().slice(0, 2000), where: url ? `${url.split("/").pop()?.split("?")[0] || url}:${lineNumber + 1}` : "" });
    });
    page.on("pageerror", (e: any) => this.send({ type: "console", level: "error", text: String(e?.stack || e?.message || e).slice(0, 2000), where: "" }));
    // A request the page itself gave up isn't an error.
    page.on("requestfailed", (r: any) => /cancel|abort/i.test(r.failure()?.errorText ?? "") || this.send({ type: "console", level: "error", text: `Couldn't load ${r.url().slice(0, 300)}: ${r.failure()?.errorText ?? "failed"}`, where: "" }));
    page.on("dialog", (d: any) => {
      if (this.own) return; // the window asks by itself; without this listener Playwright would answer
      if (d.type() === "beforeunload") return void d.accept().catch(() => {});
      this.dialog = d;
      this.send({ type: "dialog", kind: d.type(), message: d.message().slice(0, 2000), value: d.defaultValue() });
    });
    // Chrome and Firefox ask for a file in their own window. Playwright's Safari would only say that nothing was chosen.
    if (!this.own || this.name === "safari")
      page.on("filechooser", async (c: any) => {
        const files = this.own && (await askForFiles(c.isMultiple()));
        if (files) return void c.setFiles(files).catch(() => {});
        this.chooser = c;
        this.send({ type: "files", multiple: c.isMultiple() });
      });
    page.on("crash", () => here() && this.died());
    if (before && !this.own) await before.screencast.stop().catch(() => {});
    await this.cast();
    this.tell();
  }

  /** Where the page is now. Asked of the page itself: many sites change their address without loading anything. */
  private async tell() {
    const page = this.page;
    if (!page) return;
    const turn = ++this.told;
    this.url = page.url();
    const now = await page.evaluate(() => ({ title: document.title, loading: document.readyState !== "complete" })).catch(() => ({ title: "", loading: true }));
    if (turn === this.told) this.send({ type: "page", url: page.url(), ...now }); // else there is newer news
  }

  // ---------- pictures ----------

  /** Pictures as large as they are shown, no larger. */
  private out() {
    const size = this.page.viewportSize();
    const fit = Math.min(1, this.view.width / size.width, this.view.height / size.height) * this.view.scale;
    return { width: Math.round(size.width * fit), height: Math.round(size.height * fit) };
  }

  /** Starts sending pictures, or starts again with another page or size. One at a time. */
  cast() {
    if (this.own) return Promise.resolve();
    this.casting = true;
    return (this.starting = this.starting.then(() => this.startCast()));
  }
  private async startCast() {
    if (this.closed || !this.casting || !this.page) return;
    const page = this.page;
    const size = this.out();
    // Safari's engine turns pictures into JPEG in the very thread that takes in clicks and scrolling: 5 to 6 ms for a
    // million pixels, so 18 ms for one of a large, fine screen. Resting longer than that in between keeps it quick.
    const rest = this.name === "safari" ? (size.width * size.height * 8) / 1e6 : 0;
    this.makeRoom();
    this.inFlight = 0;
    this.newest = null;
    await page.screencast.stop().catch(() => {});
    await page.screencast
      .start({ size, quality: 80, fps: 60, onFrame: ({ data }: { data: Buffer }) => (page === this.page ? this.frame(data, rest) : undefined) })
      .catch((e: any) => this.closed || this.send({ type: "error", text: e.message }));
  }
  async stopCast() {
    this.casting = false;
    clearTimeout(this.stillTimer);
    this.makeRoom();
    await this.starting;
    if (!this.casting) await this.page?.screencast.stop().catch(() => {});
  }

  /**
   * Safari's engine makes its next picture only once this has returned, so it never makes more than the sidebar can
   * show: two may be on their way. The others must not wait: Chrome's keeps old pictures then, so a click shows late, and
   * Firefox's misses its turn, and it only makes 25 a second. Of theirs only the newest is kept until there is room.
   */
  private async frame(data: Buffer, rest: number) {
    if (!this.casting) return;
    if (!data.equals(this.last)) {
      this.last = data;
      if (this.name !== "safari") {
        clearTimeout(this.stillTimer);
        // Firefox's moving picture isn't sharp on fine screens, so once the page stands still it gets a sharp one.
        if (this.name === "firefox" && this.view.scale > 1) this.stillTimer = setTimeout(() => this.still(data), 350);
        return this.inFlight ? void (this.newest = data) : this.post(data);
      }
      this.post(data);
      if (this.inFlight > 1) await Promise.race([new Promise<void>((resolve) => (this.makeRoom = resolve)), Bun.sleep(1000)]);
    }
    if (rest) await Bun.sleep(rest);
  }
  private async still(of: Buffer) {
    const sharp = await this.page?.screenshot({ type: "jpeg", quality: 88, scale: "device", animations: "allow", caret: "initial" }).catch(() => null);
    if (sharp && this.casting && this.last === of) this.post(sharp);
  }
  private post(data: Buffer) {
    this.inFlight++;
    const text = data.toString("base64");
    const parts = Math.ceil(text.length / PART);
    for (let i = 0; i < parts; i++) this.send({ type: "frame", data: text.slice(i * PART, (i + 1) * PART), more: i < parts - 1 });
    if (!this.shown) (this.shown = true), this.onFirst();
  }
  ack() {
    this.inFlight = Math.max(0, this.inFlight - 1);
    this.makeRoom();
    const newest = this.newest;
    this.newest = null;
    if (newest && this.casting) this.post(newest);
  }

  async resize(view: View) {
    if (this.own) return;
    this.view = view;
    if (this.shape === "desktop") await this.page.setViewportSize({ width: view.width, height: view.height });
    const size = this.page.viewportSize();
    this.send({ type: "size", width: size.width, height: size.height });
    await this.cast();
  }

  // ---------- going places ----------

  async go(to: string, scroll = 0) {
    const page = this.page;
    this.send({ type: "loading" });
    try {
      if (to === "back") {
        if (!(await page.goBack({ waitUntil: "commit" })) && this.pages.length > 1) await page.close(); // the end of a page that opened as a new tab
      } else if (to === "forward") await page.goForward({ waitUntil: "commit" });
      else if (to === "reload") await page.reload({ waitUntil: "commit" });
      else await page.goto(to, { waitUntil: "commit" });
      if (scroll) {
        await page.waitForLoadState("load", { timeout: 8000 }).catch(() => {});
        await page.evaluate((y: number) => scrollTo(0, y), scroll).catch(() => {});
      }
    } catch (e: any) {
      if (this.closed || /interrupted|aborted|NS_BINDING_ABORTED/i.test(e.message)) return;
      this.send({ type: "failed", text: e.message.split("\n")[0].replace(/^(page\.)?goto: |^(page\.)?\w+: (?=net::)/, "") });
      this.tell();
    }
  }

  /** What to come back to. */
  async save(): Promise<Saved> {
    const page = this.page;
    const soon = <T>(p: Promise<T>) => Promise.race([p.catch(() => undefined), Bun.sleep(1000).then(() => undefined)]);
    const [cookies, scroll] = await Promise.all([soon(this.context.cookies()), soon(page.evaluate(() => scrollY))]);
    return { url: page.url(), scroll: Number(scroll) || 0, cookies: (cookies as any[]) ?? [] };
  }

  /** The user closed the window: the engine has nothing to show any more. */
  private async leave() {
    if (this.closed || this.leaving) return;
    this.leaving = true;
    const cookies = await Promise.race([this.context.cookies().catch(() => []), Bun.sleep(1500).then(() => [])]);
    if (this.closed) return;
    // Safari's engine ends with its last window. When it is gone right away it crashed, and the graphics card may be why.
    if (this.name === "safari" && graphics && Date.now() - this.since < 3000 && !this.browser?.isConnected()) return (graphics = false), this.onRetry();
    this.onLeave({ url: this.url, scroll: 0, cookies: cookies as any[] });
    this.close();
  }

  private async shut() {
    const context = this.context ?? (await this.launching?.catch(() => undefined)); // it may still be starting
    if (context) await Promise.race([context.close().catch(() => {}), Bun.sleep(3000)]);
    this.release();
  }
  private release() {
    if (this.profile) freeProfile(this.name);
    this.profile = "";
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    this.casting = false;
    clearTimeout(this.stillTimer);
    this.makeRoom();
    await this.shut();
  }

  // ---------- mouse, touch and keys ----------

  async input(m: any) {
    const page = this.page;
    if (!page) return;
    const { mouse, keyboard } = page;
    switch (m.k) {
      case "move":
        await this.point(m);
        if (Date.now() - this.hoverAt > 120 && !this.pressed) {
          this.hoverAt = Date.now();
          const value = await page.evaluate(([x, y]: number[]) => { const el = document.elementFromPoint(x, y); return el ? getComputedStyle(el).cursor : "auto"; }, [m.x, m.y]).catch(() => "auto");
          this.send({ type: "cursor", value });
        }
        break;
      case "down":
        // The list of a <select> is drawn by the browser itself, outside the page, so it isn't in the picture.
        if (m.button === "left" && (await this.openSelect(m.x, m.y))) return;
        await this.point(m);
        this.pressed = true;
        await mouse.down({ button: m.button, clickCount: m.clicks });
        break;
      case "up":
        if (!this.pressed) return;
        this.pressed = false;
        await this.point(m);
        await mouse.up({ button: m.button, clickCount: m.clicks });
        break;
      case "tap":
        if (await this.openSelect(m.x, m.y)) return;
        await page.touchscreen.tap(m.x, m.y);
        break;
      case "wheel":
        // Safari's phone mode has no wheel, so there the part of the page under the finger is scrolled.
        if (this.touch && this.name === "safari") await page.evaluate(scrollAt, [m.x, m.y, m.dx, m.dy]);
        else {
          await this.point(m);
          await mouse.wheel(m.dx, m.dy);
        }
        break;
      case "key":
        await keyboard.down(m.key).catch(() => (m.key.length === 1 || !/^[\x20-\x7e]+$/.test(m.key) ? keyboard.insertText(m.key) : undefined));
        break;
      case "keyup":
        await keyboard.up(m.key).catch(() => {}); // a key that was put in as text
        break;
      case "text":
        await keyboard.insertText(String(m.text));
        break;
      case "copy":
        this.send({ type: "copied", text: await page.evaluate(() => { const el = document.activeElement as any; return el && "selectionStart" in el && el.selectionStart !== null ? el.value.slice(el.selectionStart, el.selectionEnd) : String(getSelection()); }) });
        break;
    }
  }

  private async point({ x, y }: { x: number; y: number }) {
    if (this.where === `${x} ${y}`) return;
    this.where = `${x} ${y}`;
    await this.page.mouse.move(x, y);
  }

  private async openSelect(x: number, y: number) {
    const page = this.page;
    const handle = await page.evaluateHandle(([x, y]: number[]) => {
      const el = document.elementFromPoint(x, y)?.closest("select") as HTMLSelectElement | null;
      return el && !el.disabled && !el.multiple && el.size < 2 ? el : null;
    }, [x, y]).catch(() => null);
    const el = handle?.asElement();
    if (!el) return false;
    this.select = el;
    const list = await el.evaluate((s: HTMLSelectElement) => {
      s.focus();
      const r = s.getBoundingClientRect();
      return { x: r.left, y: r.bottom, width: r.width, value: s.selectedIndex, options: [...s.options].slice(0, 1000).map((o) => ({ label: o.label || o.text, off: o.disabled, group: o.parentElement instanceof HTMLOptGroupElement ? o.parentElement.label : "" })) };
    });
    this.send({ type: "select", ...list });
    return true;
  }
  async pick(index: number) {
    await this.select?.evaluate((s: HTMLSelectElement, i: number) => {
      if (s.selectedIndex === i) return;
      s.selectedIndex = i;
      s.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
      s.dispatchEvent(new Event("change", { bubbles: true }));
    }, index).catch(() => {}); // the page changed meanwhile
    this.select = undefined;
  }
  async answer(accept: boolean, text?: string) {
    const d = this.dialog;
    this.dialog = undefined;
    await (accept ? d?.accept(text) : d?.dismiss())?.catch(() => {});
  }
  async giveFiles(files: { name: string; type: string; data: string }[]) {
    const c = this.chooser;
    this.chooser = undefined;
    await c?.setFiles(files.map((f) => ({ name: f.name, mimeType: f.type, buffer: Buffer.from(f.data, "base64") }))).catch((e: any) => this.send({ type: "failed", text: e.message.split("\n")[0] }));
  }
}

/** The desktop's own window to choose files, or undefined where there is none to call. */
async function askForFiles(multiple: boolean): Promise<string[] | undefined> {
  const zenity = process.platform === "linux" && Bun.which("zenity");
  if (!zenity) return undefined;
  const child = Bun.spawn([zenity, "--file-selection", "--title=Choose a file for the page in Safari", "--separator=\n", ...(multiple ? ["--multiple"] : [])], { stdout: "pipe", stderr: "ignore" });
  const text = await new Response(child.stdout).text();
  return text.split("\n").filter(Boolean);
}

/** Runs in the page: scrolls what is under the point, or the page. */
function scrollAt([x, y, dx, dy]: number[]) {
  let el: Element | null = document.elementFromPoint(x, y);
  for (; el && el !== document.documentElement && el !== document.body; el = el.parentElement) {
    const s = getComputedStyle(el);
    const down = /(auto|scroll)/.test(s.overflowY) && (dy < 0 ? el.scrollTop > 0 : el.scrollTop + el.clientHeight < el.scrollHeight - 1);
    const across = /(auto|scroll)/.test(s.overflowX) && dx && (dx < 0 ? el.scrollLeft > 0 : el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
    if ((dy && down) || across) return el.scrollBy(dx, dy);
  }
  scrollBy(dx, dy);
}

/** What a failed start means for the user. */
export function explain(e: any, name: Name) {
  const text = String(e?.message ?? e);
  // Playwright draws the command in a box, over several lines.
  const apt = /sudo apt-get install[\s\S]*?(?=\n║\s*║)/.exec(text)?.[0].replace(/[║\\\n]/g, " ").replace(/\s+/g, " ").trim();
  if (apt) return { text: `${name === "safari" ? "Safari's engine" : "Firefox"} needs a few libraries this computer doesn't have. Run this once in a terminal:`, command: apt };
  if (/missing dependencies|shared libraries/i.test(text)) return { text: "This computer misses libraries the engine needs. Run this once in a terminal:", command: `"${process.execPath}" "${join(PACKAGE, "cli.js")}" install-deps webkit firefox` };
  return { text: text.split("\n")[0].replace(/^\w+\.\w+: /, "") };
}

export function serveBrowsers(send: (msg: unknown) => void) {
  let session: Session | undefined;
  let starting: Session | undefined;
  let last: any; // the last "open", to start again after a sleep
  let sleep: ReturnType<typeof setTimeout> | undefined;
  let turns = 0;
  const saved = new Map<Name, Saved>();
  let ended = false;

  const relay = (s: () => Session | undefined) => (msg: object) => s() === (starting ?? session) && send(msg);

  async function retire(old: Session | undefined) {
    if (!old || old.closed) return;
    if (old.page) saved.set(old.name, await old.save());
    await old.close();
  }

  async function open(m: any) {
    last = m;
    clearTimeout(sleep);
    const name: Name = NAMES.includes(m.browser) ? m.browser : "safari";
    const shape: Shape = m.shape in DEVICES.safari ? m.shape : "desktop";
    const turn = ++turns;
    const again = [starting, session].find((s) => s?.name === name && !s.closed);
    const kept = again?.page ? await again.save() : saved.get(name);
    if (turn !== turns) return; // the user chose something else meanwhile
    // The same browser in another shape: its profile has to be free first. The last picture stays in view.
    if (again) {
      if (again === session) session = undefined;
      await again.close();
      if (turn !== turns) return;
    }
    const next: Session = new Session(name, shape, m.view, !!m.own && canOpenWindows, relay(() => next));
    starting?.close();
    starting = next;
    // The old picture stays until the new engine has one; then the old engine ends and its memory is free.
    next.onFirst = () => {
      const old = session;
      if (starting !== next) return;
      session = next;
      starting = undefined;
      if (old && old !== next) retire(old);
    };
    next.onRetry = () => {
      if (next === (starting ?? session)) open({ ...m, url: next.page?.url() || m.url });
    };
    next.onLeave = (kept) => {
      saved.set(name, kept);
      if (next !== session) return;
      session = undefined;
      send({ type: "left", browser: name });
    };
    // No picture at all: the same as a crash.
    const dark = setTimeout(() => starting === next && next.name === "safari" && graphics && ((graphics = false), next.onRetry()), 10_000);
    const first = next.onFirst;
    next.onFirst = () => (clearTimeout(dark), first());
    try {
      await next.start(String(m.ua ?? ""), kept);
      if (next.own) next.onFirst(); // its window is there
      if (starting !== next && session !== next) return void next.close(); // the user went on meanwhile
      await next.go(m.url, kept && kept.url === m.url ? kept.scroll : (m.scroll ?? 0));
    } catch (e) {
      if (starting !== next && session !== next) return;
      if (starting === next) starting = undefined;
      await next.close();
      send({ type: "stuck", browser: name, ...explain(e, name) });
    }
  }

  async function goToSleep() {
    const s = session;
    turns++;
    session = undefined;
    starting?.close();
    starting = undefined;
    await retire(s);
    send({ type: "asleep" });
  }

  // ---------- setup ----------

  let setup: ReturnType<typeof spawn> | undefined;
  const run = (args: string[]) =>
    new Promise<void>((resolve, reject) => {
      setup = spawn(process.execPath, args, { cwd: HOME, stdio: ["ignore", "pipe", "pipe"] });
      let tail = "";
      const read = (chunk: Buffer) => {
        for (const line of chunk.toString().split(/[\r\n]+/)) {
          if (!line.trim()) continue;
          tail = `${tail}\n${line}`.slice(-600);
          const name = /Downloading (\w+)/.exec(line)?.[1];
          if (name) send({ type: "setup", text: `Downloading ${{ WebKit: "Safari's engine", Webkit: "Safari's engine" }[name] ?? name}` });
          const part = /(\d+)% of ([\d.]+ \w+)/.exec(line);
          if (part) send({ type: "setup", part: Number(part[1]) / 100, size: part[2] });
        }
      };
      setup.stdout!.on("data", read);
      setup.stderr!.on("data", read);
      setup.on("error", reject);
      setup.on("close", (code) => (code ? reject(new Error(tail.trim().split("\n").slice(-3).join(" "))) : resolve()));
    });
  async function install() {
    if (setup) return;
    try {
      mkdirSync(HOME, { recursive: true });
      if (!existsSync(join(HOME, "package.json"))) writeFileSync(join(HOME, "package.json"), '{ "private": true }\n');
      if (!playwright()) {
        send({ type: "setup", text: "Getting Playwright" });
        await run(["add", "--exact", `playwright-core@${PLAYWRIGHT}`]);
      }
      await run([join(PACKAGE, "cli.js"), "install", "webkit", "firefox", ...(CHROME ? [] : ["chromium"])]);
      send({ type: "engines", engines: engines(), windows: canOpenWindows, lab: !!lab() });
    } catch (e: any) {
      if (!ended) send({ type: "setup", error: e.message });
    } finally {
      setup = undefined;
    }
  }

  // ---------- the real Safari, on one of GitHub's Macs (github.com/azvyae/device-lab), for those who have it ----------

  const PATH = [process.env.PATH, join(homedir(), ".local/bin"), "/opt/homebrew/bin", "/usr/local/bin"].join(":");
  const lab = () => Bun.which("lab", { PATH });
  const ours = new Set<string>(); // machines this page started, so those the user started in a terminal stay
  function labOpen(device: string, url: string) {
    const bin = lab();
    if (!bin || !["mac", "ios", "ipad"].includes(device)) return;
    const child = spawn(process.execPath, [bin, device, url, "--no-browser"], { env: { ...process.env, PATH }, stdio: ["ignore", "pipe", "pipe"], detached: true });
    const read = (chunk: Buffer) => {
      for (const line of chunk.toString().split("\n")) {
        if (!line.trim() || ended) continue;
        if (/^Asking GitHub/.test(line)) ours.add(device);
        const page = / is on (http:\/\/localhost:\d+\/)/.exec(line)?.[1];
        send({ type: "lab", device, text: line.trim(), page });
      }
    };
    child.stdout.on("data", read);
    child.stderr.on("data", read);
    child.on("error", (e) => send({ type: "lab", device, error: e.message }));
    child.on("close", (code) => code && !ended && send({ type: "lab", device, error: "The Mac didn't start." }));
  }
  function labStop(device: string) {
    const bin = lab();
    if (bin && ours.delete(device)) spawn(process.execPath, [bin, "stop", device], { env: { ...process.env, PATH }, stdio: "ignore", detached: true }).unref();
  }

  // ---------- messages from the page ----------

  // Input is handled one after another; of mouse moves that pile up only the newest counts.
  let queue: any[] = [];
  let working = false;
  async function work() {
    if (working) return;
    working = true;
    while (queue.length) {
      const m = queue.shift();
      if (m.k === "move" && queue[0]?.k === "move") continue;
      await session?.input(m).catch(() => {}); // the page went away in the middle
    }
    working = false;
  }

  return {
    message(m: any) {
      const s = session;
      switch (m.type) {
        case "browsers":
          return send({ type: "engines", engines: engines(), windows: canOpenWindows, lab: !!lab() });
        case "setup":
          return void install();
        case "open":
          queue = [];
          return void open(m);
        case "ack":
          return s?.ack();
        case "input":
          queue.push(m);
          return void work();
        case "go":
          return void s?.go(String(m.to));
        case "view":
          if (last) last.view = m.view;
          return void s?.resize(m.view).catch(() => {});
        case "pick":
          return void s?.pick(Number(m.index));
        case "answer":
          return void s?.answer(!!m.accept, m.text);
        case "files":
          return void s?.giveFiles(m.files ?? []);
        case "close":
          return void goToSleep().then(() => send({ type: "closed" }));
        case "forget":
          return void goToSleep().then(() => (rmSync(PROFILES, { recursive: true, force: true }), saved.clear(), send({ type: "forgotten" })));
        case "hide":
          if (s?.own && m.after === undefined) return; // out of sight here, but in view in its window
          s?.stopCast();
          clearTimeout(sleep);
          sleep = setTimeout(goToSleep, m.after ?? SLEEP_MS);
          return;
        case "show":
          clearTimeout(sleep);
          if (s) return void s.cast();
          if (last && !starting) return void open({ ...last, url: saved.get(last.browser)?.url || last.url });
          return;
        case "lab":
          return labOpen(String(m.device), String(m.url));
        case "lab-stop":
          return labStop(String(m.device));
      }
    },
    async end() {
      ended = true;
      setup?.kill();
      for (const device of [...ours]) labStop(device);
      await Promise.all([session?.close(), starting?.close()]);
    },
  };
}
