import { INSTRUCTIONS, SERVER_INFO, TOOL_NAMES, TOOLS } from "./tools";

export type ToolResult = { content: unknown[]; isError?: boolean };
type Rpc = { jsonrpc: "2.0"; id?: string | number | null; method?: string; params?: any; result?: any; error?: any };
type CallTool = (name: string, args: Record<string, unknown>) => Promise<ToolResult>;

const SUPPORTED = ["2025-06-18", "2025-03-26", "2024-11-05"];

export const errorResult = (text: string): ToolResult => ({ content: [{ type: "text", text }], isError: true });

export type Mcp = {
  /** Handles one message from the client. Returns the reply to write, or null (notifications, responses to our requests). */
  handle(msg: Rpc): Promise<object | null>;
  /** Sends a request to the client and resolves with its result. Rejects on an error reply, or after timeoutMs with an Error whose `timeout` is true. */
  request(method: string, params: unknown, timeoutMs: number): Promise<any>;
  /** Whether the client's initialize listed this capability, such as "elicitation". */
  supports(capability: string): boolean;
};

/** Minimal two-way MCP server: answers initialize, ping, tools/list, tools/call and can ask the client (elicitation). */
export function createMcp({ send, callTool }: { send: (msg: object) => void; callTool: CallTool }): Mcp {
  let capabilities: Record<string, unknown> = {};
  let nextId = 1;
  const waiting = new Map<string, { resolve: (v: any) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> }>();

  async function handle(msg: Rpc): Promise<object | null> {
    if (!msg || typeof msg !== "object" || msg.id === undefined || msg.id === null) return null; // notification
    if (msg.method === undefined) {
      // A response to one of our requests. Unknown or late ones are dropped.
      const w = waiting.get(String(msg.id));
      if (!w) return null;
      waiting.delete(String(msg.id));
      clearTimeout(w.timer);
      if (msg.error) w.reject(new Error(String(msg.error?.message ?? "The client answered with an error.")));
      else w.resolve(msg.result);
      return null;
    }
    const reply = (result: unknown) => ({ jsonrpc: "2.0", id: msg.id, result });
    const fail = (code: number, message: string) => ({ jsonrpc: "2.0", id: msg.id, error: { code, message } });
    switch (msg.method) {
      case "initialize": {
        const asked = msg.params?.protocolVersion;
        const caps = msg.params?.capabilities;
        capabilities = caps && typeof caps === "object" ? caps : {};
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

  function request(method: string, params: unknown, timeoutMs: number) {
    const id = `harbor-${nextId++}`;
    return new Promise<any>((resolve, reject) => {
      const timer = setTimeout(() => {
        waiting.delete(id);
        reject(Object.assign(new Error(`${method} got no answer within ${Math.round(timeoutMs / 1000)}s.`), { timeout: true }));
      }, timeoutMs);
      waiting.set(id, { resolve, reject, timer });
      send({ jsonrpc: "2.0", id, method, params });
    });
  }

  const supports = (capability: string) => capabilities[capability] != null;

  return { handle, request, supports };
}

/** One-way helper for a single message, kept for callers that never ask the client anything. */
export function handleRpc(msg: Rpc, callTool: CallTool) {
  return createMcp({ send: () => {}, callTool }).handle(msg);
}
