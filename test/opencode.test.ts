import { afterAll, beforeEach, expect, test } from "bun:test";

// Minimal chrome.storage + fetch fakes for the OpenCode provider.
const store: Record<string, unknown> = {};
(globalThis as any).chrome = {
  storage: {
    local: {
      async get(keys: string | string[]) {
        const list = Array.isArray(keys) ? keys : [keys];
        return Object.fromEntries(list.filter((k) => k in store).map((k) => [k, store[k]]));
      },
    },
  },
};

type Call = { method: string; url: URL; body?: any; auth?: string | null };
let calls: Call[] = [];
let routes: Record<string, (c: Call) => unknown> = {};
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: string | URL, init: RequestInit = {}) => {
  const url = new URL(String(input));
  const call: Call = {
    method: init.method ?? "GET",
    url,
    body: init.body ? JSON.parse(String(init.body)) : undefined,
    auth: (init.headers as Record<string, string>)?.authorization ?? null,
  };
  calls.push(call);
  const handler = routes[`${call.method} ${url.pathname}`];
  if (!handler) return new Response("not found", { status: 404 });
  const out = handler(call);
  if (out instanceof Response) return out;
  return out === null ? new Response(null, { status: 204 }) : Response.json(out);
}) as typeof fetch;

const { opencodeProvider: oc } = await import("../extension/providers/opencode.js");
const { AuthRequired, NO_PROJECT, ThreadGone } = await import("../extension/providers/common.js");

// Every test file shares one process, and their order varies.
afterAll(() => {
  globalThis.fetch = realFetch;
});

beforeEach(() => {
  calls = [];
  routes = {};
  for (const k of Object.keys(store)) delete store[k];
});

test("projects: No project first, global project hidden", async () => {
  routes["GET /project"] = () => [
    { id: "global", worktree: "/", time: {}, sandboxes: [] },
    { id: "p1", worktree: "/work/app", name: "App", time: {}, sandboxes: [] },
    { id: "p2", worktree: "/work/api/", time: {}, sandboxes: [] },
  ];
  expect(await oc.listProjects()).toEqual([
    { id: NO_PROJECT, title: "No project (server folder)" },
    { id: "/work/app", title: "App" },
    { id: "/work/api/", title: "api" },
  ]);
});

test("threads are scoped to the project directory and marked busy", async () => {
  routes["GET /session"] = () => [
    { id: "ses_a", title: "Old", directory: "/work/app", time: { updated: 1 } },
    { id: "ses_b", title: "New", directory: "/work/app", time: { updated: 2 } },
  ];
  routes["GET /session/status"] = () => ({ ses_a: { type: "busy" } });
  const threads = await oc.listThreads("/work/app");
  expect(threads).toEqual([
    { id: "ses_b", title: "New", busy: false },
    { id: "ses_a", title: "Old", busy: true },
  ]);
  const list = calls.find((c) => c.url.pathname === "/session")!;
  expect(list.url.searchParams.get("directory")).toBe("/work/app");
  expect(list.url.searchParams.get("roots")).toBe("true");
});

test("readThread keeps only visible text parts", async () => {
  routes["GET /session/ses_a/message"] = () => [
    { info: { id: "m1", role: "user" }, parts: [{ type: "text", text: "hi" }, { type: "text", text: "ctx", synthetic: true }] },
    {
      info: { id: "m2", role: "assistant", modelID: "big-pickle" },
      parts: [{ type: "step-start" }, { type: "reasoning", text: "thinking" }, { type: "text", text: "hello" }],
    },
  ];
  routes["GET /session/status"] = () => ({});
  const t = await oc.readThread("ses_a", NO_PROJECT);
  expect(t.busy).toBe(false);
  expect(t.model).toBe("big-pickle");
  expect(t.messages).toEqual([
    { id: "m1", role: "user", text: "hi", files: [] },
    { id: "m2", role: "assistant", text: "hello", files: [] },
  ]);
});

test("files become data-URL file parts", async () => {
  routes["POST /session/ses_f/prompt_async"] = () => null;
  const file = new File(["hi"], "a.txt", { type: "text/plain" });
  await oc.send("ses_f", "see file", NO_PROJECT, [file]);
  expect(calls[0].body.parts).toEqual([
    { type: "text", text: "see file" },
    { type: "file", mime: "text/plain", filename: "a.txt", url: "data:text/plain;base64,aGk=" },
  ]);
});

test("startThread creates a session then prompts it asynchronously", async () => {
  routes["POST /session"] = (c) => ({ id: "ses_new", directory: c.url.searchParams.get("directory") });
  routes["POST /session/ses_new/prompt_async"] = () => null;
  expect(await oc.startThread("/work/app", "Fix the login bug\nmore")).toBe("ses_new");
  const [create, prompt] = calls;
  expect(create.body).toEqual({ title: "Fix the login bug" });
  expect(prompt.url.searchParams.get("directory")).toBe("/work/app");
  expect(prompt.body).toEqual({ parts: [{ type: "text", text: "Fix the login bug\nmore" }] });
});

test("password becomes basic auth, and 401 asks for it", async () => {
  store["password:opencode"] = "s3cret";
  routes["GET /project"] = () => [];
  await oc.listProjects();
  expect(calls[0].auth).toBe("Basic " + btoa("opencode:s3cret"));
  routes["GET /project"] = () => new Response("no", { status: 401 });
  await expect(oc.listProjects()).rejects.toBeInstanceOf(AuthRequired);
});

test("a deleted session raises ThreadGone so the panel clears it", async () => {
  routes["GET /session/ses_gone/message"] = () => new Response("not found", { status: 404 });
  routes["GET /session/status"] = () => ({});
  await expect(oc.readThread("ses_gone", NO_PROJECT)).rejects.toBeInstanceOf(ThreadGone);
});
