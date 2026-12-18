// Commands and settings, word for word as Harbor's README gives them.
import { TOOLS } from "../../extension/protocol.js";

export const INSTALL_COMMANDS = `git clone https://github.com/azvyae/harbor
cd harbor
./host/install.sh`;

export const EXTENSIONS_PAGE = "chrome://extensions";

/** Where Firefox loads a temporary add-on, under This Firefox. */
export const FIREFOX_PAGE = "about:debugging";

const SERVER = "/path/to/harbor/host/src/mcp-server.ts";

export const CONNECTIONS = [
    { name: "Claude Code", where: "Terminal", code: `claude mcp add browser -- bun ${SERVER}` },
    {
        name: "Codex",
        where: "~/.codex/config.toml",
        code: `[mcp_servers.browser]\ncommand = "bun"\nargs = ["${SERVER}"]`,
    },
    {
        name: "OpenCode 2",
        where: "Terminal",
        code: `opencode mcp add browser -- bun ${SERVER}`,
    },
    {
        name: "T3 Code",
        where: "Settings → MCP servers",
        code: `name     browser\ncommand  bun\nargs     ${SERVER}`,
    },
];

/** The README's example of keeping one project's agents in one browser profile. */
export const PIN_PROFILE = `{
  "mcpServers": {
    "browser": {
      "command": "bun",
      "args": ["${SERVER}"],
      "env": { "HARBOR_PROFILE": "Work" }
    }
  }
}`;

/** Harnesses named on the home page. Any other MCP client works the same way. */
export const HARNESSES = [
    { name: "T3 Code", url: "https://t3.codes" },
    { name: "Claude Code", url: "https://claude.com/claude-code" },
    { name: "Codex", url: "https://github.com/openai/codex" },
    { name: "OpenCode", url: "https://opencode.ai" },
];

/** The fixed command set, taken from the protocol itself so the page can't drift from it. */
export const COMMANDS: readonly string[] = (TOOLS as { name: string }[]).map((tool) => tool.name);
