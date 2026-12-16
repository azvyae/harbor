import { expect, test } from "bun:test";
import { AccessLimit, ThreadGone } from "../extension/providers/common.js";
import { t3Error, t3Provider } from "../extension/providers/t3.js";

test("T3 Code's JSON errors become something the user can act on", () => {
  const json = (code: string, message: string) => JSON.stringify({ _tag: "OrchestratorMcpFailure", code, message });
  const denied = t3Error(json("runtime_mode_escalation_denied", 'Thread "x" runs in full-access/default, above this caller\'s auto/default limit.'));
  expect(denied).toBeInstanceOf(AccessLimit);
  expect(t3Error(json("thread_not_found", "Gone."))).toBeInstanceOf(ThreadGone);
  expect(t3Error(json("thread_not_sendable", "This thread is read-only.")).message).toBe("This thread is read-only.");
  expect(t3Error("plain text").message).toBe("plain text");
});

test("Harbor works within the access the user picked, instead of asking for more", async () => {
  const store: Record<string, any> = {};
  (globalThis as any).chrome = {
    storage: { local: { get: async (k: string) => ({ [k]: store[k] }), set: async (v: object) => void Object.assign(store, v) } },
    runtime: { sendMessage: async () => ({}), getManifest: () => ({ version: "0" }) },
  };
  const threads = [
    { threadId: "full", title: "Full", status: "idle", runtimeMode: "full-access", link: "[Full](t3-thread://v2/e/full)" },
    { threadId: "auto", title: "Auto", status: "idle", runtimeMode: "auto", link: "[Auto](t3-thread://v2/e/auto)" },
  ];
  const server = Bun.serve({
    port: 0,
    async fetch(req) {
      const { id, method, params } = await req.json();
      if (id === undefined) return new Response(null, { status: 202 });
      let result: any = {};
      if (method === "tools/call" && params.name === "t3_thread_list") result = { structuredContent: { threads } };
      if (method === "tools/call" && params.name === "t3_thread_send" && params.arguments.threadId === "full")
        result = { isError: true, content: [{ type: "text", text: JSON.stringify({ code: "runtime_mode_escalation_denied", message: 'Thread "full" runs in full-access/default, above this caller\'s auto/default limit.' }) }] };
      return Response.json({ jsonrpc: "2.0", id, result });
    },
  });
  try {
    const base = `http://127.0.0.1:${server.port}`;
    Object.assign(store, { "url:t3": base, t3Auth: { base, accessToken: "x" } });
    const locks = async () => (await t3Provider.listThreads("p")).map((t: any) => t.locked);
    expect(await locks()).toEqual([undefined, undefined]); // not known yet
    await expect(t3Provider.send("full", "hi", "p")).rejects.toBeInstanceOf(AccessLimit);
    const [full, auto] = await locks();
    expect(full).toEqual({ note: expect.stringContaining("runs in Full access and you gave Harbor Auto"), link: "[Full](t3-thread://v2/e/full)" });
    expect(auto).toBeUndefined();
    await t3Provider.send("auto", "hi", "p");
  } finally {
    server.stop(true);
  }
});
