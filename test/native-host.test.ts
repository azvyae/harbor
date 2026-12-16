import { expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dir, "..");

const EXT = "jakhaiahmgnoakgcloldbnheighfnkga";
type Env = Record<string, string | undefined>;

/** A fresh home: Harbor's data folder, and a Chrome user data folder to put profiles in. */
function sandbox() {
  const dir = mkdtempSync(join(tmpdir(), "hb-"));
  const userData = join(dir, "config/google-chrome");
  mkdirSync(userData, { recursive: true });
  const env: Env = { ...process.env, HARBOR_HOME: join(dir, "harbor"), XDG_CONFIG_HOME: join(dir, "config"), HARBOR_PROFILE: undefined, HARBOR_BROWSER: undefined };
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

/** Starts the native host the way Chrome does and plays the extension's side. */
async function fakeChrome(env: Env, marker = "") {
  const host = Bun.spawn(["bun", join(root, "host/src/native-host.ts"), `chrome-extension://${EXT}/`], { stdin: "pipe", stdout: "pipe", env });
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
        if (msg.name === "click") send({ type: "result", id: msg.id, ok: false, error: "No element r9" });
        // As large as a screenshot, so a reply cut by a full socket buffer would show.
        else send({ type: "result", id: msg.id, ok: true, result: { content: [{ type: "text", text: `did ${msg.name}${msg.name === "screenshot" ? "é".repeat(900_000) : ""}` }] } });
      }
    }
  })();
  send({ type: "hello", marker });
  for (let i = 0; i < 100 && !seen.length; i++) await Bun.sleep(50);
  const close = async () => {
    host.stdin.end();
    await host.exited;
  };
  return { seen, send, close, tools: () => seen.filter((m) => m.type === "tool").length };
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
  expect(textOf(offline[3])).toContain("Chrome isn't connected");
}, 20_000);

test("side-panel RPCs run local harness methods and return errors with a code", async () => {
  const { env, dir } = sandbox();
  const chrome = await fakeChrome(env);
  chrome.send({ type: "rpc", id: "1", harness: "herdr", method: "listModels" });
  chrome.send({ type: "rpc", id: "2", harness: "herdr", method: "check", config: { url: join(dir, "missing.sock") } });
  chrome.send({ type: "rpc", id: "3", harness: "nope", method: "check" });
  for (let i = 0; i < 100 && chrome.seen.filter((m) => m.type === "rpc-result").length < 3; i++) await Bun.sleep(50);
  const byId = Object.fromEntries(chrome.seen.filter((m) => m.type === "rpc-result").map((m) => [m.id, m]));
  expect(byId["1"].ok).toBe(true);
  expect(byId["1"].result[0]).toEqual({ id: "shell", label: "Shell", group: "Terminal" });
  expect(byId["2"]).toMatchObject({ ok: false, code: "unreachable" });
  expect(byId["3"]).toMatchObject({ ok: false, error: "Unknown harness nope" });
  await chrome.close();
}, 20_000);

test("agents pick a Chrome profile, and a pinned agent can't leave its own", async () => {
  const { env, userData } = sandbox();
  const me = await fakeChrome(env, addProfile(userData, "Default", "Me"));
  const work = await fakeChrome(env, addProfile(userData, "Profile 1", "Work, Inc."));
  expect([me, work].map((c) => c.seen[0].profile)).toEqual(["Me", "Work, Inc."]);

  // Two are open: the agent has to choose, and its choice sticks.
  const unsure = await mcp(env, [call(1, "tabs_list"), call(2, "profile")]);
  expect(textOf(unsure[1])).toContain('several Chrome profiles: "Me", "Work, Inc."');
  expect(textOf(unsure[2])).toBe("Me: open\nWork, Inc.: open");
  expect(textOf((await mcp(env, [call(1, "profile", { name: "Profile 1" })]))[1])).toBe('Using the Chrome profile "Work, Inc.".');

  const pinned = await mcp({ ...env, HARBOR_PROFILE: "work" }, [call(1, "tabs_list"), call(2, "profile", { name: "Me" }), call(3, "profile")]);
  expect(textOf(pinned[1])).toBe("did tabs_list");
  expect(textOf(pinned[2])).toContain("can't use another one");
  expect(textOf(pinned[3])).toBe("Work, Inc.: open (yours)");
  expect([me.tools(), work.tools()]).toEqual([0, 1]);

  expect(textOf((await mcp({ ...env, HARBOR_PROFILE: "nobody" }, [call(1, "tabs_list")]))[1])).toContain('No Chrome profile named "nobody"');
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
