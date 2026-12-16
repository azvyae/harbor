// Commands and settings, word for word as Harbor's README gives them.

export const INSTALL_COMMANDS = `git clone https://github.com/azvyae/harbor
cd harbor
./host/install.sh`;

export const EXTENSIONS_PAGE = "chrome://extensions";

const SERVER = "/path/to/harbor/host/src/mcp-server.ts";

export const CONNECTIONS = [
    { name: "Claude Code", where: "Terminal", code: `claude mcp add browser -- bun ${SERVER}` },
    {
        name: "Codex",
        where: "~/.codex/config.toml",
        code: `[mcp_servers.browser]\ncommand = "bun"\nargs = ["${SERVER}"]`,
    },
    {
        name: "OpenCode",
        where: "opencode.json",
        code: `{
  "mcp": {
    "browser": {
      "type": "local",
      "command": ["bun", "${SERVER}"]
    }
  }
}`,
    },
    {
        name: "T3 Code",
        where: "Settings → MCP servers",
        code: `name     browser\ncommand  bun\nargs     ${SERVER}`,
    },
];

/** The README's example of keeping one project's agents in one Chrome profile. */
export const PIN_PROFILE = `{
  "mcpServers": {
    "browser": {
      "command": "bun",
      "args": ["${SERVER}"],
      "env": { "HARBOR_PROFILE": "Work" }
    }
  }
}`;

/** Harnesses the side panel can chat with; all of them get the browser tools too. */
export const HARNESSES = [
    { name: "T3 Code", url: "https://t3.codes" },
    { name: "OpenCode", url: "https://opencode.ai" },
    { name: "herdr", url: "https://herdr.dev" },
    { name: "Amp", url: "https://ampcode.com" },
    { name: "Claude Code", url: "https://claude.com/claude-code" },
];
