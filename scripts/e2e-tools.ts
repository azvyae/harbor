// End-to-end check of the tools in Harbor's menu and of the Browsers page, in a real Chromium, headless, with a
// throwaway profile. Local only. Needs the engines (the Browsers page downloads them) and ffmpeg.
// Run: bun scripts/e2e-tools.ts [opengraph] [tech] [media] [browsers] [speed] [idle]     (all when none is named)
//      scripts/hidden-desktop.sh bun scripts/e2e-tools.ts windows      (or panel)
//      bun scripts/e2e-tools.ts setup     downloads the engines from scratch (200 MB)
//      bun scripts/e2e-tools.ts mac       a real Mac through the device lab (needs lab; starts a GitHub job)
//      bun scripts/e2e-tools.ts https://a.page     to look at a real page with every tool and in every browser
// Pictures of what it saw go to $HARBOR_E2E_OUT when that is set.
import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const work = join(homedir(), ".cache/harbor-e2e", `tools-${process.pid}`);
const out = process.env.HARBOR_E2E_OUT;
const real = process.argv.slice(2).find((a) => /^https?:/.test(a));
const only = real ? ["real"] : process.argv.slice(2);
const want = (name: string) => !only.length || only.includes(name);
const ID = "jakhaiahmgnoakgcloldbnheighfnkga";
const profile = join(work, "profile");
const ext = join(work, "extension");
const downloads = join(work, "downloads");
for (const d of [profile, downloads, join(profile, "Default"), join(profile, "NativeMessagingHosts")]) mkdirSync(d, { recursive: true });
if (out) mkdirSync(out, { recursive: true });

let failed = 0;
function check(name: string, ok: unknown, detail: unknown = "") {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `\n     ${String(typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 1500)}`}`);
  return !!ok;
}
async function until<T>(what: string, ms: number, probe: () => Promise<T> | T): Promise<T> {
  const end = Date.now() + ms;
  for (let last: any; ; await Bun.sleep(100)) {
    try {
      const v = await probe();
      if (v) return v;
      last = v;
    } catch (e) {
      last = e;
    }
    if (Date.now() > end) throw new Error(`Waited ${ms} ms for ${what}. Last: ${last?.message ?? JSON.stringify(last)}`);
  }
}

// ---------- a test site ----------

const film = join(homedir(), ".cache/harbor-e2e/film.mp4");
const hls = join(homedir(), ".cache/harbor-e2e/hls");
if (want("media") && !existsSync(join(hls, "index.m3u8"))) {
  mkdirSync(hls, { recursive: true });
  const src = ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=size=640x360:rate=25:duration=12", "-f", "lavfi", "-i", "sine=duration=12", "-c:v", "libx264", "-g", "50", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest"];
  Bun.spawnSync(["ffmpeg", ...src, "-movflags", "+faststart", film]);
  Bun.spawnSync(["ffmpeg", ...src, "-f", "hls", "-hls_time", "4", "-hls_playlist_type", "vod", join(hls, "index.m3u8")]);
}
const page = (body: string, headers: Record<string, string> = {}) => new Response(`<!doctype html>${body}`, { headers: { "content-type": "text/html; charset=utf-8", ...headers } });
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const site = Bun.serve({
  hostname: "localhost",
  port: 0,
  async fetch(r) {
    const { pathname } = new URL(r.url);
    if (pathname === "/share")
      return page(
        `<html lang=id><title>Kapal kayu dari Pinisi</title><meta name=viewport content="width=device-width"><meta property="og:title" content="Kapal kayu"><meta property="og:image" content="/pic.png"><meta name=generator content="WordPress 6.8.1"><h1>Kapal</h1><script>window.React={version:"19.2.0"};const m=document.createElement("meta");m.setAttribute("property","og:description");m.content="Ditambah lewat skrip";document.head.append(m)</script><script src="/wp-includes/js/x.js"></script>`,
        { server: "nginx/1.27.1" },
      );
    if (pathname === "/pic.png") return new Response(png, { headers: { "content-type": "image/png" } });
    if (pathname === "/film") return page(`<title>Film pendek</title><video src="/film.mp4" muted autoplay controls width=320></video>`);
    if (pathname === "/film.mp4") return new Response(Bun.file(film));
    if (pathname === "/hls") return page(`<title>Film stream</title><p>stream</p><script>fetch("/hls/index.m3u8").then(r=>r.text())</script>`);
    if (pathname.startsWith("/hls/")) return new Response(Bun.file(join(hls, pathname.slice(5))), { headers: { "content-type": pathname.endsWith("m3u8") ? "application/vnd.apple.mpegurl" : "video/mp2t" } });
    if (pathname === "/player")
      // A player fed by a script: nothing in the page says where the video comes from.
      return page(`<title>Film blob</title><video id=v muted autoplay controls width=320></video><script>
const ms = new MediaSource(); v.src = URL.createObjectURL(ms);
ms.onsourceopen = async () => { const sb = ms.addSourceBuffer('video/webm; codecs="vp8"'); const data = await (await fetch("/bytes")).arrayBuffer(); sb.onupdateend = () => ms.readyState === "open" && ms.endOfStream(); sb.appendBuffer(data); };</script>`);
    if (pathname === "/bytes") return new Response(Bun.file(webm), { headers: { "content-type": "application/octet-stream" } });
    if (pathname === "/smooth")
      return page(`<title>Mulus</title><body style="margin:0;background:#fff;font:15px/1.5 sans-serif"><button id=b style="position:absolute;left:20px;top:20px;width:200px;height:60px">klik</button><div id=d style="position:absolute;top:120px;width:120px;height:120px;background:#7c3aed"></div><p style="position:absolute;top:280px;left:20px;width:700px">${"Kapal kayu berlayar dari Bira ke Labuan Bajo, singgah di pulau kecil untuk mengisi air. ".repeat(12)}</p><script>(function f(t){d.style.transform="translateX("+Math.min(300,(innerWidth-120)/2)*(1+Math.sin(t/600))+"px)";requestAnimationFrame(f)})(0);let n=0,from=performance.now();(function f(){n++;requestAnimationFrame(f)})();setInterval(()=>{const t=performance.now();navigator.sendBeacon("/say?"+new URLSearchParams({k:"fps",v:[Math.round(n*1000/(t-from)),innerWidth,innerHeight,devicePixelRatio.toFixed(2),navigator.userAgent].join("|")}));n=0;from=t},1000);let on=0;b.onmousedown=()=>document.body.style.background=(on=!on)?"#0a0":"#fff"</script>`);
    if (pathname === "/two") return page(`<title>Halaman dua</title><body style="background:#0a0"><h1>dua</h1>`);
    if (pathname === "/app")
      return page(`<title>Aplikasi</title><meta name=viewport content="width=device-width"><body style="margin:0;height:3000px;font:16px sans-serif;background:rgb(200,30,30)">
<div id=who style="position:fixed;right:0;top:0;width:30px;height:30px"></div><script>who.style.background = /Firefox/.test(navigator.userAgent) ? "#ff0" : /Chrome/.test(navigator.userAgent) ? "#00f" : "#0f0"</script><input id=i style="position:absolute;left:20px;top:20px;width:200px;height:30px"><select id=s style="position:absolute;left:20px;top:70px;width:200px;height:30px"><option>satu<option>dua<option>tiga</select>
<button id=b style="position:absolute;left:20px;top:120px;width:200px;height:40px">tekan</button><a href="/two" style="position:absolute;left:20px;top:180px">ke dua</a>
<script>const say=(k)=>(...a)=>navigator.sendBeacon("/say?"+new URLSearchParams({k,v:a.join("|")}));
say("ua")(navigator.userAgent,innerWidth,innerHeight,devicePixelRatio,navigator.maxTouchPoints,document.cookie);
i.oninput=()=>say("input")(i.value);s.onchange=()=>say("select")(s.value);b.onclick=()=>{document.cookie="login=ya; path=/";say("click")(confirm("Yakin?"))};
addEventListener("scroll",()=>say("scroll")(Math.round(scrollY)));console.error("contoh galat");</script>`);
    if (pathname === "/say") {
      const q = new URL(r.url).searchParams;
      (said[q.get("k")!] ??= []).push(q.get("v")!);
      return new Response(null, { status: 204 });
    }
    return new Response("no", { status: 404 });
  },
});
const said: Record<string, string[]> = {};
const base = site.url.origin;
const webm = join(homedir(), ".cache/harbor-e2e/film.webm");
if (want("media") && !existsSync(webm)) Bun.spawnSync(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=size=320x180:rate=25:duration=6", "-c:v", "libvpx", webm]);

// ---------- the browser ----------

cpSync(join(root, "extension"), ext, { recursive: true });
const manifest = JSON.parse(readFileSync(join(ext, "manifest.json"), "utf8"));
// Granted up front: nobody is here to press the browser's own buttons.
const headed = only.includes("panel"); // the real sidebar, with only the access a click gives
if (!headed) manifest.host_permissions = ["<all_urls>"];
manifest.permissions.push("downloads");
delete manifest.optional_permissions;
writeFileSync(join(ext, "manifest.json"), JSON.stringify(manifest));
writeFileSync(join(profile, "Default/Preferences"), JSON.stringify({ download: { default_directory: downloads, prompt_for_download: false } }));
const launcher = join(work, "native-host.sh");
// "setup" starts with nothing downloaded.
const fresh = only.includes("setup");
const home = fresh ? join(work, "home") : (process.env.HARBOR_HOME ?? join(homedir(), ".local/share/harbor"));
// Without a screen the engines can't open windows: only on the one of scripts/hidden-desktop.sh, never on yours. It is
// taken away here because Chrome finds the screen again by itself.
writeFileSync(launcher, `#!/bin/sh\nexport HARBOR_HOME='${home}'\nexport HARBOR_SLEEP_MS=4000\n${process.env.HIDDEN_DESKTOP ? "" : "unset WAYLAND_DISPLAY DISPLAY\n"}${process.env.HIDDEN_VBLANK ? `export LD_PRELOAD='${process.env.HIDDEN_VBLANK}'\n` : ""}${fresh ? `export PLAYWRIGHT_BROWSERS_PATH='${join(work, "engines")}'\n` : ""}exec '${process.execPath}' '${join(root, "host/src/native-host.ts")}' "$@"\n`);
chmodSync(launcher, 0o755);
writeFileSync(join(profile, "NativeMessagingHosts/io.github.azvyae.harbor.json"), JSON.stringify({ name: "io.github.azvyae.harbor", description: "e2e", path: launcher, type: "stdio", allowed_origins: [`chrome-extension://${ID}/`] }));

const cacheDir = join(homedir(), ".cache/ms-playwright");
const chromeBin = process.env.HARBOR_CHROME ?? readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort().flatMap((d) => ["chrome-linux64/chrome", "chrome-linux/chrome"].map((p) => join(cacheDir, d, p))).findLast(existsSync)!;
// Speed is measured with the graphics card on, as in a browser with a window.
const chrome = Bun.spawn([chromeBin, ...(headed ? ["--ozone-platform=wayland"] : ["--headless=new"]), `--user-data-dir=${profile}`, `--disable-extensions-except=${ext}`, `--load-extension=${ext}`, "--disable-features=DisableLoadExtensionCommandLineSwitch", "--no-first-run", "--password-store=basic", "--remote-debugging-port=0", headed ? "--window-size=1700,1040" : "--window-size=1300,900", "--autoplay-policy=no-user-gesture-required", ...(only.includes("speed") ? ["--enable-gpu", "--use-angle=gl-egl", "--ignore-gpu-blocklist"] : []), "about:blank"], { stdout: "ignore", stderr: "ignore" });

class Tab {
  private id = 1;
  private waiting = new Map<number, (m: any) => void>();
  constructor(private ws: WebSocket, readonly target: string) {
    ws.onmessage = (e) => {
      const m = JSON.parse(String(e.data));
      this.waiting.get(m.id)?.(m);
      this.waiting.delete(m.id);
    };
  }
  send(method: string, params: object = {}): Promise<any> {
    const id = this.id++;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, (m) => (m.error ? reject(new Error(m.error.message)) : resolve(m.result)));
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval<T = any>(expression: string): Promise<T> {
    const r = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  }
  text = () => this.eval<string>("document.body.innerText");
  async picture(name: string) {
    if (!out) return;
    const { data } = await this.send("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(out, `${name}.png`), Buffer.from(data, "base64"));
  }
  async mouse(type: string, x: number, y: number, more: object = {}) {
    await this.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1, ...more });
  }
  async click(x: number, y: number) {
    await this.mouse("mousePressed", x, y);
    await this.mouse("mouseReleased", x, y);
  }
  async type(text: string) {
    for (const key of text) for (const type of ["keyDown", "keyUp"]) await this.send("Input.dispatchKeyEvent", { type, key, text: type === "keyDown" ? key : undefined });
  }
  close = () => fetch(`${debug}/json/close/${this.target}`).catch(() => {});
}
let debug = "";
async function attach(t: any) {
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  const tab = new Tab(ws, t.id);
  await tab.send("Page.enable");
  return tab;
}
async function openTab(url: string, width = 1300, height = 900) {
  const t: any = await (await fetch(`${debug}/json/new?${encodeURIComponent(url)}`, { method: "PUT" })).json();
  const tab = await attach(t);
  await tab.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await until(`${url} to load`, 15_000, () => tab.eval(`location.href !== "about:blank" && document.readyState === "complete"`));
  return tab;
}
/** The sidebar in a tab of its own, with a page in Browsers but nothing started. */
async function sidebar(url: string, { shape = "phone", browser = "safari", width = 420, height = 1000, dpr = 1 } = {}) {
  const b = await openTab(`chrome-extension://${ID}/panel.html?tool=agents`, width, height);
  await b.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: dpr, mobile: false });
  await b.eval(`localStorage.shape = "${shape}"; localStorage.browser = "${browser}"; localStorage.apart = "no"`);
  await b.send("Page.navigate", { url: `chrome-extension://${ID}/panel.html?tool=browsers&url=${encodeURIComponent(url)}` });
  await until("the sidebar", 10_000, () => b.eval(`!!document.querySelector('[data-browser="safari"] small')?.textContent && !document.querySelector('[data-browser="safari"]').disabled`));
  return b;
}
/** The sidebar in a tab of its own, for the tab with this address. */
async function menu(url: string, tool: string) {
  const helper = await openTab(`chrome-extension://${ID}/panel.html`, 400, 600);
  const id = await until("the tab", 5000, () => helper.eval<number>(`chrome.tabs.query({}).then((t) => t.find((x) => x.url === ${JSON.stringify(url)})?.id)`));
  helper.close();
  return openTab(`chrome-extension://${ID}/panel.html?tab=${id}&tool=${tool}`, 400, 600);
}
const targets = async () => (await (await fetch(`${debug}/json/list`)).json()) as { type: string; url: string }[];
/** Memory of this browser's helpers, by what they are. */
function children(pid: number) {
  const all = Bun.spawnSync(["ps", "-eo", "pid=,ppid=,args="]).stdout.toString().trim().split("\n").map((l) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(l)!).map((m) => ({ pid: +m[1], ppid: +m[2], args: m[3] }));
  const set = new Set([pid]);
  for (let again = true; again; ) {
    again = false;
    for (const p of all) if (set.has(p.ppid) && !set.has(p.pid)) set.add(p.pid), (again = true);
  }
  return all.filter((p) => set.has(p.pid) && p.pid !== pid);
}
const engineCount = () => ({
  host: children(chrome.pid).filter((p) => /native-host\.ts/.test(p.args) && !/\/bin\/sh/.test(p.args)).length,
  webkit: children(chrome.pid).filter((p) => /WPEWebProcess|MiniBrowser/.test(p.args)).length,
  firefox: children(chrome.pid).filter((p) => /ms-playwright\/firefox/.test(p.args)).length,
  chrome: children(chrome.pid).filter((p) => /playwright_chromiumdev_profile/.test(p.args)).length,
});

// ---------- the checks ----------

async function opengraph() {
  const tab = await openTab(`${base}/share`);
  const m = await menu(`${base}/share`, "opengraph");
  const text = await until("the Open Graph report", 15_000, async () => /present/.test(await m.text()) && m.text());
  check("Open Graph counts the tags", /3\/6 present/.test(text), text);
  check("Open Graph sees that JavaScript added a tag", /Added by JavaScript\s+og:description/.test(text), text);
  check("Open Graph reports the relative, tiny picture", /isn't absolute/.test(text) && /Too small, 1 × 1/.test(text), text);
  check("Open Graph offers the missing tags", /<meta property="og:url"/.test(text) && !/<meta property="og:title"/.test(text), text);
  await m.picture("opengraph");
  m.close();
  tab.close();
}

async function tech() {
  const tab = await openTab(`${base}/share`);
  const m = await menu(`${base}/share`, "tech");
  const text = await until("the technologies", 40_000, async () => /Checked against/.test(await m.text()) && m.text());
  check("Tech finds WordPress, React and Nginx with versions", /WordPress\s+6\.8\.1/.test(text) && /React\s+19\.2\.0/.test(text) && /Nginx\s+1\.27\.1/i.test(text), text);
  check("Tech ended its worker", !(await targets()).some((t) => t.type === "worker" && /tech-worker/.test(t.url)), await targets());
  await m.picture("tech");
  const again = Date.now();
  const m2 = await menu(`${base}/share`, "tech");
  await until("the technologies again", 10_000, async () => /Checked against/.test(await m2.text()));
  console.log(`     second time: ${Date.now() - again} ms`);
  m.close(), m2.close(), tab.close();
}

const seconds = (file: string) => Number(Bun.spawnSync(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", join(downloads, file)]).stdout.toString());
async function save(path: string, name: string, press: string, length: number) {
  const tab = await openTab(`${base}${path}`);
  await Bun.sleep(1200);
  const m = await menu(`${base}${path}`, "media");
  await until(`the ${press} button`, 15_000, () => m.eval(`!![...document.querySelectorAll("#tool button")].find((b) => b.textContent === ${JSON.stringify(press)})`));
  await m.picture(`media-${name.replace(/\W+/g, "-")}`);
  await m.eval(`[...document.querySelectorAll("#tool button")].find((b) => b.textContent === ${JSON.stringify(press)}).click()`);
  const file = await until("the file", 40_000, () => readdirSync(downloads).find((f) => f.startsWith(name) && !f.endsWith(".crdownload"))).catch(async (e) => (check(`Media saves ${path}`, false, `${e.message}\n${await m.text()}`), ""));
  if (file) check(`Media saves ${path} as ${file}`, Math.abs(seconds(file) - length) < 0.7, `${seconds(file)} s`);
  await m.picture(`media-${name.replace(/\W+/g, "-")}-done`);
  m.close(), tab.close();
}
async function media() {
  const offscreen = async () => (await targets()).some((t) => /offscreen\.html/.test(t.url));
  check("Media: no hidden page before the first click", !(await offscreen()));
  await save("/film", "Film pendek", "Save", 12);
  await save("/hls", "Film stream", "Save", 12);
  await save("/player", "Film blob", "Record the player", 6);
  const gone = await until("the hidden page to close", 60_000, async () => !(await offscreen())).catch(() => false);
  check("Media: the hidden page closes by itself", gone);
  const helper = await openTab(`chrome-extension://${ID}/panel.html`, 400, 900);
  const left = await until("the watching to end", 330_000, async () => !(await helper.eval<any[]>("chrome.scripting.getRegisteredContentScripts()")).length).catch(() => false);
  check("Media: no scripts stay registered", left);
  await helper.picture("menu");
  helper.close();
}

async function browsers() {
  const b = await sidebar(`${base}/app`);
  await b.picture("browsers-start");
  check("nothing starts before a click", !engineCount().webkit && !engineCount().chrome && !engineCount().firefox, engineCount());
  const last = (k: string) => said[k]?.at(-1) ?? "";
  const shown = () => b.eval<boolean>(`!document.getElementById("screen").classList.contains("hidden") && document.getElementById("picture").width > 100`);
  /** The colour in the middle of the picture. */
  const colour = (x = "p.width / 2", y = "p.height * 0.8") => b.eval<string>(`(async () => { const c = new OffscreenCanvas(1, 1).getContext("2d"); const p = document.getElementById("picture"); c.drawImage(p, ${x}, ${y}, 1, 1, 0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3).join(","); })()`);
  const red = async () => { const [r, g, bl] = (await colour()).split(",").map(Number); return r > 160 && g < 70 && bl < 70; };
  /** Whose picture it is: the corner is green in Safari, blue in Chrome, yellow in Firefox. The old one stays until the new engine has one. */
  const whose = async () => { const [r, g, bl] = (await colour("p.width - 12", "12")).split(",").map(Number); return bl > 160 ? "chrome" : r > 160 && g > 160 ? "firefox" : g > 160 ? "safari" : ""; };
  const box = () => b.eval<{ x: number; y: number }>(`(({ x, y }) => ({ x, y }))(document.getElementById("picture").getBoundingClientRect())`);
  const pick = (what: string, value: string) => b.eval(`document.querySelector('[data-${what}="${value}"]').click()`);

  for (const [name, ua] of [["safari", /iPhone.*Version\/[\d.]+ Mobile/], ["chrome", /Android.* Chrome\/\d+[\d.]* Mobile Safari/], ["firefox", /Android.* Firefox\/\d+/]] as [string, RegExp][]) {
    for (const k of Object.keys(said)) delete said[k];
    const t = Date.now();
    await pick("browser", name);
    if (!(await until(`${name}'s picture`, 20_000, async () => (await shown()) && ua.test(last("ua")) && (await red()) && (await whose()) === name).catch((e) => (check(`${name} shows the page`, false, `${e.message} ua=${last("ua")}`), false)))) continue;
    console.log(`     ${name}: first picture after ${Date.now() - t} ms, ${last("ua")}`);
    check(`${name} shows the page, as itself`, !/Headless/.test(last("ua")), last("ua"));
    const o = await box();
    await b.click(o.x + 60, o.y + 35);
    await b.type("halo");
    check(`${name}: typing arrives`, await until("the text", 5000, () => last("input") === "halo").catch(() => false), said);
    await b.click(o.x + 60, o.y + 85);
    await until("the list", 4000, () => b.eval(`!document.getElementById("select").classList.contains("hidden")`)).catch(() => {});
    if (name === "safari") await b.picture("browsers-select");
    await b.eval(`[...document.querySelectorAll("#select button")].find((x) => x.textContent === "tiga")?.click()`);
    check(`${name}: picking from a list`, await until("the pick", 4000, () => last("select") === "tiga").catch(() => false), said);
    await b.click(o.x + 60, o.y + 140);
    await until("the question", 4000, async () => /Yakin\?/.test(await b.text())).catch(() => {});
    if (name === "safari") await b.picture("browsers-dialog");
    await b.eval(`[...document.querySelectorAll("#note button")].find((x) => x.textContent === "OK")?.click()`);
    check(`${name}: answering a confirm`, await until("the answer", 4000, () => last("click") === "true").catch(() => false), said);
    await b.mouse("mouseWheel", o.x + 300, o.y + 300, { deltaX: 0, deltaY: 500, button: "none" });
    check(`${name}: scrolling`, await until("the scroll", 4000, () => Number(last("scroll")) > 300).catch(() => false), said);
    check(`${name}: console errors are listed`, /\d errors?/.test(await b.text()));
    const bar = await b.eval<any>(`({ url: document.getElementById("url").value, busy: !document.getElementById("busy").classList.contains("hidden"), small: document.getElementById("launch").matches(".small") })`);
    check(`${name}: the address bar, and done loading`, bar.url === `${base}/app` && !bar.busy && bar.small, bar);
    await b.picture(`browsers-${name}`);
    await Bun.sleep(1500);
    const n = engineCount();
    const others = Object.entries(n).filter(([k, v]) => k !== "host" && (k === "webkit") !== (name === "safari") ? v : k !== "host" && k !== "webkit" && k !== name && v);
    check(`${name} is the only engine in memory`, !others.length, n);
  }

  // Back to Safari: the login (a cookie) and the place on the page are still there.
  delete said.ua;
  await pick("browser", "safari");
  await until("Safari again", 15_000, () => last("ua"));
  check("switching back keeps the login", /login=ya/.test(last("ua")), last("ua"));
  check("switching back keeps the place", await until("the place", 6000, () => Number(last("scroll")) > 300).catch(() => false), said);

  await pick("browser", "chrome");
  await Bun.sleep(40);
  await pick("browser", "safari");
  check("changing one's mind while a browser starts leaves only the last one", await until("one engine", 15_000, async () => (await whose()) === "safari" && !(await b.eval(`!!document.querySelector("[data-starting]")`)) && engineCount().webkit > 0 && !engineCount().chrome && !engineCount().firefox).catch(() => false), engineCount());

  check("a phone has its own size, touch and sharpness", /\|402\|\d+\|3\|[1-9]/.test(last("ua")), last("ua"));
  await Bun.sleep(800);
  delete said.ua;
  await pick("shape", "desktop");
  check("a desktop without windows shows here, smaller", await until("the desktop", 15_000, async () => /Macintosh.*\|1280\|800\|/.test(last("ua")) && (await shown()) && (await b.eval<number>(`document.getElementById("picture").clientWidth`)) === 400).catch(() => false), last("ua"));
  await Bun.sleep(600);
  await b.picture("browsers-desktop");
  delete said.ua;
  delete said.scroll;
  await pick("shape", "phone");
  await until("the phone", 15_000, async () => /iPhone/.test(last("ua")) && (await whose()) === "safari" && (await b.eval<number>(`document.getElementById("picture").height / document.getElementById("picture").width`)) > 1.2);
  check("changing the screen keeps the place", await until("the place", 6000, () => Number(last("scroll")) > 300).catch(() => false), said);

  // Following a link, then back, on the phone.
  const o = await box();
  await b.mouse("mouseWheel", o.x + 100, o.y + 300, { deltaX: 0, deltaY: -900, button: "none" });
  check("a phone's page scrolls", await until("the top", 5000, () => last("scroll") === "0").catch(() => false), said);
  await b.click(o.x + 40, o.y + 190);
  const urlIs = (end: string) => until("the address", 6000, () => b.eval(`document.getElementById("url").value.endsWith(${JSON.stringify(end)})`)).catch(() => false);
  check("a tap follows a link", await urlIs("/two"), await b.eval("document.getElementById('url').value"));
  await b.eval(`document.querySelector('[data-go="back"]').click()`);
  check("back goes back", await urlIs("/app"));
  await b.eval(`(document.getElementById("url").value = "localhost:59999/none", document.getElementById("address").requestSubmit())`);
  check("an address that doesn't answer says so", await until("the note", 8000, async () => /didn't open/.test(await b.text())).catch(() => false), await b.text());
  await b.picture("browsers-failed");

  // Out of sight for a while: the engine ends, and comes back at the same page.
  await b.eval(`(Object.defineProperty(document, "hidden", { get: () => true, configurable: true }), document.dispatchEvent(new Event("visibilitychange")))`);
  await Bun.sleep(1500);
  check("hidden for a moment: the engine waits", engineCount().webkit > 0, engineCount());
  check("hidden for longer: the engine ends", await until("the engine to end", 8000, () => !engineCount().webkit).catch(() => false), engineCount());
  delete said.ua;
  await b.eval(`(delete document.hidden, document.dispatchEvent(new Event("visibilitychange")))`);
  check("back in sight: the same page comes back", await until("the page", 10_000, async () => /iPhone/.test(last("ua")) && (await shown())).catch(() => false), last("ua"));
  b.close();
  const freed = await until("everything to end", 10_000, () => Object.values(engineCount()).every((v) => !v)).catch(() => false);
  check("closing the sidebar ends the host and every engine", freed, engineCount());
}

/**
 * Frames per second that reach the page, the time from a click to its picture, and memory. Measure it at the size and
 * scale of a real screen, such as HARBOR_SIZE=1920x1010 HARBOR_DPR=1.3333333: the work grows with the pixels.
 */
async function speed() {
  const dpr = Number(process.env.HARBOR_DPR ?? 1);
  const [width, height] = (process.env.HARBOR_SIZE ?? "420x1000").split("x").map(Number);
  const pss = (pids: number[]) => pids.reduce((sum, pid) => { try { return sum + Number(/^Pss:\s+(\d+)/m.exec(readFileSync(`/proc/${pid}/smaps_rollup`, "utf8"))![1]) / 1024; } catch { return sum; } }, 0);
  for (const name of (process.env.HARBOR_ONLY ?? "safari chrome firefox").split(" ")) {
    const b = await sidebar(`${base}/smooth`, { browser: name, width, height, dpr });
    const asked = Date.now();
    await b.eval(`document.querySelector('[data-browser="${name}"]').click()`);
    await until("a picture", 20_000, () => b.eval(`!document.getElementById("screen").matches(".hidden, .waiting")`));
    const opened = Date.now() - asked;
    await b.eval(`(() => { window.n = 0; const P = ImageBitmapRenderingContext.prototype; const t = P.transferFromImageBitmap; P.transferFromImageBitmap = function (x) { n++; return t.call(this, x); }; })()`);
    await Bun.sleep(1000);
    const from = await b.eval<number>("n");
    await Bun.sleep(4000);
    const fps = ((await b.eval<number>("n")) - from) / 4;
    const o = await b.eval<{ x: number; y: number }>(`(({ x, y }) => ({ x, y }))(document.getElementById("picture").getBoundingClientRect())`);
    // The page turns green or white on each press; the median of nine.
    const times: number[] = [];
    for (let i = 0; i < 9; i++) {
      const green = i % 2 === 0;
      const delay = b.eval<number>(`new Promise((done) => { let t; document.getElementById("picture").addEventListener("mousedown", () => (t = performance.now()), { capture: true, once: true }); const g = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true }); const p = document.getElementById("picture"); (function look() { if (t) { g.drawImage(p, p.width - 20, 20, 1, 1, 0, 0, 1, 1); if ((g.getImageData(0, 0, 1, 1).data[0] < 128) === ${green}) return done(performance.now() - t); } requestAnimationFrame(look); })(); setTimeout(() => done(5000), 5000); })`);
      await Bun.sleep(150);
      await b.click(o.x + 100, o.y + 50);
      times.push(await delay);
    }
    const ms = times.sort((x, y) => x - y)[4];
    const mine = children(chrome.pid).filter((p) => /native-host\.ts/.test(p.args)).map((p) => p.pid);
    const all = new Set(mine.flatMap((pid) => [pid, ...children(pid).map((p) => p.pid)]));
    const pixels = await b.eval<string>(`document.getElementById("picture").width + "x" + document.getElementById("picture").height`);
    console.log(`     ${name}: there after ${opened} ms, ${fps.toFixed(0)} pictures a second, ${pixels}, click to picture ${ms.toFixed(0)} ms (${times[0].toFixed(0)} to ${times[8].toFixed(0)}), ${pss([...all]).toFixed(0)} MB`);
    check(`${name} is smooth and quick`, fps > 18 && ms < 150, { fps, ms });
    await b.picture(`speed-${name}`);
    await b.close();
    await until("the engine to end", 8000, () => !engineCount().host);
  }
}

/** What the hidden desktop of scripts/hidden-desktop.sh shows, and a keyboard for it. */
function desktop() {
  if (!process.env.HIDDEN_DESKTOP) throw new Error("Run this one through scripts/hidden-desktop.sh, it opens windows");
  const shell = (js: string) => /^\(true, '(.*)'\)$/s.exec(Bun.spawnSync(["gdbus", "call", "--session", "--dest", "org.gnome.Shell", "--object-path", "/org/gnome/Shell", "--method", "org.gnome.Shell.Eval", js]).stdout.toString().trim())?.[1] ?? "";
  const all = `global.get_window_actors().map((a) => a.meta_window).filter((w) => w.get_title())`;
  const save = (file: string) => Bun.spawnSync(["gdbus", "call", "--session", "--dest", "org.gnome.Shell.Screenshot", "--object-path", "/org/gnome/Shell/Screenshot", "--method", "org.gnome.Shell.Screenshot.Screenshot", "false", "false", file]);
  return {
    list: () => JSON.parse(shell(`${all}.map((w) => ({ title: w.get_title(), width: w.get_frame_rect().width, height: w.get_frame_rect().height, front: w.has_focus() }))`) || "[]") as { title: string; width: number; height: number; front: boolean }[],
    each: (js: string) => shell(`${all}.forEach((w) => ${js})`),
    photo: (name: string) => out && save(join(out, `${name}.png`)),
    save,
    press(...keys: number[]) {
      shell(`(globalThis.keys ??= imports.gi.Clutter.get_default_backend().get_default_seat().create_virtual_device(imports.gi.Clutter.InputDeviceType.KEYBOARD_DEVICE)); 1`);
      for (const [k, down] of [...keys.map((k) => [k, 1]), ...keys.toReversed().map((k) => [k, 0])]) shell(`keys.notify_keyval(global.get_current_time() * 1000, ${k}, ${down}); 1`);
    },
  };
}

/** Engines in windows of their own. Only on a hidden desktop: scripts/hidden-desktop.sh bun scripts/e2e-tools.ts windows */
async function windows() {
  const { list, each, photo, save } = desktop();
  const b = await sidebar(`${base}/smooth`, { shape: "desktop", dpr: Number(process.env.HIDDEN_SCALE) });
  const click = (selector: string) => b.eval(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const last = (k: string) => said[k]?.at(-1) ?? "";
  /** How much of the screen is purple, as a part of the moving square. More than 1: lines it left behind. */
  const purple = async (size = 120) => {
    const file = join(work, "screen.png");
    save(file);
    const n = await b.eval<number>(`(async () => { const i = await createImageBitmap(new Blob([Uint8Array.fromBase64("${readFileSync(file).toString("base64")}")])); const c = new OffscreenCanvas(i.width, i.height).getContext("2d"); c.drawImage(i, 0, 0); const d = c.getImageData(0, 0, i.width, i.height).data; let n = 0; for (let k = 0; k < d.length; k += 4) if (d[k + 2] > 200 && d[k + 2] > d[k + 1] + 12) n++; return n; })()`);
    return n / (size * Number(process.env.HIDDEN_SCALE)) ** 2;
  };
  for (const [name, ua] of [["safari", /Version\/[\d.]+ Safari/], ["chrome", / Chrome\/\d+[\d.]* Safari/], ["firefox", /Firefox\/\d+/]] as [string, RegExp][]) {
    const asked = Date.now();
    await click(`[data-browser="${name}"]`);
    const there = await until(`${name}'s window`, 15_000, () => list().length === 1 && list()[0].front && /Mulus/.test(list()[0].title) && ua.test(last("fps")) && list()[0]).catch(() => null);
    check(`${name} opens in a window of its own, in front, and the one before it is gone`, there, { list: list(), fps: last("fps") });
    console.log(`     ${name}: there after ${Date.now() - asked} ms, with the page's first second`);
    check(`${name}: the sidebar says so`, await until("the note", 3000, async () => /is in its own window/.test(await b.text())).catch(() => false), await b.text());
    photo(`window-${name}`);
    each("w.maximize()");
    await Bun.sleep(1500);
    said.fps = [];
    await Bun.sleep(3200);
    const [fps, width, height, scale] = last("fps").split("|").map(Number);
    console.log(`     ${name}: ${said.fps.map((x) => x.split("|")[0]).join(", ")} pictures a second at ${width}x${height}, scale ${scale}`);
    const wanted = name === "safari" ? 1 : Number(process.env.HIDDEN_SCALE); // Safari's engine has no scale of 133%
    check(`${name}: no more pixels than the screen has, and as smooth as it`, Math.abs(scale - wanted) < 0.01 && fps > (process.env.HIDDEN_VBLANK || name !== "safari" ? Number(process.env.HIDDEN_HZ) * 0.9 : 50), last("fps"));
    if (name === "safari") check("nothing stays behind what moves", (await purple()) < 1.05, await purple());
    each("w.unmaximize()");
    await Bun.sleep(700);
    each("w.move_resize_frame(true, 40, 60, 640, 600)");
    check(`${name}: the window can be made small`, await until("a small page", 5000, () => Number(last("fps").split("|")[1]) <= 640).catch(() => false), last("fps"));
  }
  await b.picture("windows-sidebar");
  await click('[data-shape="phone"]');
  await click('[data-browser="safari"]');
  check("a phone goes to the sidebar, and the window closes", await until("the phone", 15_000, async () => /iPhone/.test(last("fps")) && !list().length && (await b.eval(`!document.getElementById("screen").matches(".hidden, .waiting")`))).catch(() => false), { list: list(), fps: last("fps") });
  await click("#own");
  check("and into a window on a click", await until("the phone", 15_000, () => list().length === 1 && list()[0].width === 402 && /Mulus/.test(list()[0].title)).catch(() => false), { list: list(), fps: last("fps") });
  await Bun.sleep(1200);
  photo("window-phone");
  const phone = await purple(120 * 402 / 980); // a page without a viewport tag is 980 wide on an iPhone
  check("nothing stays behind what moves on a phone", phone < 1.15, phone);
  await b.eval(`document.getElementById("url").value = "${base}/app"; document.getElementById("address").requestSubmit()`);
  check("the address bar steers the window", await until("the other page", 8000, () => /iPhone/.test(last("ua"))).catch(() => false), said);
  await b.close();
  await Bun.sleep(4000);
  check("closing the sidebar leaves the window open", list().length === 1 && engineCount().webkit > 0, { list: list(), ...engineCount() });
  const again = await sidebar(`${base}/app`);
  check("a sidebar opened later knows of the window", await until("the note", 5000, async () => /Safari is in its own window/.test(await again.text())).catch(() => false), await again.text());
  each("w.delete(global.get_current_time())");
  check("closing the window ends the engine, and the sidebar is back at the start", await until("the end", 8000, async () => !engineCount().webkit && !(await again.eval(`document.getElementById("launch").matches(".small")`))).catch(() => false), { ...engineCount(), text: await again.text() });
  await again.close();
  check("with both gone nothing is left", await until("the end", 8000, () => Object.values(engineCount()).every((n) => !n)).catch(() => false), engineCount());
}

/** Harbor's button and the real sidebar, next to a page: scripts/hidden-desktop.sh bun scripts/e2e-tools.ts panel */
async function panel() {
  const { photo, press, each, list } = desktop();
  const page = await openTab(`${base}/app`);
  await page.send("Emulation.clearDeviceMetricsOverride");
  await fetch(`${debug}/json/activate/${page.target}`);
  await until("the window", 8000, () => list().some((w) => w.front));
  each("w.maximize()");
  await Bun.sleep(1200);
  const shortcut = () => press(0xffe3, 0xffe1, 0x59); // Ctrl+Shift+Y, the same as a click on Harbor's button
  shortcut();
  const target = await until("the sidebar", 8000, async () => (await (await fetch(`${debug}/json/list`)).json()).find((t: any) => t.url.endsWith("/panel.html"))).catch(() => null);
  check("Harbor's button opens the sidebar", target, await targets());
  if (!target) return;
  const b = await attach(target);
  await Bun.sleep(600);
  photo("panel-first");
  await b.eval(`document.querySelector('[data-tool="opengraph"]').click()`);
  check("a tool may look at the page the button was pressed on", await until("the check", 8000, async () => /present/.test(await b.text())).catch(() => false), await b.text());
  photo("panel-opengraph");
  await b.eval(`(localStorage.shape = "phone", document.querySelector('[data-tool="browsers"]').click())`);
  await until("the browsers", 8000, () => b.eval(`!!document.querySelector('[data-browser="safari"] small').textContent`));
  const width = await b.eval<number>("innerWidth");
  delete said.ua;
  const asked = Date.now();
  await b.eval(`document.querySelector('[data-browser="safari"]').click()`);
  check("Safari on an iPhone, next to the page", await until("the picture", 15_000, async () => /iPhone/.test(said.ua?.at(-1) ?? "") && (await b.eval(`!document.getElementById("screen").matches(".hidden, .waiting")`))).catch(() => false), said.ua);
  console.log(`     there after ${Date.now() - asked} ms, sidebar ${width} wide`);
  await Bun.sleep(1200);
  photo("panel-phone");
  await b.eval(`document.getElementById("follow").checked || document.getElementById("follow").click()`);
  await page.eval(`location.href = "/two"`);
  check("Follow this tab: the browser goes along", await until("the other page", 8000, () => b.eval(`document.getElementById("url").value.endsWith("/two")`)).catch(() => false), await b.eval(`document.getElementById("url").value`));
  shortcut();
  check("pressed again, it closes, and everything ends", await until("the end", 8000, async () => !(await targets()).some((t) => t.url.endsWith("/panel.html")) && !engineCount().webkit && !engineCount().host).catch(() => false), engineCount());
}

async function setup() {
  const b = await openTab(`chrome-extension://${ID}/browsers.html?url=${encodeURIComponent(`${base}/app`)}`);
  await until("the offer", 10_000, async () => /Set up the browsers/.test(await b.text()));
  await b.picture("setup-offer");
  await b.eval(`[...document.querySelectorAll("#note button")].find((x) => x.textContent === "Download").click()`);
  const seen = new Set<string>();
  const watch = setInterval(async () => seen.add(await b.eval<string>(`document.getElementById("setupText")?.textContent + " " + (document.getElementById("setupBar")?.value > 0)`).catch(() => "")), 200);
  await Bun.sleep(4000);
  await b.picture("setup-running");
  const ok = await until("the first page", 90_000, () => b.eval(`!document.getElementById("screen").classList.contains("hidden")`)).catch(() => false);
  clearInterval(watch);
  check("a first setup downloads the engines and opens the page", ok && [...seen].some((s) => /Safari's engine true/.test(s)) && [...seen].some((s) => /Firefox true/.test(s)), `${[...seen].join(" | ")}\n${await b.text()}`);
  b.close();
}

async function mac() {
  const b = await openTab(`chrome-extension://${ID}/browsers.html?url=${encodeURIComponent(`${base}/app`)}`);
  await until("a picture", 15_000, () => b.eval(`!document.getElementById("screen").classList.contains("hidden")`));
  delete said.ua;
  await b.eval(`(document.getElementById("mac").value = "mac", document.getElementById("mac").dispatchEvent(new Event("change")))`);
  await Bun.sleep(3000);
  check("the engine ends while a real Mac is used", !engineCount().webkit, engineCount());
  await b.picture("mac-starting");
  const ua = await until("the Mac's Safari", 300_000, () => said.ua?.at(-1)).catch(() => "");
  check("a real Safari on a real Mac opens the page", /Macintosh.*Version\/[\d.]+ Safari/.test(String(ua)), `${ua}\n${await b.text()}`);
  await Bun.sleep(9000);
  await b.picture("mac");
  b.close();
  await Bun.sleep(9000);
  const list = Bun.spawnSync([process.execPath, Bun.which("lab")!, "list"]).stdout.toString();
  check("closing the page gives the Mac back", !/^mac/m.test(list), list);
}

/** Pictures of a real page, to look at. */
async function look(url: string) {
  const dpr = Number(process.env.HARBOR_DPR ?? 1);
  const tab = await openTab(url);
  await Bun.sleep(4000);
  const address = await tab.eval<string>("location.href");
  for (const [tool, done] of [["opengraph", /present/], ["tech", /Checked against|Nothing known/], ["media", /Nothing found|Save|Record/]] as [string, RegExp][]) {
    const t = Date.now();
    const m = await menu(address, tool);
    const text = await until(tool, 40_000, async () => done.test(await m.text()) && m.text()).catch(async () => `NOT DONE ${await m.text()}`);
    console.log(`--- ${tool}, ${Date.now() - t} ms\n${text.replace(/\n+/g, "\n").slice(0, 2500)}`);
    await m.picture(`real-${tool}`);
    m.close();
  }
  tab.close();
  const b = await openTab(`chrome-extension://${ID}/panel.html`);
  await b.send("Emulation.setDeviceMetricsOverride", { width: 1300, height: 900, deviceScaleFactor: dpr, mobile: false });
  await b.eval(`localStorage.shape = "desktop"; localStorage.browser = "safari"`);
  await b.send("Page.navigate", { url: `chrome-extension://${ID}/browsers.html?url=${encodeURIComponent(url)}` });
  for (const [name, shape] of [["safari", "desktop"], ["chrome", "desktop"], ["firefox", "desktop"], ["safari", "phone"]]) {
    await until("the page", 15_000, () => b.eval(`!!document.querySelector('[data-browser="${name}"]')`));
    await b.eval(`document.querySelector('[data-browser="${name}"]').click(); document.querySelector('[data-shape="${shape}"]').click()`);
    await Bun.sleep(7000);
    await b.picture(`real-${name}-${shape}`);
  }
}

/** With agents off and no tool open, nothing of Harbor is left in memory. */
async function idle() {
  const helper = await openTab(`${base}/two`);
  const mine = async () => (await targets()).filter((t) => t.url.includes(ID)).map((t) => `${t.type} ${t.url}`);
  for (const t of (await (await fetch(`${debug}/json/list`)).json()) as any[]) if (t.type === "page" && t.url.includes(ID)) await fetch(`${debug}/json/close/${t.id}`);
  const asleep = await until("Harbor's script to stop", 50_000, async () => !(await mine()).length).catch(() => false);
  check("nothing of Harbor is left in memory when idle", asleep && !engineCount().host, { left: await mine(), ...engineCount() });
  helper.close();
}

try {
  await until("the browser", 15_000, async () => {
    const [port] = readFileSync(join(profile, "DevToolsActivePort"), "utf8").split("\n");
    debug = `http://127.0.0.1:${port}`;
    return (await targets()).length;
  });
  await until("Harbor", 10_000, async () => (await targets()).some((t) => t.url.includes(ID)));
  if (real) await look(real);
  if (fresh) await setup();
  if (only.includes("mac")) await mac();
  if (want("opengraph")) await opengraph();
  if (want("tech")) await tech();
  if (want("media")) await media();
  if (want("browsers")) await browsers();
  if (want("speed")) await speed();
  if (only.includes("windows")) await windows();
  if (only.includes("panel")) await panel();
  if (want("idle")) await idle();
} catch (e) {
  check("no crash", false, (e as Error).stack);
} finally {
  chrome.kill();
  await chrome.exited;
  site.stop(true);
  rmSync(work, { recursive: true, force: true });
}
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
