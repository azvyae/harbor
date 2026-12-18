/**
 * Browser tools agents get over MCP. The command set lives in
 * extension/protocol.js, shared with the extension that implements each tool;
 * the native host only relays calls, except for profile, which mcp-server.ts
 * answers itself.
 */
import { version } from "../../extension/manifest.json";
import { INSTRUCTIONS as instructions, TOOLS as tools } from "../../extension/protocol.js";

type Schema = { type: "object"; properties: Record<string, unknown>; required?: string[] };
export type Tool = { name: string; description: string; inputSchema: Schema };

export const TOOLS: Tool[] = tools as Tool[];
export const INSTRUCTIONS: string = instructions;
export const TOOL_NAMES = new Set(TOOLS.map((t) => t.name));
export const SERVER_INFO = { name: "harbor", version };
