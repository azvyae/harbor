# Harbor

Harbor lets the coding agent in your MCP harness (T3 Code, Claude Code, Codex, OpenCode and other MCP clients) work in your real browser, with the sites you are already signed in to. It asks you before the agent uses a site, and it only reaches tabs in the "Agent" tab group.

Give the order in your harness, as you always do: turn on an API in Google Cloud, add a webhook, check a dashboard. The browser only shows Harbor's sidebar, when you open it.

It has four [tools for yourself](#tools-in-the-sidebar): check how a page looks when it is shared, see what it is built with, save its video or audio, and open it in the real engines of Safari, Chrome and Firefox. None of them runs until you click it, and nothing stays in memory afterwards.

> Harbor is an independent project. It is not affiliated with or endorsed by T3 Tools, the OpenCode project, Anthropic or OpenAI.

## What an agent can do

Twenty-one fixed commands that never run code written by an agent, and one that does, `evaluate`, which stays off until you turn it on.

- **Profiles and tabs:** `profile`, `tabs_list`, `tab_open`, `tab_close`, `navigate`
- **Reading:** `read_page`, `get_text`, `find`, `screenshot`
- **Input:** `click`, `hover`, `drag`, `type`, `press_key`, `select`, `scroll`
- **Files:** `upload_file` (images, video, documents; see [Uploading files](#uploading-files))
- **Waiting and dialogs:** `wait`, `wait_for`, `dialog`
- **Several steps at once:** `run` (up to 100 steps in one call; it stops at the first that fails)
- **Scripts, off by default:** `evaluate` (runs JavaScript in the page; see [Running scripts](#running-scripts))

The full list, with arguments and limits, is in [docs/PROTOCOL.md](docs/PROTOCOL.md).

## The permission question

The first time an agent wants a site in a browser profile, Harbor asks you, always in your harness and never in a popup. If the harness can show MCP questions (elicitation), the question shows up there. Otherwise the agent asks you itself, with a question card, and passes your answer to `allow_site`. A subagent that can't ask hands the question to the agent that started it, which asks you. When a task needs several sites, the agent lists them with `request_sites` and you tick the ones to allow in one checklist. You pick one of three answers:

- **Allow until the browser closes**
- **Always allow**
- **Reject** (the agent is told not to look for another way in)

The answers are kept per browser profile, in the extension's storage. Always-allowed sites stay until you remove them from the list in the sidebar. Session answers are gone when the browser closes. Blocked sites are never asked about and never reachable.

## How it fits together

```mermaid
flowchart LR
  AG[Agent in a harness] -- "MCP stdio" --> MS[host/src/mcp-server.ts]
  MS -- "elicitation: may I use this site?" --> AG
  MS -- "unix socket, one per browser profile" --> NH[host/src/native-host.ts]
  NH -- "native messaging<br/>(the browser starts and stops it)" --> BG[extension/background.js]
  BG -- "fixed commands, isolated world" --> TAB[Tabs in the Agent group]
```

Nothing runs in the background. While **Let agents use this browser** is on, the browser starts a small [native messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging) host, and stops it when the browser closes.

## Install

Needs [Bun](https://bun.sh), and Chrome 140+ or another Chromium browser (Brave, Edge, Vivaldi, Chromium), or Firefox 140+. macOS and Linux for now; Windows needs a registry entry for the native host (PRs welcome). Harbor is not on the Chrome Web Store or addons.mozilla.org yet.

1. **Get the code and register the native host** (one time; it writes small JSON files the browsers read, for both browser families, and nothing runs in the background):
   ```sh
   git clone https://github.com/azvyae/harbor
   cd harbor
   ./host/install.sh
   ```
2. **Load the extension.**
   - **Chrome family:** open `chrome://extensions` (or your browser's extensions page), turn on Developer mode, click **Load unpacked**, and pick `extension/`. The unpacked id is fixed by the manifest key: `jakhaiahmgnoakgcloldbnheighfnkga`.
   - **Firefox:** run `bun run firefox` in the harbor folder, open `about:debugging`, then **This Firefox** → **Load Temporary Add-on**, and pick `dist/firefox/manifest.json`. The add-on id is `harbor@azvya.dev`. A temporary add-on is gone after Firefox restarts, so load it again until Harbor is signed on addons.mozilla.org.
3. **Turn it on.** Press Harbor's button, choose **Agents** in the sidebar and turn on **Let agents use this browser**. The browser asks once for site access; Harbor still asks you about each site before an agent uses it.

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

## Tools in the sidebar

Harbor's button (or Ctrl+Shift+Y) opens a sidebar next to your page, and closes it again. Each tool works on the tab you are looking at and goes along when you open another page. Its code loads when you choose it and is gone when the sidebar closes.

| Tool | What it does |
| --- | --- |
| **Browsers** | Opens the page of this tab in Safari, Chrome or Firefox, as a phone or tablet right there in the sidebar, or as a desktop in a window of its own. |
| **Open Graph** | Previews the page as Facebook, WhatsApp, X, LinkedIn, Slack and Google show it. Checks the tags, the picture's real size and shape, and what search engines read, and whether the tags are in the HTML the server sends (apps don't run JavaScript). Writes the missing tags for you to copy. |
| **Tech** | Names what the page is built with, with versions, from more than 7,000 technologies. The list is the open one of [webappanalyzer](https://github.com/enthec/webappanalyzer) (GPL-3.0). It isn't part of Harbor: the first use fetches it from GitHub, and again after a month. Pages are matched on your computer. |
| **Media** (Chrome family) | Saves the video or audio of a page as one normal file: plain files, HLS (`.m3u8`, `.ts`), DASH and `blob:` players, over many connections at once. When a click isn't enough, Harbor reloads the tab and watches or records that tab only. Copy-protected (DRM) video can't be saved. Save only what you're allowed to. |
| **Agents** | What agents may do in this browser: the switch, your sites, blocked sites and the last actions. |

### Browsers

The engines are real ones, running on your computer. Pages on `localhost` work.

- **Safari** is WebKit, the engine Safari runs on, in the build Playwright makes for Linux and Mac. It is not Apple's Safari app: outside a Mac it has no HLS video, no Apple Pay and no iOS keyboard.
- **Chrome** is the Google Chrome you have installed. **Firefox** is Playwright's build of Firefox; on a phone or tablet it gets the screen size, touch and name of Firefox for Android.
- **Phone and tablet** show in the sidebar as pictures of the engine, about 60 a second for Safari and Chrome and 24 for Firefox. Click, drag and type in them. The arrow next to the address moves them to a window.
- **Desktop** gets a window of its own. There the engine draws straight to your screen with the graphics card, as often as the screen can: 100 times a second on a screen of 100 Hz, for all three. The sidebar steers it, and it stays open when you close the sidebar. A heavy page can still be slower, as it would be in that browser.
- **Follow this tab** makes the browser open and reload whatever this tab opens and reloads. It is off at first, because some addresses work only once.
- **One engine at a time.** Switching ends the one before it. An engine takes about 300 to 620 MB. The one in the sidebar ends with the sidebar, and a minute after you go to another tool; the one in a window ends with its window.
- **Kept for next time:** each browser keeps its cache and logins in Harbor's data folder, apart from your own browser's. So a page is there in about half a second in Safari and Chrome, and a second in Firefox. **Clear logins and cache** empties them.
- **Real Safari** on a Mac, iPhone or iPad shows up when [device-lab](https://github.com/azvyae/device-lab) is installed. It starts one of GitHub's Macs for you.
- **Screens with a scale such as 133%.** In a window, Safari's engine only draws at whole numbers there: smooth and a little soft, or sharp and slower. The sidebar has a button for it. Screens at 100% or 200% have both.
- **First use** downloads the engines (about 200 MB) into Harbor's data folder and Playwright's cache. On Linux an engine may need a few system libraries; the sidebar then shows the command.

## Several profiles

Load Harbor in each browser profile agents should use, in Chrome-family browsers and in Firefox alike. There is nothing to name or configure: Harbor recognises the profile by itself and shows its name in the sidebar. Each profile has its own allowed and blocked sites.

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

## Uploading files

`upload_file` puts files from your computer into a page: into a file field, through a button that would open the file picker, or onto an area that takes dropped files. No picker opens on your screen. Up to 1 GB per call.

- The agent names absolute paths. The native host reads them, piece by piece; the extension can only ask for the files of the call it is working on.
- Keys, password files (`.env`, `.pem`, `.kdbx`, ...) and browser profiles are refused, because a page could trick an agent into sending them.
- Each upload is listed in the sidebar's recent actions, and only works on sites you allowed.

## Running scripts

`evaluate` runs JavaScript in the page's main frame, like the DevTools console, and returns the result as JSON. Top-level `await` works. It may run up to 10 minutes (30 s by default), and it can also be a step in `run`. It helps with games and long jobs, where reading the state as data or looping inside the page beats many single clicks.

- **Off by default.** Turn on **Let agents run scripts** in Harbor's sidebar, once per browser profile. Keep it off while agents handle accounts, money or registrations.
- **Same limits as everything else.** It only works on sites you allowed and in tabs in the Agent group. Each call is listed in the sidebar's recent actions with the start of its code.
- **Chrome** runs it through the debugger (`Runtime.evaluate`), so the page's Content-Security-Policy doesn't apply. **Firefox** runs it in the page's main world, where the page's Content-Security-Policy may block it, and code with `await` needs an explicit `return`.

Desktop apps are out of reach: a browser extension can only work inside the browser.

## Safety model

- Agents can only see and control tabs in the **"Agent" tab group**: tabs they open with `tab_open`, and tabs you hand over with **Hand this tab to agents** in the sidebar. Take a tab back from the same menu.
- **One site at a time.** An agent can't use a site you haven't allowed in this profile. Harbor checks the site before a command, and again after it, because a click or a redirect can land somewhere else; then the result is withheld until you answer.
- **Blocked sites** are never asked about, and agents can't see, open or stay on them. Frames on a blocked address are left out of what agents read. Add your bank, mail and anything else an agent has no business in.
- **A fixed command set.** Agents can only send the commands above. Each call is checked in the MCP server and again in the extension. Page scripts ship inside the extension and run in its isolated world. The twenty-one regular commands never run code written by an agent; `evaluate` does, and only while **Let agents run scripts** is on.
- **One switch**, Let agents use this browser, stops all of it. The sidebar shows the last 40 actions, kept in memory until the browser closes.
- Agents can open web pages only (`http`, `https`), not files on your disk. Passwords, one-time codes and card numbers are hidden in what `read_page` and `find` return (a screenshot still shows what is on screen).
- A web page can try to give your agent orders. Harbor marks page text as data, but no marking stops every attempt, so keep approvals on in your harness.
- In Chrome-family browsers, input goes through `chrome.debugger`, so the browser shows its "started debugging this browser" bar while an agent works.
- The sockets live in Harbor's data folder (`~/.local/share/harbor`, or `~/Library/Application Support/harbor`), which only your user can enter, and are deleted when the browser closes.
- See [PRIVACY.md](PRIVACY.md). The extension has no servers of its own and no analytics.

## What changed in 0.9

- A sidebar instead of the toolbar menu, with four tools: Browsers, Open Graph, Tech and Media. See [Tools in the sidebar](#tools-in-the-sidebar).
- New command `upload_file`. A `click` on an upload button no longer opens a file picker on your screen; it tells the agent to use `upload_file`.
- Less memory. With **Let agents use this browser** off, the native host isn't started any more and Harbor's background script sleeps, so nothing of Harbor is in memory. A tab no agent touched for 15 minutes is let go, so the browser may put it to sleep; the next command takes it back.
- Harbor needs Chrome 140 or newer.

## What changed in 0.8

- The side panel and every chat adapter (T3 Code, OpenCode, herdr, Amp, Claude Code) are removed. You give orders in your harness; the browser only has a toolbar menu.
- The old `javascript` tool and its setting are removed. (0.8.2 adds `evaluate`, off by default; see below.)
- Harbor asks before an agent uses a new site: allow until the browser closes, always allow, or reject.
- Firefox 140+ is supported, next to Chrome-family browsers.
- New commands: `hover`, `drag`, `select`, `wait_for`, `dialog` and `run`. Refs inside frames can be clicked.

## What changed in 0.8.2

- New command `evaluate`, off until you turn on **Let agents run scripts** in the sidebar. See [Running scripts](#running-scripts).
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
bun scripts/e2e-tools.ts   # the sidebar's tools, end to end (local, needs a Chromium and ffmpeg)
HIDDEN_SCREEN=2560x1440@100 scripts/hidden-desktop.sh bun scripts/e2e-tools.ts windows   # the engines' own windows, on a GNOME desktop nobody sees
bun run icons     # redraw the icons
```

The protocol, the gate and the message formats are described in [docs/PROTOCOL.md](docs/PROTOCOL.md). A new command starts in `extension/protocol.js`; see [CONTRIBUTING.md](CONTRIBUTING.md).

The website at [harbor.azvya.dev](https://harbor.azvya.dev) lives in [`site/`](site) (static pages for a Cloudflare Worker; see `site/AGENTS.md`).

Store submission notes (permission justifications, data disclosures, addons.mozilla.org) are in [store/listing.md](store/listing.md).

## License

[MIT](LICENSE)
