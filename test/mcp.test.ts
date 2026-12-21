import { expect, test } from "bun:test";
import { createMcp } from "../host/src/mcp";
import { TOOLS } from "../host/src/tools";

const call = async () => ({ content: [{ type: "text", text: "ok" }] });
const make = (callTool = call) => {
  const sent: any[] = [];
  return { sent, mcp: createMcp({ send: (m) => sent.push(m), callTool }) };
};

test("initialize negotiates a supported protocol version and remembers capabilities", async () => {
  const { mcp } = make();
  const res: any = await mcp.handle({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2024-11-05", capabilities: { elicitation: {} } } });
  expect(res.result.protocolVersion).toBe("2024-11-05");
  expect(res.result.instructions).toContain("Harbor");
  expect(mcp.supports("elicitation")).toBe(true);
  expect(mcp.supports("sampling")).toBe(false);
  const unknown: any = await mcp.handle({ jsonrpc: "2.0", id: 2, method: "initialize", params: { protocolVersion: "1999" } });
  expect(unknown.result.protocolVersion).toBe("2025-06-18");
  expect(mcp.supports("elicitation")).toBe(false);
});

test("notifications get no reply, ping does", async () => {
  const { mcp } = make();
  expect(await mcp.handle({ jsonrpc: "2.0", method: "notifications/initialized" })).toBeNull();
  expect(await mcp.handle({ jsonrpc: "2.0", id: 9, method: "ping" })).toEqual({ jsonrpc: "2.0", id: 9, result: {} });
  expect(((await mcp.handle({ jsonrpc: "2.0", id: 10, method: "nope" })) as any).error.code).toBe(-32601);
});

test("tools/list returns every tool with an object schema", async () => {
  const res: any = await make().mcp.handle({ jsonrpc: "2.0", id: 3, method: "tools/list" });
  expect(res.result.tools.length).toBe(TOOLS.length);
  for (const t of res.result.tools) expect(t.inputSchema.type).toBe("object");
});

test("tools/call rejects unknown and internal tools and wraps thrown errors", async () => {
  const { mcp } = make(async () => {
    throw new Error("boom");
  });
  for (const name of ["rm_rf", "javascript", "_grant", "_request"]) {
    const unknown: any = await mcp.handle({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name } });
    expect(unknown.error.code).toBe(-32602);
  }
  const thrown: any = await mcp.handle({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "tabs_list" } });
  expect(thrown.result).toEqual({ content: [{ type: "text", text: "boom" }], isError: true });
});

test("requests to the client resolve, reject and time out by id; late answers are dropped", async () => {
  const { mcp, sent } = make();
  const ok = mcp.request("elicitation/create", { message: "hi" }, 1000);
  const bad = mcp.request("elicitation/create", {}, 1000);
  const slow = mcp.request("elicitation/create", {}, 30);
  expect(sent.map((m) => m.id)).toEqual(["harbor-1", "harbor-2", "harbor-3"]);
  expect(sent[0]).toEqual({ jsonrpc: "2.0", id: "harbor-1", method: "elicitation/create", params: { message: "hi" } });
  expect(await mcp.handle({ jsonrpc: "2.0", id: "harbor-1", result: { action: "accept" } })).toBeNull();
  expect(await mcp.handle({ jsonrpc: "2.0", id: "harbor-2", error: { code: -1, message: "no" } })).toBeNull();
  expect(await ok).toEqual({ action: "accept" });
  await expect(bad).rejects.toThrow("no");
  const err: any = await slow.catch((e) => e);
  expect(err.timeout).toBe(true);
  expect(await mcp.handle({ jsonrpc: "2.0", id: "harbor-3", result: {} })).toBeNull(); // too late: nothing happens
});
