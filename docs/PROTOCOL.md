# The Harbor protocol

Harbor 0.8 is a protocol that lets a coding agent in any MCP harness (T3 Code, Claude Code, Codex, OpenCode and others) work in the user's real browser. There is no chat UI in the browser any more: the side panel is gone. The user gives orders in the harness, and the browser only shows a small sidebar.

```mermaid
flowchart LR
  AG[Agent in a harness] -- "MCP stdio" --> MS[host/src/mcp-server.ts]
  MS -- "elicitation, or a question the agent asks in its harness" --> AG
  MS -- "unix socket, one per browser profile" --> NH[host/src/native-host.ts]
  NH -- "native messaging<br/>(the browser starts and stops it)" --> BG[extension/background.js]
  BG -- "fixed commands, isolated world" --> TAB[Tabs in the Agent group]
```

This document is about agents. The tools in the sidebar (Open Graph, Tech, Media, Browsers) are for the user and can't be reached through the protocol; see [The sidebar's own tools](#the-sidebars-own-tools).

## Principles

1. **A fixed command set.** An agent can only send the commands in `extension/protocol.js`. The 24 regular commands never run code written by an agent: their page scripts are functions that ship inside the extension and run in the extension's isolated world. The one exception is `evaluate` (since 0.8.2), which runs JavaScript the agent sent; it is refused unless the user turned on "Let agents run scripts" (`allowScripts`, see [Scripts](#scripts)). The old `javascript` tool and the `allowJs` setting are removed.
2. **Checked twice.** `validate(name, args)` runs in the MCP server before a call leaves, and again in the extension when it arrives, because another local program could write to the socket.
3. **Asked in the harness, never in a popup.** Before an agent touches a site it has not been given in this profile, the user is asked in the harness: allow until the browser closes, always allow, or reject. An agent can list every site a task needs up front (`request_sites`), so the user answers once with a checklist. Since 0.8.4 nothing opens in the browser to ask.
4. **The Agent tab group stays the boundary.** Agents only see tabs in the "Agent" group. Blocked sites are never asked about and never reachable.
5. **Nothing in the background.** The browser starts the native host and stops it, and only while the user lets agents use the browser. No server, no analytics.

## Files and who owns what

| File | Holds |
| --- | --- |
| `extension/protocol.js` | Pure ES module (no browser API, runs in Bun, Chrome and Firefox): `PROTOCOL`, `TOOLS`, `INSTRUCTIONS`, `RUN_STEPS`, `validate`, `parseKey` |
| `extension/policy.js` | Pure ES module: `siteOf`, `isBlocked`, `access` |
| `extension/shared.js` | `api`, `isFirefox`, `BROWSER`, settings helpers; re-exports `isBlocked` |
| `extension/background.js` | Native port, the gate, the tools |
| `extension/panel.html`, `panel.js` | The sidebar |
| `host/src/tools.ts` | Re-exports `TOOLS`, `INSTRUCTIONS` from `protocol.js`; `SERVER_INFO`, `TOOL_NAMES` |
| `host/src/mcp.ts` | JSON-RPC: requests from the client, and requests to the client (elicitation) |
| `host/src/mcp-server.ts` | Profile choice, validation, the permission question (elicitation or hand-off to the agent), relays calls |
| `host/src/native-host.ts` | Relay between the socket and the browser. No harness code |
| `host/src/profiles.ts` | Chrome-family and Firefox profiles |
| `host/src/files.ts` | Checks and reads the files of `upload_file` |
| `host/src/browsers.ts`, `extension/tools/browsers.js`, `extension/window.js` | Browsers: the engines, the sidebar's side, and the keeper of their windows |
| `extension/tools/`, `extension/media/` | The sidebar's own tools |

## `extension/protocol.js`

```js
export const PROTOCOL = 1;
export const TOOLS;        // [{ name, description, inputSchema }], MCP shape
export const INSTRUCTIONS; // server instructions for the agent
export const RUN_STEPS;    // Set of tool names allowed as a step of `run`
export function validate(name, args); // null when fine, else a sentence that says what is wrong
export function parseKey(combo);      // "Ctrl+Shift+K" -> { key, code, keyCode, text, alt, ctrl, meta, shift }; throws on an unknown key
```

`validate` is strict: `args` must be a plain object; a property that is not in the schema is an error; types, enums and limits are checked. Limits: `url` 2048 characters, `text` 20 000, `query` 200, `key` 40, `ref` must match `/^(f\d+)?r\d+$/`, `x`/`y` finite numbers from -10 000 to 100 000, `steps` 1 to 20 items, each `{ "do": <name in RUN_STEPS>, ...that tool's args }` and valid for that tool.

`parseKey` accepts a named key (Enter, Tab, Escape, Backspace, Delete, ArrowUp, ArrowDown, ArrowLeft, ArrowRight, PageUp, PageDown, Home, End, Space, F1 to F12), or one printable character, with any of the modifiers `Ctrl`/`Control`, `Shift`, `Alt`, `Meta`/`Cmd` in front, joined by `+` (case-insensitive modifiers).

### Tools

| Tool | Arguments | Does |
| --- | --- | --- |
| `profile` | `name?` | Lists the browser profiles that run Harbor, or switches to one; a closed profile is opened. Answered by the MCP server itself |
| `request_sites` | `sites` (1 to 20 addresses or host names), `reason?` | Asks about every site a task needs at once; see [Sites listed up front](#sites-listed-up-front) |
| `allow_site` | `site` or `sites` (1 to 20), `decision` | The user's answer, brought from the harness, about sites Harbor handed out for a question in this profile in the last 15 minutes. Each site once |
| `reload_extension` | | Reloads the extension from disk (`runtime.reload()`), after answering. Sites allowed until the browser closes are forgotten |
| `tabs_list` | | Tabs in the Agent group. A tab on a site that is not yet allowed shows only its id and site |
| `tab_open` | `url` | New tab in the Agent group, in Harbor's own window that opens behind the user's (since 0.8.5; on GNOME with Wayland since 0.8.6) |
| `tab_close` | `tabId` | |
| `navigate` | `url` (or `back`, `forward`), `tabId?` | |
| `read_page` | `tabId?`, `filter?` (`interactive`, `all`), `maxChars?` | Outline with refs, across frames |
| `get_text` | `tabId?`, `maxChars?` | Readable text, across frames |
| `find` | `query`, `tabId?` | Elements whose text or label contains the query |
| `click` | `ref?`, `x?`, `y?`, `button?`, `clickCount?`, `tabId?` | Real mouse input |
| `hover` | `ref?`, `x?`, `y?`, `tabId?` | Moves the mouse there |
| `drag` | `fromRef?`, `fromX?`, `fromY?`, `toRef?`, `toX?`, `toY?`, `tabId?` | Press, move in steps, release |
| `type` | `text`, `ref?`, `clear?`, `submit?`, `tabId?` | Types into the ref, or into what has focus |
| `press_key` | `key`, `tabId?` | One key or a shortcut such as `Ctrl+B` |
| `upload_file` | `ref`, `files` (1 to 20 absolute paths), `tabId?` | Puts local files into a file field, through a button that opens a file picker, or onto a drop area; see [Uploads](#uploads) |
| `select` | `ref`, `value?`, `label?`, `tabId?` | Picks an option of a `<select>` |
| `scroll` | `direction?`, `amount?`, `ref?`, `x?`, `y?`, `tabId?` | Scrolls the page, a ref into view, or the wheel at a point |
| `screenshot` | `tabId?` | JPEG of the visible part |
| `wait` | `ms` | Up to 10 s |
| `wait_for` | `text?`, `gone?`, `url?`, `timeoutMs?`, `tabId?` | Until the text shows (or is gone), or the address contains `url`; up to 15 s |
| `dialog` | `accept`, `text?`, `tabId?` | Answers an open alert, confirm or prompt (Chrome only) |
| `evaluate` | `expression`, `timeoutMs?`, `maxChars?`, `tabId?` | Runs JavaScript in the main frame like the DevTools console and returns the result as JSON; top-level await; default 30 s, up to 10 min. Off unless `allowScripts` is on; see [Scripts](#scripts) |
| `run` | `steps`, `tabId?` | Up to 100 steps in one call; stops at the first that fails and reports each step |

`RUN_STEPS`: navigate, read_page, get_text, find, click, hover, drag, type, press_key, select, scroll, wait, wait_for, dialog, evaluate. A step may not carry its own `tabId`.

Reply timeouts: the MCP server waits 90 s for the browser's answer to a call, and 10 minutes for `upload_file`. `evaluate` adds its `timeoutMs` (30 s when not given). `run` adds 2 s per step plus the timeout of each `evaluate` step, capped at 20 minutes in all (`replyTimeout` in `extension/protocol.js`).

## Messages

**Harness ↔ MCP server:** MCP over stdio (newline-delimited JSON-RPC). The server answers `initialize`, `ping`, `tools/list`, `tools/call`. It remembers whether the client's `initialize` listed `capabilities.elicitation`. It sends `elicitation/create` requests with ids of the form `harbor-<n>` and matches the client's response by id.

**MCP server ↔ native host:** newline-delimited JSON on the profile's unix socket. Request `{ id, name, args }`, reply `{ id, ok, result?, error?, needs? }`. Two internal names are not MCP tools and can never be called by a client (`tools/call` refuses names outside `TOOLS`): `_grant` with `{ site, decision }` and `_request` with `{ sites }`. (`_ask`, the browser question window, is gone since 0.8.4.)

**Native host ↔ extension:** native messaging.

- extension → host `{ type: "hello", marker, browser: "Chrome" | "Firefox", version, protocol: 1 }`
- host → extension `{ type: "ready", profile }`
- host → extension `{ type: "tool", id, name, args, files? }`, with `files` `[{ id, name, type, size }]` for `upload_file`
- extension → host `{ type: "file", id, offset }`; host → extension `{ type: "file", id, offset, data }` with the piece as base64 (720 kB at most, empty past the end) or `error`. Only for the files of a call that is still running
- extension → host `{ type: "result", id, ok, result?, error?, needs? }`, where `needs` is `{ site, url, done }`
- extension → host `{ type: "open-behind" }`, just before it opens a window; host → extension `{ type: "open-behind" }` once new windows open without focus (`host/src/behind.ts`). The extension waits at most 500 ms, so an older host only costs that

## Harbor's window

Agents work without taking the user's tab, window or focus:

- `tab_open` puts tabs in a window Harbor opened for agents (`storage.session.agentWindows`), never in a window of the user's. It opens behind the user's; on GNOME with Wayland the native host arranges that (`open-behind` above). A minimized window, or one whose screenshots hang because the desktop doesn't draw it, is not used again.
- Chrome gives a window the focus before a click lands in the tab in front of it. So from the first click on, Harbor's own page (`agent.html`, a pinned tab) stays in front of that window and agents work in the tabs behind it. While the user is in the window, the tab they look at stays in front. A tab opened from an agent's page there joins the Agent group. A tab on a site that isn't allowed is never attached to.
- Tabs Harbor has attached the debugger to are kept running as if they were in front: focus emulation, and a 16 pixel screencast whose frames Harbor ignores, because Chrome slows a page whose frames are never shown to one frame a second. `agent.js` changes its page a little until 30 s after the last command, so the window keeps drawing.
- What still brings a window to the front (a link that opens a new tab, a click in the front tab of a window of the user's) is undone at once: the window of this profile that had the focus gets it back. A user who switches to the agent's window on their own stays there. A pop-up window a page opens keeps the focus.

## The gate

`siteOf(url)` gives the site a decision covers: the host without `www.`, reduced to its registrable part by a small rule (two labels; three when the last label has two letters and the one before it has three or fewer, such as `go.id`, `co.id`, `co.uk`, `com.au`); a host under a shared suffix (`github.io`, `pages.dev`, `workers.dev`, `vercel.app`, `netlify.app`, `web.app`, `firebaseapp.com`, `blogspot.com`, `herokuapp.com`, `azurewebsites.net`, `cloudfront.net`, `amazonaws.com`, `googleusercontent.com`) keeps one more label; an IP address or `localhost` is itself. `about:blank` has no site and is always allowed.

`access(url, { blocked, allowed, sessionAllowed, sessionDenied })` answers `"blocked"`, `"allowed"`, `"denied"` or `"ask"`, in that order of precedence.

Stored in the extension, so each browser profile has its own answers:

- `storage.local.allowed`: sites allowed always
- `storage.session.sessionAllowed`: sites allowed until the browser closes
- `storage.session.sessionDenied`: sites rejected until the browser closes
- `storage.local.blocked`: the user's blocked list, as before
- `storage.local.allowScripts`: "Let agents run scripts", default `false` (see [Scripts](#scripts))

Where it is checked:

- **Before** `tab_open` and `navigate` to an address: the site of that address.
- **Before** every other tool that targets a tab: the site the tab is on. `tab_close`, `navigate` and `wait` are never refused for the site the tab is on, so an agent can always leave.
- **After** every tool that targeted a tab: the site the tab is on now, because a click, a submit or a redirect can land elsewhere. The result is withheld.

Answers: `blocked` → the error "The user blocked this site for agents. Don't look for another way to reach it."; `denied` → the error "The user rejected <site> for this session. Don't ask again and don't look for another way to reach it."; `ask` → `{ ok: false, needs: { site, url, done }, error }`, with `done: true` when the action already happened.

The extension remembers every site it answered `ask` for in `storage.session.pendingSites` (site → when the offer ends, 15 minutes later). `_grant` stores a decision only for a pending site, and uses the offer up. The offer lives in the extension, not in the MCP server, so the answer may come from any agent on the same browser profile: a subagent hits the site, and the agent that started it, through its own MCP server process, brings the user's answer.

The MCP server, on `needs`:

1. If the client supports elicitation, it sends `elicitation/create` with the message `Harbor: the agent wants to use <site> in the <Chrome|Firefox> profile "<name>".` and one required field `decision`, an enum of `session`, `always`, `reject` with the titles "Allow until the browser closes", "Always allow", "Reject". It waits up to 120 s. An answer goes to `_grant`; a decline or cancel after 1.5 s counts as `reject`; no answer in 120 s fails the call.
2. If the client does not support elicitation, the request fails, or it is declined or cancelled within 1.5 s (a client with no one to ask, such as a harness that runs Claude Code or Codex without showing MCP questions), the question goes to the agent at once: the tool fails with a sentence telling it to ask the user in its harness with a question card and pass their answer to `allow_site`, and, if it is a subagent that can't ask, to stop and report the site to the agent that started it.
3. After `_grant` with `session` or `always`: when `done` was false the server repeats the original call once; when `done` was true it answers "Access to <site> granted. The tab is on <url>. Read the page to go on." For `reject`: the tool fails with the `denied` sentence.

### Sites listed up front

`request_sites` takes up to 20 addresses or host names (`https://mail.google.com/`, `reddit.com`; a name without a scheme is read as `https://<name>/`). The extension (`_request`) reduces each to its site, drops repeats, and answers `{ sites: [{ site, url, state }] }` with `state` one of `allowed`, `blocked`, `denied`, `ask`; the `ask` ones become pending. Then:

- With elicitation, the server sends one form with a field per site (`site1`, `site2`… titled with the site, the same three choices; a single site uses `decision`), and stores the answers.
- Without it, the tool answers with the list and tells the agent to ask the user with one question card: a multi-select checklist of the sites, and a second question, until the browser closes or always. The agent then calls `allow_site` with the checked sites and `session` or `always`, and once more with the unchecked ones and `reject`. A subagent that can't ask reports the list to the agent that started it.

Sites already allowed, blocked or rejected are reported and never asked about. This is also how an agent that starts subagents learns which sites they will open: it asks them, or calls `request_sites` itself with the list, before they start.

Trust: `allow_site` and the hand-off rely on the agent passing the user's own answer, as in 0.8.3. A harness that asks before each MCP tool call can make `allow_site` need the user's approval too.

A tab the user hands over from the sidebar gets its site allowed for the session.

## Frames

`read_page`, `find` and `get_text` run in every frame of the tab. A frame smaller than 40 by 40 pixels, or on a blocked address, is left out. If the frames don't all answer within 4 s (an ad frame that never finishes loading, for example), the top frame is read alone. Refs in the top frame look like `r12`; in another frame `f<frameId>r12`. For a click, hover or drag on a ref in a frame, the extension adds the frame's offset, found by walking up the parents (`webNavigation.getAllFrames`) with a `postMessage` probe at each step: the parent listens for a random token and reports the rectangle of the `<iframe>` whose window sent it.

## Scripts

`evaluate` is the one command that runs code an agent wrote. The extension refuses it unless `storage.local.allowScripts` is true, which the user sets with the switch "Let agents run scripts" in the sidebar, per browser profile. The menu tells the user to keep it off while agents handle accounts, money or registrations. With the switch on, the same rules as for every other command apply: only tabs in the Agent group, only sites the user allowed (the per-site question still comes first), and the after-check on the site the tab ends up on. It can also be a step in `run`. Each call is listed in the sidebar's Recent actions with the start of its code.

- **Chrome family:** `Runtime.evaluate` through `chrome.debugger`, in the main frame, with `awaitPromise` and the value returned by value. The page's Content-Security-Policy does not apply.
- **Firefox:** `scripting.executeScript` in the page's `MAIN` world. The page's Content-Security-Policy may block it, and code that uses `await` needs an explicit `return`.

The value of the last expression is returned as JSON, cut at `maxChars` (default 20 000). It stops after `timeoutMs` (default 30 s, at most 10 minutes).

## Uploads

The native host checks every path of an `upload_file` call before the extension hears of it: absolute, readable, a file, 1 GB together at most, and not a key, a password file or part of a browser profile (after following links). The extension only gets ids, names, types and sizes, asks for the bytes piece by piece, and collects them in the frame of the target, in its isolated world, as Blobs, so they are not held in memory. Where they go:

1. A file field at `ref`, or the one inside it or behind its label: `files` is set and `input` and `change` are sent.
2. Otherwise Harbor clicks `ref` with the file picker intercepted (Chrome: `Page.setInterceptFileChooserDialog`). If the page asks for a picker, its field gets the files, also when that field isn't in the document.
3. Otherwise the files are dropped on `ref`. If the element doesn't take drops and its frame has exactly one file field, that field gets them.

`click` runs with the picker intercepted too, so no picker opens on the user's screen; its answer then tells the agent to use `upload_file`. In Firefox only 1 and 3 work.

## The sidebar's own tools

- **Open Graph** and **Tech** run one function in the tab with `activeTab`, or with site access when the user gave it. The sidebar does the rest and is gone when it closes; Tech matches in a worker that ends right after.
- **Media** needs `downloads` and `<all_urls>`, asked for on the first use. `extension/media/media.js` registers no listener or page script until the user has a tab watched or recorded, only for that tab's requests, and removes them afterwards. The hidden page that downloads and joins (`offscreen.html`) is open only while there is work.
- **Browsers** opens a native host of its own: the first message is `{ type: "browsers" }` instead of `hello`. It runs one engine through Playwright, with a profile in Harbor's data folder. For the sidebar it sends the engine's picture as JPEG frames (`frame`, answered with `ack`, two on their way at most) and gets `input` back, and ends with the sidebar. An engine in a window needs neither; its host belongs to the background script (`window.js`) and ends with the window.

## Input

Chrome-family browsers send mouse and keyboard through `chrome.debugger` (trusted events, so canvas editors such as web Word, Canva and CapCut receive them): `Input.dispatchMouseEvent` (moved, pressed, released, wheel), `Input.dispatchKeyEvent` with modifiers and editing commands for Ctrl/Cmd + A, C, X, V, Z, Y, and `Input.insertText`. `Page.javascriptDialogOpening` is recorded so `dialog` can answer, and a tool that finds a dialog open says so.

Firefox has no debugger API. The same tools send script events from inside the page (`isTrusted` is false, which some editors ignore), and `dialog` answers that it is not available.

After an action the extension waits only when a load actually starts: it watches the tab for up to 250 ms, and waits for the load to finish (up to 8 s) only if one began.

## Profiles

Each browser profile that runs Harbor starts its own native host, with its own socket and record in Harbor's data folder. A record has `{ id, name, browser: "chrome" | "firefox", dir, userData, bin, env }`.

- **Chrome family:** the browser passes `chrome-extension://<id>/` as an argument. The extension saves a random marker, and the profile folder that holds it is the one (as before).
- **Firefox:** the browser passes the path of the host manifest and the add-on id `harbor@azvya.dev`. The profile folder comes from the parent process's `-profile`/`--profile` argument, else from `profiles.ini` (the `Default=` of an `[Install…]` section, else the profile with `Default=1`). Its name is the `Name=` of that profile. A closed profile is opened with `<bin> --profile <folder>`.

`HARBOR_PROFILE` pins an agent to one profile, as before.

## One manifest for both browsers

`extension/manifest.json` is the Chrome manifest and loads unpacked in Chrome 140+: `background` has only `service_worker` (with `"type": "module"`), because Chrome flags `background.scripts` in Manifest V3. `bun run firefox` writes `dist/firefox/`, which loads as a temporary add-on in Firefox 140+: there `background` has `scripts` instead, `debugger` is dropped, and `browser_specific_settings.gecko` has the id `harbor@azvya.dev`, `strict_min_version` `140.0` and `data_collection_permissions` `{ "required": ["websiteContent", "browsingActivity"] }`. Permissions: see `store/listing.md`. The Firefox build has no Media tool and drops the permissions only that needs. `scripts/build.ts` writes one zip per browser and removes what the other browser needs.
