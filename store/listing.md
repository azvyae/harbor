# Chrome Web Store submission

Copy these into the Developer Dashboard. Upload `dist/harbor-<version>.zip` from `bun scripts/build.ts`.

## Store listing

- **Name:** Harbor: side panel for coding agents
- **Summary (≤132 chars):** Chat with T3 Code, OpenCode, herdr, Amp and Claude Code beside any page, and let your agents use the browser. Unofficial.
- **Category:** Developer Tools
- **Language:** English
- **Homepage:** https://harbor.azvya.dev/en/
- **Support:** https://github.com/azvyae/harbor/issues
- **Privacy policy URL:** https://harbor.azvya.dev/en/privacy

**Description**

> Harbor connects Chrome to the coding-agent harness you already run on your computer.
>
> CHAT FROM THE SIDE PANEL
> • Open the panel next to any page with one click or Ctrl+Shift+Y.
> • Pick "No project" or one of your projects, then start a new conversation or continue an existing one.
> • Each message includes the page you are on: its address, title and your selection.
>
> LET YOUR AGENTS USE THE BROWSER
> • Agents get browser tools over MCP: open tabs, navigate, read the page, find elements, click, type, scroll and take screenshots.
> • They only see tabs in the "Agent" tab group: the ones they open and the ones you send a message from.
> • Block the sites agents must stay off.
> • One switch pauses everything, and the activity list shows every action.
> • Several Chrome profiles? Agents use the one you set, or pick by name.
>
> WORKS WITH
> • T3 Code: signs in with T3 Code's own MCP OAuth.
> • OpenCode 1: talks to `opencode serve`.
> • herdr: see and type into your agent panes, send keys, start new agents.
> • Amp and Claude Code: continue your threads and start new ones through their command-line tools.
> • Browser tools work with any MCP harness: T3 Code, OpenCode, Claude Code, Codex and others.
>
> Browser tools, herdr, Amp and Claude Code need the free, open-source native host from GitHub (one install command, no background service).
>
> Harbor is an independent open-source project. It is not affiliated with or endorsed by T3 Tools, the OpenCode project, herdr, Amp or Anthropic.

**Assets to prepare:** 128×128 icon (`extension/icons/128.png`), at least one 1280×800 screenshot of the side panel, and an optional 440×280 small promo tile.

## Privacy practices tab

**Single purpose:** Let the user chat with their own local coding-agent harness from Chrome's side panel, and let that harness's agents use browser tabs the user shares.

**Permission justifications**

| Permission | Why |
| --- | --- |
| `sidePanel` | The chat UI lives in Chrome's side panel. |
| `storage` | Saves settings, the selected harness and project, and the harness sign-in token on the device. |
| `alarms` | Reconnects to the native host if it stopped. |
| `declarativeNetRequestWithHostAccess` | Removes the `Origin` header from Harbor's own requests to the T3 Code server the user configured, which refuses requests that carry one. It touches no other request. |
| `tabs` | Lists and opens tabs for agents, and shows the current tab's title in the panel. |
| `tabGroups` | Agents may only use tabs in the "Agent" tab group, which also shows the user which tabs are shared. |
| `scripting` | Reads a shared page's text and interactive elements, and scrolls it, when the user or their agent asks. |
| `debugger` | Sends real mouse and keyboard input for agent clicks and typing, which many sites require. It is only attached to tabs in the "Agent" group. |
| `nativeMessaging` | Talks to the open-source native host, which relays tool calls from the user's local agents and reaches local harnesses that have no HTTP API (herdr's socket, the `amp` and `claude` CLIs). |
| `identity` | Signs in to T3 Code with its standard OAuth flow (`launchWebAuthFlow`). |
| Host `http://127.0.0.1/*`, `http://localhost/*` | Reaches the harness server running on the user's computer. |
| Optional host `<all_urls>` | Requested once, when the user agrees on the first screen, because the user can send a message from any page. Harbor reads only the page a message is sent from and the tabs in the "Agent" group, never blocked sites. |

**Remote code:** No. All code is in the package. (The optional "run JavaScript" agent tool is off by default. It evaluates expressions in a shared page through the debugger, like DevTools, and never loads code into the extension.)

**Consent:** the panel shows what is sent and where, and does nothing until the user clicks **Agree and continue**.

**Data usage disclosures:** Tick _Website content_ (shared page text, selection, screenshots), _Web history_ (address and title of shared pages), _Personal communications_ (the chat) and _Authentication information_ (the harness token, stored locally). Certify that data is not sold, not used for unrelated purposes, and not used for creditworthiness. All data goes only to the user's own harness (a local server, or local tools through the native host).
