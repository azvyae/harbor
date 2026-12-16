import { tmpdir, userInfo } from "node:os";
import { join } from "node:path";

/** Native messaging host name; must match install.sh and extension/background.js. */
export const HOST_NAME = "io.github.azvyae.harbor";

/**
 * Unix socket the native host listens on while Chrome runs the extension.
 * MCP servers that agent harnesses spawn (mcp-server.ts) connect here.
 */
export const SOCKET_PATH =
  process.env.HARBOR_SOCKET ??
  join(process.env.XDG_RUNTIME_DIR ?? tmpdir(), `harbor-${userInfo().uid}.sock`);
