// End-to-end check, local only (not part of `bun test`): a headless Chromium with the extension,
// the real native host and the real MCP server, driven as an MCP client would.
// Run: bun scripts/e2e.ts   (HARBOR_E2E_CHROME=/path/to/chrome to pick the browser)
// Works in ~/.cache/harbor-e2e/<pid>/ and deletes it at the end.
import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync, appendFileSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const DEV_ID = "jakhaiahmgnoakgcloldbnheighfnkga";
const TOTAL_MS = 120_000;

function findChrome() {
  if (process.env.HARBOR_E2E_CHROME) return existsSync(process.env.HARBOR_E2E_CHROME) ? process.env.HARBOR_E2E_CHROME : "";
  const dir = join(homedir(), ".cache/ms-playwright");
  if (!existsSync(dir)) return "";
  const builds = readdirSync(dir)
    .filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]));
  for (const b of builds) {
    const bin = join(dir, b, "chrome-linux64/chrome");
    if (existsSync(bin)) return bin;
  }
  return "";
}

const chromeBin = findChrome();
if (!chromeBin) {
  console.log("skipped: no Chromium");
  process.exit(0);
}

const work = join(homedir(), ".cache/harbor-e2e", String(process.pid));
const ext = join(work, "extension");
const profileDir = join(work, "profile");
const harborHome = join(work, "harbor");

let chrome: ReturnType<typeof Bun.spawn> | null = null;
let server: ReturnType<typeof Bun.spawn> | null = null;
const http: ReturnType<typeof Bun.serve>[] = [];
let failed = 0;

async function cleanup() {
  for (const s of http) s.stop(true);
  if (server) server.kill("SIGTERM");
  if (chrome) {
    chrome.kill("SIGTERM");
    const exited = await Promise.race([chrome.exited.then(() => true), Bun.sleep(5000).then(() => false)]);
    if (!exited) chrome.kill("SIGKILL");
    await Promise.race([chrome.exited, Bun.sleep(2000)]);
  }
  if (server) await Promise.race([server.exited, Bun.sleep(2000)]);
  rmSync(work, { recursive: true, force: true });
}

const overall = setTimeout(async () => {
  console.log(`FAIL overall timeout of ${TOTAL_MS / 1000} s`);
  await cleanup();
  process.exit(1);
}, TOTAL_MS);
for (const sig of ["SIGINT", "SIGTERM"] as const)
  process.on(sig, async () => {
    await cleanup();
    process.exit(130);
  });

function check(name: string, ok: boolean, detail = "") {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${!ok && detail ? `\n     ${detail.replace(/\n/g, "\n     ").slice(0, 1500)}` : ""}`);
  return ok;
}

// ---------- test pages ----------

function startServers() {
  let portB = 0;
  const html = (body: string) => new Response(`<!doctype html><meta charset="utf-8">${body}`, { headers: { "content-type": "text/html; charset=utf-8" } });
  const one = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    idleTimeout: 0, // the /never frame must stay open
    fetch: (req) => {
      const path = new URL(req.url).pathname;
      // A frame that never finishes loading, like a stuck ad: reading the page must not wait for it.
      if (path === "/never") return new Response(new ReadableStream({ start: (c) => c.enqueue(new TextEncoder().encode("<!doctype html><p>loading forever")) }), { headers: { "content-type": "text/html" } });
      if (path === "/stuck") return html(`<title>Harbor e2e stuck</title><p>Stuck page text</p><iframe src="/never" width="400" height="200"></iframe>`);
      return html(`<title>Harbor e2e one</title>
<style>body{margin:8px;font:16px sans-serif} #box{display:flex;justify-content:space-between;align-items:center;width:300px;height:200px;background:#ddd;user-select:none}</style>
<p><button id="main">Main button</button> <span id="out"></span></p>
<p><input id="field" aria-label="Field"> <textarea aria-label="Notes"></textarea></p>
<p><select id="fruit" aria-label="Fruit"><option value="a">Apple</option><option value="b">Banana</option><option value="c">Cherry</option></select> <span id="picked"></span></p>
<div id="box"><span>drag start</span><span>drag end</span></div>
<p id="drag"></p><p id="hover"></p><p id="keys"></p>
<p><button id="ask">Confirm button</button> <span id="answer"></span></p>
<p><input type="file" id="file" aria-label="Photo" multiple> <button id="attach">Attach a file</button> <span id="drop" role="button">Drop zone</span></p><p id="got"></p>
<p><a href="http://localhost:${portB}/">Go to site two</a></p>
<div style="height:150px"></div>
<iframe src="http://localhost:${portB}/frame" width="400" height="200"></iframe>
<p id="late"></p>
<script>
const $ = (id) => document.getElementById(id);
const got = async (how, files) => ($("got").textContent = how + ":" + (await Promise.all([...files].map(async (f) => { const b = new Uint8Array(await f.arrayBuffer()); return f.name + "," + f.type + "," + b.length + "," + b.reduce((a, x) => (a + x) % 65521, 0); }))).join(";"));
$("file").addEventListener("change", (e) => got("field", e.target.files));
$("attach").onclick = () => { const i = document.createElement("input"); i.type = "file"; i.accept = "image/*"; i.onchange = () => got("picker", i.files); i.click(); };
$("drop").addEventListener("dragover", (e) => e.preventDefault());
$("drop").addEventListener("drop", (e) => { e.preventDefault(); got("drop", e.dataTransfer.files); });
$("main").onclick = () => ($("out").textContent = "clicked");
$("fruit").onchange = () => ($("picked").textContent = "picked=" + $("fruit").value);
let moves = 0, hovers = 0, down = "";
$("box").addEventListener("mousedown", (e) => { moves = 0; down = "down=" + e.clientX + "," + e.clientY; $("drag").textContent = down; });
$("box").addEventListener("mousemove", (e) => { if (e.buttons & 1) moves++; });
$("box").addEventListener("mouseup", (e) => { $("drag").textContent = down + " up=" + e.clientX + "," + e.clientY + " moves=" + moves; });
$("box").addEventListener("mouseover", () => ($("hover").textContent = "hovered=" + ++hovers));
document.addEventListener("keydown", (e) => ($("keys").textContent = "key=" + e.key.toLowerCase() + " ctrl=" + e.ctrlKey));
$("ask").onclick = () => ($("answer").textContent = "answer=" + confirm("Sure?"));
setTimeout(() => ($("late").textContent = "Late text arrived"), 800);
</script>`);
    },
  });
  const two = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: (req) =>
      new URL(req.url).pathname === "/frame"
        ? html(`<title>frame</title><button id="fb">Frame button</button><p id="fo"></p><script>document.getElementById("fb").onclick = () => (document.getElementById("fo").textContent = "frame clicked");</script>`)
        : html(`<title>Harbor e2e two</title><p>Site two</p>`),
  });
  portB = two.port;
  http.push(one, two);
  return { siteOne: `http://127.0.0.1:${one.port}/`, siteTwo: `http://localhost:${two.port}/` };
}

// ---------- MCP client ----------

type Result = { content?: { type: string; text?: string }[]; isError?: boolean };

class Client {
  private next = 1;
  private pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  decisions: string[] = [];
  asked: string[] = [];

  constructor(private proc: ReturnType<typeof Bun.spawn>) {
    this.read();
  }

  private write(msg: object) {
    const stdin = this.proc.stdin as import("bun").FileSink;
    stdin.write(JSON.stringify({ jsonrpc: "2.0", ...msg }) + "\n");
    stdin.flush();
  }

  private async read() {
    const decoder = new TextDecoder();
    let buf = "";
    for await (const chunk of this.proc.stdout as ReadableStream<Uint8Array>) {
      buf += decoder.decode(chunk, { stream: true });
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (!line) continue;
        let msg: any;
        try {
          msg = JSON.parse(line);
        } catch {
          continue;
        }
        if (msg.method && msg.id !== undefined) this.onRequest(msg);
        else if (msg.id !== undefined && this.pending.has(msg.id)) {
          const p = this.pending.get(msg.id)!;
          this.pending.delete(msg.id);
          if (msg.error) p.reject(new Error(msg.error.message ?? "error"));
          else p.resolve(msg.result);
        }
      }
    }
  }

  private async onRequest(msg: any) {
    if (msg.method === "elicitation/create") {
      this.asked.push(String(msg.params?.message ?? ""));
      const decision = this.decisions.shift();
      await Bun.sleep(2000); // slower than a client with no one to ask
      this.write({ id: msg.id, result: decision ? { action: "accept", content: { decision } } : { action: "decline" } });
    } else this.write({ id: msg.id, result: {} });
  }

  request(method: string, params: object = {}): Promise<any> {
    const id = this.next++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.write({ id, method, params });
    });
  }

  notify(method: string, params: object = {}) {
    this.write({ method, params });
  }

  async call(name: string, args: object = {}): Promise<{ text: string; isError: boolean }> {
    try {
      const r: Result = await this.request("tools/call", { name, arguments: args });
      return { text: (r.content ?? []).map((c) => c.text ?? "").join("\n"), isError: !!r.isError };
    } catch (e) {
      return { text: (e as Error).message, isError: true };
    }
  }
}

const refOf = (outline: string, pattern: RegExp) => pattern.exec(outline)?.[1];

// ---------- run ----------

async function main() {
  mkdirSync(work, { recursive: true });
  mkdirSync(harborHome, { recursive: true, mode: 0o700 });

  // The extension, with site access granted up front and browser control on.
  cpSync(join(root, "extension"), ext, { recursive: true });
  const manifest = JSON.parse(readFileSync(join(ext, "manifest.json"), "utf8"));
  manifest.host_permissions = ["<all_urls>"];
  writeFileSync(join(ext, "manifest.json"), JSON.stringify(manifest, null, 2));
  appendFileSync(join(ext, "background.js"), "\napi.storage.local.set({ controlEnabled: true, allowScripts: true });\n");

  // The native host, registered for this profile only.
  const launcher = join(work, "native-host.sh");
  writeFileSync(launcher, `#!/bin/sh\nexport HARBOR_HOME='${harborHome}'\nexec '${process.execPath}' '${join(root, "host/src/native-host.ts")}' "$@"\n`);
  chmodSync(launcher, 0o755);
  mkdirSync(join(profileDir, "NativeMessagingHosts"), { recursive: true });
  writeFileSync(
    join(profileDir, "NativeMessagingHosts/io.github.azvyae.harbor.json"),
    JSON.stringify({ name: "io.github.azvyae.harbor", description: "Harbor e2e", path: launcher, type: "stdio", allowed_origins: [`chrome-extension://${DEV_ID}/`] }, null, 2),
  );

  const { siteOne, siteTwo } = startServers();
  const env = { ...process.env, HARBOR_HOME: harborHome, HARBOR_PROFILE: "", HARBOR_BROWSER: "", XDG_CURRENT_DESKTOP: "" }; // headless: leave the desktop's focus setting alone

  chrome = Bun.spawn(
    [
      chromeBin,
      "--headless=new",
      `--user-data-dir=${profileDir}`,
      `--disable-extensions-except=${ext}`,
      `--load-extension=${ext}`,
      "--disable-features=DisableLoadExtensionCommandLineSwitch",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-gpu",
      "--window-size=1200,900",
      "about:blank",
    ],
    { env, stdout: "ignore", stderr: "ignore" },
  );

  server = Bun.spawn([process.execPath, join(root, "host/src/mcp-server.ts")], { cwd: root, env, stdin: "pipe", stdout: "pipe", stderr: "inherit" });
  const mcp = new Client(server);
  await mcp.request("initialize", { protocolVersion: "2025-06-18", capabilities: { elicitation: {} }, clientInfo: { name: "harbor-e2e", version: "1" } });
  mcp.notify("notifications/initialized");

  const list = await mcp.request("tools/list");
  const names: string[] = (list?.tools ?? []).map((t: any) => t.name);
  check("tools/list has 25 tools with upload_file, evaluate and no javascript", names.length === 25 && names.includes("upload_file") && names.includes("request_sites") && names.includes("evaluate") && !names.includes("javascript"), names.join(", "));

  const bogus = await mcp.call("tab_open", { url: siteOne, bogus: 1 });
  check("an unknown argument is refused", bogus.isError, bogus.text);

  // The browser needs a moment to start and connect.
  let first = { text: "", isError: true };
  for (const end = Date.now() + 30_000; Date.now() < end; ) {
    first = await mcp.call("tabs_list");
    if (!first.isError) break;
    await Bun.sleep(500);
  }
  if (!check("the browser connects (first tabs_list)", !first.isError, first.text)) return;

  // Site one: asked about, allowed for the session, then opened.
  mcp.decisions.push("session");
  const opened = await mcp.call("tab_open", { url: siteOne });
  check("tab_open asks about 127.0.0.1", mcp.asked.length === 1 && mcp.asked[0].includes("127.0.0.1"), mcp.asked.join(" | "));
  check("tab_open opens site one after the answer", !opened.isError && /Opened tab \d+/.test(opened.text), opened.text);
  const tabId = Number(/Opened tab (\d+)/.exec(opened.text)?.[1]);

  // Sites listed up front: only the new one is asked about; allow_site only takes a site Harbor asked about.
  mcp.decisions.push("always");
  const req = await mcp.call("request_sites", { sites: ["https://example.org/x", siteOne] });
  check("request_sites asks only about the new site and stores the answer", !req.isError && /Allowed example\.org from now on/.test(req.text) && /Already allowed: 127\.0\.0\.1/.test(req.text) && mcp.asked.length === 2, req.text);
  const unasked = await mcp.call("allow_site", { site: "example.net", decision: "always" });
  check("allow_site refuses a site Harbor didn't ask about", unasked.isError && /didn't ask about example\.net/.test(unasked.text), unasked.text);

  const late = await mcp.call("wait_for", { text: "Late text arrived" });
  check("wait_for waits for the late text", !late.isError && /Waited \d+ ms/.test(late.text), late.text);

  const tabs = await mcp.call("tabs_list");
  check("tabs_list shows the tab", !tabs.isError && tabs.text.includes(String(tabId)) && tabs.text.includes(siteOne), tabs.text);

  const outline = await mcp.call("read_page");
  const main = refOf(outline.text, /\[(r\d+)\] button "Main button"/);
  const frameButton = refOf(outline.text, /\[(f\d+r\d+)\] button "Frame button"/);
  const field = refOf(outline.text, /\[(r\d+)\] input:text "Field"/);
  const fruit = refOf(outline.text, /\[(r\d+)\] select "Fruit"/);
  const confirmButton = refOf(outline.text, /\[(r\d+)\] button "Confirm button"/);
  const link = refOf(outline.text, /\[(r\d+)\] link "Go to site two"/);
  check("read_page shows refs", !outline.isError && !!main && !!field && !!fruit && !!confirmButton && !!link, outline.text);
  check("read_page lists the frame with f<id>r<n> refs", /^--- frame f\d+: http:\/\/localhost:\d+\/frame ---$/m.test(outline.text) && !!frameButton, outline.text);

  const getText = async () => (await mcp.call("get_text")).text;

  const click = await mcp.call("click", { ref: main });
  check("click by ref", !click.isError && (await getText()).includes("clicked"), click.text);

  const frameClick = await mcp.call("click", { ref: frameButton });
  check("click in a frame by its frame ref", !frameClick.isError && (await getText()).includes("frame clicked"), frameClick.text);

  const typed = await mcp.call("type", { ref: field, text: "hello e2e" });
  const afterType = await mcp.call("read_page");
  check("type into the input", !typed.isError && afterType.text.includes('value="hello e2e"'), typed.text + "\n" + afterType.text);

  const key = await mcp.call("press_key", { key: "Ctrl+B" });
  check("press_key Ctrl+B", !key.isError && (await getText()).includes("key=b ctrl=true"), key.text);

  const found = await mcp.call("find", { query: "drag" });
  const dragStart = refOf(found.text, /\[(r\d+)\] text "drag start"/);
  const dragEnd = refOf(found.text, /\[(r\d+)\] text "drag end"/);

  const hover = await mcp.call("hover", { ref: dragStart });
  check("hover", !hover.isError && /hovered=\d+/.test(await getText()), hover.text + "\n" + found.text);

  const drag = await mcp.call("drag", { fromRef: dragStart, toRef: dragEnd });
  const dragText = await getText();
  const m = /down=(\d+),(\d+) up=(\d+),(\d+) moves=(\d+)/.exec(dragText);
  check("drag presses and releases at different points", !drag.isError && !!m && (m[1] !== m[3] || m[2] !== m[4]) && Number(m[5]) > 0, drag.text + "\n" + dragText);

  const picked = await mcp.call("select", { ref: fruit, label: "Banana" });
  check("select by label", !picked.isError && (await getText()).includes("picked=b"), picked.text);

  const opensDialog = await mcp.call("click", { ref: confirmButton });
  const answered = await mcp.call("dialog", { accept: true });
  check("dialog accepts a confirm", !opensDialog.isError && /dialog/.test(opensDialog.text) && !answered.isError && (await getText()).includes("answer=true"), opensDialog.text + "\n" + answered.text);

  // Uploads: a small and a larger file (more than one message to the browser), three kinds of targets.
  const small = join(work, "foto kecil.png");
  const large = join(work, "film.mp4");
  writeFileSync(small, Buffer.from([1, 2, 3, 4, 5]));
  const bytes = Buffer.alloc(3_000_000, 0).map((_, i) => (i * 7) % 251);
  writeFileSync(large, bytes);
  const sum = bytes.reduce((a, x) => (a + x) % 65521, 0);
  const up = await mcp.call("read_page");
  const fileField = refOf(up.text, /\[(r\d+)\] input:file "Photo"/);
  const attach = refOf(up.text, /\[(r\d+)\] button "Attach a file"/);
  const zone = refOf(up.text, /\[(r\d+)\] button "Drop zone"/);
  const both = await mcp.call("upload_file", { ref: fileField, files: [small, large] });
  await Bun.sleep(300);
  check("upload_file fills a file field, whole", !both.isError && (await getText()).includes(`field:foto kecil.png,image/png,5,15;film.mp4,video/mp4,3000000,${sum}`), both.text + "\n" + (await getText()));
  const asks = await mcp.call("click", { ref: attach });
  check("a click that opens a file picker says to use upload_file", !asks.isError && /upload_file/.test(asks.text), asks.text);
  const viaPicker = await mcp.call("upload_file", { ref: attach, files: [small] });
  await Bun.sleep(300);
  check("upload_file through a button with a hidden field", !viaPicker.isError && (await getText()).includes("picker:foto kecil.png,image/png,5,15"), viaPicker.text + "\n" + (await getText()));
  const dropped = await mcp.call("upload_file", { ref: zone, files: [small] });
  await Bun.sleep(300);
  check("upload_file drops on an area", !dropped.isError && /Dropped/.test(dropped.text) && (await getText()).includes("drop:foto kecil.png,image/png,5,15"), dropped.text + "\n" + (await getText()));
  writeFileSync(join(work, ".env"), "SECRET=1");
  const secret = await mcp.call("upload_file", { ref: fileField, files: [join(work, ".env")] });
  check("upload_file refuses a password file", secret.isError && /never uploads/.test(secret.text), secret.text);
  const missing = await mcp.call("upload_file", { ref: fileField, files: [join(work, "none.png")] });
  check("upload_file names a missing file", missing.isError && /no readable file/.test(missing.text), missing.text);

  const run = await mcp.call("run", { steps: [{ do: "click", ref: main }, { do: "wait", ms: 100 }, { do: "get_text" }] });
  check("run does three steps", !run.isError && /^1\. click/m.test(run.text) && /^2\. wait/m.test(run.text) && /^3\. get_text/m.test(run.text), run.text);

  const title = await mcp.call("evaluate", { expression: "document.title" });
  check("evaluate returns a string as it is", !title.isError && title.text === "Harbor e2e one", title.text);
  const json = await mcp.call("evaluate", { expression: "({ a: 1, b: [2, 3] })" });
  check("evaluate returns an object as JSON", !json.isError && json.text === '{"a":1,"b":[2,3]}', json.text);
  const awaited = await mcp.call("evaluate", { expression: "await new Promise((r) => setTimeout(r, 50)); 6 * 7" });
  check("evaluate awaits at the top level", !awaited.isError && awaited.text === "42", awaited.text);
  const threw = await mcp.call("evaluate", { expression: "throw new Error('boom')" });
  check("evaluate reports a throw", threw.isError && /threw.*boom/.test(threw.text), threw.text);
  const slow = await mcp.call("evaluate", { expression: "await new Promise(() => {})", timeoutMs: 500 });
  check("evaluate stops at its timeout", slow.isError && /longer than 500 ms/.test(slow.text), slow.text);
  const mixed = await mcp.call("run", { steps: [{ do: "press_key", key: "ArrowUp" }, { do: "evaluate", expression: "document.getElementById('keys').textContent" }] });
  check("run mixes a key and evaluate", !mixed.isError && /2\. evaluate: key=arrowup/.test(mixed.text), mixed.text);
  const hundred = await mcp.call("run", { steps: Array.from({ length: 100 }, (_, i) => ({ do: "evaluate", expression: String(i) })) });
  check("run does 100 steps", !hundred.isError && /^100\. evaluate: 99$/m.test(hundred.text), hundred.text.slice(-200));

  // Site two: asked about, rejected; the tab is then off limits without asking again.
  mcp.decisions.push("reject");
  const toTwo = await mcp.call("click", { ref: link });
  check("a click onto site two asks about localhost", mcp.asked.length === 3 && mcp.asked[2].includes("localhost"), mcp.asked.join(" | "));
  check("the rejected site fails with the rejected sentence", toTwo.isError && /rejected localhost/.test(toTwo.text), toTwo.text);

  const again = await mcp.call("read_page");
  check("read_page on the rejected site fails without asking again", again.isError && /rejected localhost/.test(again.text) && mcp.asked.length === 3, again.text);

  const back = await mcp.call("navigate", { url: siteOne });
  check("navigate back to site one works", !back.isError && back.text.includes(siteOne), back.text);
  const startStuck = Date.now();
  await mcp.call("navigate", { url: `${siteOne}stuck` });
  const stuck = await mcp.call("read_page", { filter: "all" });
  const stuckText = await mcp.call("get_text");
  check("read_page and get_text don't wait for a frame that never loads", !stuck.isError && !stuckText.isError && stuckText.text.includes("Stuck page text") && Date.now() - startStuck < 40_000, `${Date.now() - startStuck} ms\n${stuck.text}\n${stuckText.text}`);
  void siteTwo;
}

try {
  await main();
} catch (e) {
  check("no crash", false, (e as Error).stack ?? String(e));
} finally {
  clearTimeout(overall);
  await cleanup();
}
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
