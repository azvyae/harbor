# Harbor

A Chrome extension that connects Chrome to the coding-agent harness you already run. Give the order in T3 Code, a terminal or the side panel, and the agent works in your real Chrome, with the sites you are already signed in to: turn on an API in Google Cloud, add a webhook, check a dashboard. It only reaches tabs in the "Agent" tab group.

- **Side panel chat.** Click the toolbar button (or **Ctrl+Shift+Y**) and the panel opens beside the page. Pick an agent and a project, then start a conversation or continue one. Attach files with the clip, paste or drag and drop. Each message includes the page you are on: its address, title and your selection.
- **Browser tools for agents.** Agents in any MCP-capable harness get tools to see and use your real Chrome: `tabs_list`, `tab_open`, `tab_close`, `navigate`, `screenshot`, `read_page`, `get_text`, `find`, `click`, `type`, `press_key`, `scroll`, `wait`, `profile`, and `javascript` (off by default).

| Harness | Side panel chat | Browser tools (MCP) |
| --- | --- | --- |
| [T3 Code](https://t3.codes) | ✅ via T3 Code's built-in MCP server + OAuth | ✅ |
| [OpenCode](https://opencode.ai) | ✅ via `opencode serve`, version 1 only for now | ✅ |
| [herdr](https://herdr.dev) | ✅ via its socket: each pane is a conversation; type into the terminal, send keys, start agents (Claude Code, Codex, OpenCode, Amp, Gemini…) in new tabs | ✅ (agents in its panes) |
| [Amp](https://ampcode.com) | ✅ via the `amp` CLI (`threads list/export`, `-x --stream-json`) | ✅ |
| [Claude Code](https://claude.com/claude-code) | ✅ via the `claude` CLI and its session files | ✅ |
| Codex, other MCP clients | – (use them inside herdr) | ✅ |

> Harbor is an independent project. It is not affiliated with or endorsed by T3 Tools, the OpenCode project, herdr, Amp, Anthropic or OpenAI.

Nothing runs in the background. While the extension runs, Chrome starts a small [native messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging) host, and stops it when Chrome closes.

```mermaid
flowchart LR
  subgraph Chrome
    SP[Side panel] --- SW[Service worker]
  end
  SP -- "chat over HTTP" --> H["Harness server<br/>T3 Code /mcp, opencode serve"]
  H -- spawns --> AG[Agent]
  NH -- "chat for local harnesses" --> L["herdr socket, amp CLI, claude CLI"]
  L -- runs --> AG
  AG -- "MCP stdio" --> MS[host/src/mcp-server.ts]
  MS -- "unix socket" --> NH[host/src/native-host.ts]
  SW -- "native messaging<br/>(Chrome starts and stops it)" --> NH
```

## Install

Needs Chrome 116+ and [Bun](https://bun.sh). macOS and Linux for now; Windows needs a registry entry for the native host (PRs welcome).

1. **Get the code and register the native host** (one time; it writes a small JSON file Chrome reads, nothing runs in the background):
   ```sh
   git clone https://github.com/azvyae/harbor
   cd harbor
   ./host/install.sh
   ```
2. **Load the extension.** Install it from the Chrome Web Store, or open `chrome://extensions`, turn on Developer mode, click **Load unpacked**, and pick `extension/`. The unpacked id is fixed by the manifest key: `jakhaiahmgnoakgcloldbnheighfnkga`.
3. **Pick an agent** in the side panel.
   - **T3 Code:** run `t3 auth pairing create`, click **Sign in to T3 Code**, paste the code, pick the access and click **Approve**. Each code works once. Harbor stays within that access: new conversations run at or below it, and a message to a conversation that runs above it starts a new one that links back.
   - **OpenCode 1:** run `opencode serve --port 4096`. The server of OpenCode 2 has a different API, which the panel doesn't speak yet. If you set `OPENCODE_SERVER_PASSWORD`, enter it in Settings.
   - **herdr:** start `herdr`. Workspaces become projects and panes become conversations. A new conversation opens a tab and starts the agent you pick (or a plain shell). The key row sends Enter, Esc, Ctrl+C and arrows when an agent asks something. Pages and files only go to a pane with an agent, never to a shell.
   - **Amp:** run `amp login` once. Add project folders in Settings. Execute mode can't answer approval prompts, so set `amp.dangerouslyAllowAll` in Amp's settings if your agent needs commands.
   - **Claude Code:** sign in to `claude` once. Projects come from `~/.claude/projects`; add more folders in Settings. Harbor runs your own, unmodified `claude` with your own sign-in and never sees your credentials. By default, replies skip anything that needs approval; Settings can accept file edits.
   - herdr, Amp and Claude Code go through the native host, so step 1 is required for them. Run `./host/install.sh` again after installing a new CLI; it saves your `PATH` for the host.
4. **Agree on the first screen.** Chrome asks once for site access. Without it, or with **Let agents use the browser** off in Settings, agents get your messages only.

### Add the browser tools to your harness

Use the absolute path to `bun` (`bun -e 'console.log(process.execPath)'`) if your harness can't find it.

- **T3 Code:** Settings → MCP servers → add `browser` with command `bun` and args `/path/to/harbor/host/src/mcp-server.ts`.
- **OpenCode 2:** `opencode mcp add browser -- bun /path/to/harbor/host/src/mcp-server.ts`
- **OpenCode 1** (`opencode.json`):
  ```json
  { "mcp": { "browser": { "type": "local", "command": ["bun", "/path/to/harbor/host/src/mcp-server.ts"] } } }
  ```
- **Claude Code:** `claude mcp add browser -- bun /path/to/harbor/host/src/mcp-server.ts`
- **Codex** (`~/.codex/config.toml`):
  ```toml
  [mcp_servers.browser]
  command = "bun"
  args = ["/path/to/harbor/host/src/mcp-server.ts"]
  ```

### Several Chrome profiles

Load Harbor in each profile agents should use. There is nothing to name or configure: Harbor recognises the profile by itself and shows its name in Settings.

- **The agent picks.** With one profile open, agents use it. With several, they are told to choose with the `profile` tool, which lists the profiles and switches to one by name. If that profile is closed, the tool opens it.
- **You pick.** Set `HARBOR_PROFILE` in the environment of the `browser` MCP server, for example in one project's MCP settings. Those agents can use that profile only. The value is the profile's name as Chrome shows it, the start of it, or its folder (`Profile 1`).

```json
{ "mcpServers": { "browser": { "command": "bun", "args": ["/path/to/harbor/host/src/mcp-server.ts"], "env": { "HARBOR_PROFILE": "Work" } } } }
```

## Safety model

- Agents can only see and control tabs in the **"Agent" tab group**: tabs they open with `tab_open`, plus the tab you are on each time you send a message. Drag a tab out to take it back; Harbor lets go of it at once.
- **Blocked sites** in Settings are never included in a message, and agents can't see, open or stay on them. Add your bank, mail and anything else an agent has no business in. A blocked site embedded inside another page isn't covered.
- **One switch**, Let agents use the browser, stops all of it. **Agent activity** in Settings lists every action.
- `javascript` stays off unless you allow it in Settings.
- Agents can open web pages only, not files on your disk. Passwords, one-time codes and card numbers are hidden in what `read_page` and `find` return (a screenshot still shows what is on screen).
- A web page can try to give your agent orders. Harbor marks page text as data, but no marking stops every attempt, so keep approvals on in your harness.
- `click`, `type` and `javascript` use `chrome.debugger`, so Chrome shows its "started debugging this browser" bar while an agent works.
- The sockets live in Harbor's data folder (`~/.local/share/harbor`, or `~/Library/Application Support/harbor`), which only your user can enter, and are deleted when Chrome closes.
- Harness servers on another computer must use https.
- See [PRIVACY.md](PRIVACY.md). The extension has no servers of its own and no analytics.

## Add another harness

Harnesses with an HTTP API get an adapter in [`extension/providers/`](extension/providers): implement the interface described in [`common.js`](extension/providers/common.js) (list projects, list, read, start and message conversations) and register it in [`index.js`](extension/providers/index.js). Harnesses that are only a CLI or a socket get a host adapter in [`host/src/harnesses/`](host/src/harnesses) with the same methods, registered there and in [`local.js`](extension/providers/local.js). Browser tools need nothing extra; any MCP client can use `host/src/mcp-server.ts`.

## Development

```sh
bun test          # MCP protocol, native host relay, and OpenCode/herdr/Amp/Claude Code adapter tests
bun run check     # syntax-check the extension
bun run build     # dist/harbor-<version>.zip for the Chrome Web Store (strips the dev key)
bun run icons     # redraw the icons
```

The website at [harbor.azvya.dev](https://harbor.azvya.dev) lives in [`site/`](site) (static pages for a Cloudflare Worker; see `site/AGENTS.md`).

Store submission notes (permission justifications, data disclosures) are in [store/listing.md](store/listing.md).

## License

[MIT](LICENSE)
