import { expect, test } from "bun:test";
import { handleRpc } from "../host/src/mcp";
import { TOOLS } from "../host/src/tools";

const call = async () => ({ content: [{ type: "text", text: "ok" }] });

test("initialize negotiates a supported protocol version", async () => {
  const res: any = await handleRpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2024-11-05" } }, call);
  expect(res.result.protocolVersion).toBe("2024-11-05");
  const unknown: any = await handleRpc({ jsonrpc: "2.0", id: 2, method: "initialize", params: { protocolVersion: "1999" } }, call);
  expect(unknown.result.protocolVersion).toBe("2025-06-18");
});

test("notifications get no reply", async () => {
  expect(await handleRpc({ jsonrpc: "2.0", method: "notifications/initialized" }, call)).toBeNull();
});

test("tools/list returns every tool with an object schema", async () => {
  const res: any = await handleRpc({ jsonrpc: "2.0", id: 3, method: "tools/list" }, call);
  expect(res.result.tools.length).toBe(TOOLS.length);
  for (const t of res.result.tools) expect(t.inputSchema.type).toBe("object");
});

test("tools/call rejects unknown tools and wraps thrown errors", async () => {
  const unknown: any = await handleRpc({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "rm_rf" } }, call);
  expect(unknown.error.code).toBe(-32602);
  const thrown: any = await handleRpc(
    { jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "tabs_list" } },
    async () => {
      throw new Error("boom");
    },
  );
  expect(thrown.result).toEqual({ content: [{ type: "text", text: "boom" }], isError: true });
});
