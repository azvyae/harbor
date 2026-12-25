# Harbor

Harbor lets the coding agent in your MCP harness (T3 Code, Claude Code, Codex, OpenCode and other MCP clients) work in your real browser, with the sites you are already signed in to. It asks you before the agent uses a site, and it only reaches tabs in the "Agent" tab group.

Give the order in your harness, as you always do: turn on an API in Google Cloud, add a webhook, check a dashboard. The browser only shows a small toolbar menu.

> Harbor is an independent project. It is not affiliated with or endorsed by T3 Tools, the OpenCode project, Anthropic or OpenAI.

## What an agent can do

Twenty fixed commands that never run code written by an agent, and one that does, `evaluate`, which stays off until you turn it on.

- **Profiles and tabs:** `profile`, `tabs_list`, `tab_open`, `tab_close`, `navigate`
- **Reading:** `read_page`, `get_text`, `find`, `screenshot`
- **Input:** `click`, `hover`, `drag`, `type`, `press_key`, `select`, `scroll`
- **Waiting and dialogs:** `wait`, `wait_for`, `dialog`
- **Several steps at once:** `run` (up to 100 steps in one call; it stops at the first that fails)
- **Scripts, off by default:** `evaluate` (runs JavaScript in the page; see [Running scripts](#running-scripts))

The full list, with arguments and limits, is in [docs/PROTOCOL.md](docs/PROTOCOL.md).

## The permission question

The first time an agent wants a site in a browser profile, Harbor asks you, always in your harness and never in a popup. If the harness can show MCP questions (elicitation), the question shows up there. Otherwise the agent asks you itself, with a question card, and passes your answer to `allow_site`. A subagent that can't ask hands the question to the agent that started it, which asks you. When a task needs several sites, the agent lists them with `request_sites` and you tick the ones to allow in one checklist. You pick one of three answers:

- **Allow until the browser closes**
- **Always allow**
- **Reject** (the agent is told not to look for another way in)

The answers are kept per browser profile, in the extension's storage. Always-allowed sites stay until you remove them from the list in the toolbar menu. Session answers are gone when the browser closes. Blocked sites are never asked about and never reachable.

## How it fits together

```mermaid
flowchart LR
  AG[Agent in a harness] -- "MCP stdio" --> MS[host/src/mcp-server.ts]
  MS -- "elicitation: may I use this site?" --> AG
  MS -- "unix socket, one per browser profile" --> NH[host/src/native-host.ts]
  NH -- "native messaging<br/>(the browser starts and stops it)" --> BG[extension/background.js]
  BG -- "fixed commands, isolated world" --> TAB[Tabs in the Agent group]
```

Nothing runs in the background. While the extension runs, the browser starts a small [native messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging) host, and stops it when the browser closes.

## Install

Needs [Bun](https://bun.sh), and Chrome 121+ or another Chromium browser (Brave, Edge, Vivaldi, Chromium), or Firefox 140+. macOS and Linux for now; Windows needs a registry entry for the native host (PRs welcome). Harbor is not on the Chrome Web Store or addons.mozilla.org yet.

1. **Get the code and register the native host** (one time; it writes small JSON files the browsers read, for both browser families, and nothing runs in the background):
   ```sh
   git clone https://github.com/azvyae/harbor
   cd harbor
   ./host/install.sh
   ```
2. **Load the extension.**
   - **Chrome family:** open `chrome://extensions` (or your browser's extensions page), turn on Developer mode, click **Load unpacked**, and pick `extension/`. The unpacked id is fixed by the manifest key: `jakhaiahmgnoakgcloldbnheighfnkga`.
   - **Firefox:** run `bun run firefox` in the harbor folder, open `about:debugging`, then **This Firefox** → **Load Temporary Add-on**, and pick `dist/firefox/manifest.json`. The add-on id is `harbor@azvya.dev`. A temporary add-on is gone after Firefox restarts, so load it again until Harbor is signed on addons.mozilla.org.
3. **Turn it on.** Open Harbor's toolbar menu and turn on **Let agents use this browser**. The browser asks once for site access; Harbor still asks you about each site before an agent uses it.

### Add Harbor to your harness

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

## Several profiles

Load Harbor in each browser profile agents should use, in Chrome-family browsers and in Firefox alike. There is nothing to name or configure: Harbor recognises the profile by itself and shows its name in the toolbar menu. Each profile has its own allowed and blocked sites.

- **The agent picks.** With one profile open, agents use it. With several, they are told to choose with the `profile` tool, which lists the profiles and switches to one by name. If that profile is closed, the tool opens it.
- **You pick.** Set `HARBOR_PROFILE` in the environment of the `browser` MCP server, for example in one project's MCP settings. Those agents can use that profile only. The value is the profile's name as the browser shows it, the start of it, or its folder (`Profile 1`).

```json
{ "mcpServers": { "browser": { "command": "bun", "args": ["/path/to/harbor/host/src/mcp-server.ts"], "env": { "HARBOR_PROFILE": "Work" } } } }
```

## Web editors

The input commands are made for editors that run in a web page, such as Word on the web, Canva or CapCut's web editor. These are examples of what the tools are built for, not a list of tested apps.

- **Real input.** In Chrome-family browsers, `click`, `hover`, `drag`, `type`, `press_key` and `scroll` send real mouse and keyboard input through `chrome.debugger`, which canvas editors accept. In Firefox they send script events from inside the page, which some editors ignore.
- **Drag.** `drag` presses, moves in steps and releases, from a ref or a point to a ref or a point.
- **Shortcuts.** `press_key` takes a key or a combination such as `Ctrl+B` or `Ctrl+Shift+K`. Copy, cut, paste, undo and redo work as editing commands.
- **Frames.** `read_page`, `find` and `get_text` look inside the frames of a page, and refs inside a frame can be clicked. A frame that doesn't answer within 4 s, such as an ad that never finishes loading, is left out.

## Running scripts

`evaluate` runs JavaScript in the page's main frame, like the DevTools console, and returns the result as JSON. Top-level `await` works. It may run up to 10 minutes (30 s by default), and it can also be a step in `run`. It helps with games and long jobs, where reading the state as data or looping inside the page beats many single clicks.

- **Off by default.** Turn on **Let agents run scripts** in Harbor's toolbar menu, once per browser profile. Keep it off while agents handle accounts, money or registrations.
- **Same limits as everything else.** It only works on sites you allowed and in tabs in the Agent group. Each call is listed in the menu's recent actions with the start of its code.
- **Chrome** runs it through the debugger (`Runtime.evaluate`), so the page's Content-Security-Policy doesn't apply. **Firefox** runs it in the page's main world, where the page's Content-Security-Policy may block it, and code with `await` needs an explicit `return`.

Desktop apps are out of reach: a browser extension can only work inside the browser.

## Safety model

- Agents can only see and control tabs in the **"Agent" tab group**: tabs they open with `tab_open`, and tabs you hand over with **Hand this tab to agents** in the toolbar menu. Take a tab back from the same menu.
- **One site at a time.** An agent can't use a site you haven't allowed in this profile. Harbor checks the site before a command, and again after it, because a click or a redirect can land somewhere else; then the result is withheld until you answer.
- **Blocked sites** are never asked about, and agents can't see, open or stay on them. Frames on a blocked address are left out of what agents read. Add your bank, mail and anything else an agent has no business in.
- **A fixed command set.** Agents can only send the commands above. Each call is checked in the MCP server and again in the extension. Page scripts ship inside the extension and run in its isolated world. The twenty regular commands never run code written by an agent; `evaluate` does, and only while **Let agents run scripts** is on.
- **One switch**, Let agents use this browser, stops all of it. The toolbar menu shows the last 40 actions, kept in memory until the browser closes.
- Agents can open web pages only (`http`, `https`), not files on your disk. Passwords, one-time codes and card numbers are hidden in what `read_page` and `find` return (a screenshot still shows what is on screen).
- A web page can try to give your agent orders. Harbor marks page text as data, but no marking stops every attempt, so keep approvals on in your harness.
- In Chrome-family browsers, input goes through `chrome.debugger`, so the browser shows its "started debugging this browser" bar while an agent works.
- The sockets live in Harbor's data folder (`~/.local/share/harbor`, or `~/Library/Application Support/harbor`), which only your user can enter, and are deleted when the browser closes.
- See [PRIVACY.md](PRIVACY.md). The extension has no servers of its own and no analytics.

## What changed in 0.8

- The side panel and every chat adapter (T3 Code, OpenCode, herdr, Amp, Claude Code) are removed. You give orders in your harness; the browser only has a toolbar menu.
- The old `javascript` tool and its setting are removed. (0.8.2 adds `evaluate`, off by default; see below.)
- Harbor asks before an agent uses a new site: allow until the browser closes, always allow, or reject.
- Firefox 140+ is supported, next to Chrome-family browsers.
- New commands: `hover`, `drag`, `select`, `wait_for`, `dialog` and `run`. Refs inside frames can be clicked.

## What changed in 0.8.2

- New command `evaluate`, off until you turn on **Let agents run scripts** in the toolbar menu. See [Running scripts](#running-scripts).
- `run` does up to 100 steps (was 20).
- `read_page`, `get_text` and `find` no longer wait for frames that never finish loading: a frame that doesn't answer within 4 s is left out.

## What changed in 0.8.6

- On GNOME with Wayland, Harbor's window now really opens behind yours. Wayland ignores a browser that asks for a window without focus, so 0.8.5 still took it there. Harbor sets GNOME's `focus-new-windows` to `strict` for up to 2 seconds while its window opens (up to 15 while it starts a closed browser), then puts `smart` back. If you changed that setting yourself, Harbor leaves it alone.
- Agents' clicks no longer take the focus. Chrome brings a window to the front when a click lands in it, so while you typed in another window of the same browser every click pulled you away. Harbor now keeps a page of its own (a pinned tab) in front of its window and agents work in the tabs behind it. To watch an agent, open its tab.
- New agent tabs no longer bring Harbor's window to the front. A link that opens a new tab still does for a moment, and Harbor gives the focus back at once.
- You can minimize Harbor's window or leave it on another workspace. The browser doesn't draw it there, so `screenshot` tells the agent instead of hanging, and the next `tab_open` uses a new window behind yours.
- Agents that open their first tab at the same moment share one window.

## What changed in 0.8.5

- Agents no longer take your tab. `tab_open` puts new tabs in a window of Harbor's own that opens behind yours, so the window you are working in keeps its tab and focus. Close that window and the next `tab_open` makes a new one.
- `screenshot` in Chrome captures a tab that is behind another one through the debugger, without bringing it to the front. Firefox still brings it to the front of its window.

## What changed in 0.8.4

- No more question window in the browser. Harbor always asks in your harness: through MCP elicitation when the harness supports it, otherwise the agent asks you with a question card right away (no 20 s wait).
- New command `request_sites`: the agent lists every site a task needs and you answer once, as a checklist, until the browser closes or always. `allow_site` takes several sites.
- Subagents: Harbor keeps its question in the extension for 15 minutes, so a subagent can report the sites to the agent that started it, and that agent brings your answer from its own session.

## What changed in 0.8.3

- When your harness can't show Harbor's question and no one answers the browser window within 20 s, the agent asks you in the harness itself and passes your answer with the new `allow_site` command. It only works for the site Harbor just asked about, once, within 15 minutes.
- New command `reload_extension`: the agent can reload Harbor from disk when you ask, for example after pulling new code.

## Development

```sh
bun test          # protocol validation, MCP server and permission question, native host relay and profiles, site policy
bun run check     # syntax-check the extension
bun run build     # dist/harbor-<version>-chrome.zip and dist/harbor-<version>-firefox.zip
bun run e2e       # drives a real browser end to end (local, needs a Chromium)
bun run icons     # redraw the icons
```

The protocol, the gate and the message formats are described in [docs/PROTOCOL.md](docs/PROTOCOL.md). A new command starts in `extension/protocol.js`; see [CONTRIBUTING.md](CONTRIBUTING.md).

The website at [harbor.azvya.dev](https://harbor.azvya.dev) lives in [`site/`](site) (static pages for a Cloudflare Worker; see `site/AGENTS.md`).

Store submission notes (permission justifications, data disclosures, addons.mozilla.org) are in [store/listing.md](store/listing.md).

## License

[MIT](LICENSE)
