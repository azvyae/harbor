import { INSTRUCTIONS, SERVER_INFO, TOOL_NAMES, TOOLS } from "./tools";

export type ToolResult = { content: unknown[]; isError?: boolean };
type Rpc = { jsonrpc: "2.0"; id?: string | number | null; method?: string; params?: any };

const SUPPORTED = ["2025-06-18", "2025-03-26", "2024-11-05"];

export const errorResult = (text: string): ToolResult => ({ content: [{ type: "text", text }], isError: true });

/** Minimal MCP server: initialize, ping, tools/list, tools/call. Returns null for notifications. */
export async function handleRpc(
  msg: Rpc,
  callTool: (name: string, args: Record<string, unknown>) => Promise<ToolResult>,
): Promise<object | null> {
  const reply = (result: unknown) => ({ jsonrpc: "2.0", id: msg.id ?? null, result });
  const fail = (code: number, message: string) => ({ jsonrpc: "2.0", id: msg.id ?? null, error: { code, message } });

  if (msg.id === undefined || msg.id === null) return null; // notification
  switch (msg.method) {
    case "initialize": {
      const asked = msg.params?.protocolVersion;
      return reply({
        protocolVersion: SUPPORTED.includes(asked) ? asked : SUPPORTED[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: INSTRUCTIONS,
      });
    }
    case "ping":
      return reply({});
    case "tools/list":
      return reply({ tools: TOOLS });
    case "tools/call": {
      const name = msg.params?.name;
      if (!TOOL_NAMES.has(name)) return fail(-32602, `Unknown tool: ${name}`);
      try {
        return reply(await callTool(name, msg.params?.arguments ?? {}));
      } catch (e) {
        return reply(errorResult(e instanceof Error ? e.message : String(e)));
      }
    }
    default:
      return fail(-32601, `Method not found: ${msg.method}`);
  }
}
