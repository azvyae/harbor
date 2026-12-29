import { expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dir, "..");

const EXT = "jakhaiahmgnoakgcloldbnheighfnkga";
type Env = Record<string, string | undefined>;

/** A fresh home: Harbor's data folder, and a Chrome user data folder to put profiles in. */
function sandbox(extra: Record<string, string> = {}) {
  const dir = mkdtempSync(join(tmpdir(), "hb-"));
  const userData = join(dir, "config/google-chrome");
  mkdirSync(userData, { recursive: true });
  const env: Env = { ...process.env, HARBOR_HOME: join(dir, "harbor"), XDG_CONFIG_HOME: join(dir, "config"), HARBOR_PROFILE: undefined, HARBOR_BROWSER: undefined, XDG_CURRENT_DESKTOP: "", ...extra };
  return { dir, userData, env, socket: (id: string) => join(dir, "harbor/profiles", `${id}.sock`), record: (id: string) => join(dir, "harbor/profiles", `${id}.json`) };
}

/** Puts the extension's marker where Chrome keeps it for that profile. */
function addProfile(userData: string, dir: string, name: string) {
  const marker = crypto.randomUUID();
  const store = join(userData, dir, "Local Extension Settings", EXT);
  mkdirSync(store, { recursive: true });
  writeFileSync(join(store, "000003.log"), Buffer.concat([Buffer.from([0, 1, 255]), Buffer.from(`marker"${marker}"`)]));
  const file = join(userData, "Local State");
  const state = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { profile: { info_cache: {} } };
  state.profile.info_cache[dir] = { name };
  writeFileSync(file, JSON.stringify(state));
  return marker;
}

type Reply = { ok: boolean; result?: unknown; error?: string; needs?: { site: string; url: string; done: boolean } };
type Handler = (msg: { name: string; args: any }) => Reply | Promise<Reply> | undefined;

/** Starts the native host the way the browser does and plays the extension's side. A handler may answer tools its own way. */
async function fakeChrome(env: Env, marker = "", opts: { args?: string[]; browser?: string; handler?: Handler } = {}) {
  const args = opts.args ?? [`chrome-extension://${EXT}/`];
  const host = Bun.spawn(["bun", join(root, "host/src/native-host.ts"), ...args], { stdin: "pipe", stdout: "pipe", env });
  const send = (m: unknown) => {
    const body = Buffer.from(JSON.stringify(m));
    const head = Buffer.alloc(4);
    head.writeUInt32LE(body.length);
    host.stdin.write(Buffer.concat([head, body]));
    host.stdin.flush();
  };
  const seen: any[] = [];
  (async () => {
    let buf = Buffer.alloc(0);
    for await (const chunk of host.stdout) {
      buf = Buffer.concat([buf, Buffer.from(chunk)]);
      while (buf.length >= 4 && buf.length >= 4 + buf.readUInt32LE(0)) {
        const msg = JSON.parse(buf.subarray(4, 4 + buf.readUInt32LE(0)).toString());
        buf = buf.subarray(4 + buf.readUInt32LE(0));
        seen.push(msg);
        if (msg.type !== "tool") continue;
        const own = opts.handler?.(msg);
        if (own instanceof Promise) own.then((r) => send({ type: "result", id: msg.id, ...r }));
        else if (own) send({ type: "result", id: msg.id, ...own });
        else if (msg.name === "click") send({ type: "result", id: msg.id, ok: false, error: "No element r9" });
        // As large as a screenshot, so a reply cut by a full socket buffer would show.
        else send({ type: "result", id: msg.id, ok: true, result: { content: [{ type: "text", text: `did ${msg.name}${msg.name === "screenshot" ? "é".repeat(900_000) : ""}` }] } });
      }
    }
  })();
  send({ type: "hello", marker, browser: opts.browser ?? "Chrome", protocol: 1 });
  for (let i = 0; i < 100 && !seen.length; i++) await Bun.sleep(50);
  const close = async () => {
    host.stdin.end();
    await host.exited;
  };
  const calls = () => seen.filter((m) => m.type === "tool").map((m) => [m.name, m.args]);
  return { seen, send, close, calls, tools: () => calls().length };
}

async function mcp(env: Env, lines: object[]) {
  const proc = Bun.spawn(["bun", join(root, "host/src/mcp-server.ts")], { stdin: new Blob([lines.map((l) => JSON.stringify(l)).join("\n") + "\n"]), stdout: "pipe", env });
  const out = await new Response(proc.stdout).text();
  return Object.fromEntries(out.trim().split("\n").map((l) => JSON.parse(l)).map((r) => [r.id, r.result]));
}

const call = (id: number, name: string, args = {}) => ({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } });
const textOf = (result: any) => result.content[0].text as string;

test("tool calls reach the extension, whole, and errors come back as tool errors", async () => {
  const { env, socket, dir } = sandbox();
  const chrome = await fakeChrome(env);
  expect(chrome.seen[0]).toEqual({ type: "ready", profile: "Chrome" });
  expect(statSync(join(dir, "harbor")).mode & 0o777).toBe(0o700);

  const replies = await mcp(env, [call(1, "screenshot"), call(2, "click", { ref: "r9" })]);
  expect(textOf(replies[1])).toBe(`did screenshot${"é".repeat(900_000)}`);
  expect(replies[2]).toEqual({ content: [{ type: "text", text: "No element r9" }], isError: true });

  await chrome.close();
  expect(existsSync(socket("chrome"))).toBe(false);
  const offline = await mcp(env, [call(3, "tabs_list")]);
  expect(offline[3].isError).toBe(true);
  expect(textOf(offline[3])).toContain("No browser is connected");
}, 20_000);

test("an invalid call never reaches the extension", async () => {
  const { env } = sandbox();
  const chrome = await fakeChrome(env);
  const replies = await mcp(env, [call(1, "click", { ref: "#buy" }), call(2, "run", { steps: [{ do: "click", ref: "r1", tabId: 3 }] }), call(3, "javascript", { code: "1" })]);
  expect(replies[1]).toEqual({ content: [{ type: "text", text: expect.stringContaining("must be a ref") }], isError: true });
  expect(textOf(replies[2])).toContain("can't have its own tabId");
  expect(replies[3]).toBeUndefined(); // a JSON-RPC error: not a tool
  expect(chrome.tools()).toBe(0);
  await chrome.close();
}, 20_000);

test("agents pick a Chrome profile, and a pinned agent can't leave its own", async () => {
  const { env, userData } = sandbox();
  const me = await fakeChrome(env, addProfile(userData, "Default", "Me"));
  const work = await fakeChrome(env, addProfile(userData, "Profile 1", "Work, Inc."));
  expect([me, work].map((c) => c.seen[0].profile)).toEqual(["Me", "Work, Inc."]);

  // Two are open: the agent has to choose, and its choice sticks.
  const unsure = await mcp(env, [call(1, "tabs_list"), call(2, "profile")]);
  expect(textOf(unsure[1])).toContain('several browser profiles: "Me" (Chrome), "Work, Inc." (Chrome)');
  expect(textOf(unsure[2])).toBe("Me (Chrome): open\nWork, Inc. (Chrome): open");
  expect(textOf((await mcp(env, [call(1, "profile", { name: "Profile 1" })]))[1])).toBe('Using the Chrome profile "Work, Inc.".');

  const pinned = await mcp({ ...env, HARBOR_PROFILE: "work" }, [call(1, "tabs_list"), call(2, "profile", { name: "Me" }), call(3, "profile")]);
  expect(textOf(pinned[1])).toBe("did tabs_list");
  expect(textOf(pinned[2])).toContain("can't use another one");
  expect(textOf(pinned[3])).toBe("Work, Inc. (Chrome): open (yours)");
  expect([me.tools(), work.tools()]).toEqual([0, 1]);

  expect(textOf((await mcp({ ...env, HARBOR_PROFILE: "nobody" }, [call(1, "tabs_list")]))[1])).toContain('No browser profile named "nobody"');
  await work.close();
  expect(textOf((await mcp({ ...env, HARBOR_PROFILE: "work" }, [call(1, "tabs_list")]))[1])).toContain("isn't open");
  expect(textOf((await mcp(env, [call(1, "tabs_list")]))[1])).toBe("did tabs_list"); // only one left
  await me.close();
}, 30_000);

test("profiles with one name stay apart, and a closing host leaves a newer one's socket alone", async () => {
  const { env, userData, socket } = sandbox();
  const marker = addProfile(userData, "Default", "Me");
  const a = await fakeChrome(env, marker);
  const b = await fakeChrome(env, addProfile(userData, "Profile 2", "Me"));
  expect(existsSync(socket("me")) && existsSync(socket("me-profile-2"))).toBe(true);
  const newer = await fakeChrome(env, marker);
  await a.close();
  expect(existsSync(socket("me"))).toBe(true);
  await newer.close();
  await b.close();
  expect(existsSync(socket("me")) || existsSync(socket("me-profile-2"))).toBe(false);
}, 20_000);

test("the profile tool opens a closed profile with Chrome's own program", async () => {
  const { env, userData, dir, record, socket } = sandbox();
  await (await fakeChrome(env, addProfile(userData, "Profile 1", "Work"))).close();
  // A stand-in for Chrome: notes its arguments, then answers on the profile's socket.
  const bin = join(dir, "chrome");
  writeFileSync(bin, `#!/bin/sh\necho "$@" > ${dir}/args\nexec bun -e 'require("net").createServer().listen("${socket("work")}"); setTimeout(() => process.exit(), 5000)'\n`);
  chmodSync(bin, 0o755);
  writeFileSync(record("work"), JSON.stringify({ ...JSON.parse(readFileSync(record("work"), "utf8")), bin }));
  expect(textOf((await mcp(env, [call(1, "profile", { name: "work" })]))[1])).toBe('Using the Chrome profile "Work".');
  expect(readFileSync(join(dir, "args"), "utf8").trim()).toBe("--profile-directory=Profile 1");
}, 20_000);

/** A Firefox root with profiles.ini, as Firefox leaves it. */
function addFirefox(dir: string) {
  const ffRoot = join(dir, "firefox");
  mkdirSync(join(ffRoot, "abcd1234.default-release"), { recursive: true });
  mkdirSync(join(ffRoot, "efgh5678.default"), { recursive: true });
  writeFileSync(
    join(ffRoot, "profiles.ini"),
    "[Install4F96D1932A9F858E]\nDefault=abcd1234.default-release\nLocked=1\n\n[Profile1]\nName=default\nIsRelative=1\nPath=efgh5678.default\nDefault=1\n\n[Profile0]\nName=default-release\nIsRelative=1\nPath=abcd1234.default-release\n\n[General]\nStartWithLastProfile=1\nVersion=2\n",
  );
  return ffRoot;
}
const firefoxArgs = (dir: string) => ({ args: [join(dir, "io.github.azvyae.harbor.json"), "harbor@azvya.dev"], browser: "Firefox" });

test("a Firefox host finds its profile from profiles.ini and sits next to Chrome ones", async () => {
  const { env: base, dir, userData, record } = sandbox();
  const ffRoot = addFirefox(dir);
  const env = { ...base, HARBOR_FIREFOX_HOME: ffRoot };
  const chrome = await fakeChrome(env, addProfile(userData, "Default", "default-release"));
  const ff = await fakeChrome(env, "", firefoxArgs(dir));
  expect(ff.seen[0]).toEqual({ type: "ready", profile: "default-release" });
  // Same name as the Chrome profile: neither record overwrites the other.
  expect(JSON.parse(readFileSync(record("default-release"), "utf8"))).toMatchObject({ browser: "chrome", dir: "Default" });
  expect(JSON.parse(readFileSync(record("default-release-abcd1234-default-release"), "utf8"))).toMatchObject({
    name: "default-release",
    browser: "firefox",
    dir: "abcd1234.default-release",
    userData: ffRoot,
  });
  const listed = await mcp(env, [call(1, "profile", { name: "firefox" }), call(2, "profile"), call(3, "tabs_list")]);
  expect(textOf(listed[1])).toBe('Using the Firefox profile "default-release".');
  expect(textOf(listed[2])).toBe("default-release (Firefox): open (yours)\ndefault-release (Chrome): open");
  expect(textOf(listed[3])).toBe("did tabs_list");
  expect([chrome.tools(), ff.tools()]).toEqual([0, 1]);
  await ff.close();
  await chrome.close();
}, 20_000);

test("the hello message names Firefox when the arguments don't, and Firefox opens a closed profile with --profile", async () => {
  const { env: base, dir, record, socket } = sandbox();
  const ffRoot = addFirefox(dir);
  const env = { ...base, HARBOR_FIREFOX_HOME: ffRoot };
  await (await fakeChrome(env, "", { args: [], browser: "Firefox" })).close();
  const saved = JSON.parse(readFileSync(record("default-release"), "utf8"));
  expect(saved.browser).toBe("firefox");
  const bin = join(dir, "firefox-bin");
  writeFileSync(bin, `#!/bin/sh\necho "$@" > ${dir}/args\nexec bun -e 'require("net").createServer().listen("${socket("default-release")}"); setTimeout(() => process.exit(), 5000)'\n`);
  chmodSync(bin, 0o755);
  writeFileSync(record("default-release"), JSON.stringify({ ...saved, bin }));
  const out = await mcp(env, [call(1, "profile"), call(2, "profile", { name: "default-release" })]);
  expect(textOf(out[1])).toBe("default-release (Firefox): closed");
  expect(textOf(out[2])).toBe('Using the Firefox profile "default-release".');
  expect(readFileSync(join(dir, "args"), "utf8").trim()).toBe(`--profile ${join(ffRoot, "abcd1234.default-release")}`);
}, 20_000);

// ---------- the permission question ----------

/** An MCP client that stays connected and answers the server's questions as they come. */
async function client(env: Env, opts: { elicitation: boolean; answer?: (req: any) => Promise<object> | object }) {
  const proc = Bun.spawn(["bun", join(root, "host/src/mcp-server.ts")], { stdin: "pipe", stdout: "pipe", env });
  const write = (m: object) => {
    proc.stdin.write(JSON.stringify(m) + "\n");
    proc.stdin.flush();
  };
  const waiting = new Map<unknown, (r: any) => void>();
  const asked: any[] = [];
  (async () => {
    let buf = "";
    const dec = new TextDecoder();
    for await (const chunk of proc.stdout) {
      buf += dec.decode(chunk, { stream: true });
      let i: number;
      while ((i = buf.indexOf("\n")) >= 0) {
        const msg = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        if (msg.method === "elicitation/create") {
          asked.push(msg);
          Promise.resolve(opts.answer!(msg)).then((result) => write({ jsonrpc: "2.0", id: msg.id, result }));
        } else waiting.get(msg.id)?.(msg);
      }
    }
  })();
  const rpc = (id: number, method: string, params: object) =>
    new Promise<any>((resolve) => {
      waiting.set(id, resolve);
      write({ jsonrpc: "2.0", id, method, params });
    });
  await rpc(0, "initialize", { protocolVersion: "2025-06-18", capabilities: opts.elicitation ? { elicitation: {} } : {}, clientInfo: { name: "test", version: "0" } });
  write({ jsonrpc: "2.0", method: "notifications/initialized" });
  let n = 1;
  return {
    asked,
    call: async (name: string, args = {}) => (await rpc(n++, "tools/call", { name, arguments: args })).result,
    close: async () => {
      proc.stdin.end();
      await proc.exited;
    },
  };
}

/**
 * An extension that has not been given example.com yet: the first call needs the user's answer. Like the real one, it
 * keeps the sites it handed out for a question and stores an answer only for those, once.
 */
function gated(done: boolean, known: Record<string, string> = {}) {
  let granted = false;
  const pending = new Set<string>();
  return (msg: { name: string; args: any }): Reply | undefined => {
    if (msg.name === "_grant") {
      if (!pending.delete(msg.args.site)) return { ok: false, error: `Harbor didn't ask about ${msg.args.site}, or the question expired.` };
      if (msg.args.site === "example.com") granted = msg.args.decision !== "reject";
      return { ok: true, result: { decision: msg.args.decision } };
    }
    if (msg.name === "_request") {
      const sites = msg.args.sites.map((s: string) => {
        const site = s.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
        const state = known[site] ?? "ask";
        if (state === "ask") pending.add(site);
        return { site, url: `https://${site}/`, state };
      });
      return { ok: true, result: { sites } };
    }
    if (granted) return undefined;
    pending.add("example.com");
    return { ok: false, error: "Harbor needs the user's permission for example.com.", needs: { site: "example.com", url: "https://example.com/after", done } };
  };
}
const accept = (decision: string) => () => ({ action: "accept", content: { decision } });
const grants = (calls: [string, any][]) => calls.map(([n, a]) => (n === "_grant" ? `_grant:${a.site}:${a.decision}` : n));

test("allowed in the harness: the call is repeated once and succeeds", async () => {
  const { env } = sandbox();
  const chrome = await fakeChrome(env, "", { handler: gated(false) });
  const c = await client(env, { elicitation: true, answer: accept("session") });
  expect(textOf(await c.call("tab_open", { url: "https://example.com/" }))).toBe("did tab_open");
  expect(c.asked[0].id).toBe("harbor-1");
  expect(c.asked[0].params.message).toBe('Harbor: the agent wants to use example.com in the Chrome profile "Chrome".');
  expect(c.asked[0].params.requestedSchema.properties.decision.enum).toEqual(["session", "always", "reject"]);
  expect(chrome.calls()).toEqual([
    ["tab_open", { url: "https://example.com/" }],
    ["_grant", { site: "example.com", decision: "session" }],
    ["tab_open", { url: "https://example.com/" }],
  ]);
  await c.close();
  await chrome.close();
}, 20_000);

test("allowed after the action already happened: the agent is told where the tab is", async () => {
  const { env } = sandbox();
  const chrome = await fakeChrome(env, "", { handler: gated(true) });
  const c = await client(env, { elicitation: true, answer: accept("always") });
  expect(textOf(await c.call("click", { ref: "r4" }))).toBe("Access to example.com granted. The tab is on https://example.com/after. Read the page to go on.");
  expect(chrome.calls().map(([n]) => n)).toEqual(["click", "_grant"]);
  await c.close();
  await chrome.close();
}, 20_000);

test("rejected in the harness, or declined after a while: the call fails for good", async () => {
  const { env } = sandbox();
  const chrome = await fakeChrome(env, "", { handler: gated(false) });
  const c = await client(env, { elicitation: true, answer: accept("reject") });
  const denied = "The user rejected example.com for this session. Don't ask again and don't look for another way to reach it.";
  expect(await c.call("tab_open", { url: "https://example.com/" })).toEqual({ content: [{ type: "text", text: denied }], isError: true });
  await c.close();
  const slow = await client(env, { elicitation: true, answer: async () => (await Bun.sleep(1600), { action: "decline" }) });
  expect(textOf(await slow.call("tab_open", { url: "https://example.com/" }))).toBe(denied);
  await slow.close();
  expect(chrome.calls().map(([n, a]) => (n === "_grant" ? a.decision : n))).toEqual(["tab_open", "reject", "tab_open", "reject"]);
  await chrome.close();
}, 20_000);

test("without elicitation, or with a client that declines at once, the agent asks in its harness; nothing opens in the browser", async () => {
  const { env } = sandbox();
  const chrome = await fakeChrome(env, "", { handler: gated(false) });
  const plain = await client(env, { elicitation: false });
  const handed = await plain.call("navigate", { url: "https://example.com/" });
  expect(handed.isError).toBe(true);
  expect(textOf(handed)).toContain("Ask the user now in your harness");
  expect(textOf(handed)).toContain('allow_site with site "example.com"');
  expect(textOf(handed)).toContain("If you are a subagent");
  await plain.close();
  expect(chrome.calls().map(([n]) => n)).toEqual(["navigate"]);
  await chrome.close();

  const again = sandbox();
  const quiet = await fakeChrome(again.env, "", { handler: gated(false) });
  const quick = await client(again.env, { elicitation: true, answer: () => ({ action: "cancel" }) });
  expect(textOf(await quick.call("tab_open", { url: "https://example.com/" }))).toContain("allow_site");
  expect(quick.asked.length).toBe(1);
  expect(quiet.calls().map(([n]) => n)).toEqual(["tab_open"]);
  await quick.close();
  await quiet.close();
}, 20_000);

test("allow_site brings the user's answer, only for a site Harbor asked about, once, from any agent on the profile", async () => {
  const { env } = sandbox();
  const chrome = await fakeChrome(env, "", { handler: gated(false) });
  const child = await client(env, { elicitation: false });
  const unasked = await child.call("allow_site", { site: "other.com", decision: "always" });
  expect(unasked.isError).toBe(true);
  expect(textOf(unasked)).toContain("didn't ask about other.com");
  expect(textOf(await child.call("tab_open", { url: "https://example.com/" }))).toContain("needs the user's permission for example.com");
  // The subagent reports it; the agent that started it, in its own MCP server, brings the answer.
  const parent = await client(env, { elicitation: false });
  expect(textOf(await parent.call("allow_site", { site: "example.com", decision: "session" }))).toBe(
    "Allowed example.com until the browser closes.\nRepeat the call that needed it.",
  );
  expect((await parent.call("allow_site", { site: "example.com", decision: "session" })).isError).toBe(true); // used once
  expect(textOf(await child.call("tab_open", { url: "https://example.com/" }))).toBe("did tab_open");
  expect(grants(chrome.calls())).toEqual(["_grant:other.com:always", "tab_open", "_grant:example.com:session", "_grant:example.com:session", "tab_open"]);
  await child.close();
  await parent.close();
  await chrome.close();
}, 20_000);

test("request_sites: one checklist in the harness, then allow_site for the checked and the unchecked sites", async () => {
  const { env } = sandbox();
  const chrome = await fakeChrome(env, "", { handler: gated(false, { "known.com": "allowed", "bank.com": "blocked" }) });
  const c = await client(env, { elicitation: false });
  const asked = textOf(await c.call("request_sites", { sites: ["https://a.com/x", "b.com", "c.com", "known.com", "bank.com"], reason: "compare prices" }));
  expect(asked).toContain("- a.com (https://a.com/)");
  expect(asked).toContain("checklist (multi-select)");
  expect(asked).toContain("(compare prices)");
  expect(asked).toContain("If you are a subagent");
  expect(asked).toContain("Already allowed: known.com.");
  expect(asked).toContain("Blocked by the user, never reachable: bank.com.");
  expect(textOf(await c.call("allow_site", { sites: ["a.com", "b.com"], decision: "always" }))).toBe("Allowed a.com, b.com from now on.\nRepeat the call that needed it.");
  expect(textOf(await c.call("allow_site", { sites: ["c.com"], decision: "reject" }))).toContain("The user rejected c.com for this session.");
  expect(grants(chrome.calls())).toEqual(["_request", "_grant:a.com:always", "_grant:b.com:always", "_grant:c.com:reject"]);
  await c.close();
  await chrome.close();
}, 20_000);

test("request_sites asks in the harness with one field per site when it can", async () => {
  const { env } = sandbox();
  const chrome = await fakeChrome(env, "", { handler: gated(false) });
  const c = await client(env, { elicitation: true, answer: () => ({ action: "accept", content: { site1: "session", site2: "reject" } }) });
  const out = textOf(await c.call("request_sites", { sites: ["a.com", "b.com"] }));
  expect(c.asked[0].params.message).toBe('Harbor: the agent wants to use these sites in the Chrome profile "Chrome".');
  expect(c.asked[0].params.requestedSchema.properties.site1.title).toBe("a.com");
  expect(c.asked[0].params.requestedSchema.required).toEqual(["site1", "site2"]);
  expect(out).toContain("Allowed a.com until the browser closes.");
  expect(out).toContain("The user rejected b.com for this session.");
  expect(grants(chrome.calls())).toEqual(["_request", "_grant:a.com:session", "_grant:b.com:reject"]);
  await c.close();
  await chrome.close();
}, 20_000);

test("upload_file: the host checks the paths and sends the pieces the extension asks for", async () => {
  const { env, dir } = sandbox();
  const file = join(dir, "photo.png");
  const bytes = Buffer.alloc(1_000_000, 7);
  writeFileSync(file, bytes);
  mkdirSync(join(dir, ".ssh"));
  writeFileSync(join(dir, ".ssh/config"), "x");
  let offered: any;
  const chrome = await fakeChrome(env, "", {
    handler: async (msg: any) => {
      offered = msg.files[0];
      let got = 0;
      for (;;) {
        chrome.send({ type: "file", id: offered.id, offset: got });
        const piece: any = await (async () => {
          for (let i = 0; i < 100; i++, await Bun.sleep(20)) {
            const m = chrome.seen.find((s) => s.type === "file" && s.offset === got);
            if (m) return m;
          }
        })();
        if (!piece?.data) break;
        got += Buffer.from(piece.data, "base64").length;
      }
      return { ok: true, result: { content: [{ type: "text", text: `got ${got}` }] } };
    },
  });
  const r = await mcp(env, [call(1, "upload_file", { ref: "r1", files: [file] }), call(2, "upload_file", { ref: "r1", files: [join(dir, ".ssh/config")] }), call(3, "upload_file", { ref: "r1", files: ["photo.png"] })]);
  expect(textOf(r[1])).toBe("got 1000000");
  expect(offered).toMatchObject({ name: "photo.png", type: "image/png", size: 1_000_000 });
  expect(offered.path).toBeUndefined();
  expect(r[2].isError).toBe(true);
  expect(textOf(r[2])).toContain("never uploads");
  expect(textOf(r[3])).toContain("isn't an absolute path");
  // Once the call is over the file can't be asked for any more.
  chrome.send({ type: "file", id: offered.id, offset: 0 });
  await Bun.sleep(200);
  expect(chrome.seen.findLast((s) => s.type === "file").error).toBe("Unknown file.");
  await chrome.close();
});
