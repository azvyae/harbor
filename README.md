# Harness Bridge

A Chrome extension that connects Chrome to the coding-agent harness you already run, like Claude in Chrome but for any harness.

- **Side panel chat.** Click the toolbar button (or **Ctrl+Shift+Y**) and the panel opens beside the page. Choose a harness, pick **No project** or a project, then start a new conversation or continue an existing one. **Include this tab** shares the page with the agent, along with its URL, title and your selection.
- **Browser tools for agents.** Agents in any MCP-capable harness get tools to see and use your real Chrome: `tabs_list`, `tab_open`, `tab_close`, `navigate`, `screenshot`, `read_page`, `get_text`, `find`, `click`, `type`, `press_key`, `scroll`, `wait`, and `javascript` (off by default).

| Harness | Side panel chat | Browser tools (MCP) |
| --- | --- | --- |
| [T3 Code](https://t3.codes) | ✅ via T3 Code's built-in MCP server + OAuth | ✅ |
| [OpenCode](https://opencode.ai) | ✅ via `opencode serve` | ✅ |
| Claude Code, Codex, other MCP clients | – | ✅ |

> Harness Bridge is an independent project. It is not affiliated with or endorsed by T3 Tools, the OpenCode project, Anthropic or OpenAI.

Nothing runs in the background. While the extension runs, Chrome starts a small [native messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging) host, and stops it when Chrome closes.

```mermaid
flowchart LR
  subgraph Chrome
    SP[Side panel] --- SW[Service worker]
  end
  SP -- "chat (provider adapter)" --> H["Harness server<br/>T3 Code /mcp, opencode serve"]
  H -- spawns --> AG[Agent]
  AG -- "MCP stdio" --> MS[host/src/mcp-server.ts]
  MS -- "unix socket" --> NH[host/src/native-host.ts]
  SW -- "native messaging<br/>(Chrome starts and stops it)" --> NH
```

## Install

Needs Chrome 116+ and [Bun](https://bun.sh). macOS and Linux for now; Windows needs a registry entry for the native host (PRs welcome).

1. **Get the code and register the native host** (one time; it writes a small JSON file Chrome reads, nothing runs in the background):
   ```sh
   git clone https://github.com/azvyae/harness-bridge
   cd harness-bridge
   ./host/install.sh
   ```
2. **Load the extension.** Install it from the Chrome Web Store, or open `chrome://extensions`, turn on Developer mode, click **Load unpacked**, and pick `extension/`. The unpacked id is fixed by the manifest key: `jakhaiahmgnoakgcloldbnheighfnkga`.
3. **Pick a harness** in the side panel's header.
   - **T3 Code:** click **Sign in to T3 Code** and approve on T3 Code's page, or enter a code from `t3 pair`.
   - **OpenCode:** run `opencode serve --port 4096`. If you set `OPENCODE_SERVER_PASSWORD`, enter it under ⚙.
4. **Turn on "Let agents use the browser"** if you want agents to act on tabs. Chrome asks once for site access.

### Add the browser tools to your harness

Use the absolute path to `bun` (`bun -e 'console.log(process.execPath)'`) if your harness can't find it.

- **T3 Code:** Settings → MCP servers → add `browser` with command `bun` and args `/path/to/harness-bridge/host/src/mcp-server.ts`.
- **OpenCode** (`opencode.json`):
  ```json
  { "mcp": { "browser": { "type": "local", "command": ["bun", "/path/to/harness-bridge/host/src/mcp-server.ts"] } } }
  ```
- **Claude Code:** `claude mcp add browser -- bun /path/to/harness-bridge/host/src/mcp-server.ts`
- **Codex** (`~/.codex/config.toml`):
  ```toml
  [mcp_servers.browser]
  command = "bun"
  args = ["/path/to/harness-bridge/host/src/mcp-server.ts"]
  ```

## Safety model

- Agents can only see and control tabs in the **"Agent" tab group**: tabs they open with `tab_open`, plus tabs you share (**Share with agent**, or send with **Include this tab**). Ungroup a tab to take it back.
- Browser tools are **off until you turn them on**. Site access (`<all_urls>`) is an optional permission requested at that moment. **Activity** lists every action.
- `javascript` stays off unless you allow it under ⚙.
- `click`, `type` and `javascript` use `chrome.debugger`, so Chrome shows its "started debugging this browser" bar while an agent works.
- The socket lives in `$XDG_RUNTIME_DIR` (private to your user) and is deleted when Chrome closes.
- See [PRIVACY.md](PRIVACY.md). The extension has no servers of its own and no analytics.

## Add another harness

Chat adapters live in [`extension/providers/`](extension/providers). Implement the interface described in [`common.js`](extension/providers/common.js): list projects, list, read, start and message conversations. Then register it in [`index.js`](extension/providers/index.js). Browser tools need nothing extra; any MCP client can use `host/src/mcp-server.ts`.

## Development

```sh
bun test          # MCP protocol, native host relay and OpenCode adapter tests
bun run check     # syntax-check the extension
bun run build     # dist/harness-bridge-<version>.zip for the Chrome Web Store (strips the dev key)
bun run icons     # redraw the icons
```

Store submission notes (permission justifications, data disclosures) are in [store/listing.md](store/listing.md).

## License

[MIT](LICENSE)
