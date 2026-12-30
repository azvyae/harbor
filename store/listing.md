# Store submission

Harbor is not on the Chrome Web Store or addons.mozilla.org yet. `bun run build` writes both packages: `dist/harbor-<version>-chrome.zip` and `dist/harbor-<version>-firefox.zip`.

## Chrome Web Store

Copy these into the Developer Dashboard. Upload `dist/harbor-<version>-chrome.zip`.

### Store listing

- **Name:** Harbor: agents and web tools for your browser
- **Summary (≤132 chars):** Lets your coding agent work in this browser, one approved site at a time. Plus Open Graph, tech, media and Safari checks.
- **Category:** Developer Tools
- **Language:** English
- **Homepage:** https://harbor.azvya.dev/en/
- **Support:** https://github.com/azvyae/harbor/issues
- **Privacy policy URL:** https://harbor.azvya.dev/en/privacy

**Description**

> Harbor lets the coding agent in your harness work in this browser, with the sites you are already signed in to. You give the order in your harness, as always. The browser only shows Harbor's sidebar, when you open it.
>
> ONE SITE AT A TIME
> • Before an agent uses a new site, Harbor asks you in your harness, never in a popup: allow until the browser closes, always allow, or reject.
> • Agents only see tabs in the "Agent" tab group: the ones they open and the ones you hand over from the sidebar.
> • Block the sites agents must stay off. They are never asked about and never reachable.
> • One switch stops everything, and the sidebar lists the last actions.
>
> WHAT AN AGENT CAN DO
> • Twenty-one fixed commands: open, close and list tabs, navigate, read the page and its frames, find elements, click, hover, drag, type, press keys and shortcuts, pick options, upload files, scroll, take screenshots, wait, answer dialogs, and run several steps at once. None of them runs code written by an agent.
> • One more, off by default: turn on "Let agents run scripts" and agents can run JavaScript in pages on sites you allowed, for games and long jobs. Keep it off while they handle accounts, money or registrations.
> • Real mouse and keyboard input, for editors that run in a web page.
> • Several browser profiles? Agents use the one you set, or pick by name.
>
> TOOLS FOR YOURSELF
> • Open Graph: how a page looks when it is shared, and which tags are missing.
> • Tech: what a page is built with.
> • Media: save the video or audio a page plays as one file.
> • Browsers: the same page in the engines of Safari, Chrome and Firefox, as a phone next to it or as a desktop in a window.
> • Nothing runs until you click, and nothing stays in memory once you close it.
>
> WORKS WITH
> • Any MCP harness: T3 Code, Claude Code, Codex, OpenCode and others.
>
> Harbor needs the free, open-source native host from GitHub (one install command, no background service).
>
> Harbor is an independent open-source project. It is not affiliated with or endorsed by T3 Tools, the OpenCode project, Anthropic or OpenAI.

**Assets to prepare:** 128×128 icon (`extension/icons/128.png`), at least one 1280×800 screenshot (the sidebar and the permission question), and an optional 440×280 small promo tile.

### Privacy practices tab

**Single purpose:** Help web developers work on web pages in their own browser: through their own coding agent on sites they allowed, and with tools that inspect the current page.

**Before submitting:** the store wants one narrow purpose per extension and doesn't allow saving video from some sites, YouTube among them. Media may have to be left out of the store's package.

**Permission justifications**

| Permission | Why |
| --- | --- |
| `storage` | Saves the sites the user allowed always and the blocked sites (local storage), and the answers that last until the browser closes (session storage), on the device. |
| `activeTab` | Lets Open Graph and Tech read the tab on which the user pressed Harbor's button. |
| `sidePanel` | Harbor's sidebar: its tools, and what agents may do. |
| `alarms` | Reconnects to the native host if it stopped while agents may use the browser. |
| `offscreen`, `unlimitedStorage` | Media joins the parts of a stream into one file in a hidden page, on the disk, only while something is being saved. |
| `webRequest`, `declarativeNetRequestWithHostAccess` | Media sees which streams a tab loads when the user has it watched, and repeats the page's own `Referer` when it downloads them. |
| Optional `downloads` | Asked for on the first use of Media: saves the finished file. |
| `tabs` | Lists, opens, navigates and closes tabs for agents, and reads the address and title of tabs in the "Agent" group. |
| `tabGroups` | Agents may only use tabs in the "Agent" tab group, which also shows the user which tabs agents can use. |
| `scripting` | Runs the page scripts that ship in the extension, in its isolated world, to read a page's text and interactive elements in tabs of the "Agent" group, on sites the user allowed. |
| `webNavigation` | Finds the frames of a page, so elements inside iframes can be read and clicked. |
| `debugger` | Sends real mouse and keyboard input for agent clicks, drags and typing, which many sites and web editors require, and answers JavaScript dialogs. When the user has turned on "Let agents run scripts" (off by default), it also runs the agent's `evaluate` scripts through `Runtime.evaluate`. It is only attached to tabs in the "Agent" group. It also keeps the file picker from opening when an agent uploads a file. |
| `nativeMessaging` | Talks to the open-source native host on the user's computer, which relays commands from the user's local agents, reads the files an agent uploads, and runs the engines of Browsers. |
| Optional host `<all_urls>` | Requested when the user turns on "Let agents use this browser", because the user's agent may need any site. Harbor still asks the user about each site before an agent uses it, and never reaches blocked sites. Media asks for it too, because video often comes from another site than the page. |

**Remote code:** Yes, in one opt-in case. All of the extension's own code is in the package, and its page scripts ship inside it. The `evaluate` command runs JavaScript sent by the user's own local agent, through `chrome.debugger` (`Runtime.evaluate`) in Chrome and in the page's main world in Firefox. It is off by default and runs only after the user turns on "Let agents run scripts" in the sidebar, only in tabs in the "Agent" group, and only on sites the user allowed. Each script is listed in the sidebar's recent actions. No code is fetched from a server.

**Consent:** nothing happens until the user turns on "Let agents use this browser", and each new site needs the user's answer.

**Data usage disclosures:** Tick _Website content_ (text, structure and screenshots of pages in the "Agent" group on allowed sites) and _Web history_ (address and title of those pages). Certify that data is not sold, not used for unrelated purposes, and not used for creditworthiness. All data goes only to the user's own agent, through the native host on the user's computer.

## addons.mozilla.org

Upload `dist/harbor-<version>-firefox.zip` from `bun run build`. Submitting and signing need the owner's Mozilla account.

- **Add-on id:** `harbor@azvya.dev` (set in `browser_specific_settings.gecko`, with `strict_min_version` `140.0`)
- **Name, summary, description, homepage, support and privacy policy:** as for the Chrome Web Store above.
- **Category:** Developer Tools (or the closest one AMO offers)
- **Data collection:** declared in the manifest as `data_collection_permissions` `{ "required": ["websiteContent", "browsingActivity"] }`. Website content is the text, structure and screenshots of pages in the "Agent" group on allowed sites; browsing activity is their address and title. Both go only to the user's own agent through the native host.
- **Firefox differences to note for reviewers:** Firefox has no debugger API, so input is sent as script events from inside the page, and the `dialog` command is not available.
- **Source code:** the package is the plain source of `extension/`, without a bundler or minifier.
- Until it is signed, Firefox users load it as a temporary add-on from `about:debugging` → This Firefox → Load Temporary Add-on → `dist/firefox/manifest.json`, after `bun run firefox`.
