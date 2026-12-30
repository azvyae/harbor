# Privacy policy

_Last updated: 2026-12-29_

Harbor is an open-source browser extension for Chrome, other Chromium browsers and Firefox. It lets a coding agent that you run in your own harness (T3 Code, Claude Code, Codex, OpenCode or another MCP client) work in your browser, one site at a time, after you allow it. Its sidebar also has tools for yourself: Open Graph, Tech, Media and Browsers. This policy covers the extension and the native host in this repository.

## What it handles

- **Pages in the "Agent" tab group, on sites you allowed.** An agent can read their text and structure, take screenshots of them, and click, type and scroll there. The tabs in the group are the ones the agent opened and the ones you handed over with **Hand this tab to agents**. Harbor also reads the address and title of those tabs. Pages outside the group are not read. Blocked sites are never read.
- **Your answers about sites.** Sites you allow always are kept in the extension's local storage. Sites you allow or reject until the browser closes are kept in its session storage and are gone when the browser closes. Your blocked sites and the **Let agents run scripts** switch are kept in local storage. Each browser profile keeps its own answers.
- **The last actions.** The last 40 agent actions are kept in memory for the sidebar until the browser closes.
- **Browser profile names.** The native host looks up the name and folder of each browser profile that runs Harbor (Chrome family or Firefox), keeps them in Harbor's data folder on your computer, and tells agents the names so they can pick one. It reads nothing else from your profiles.

Results of an agent's commands go to that agent through the native host on your computer. Your harness may send them to the AI model provider you configured in it. That is governed by the harness's and the provider's own policies.

## Files an agent uploads

An agent can put files from your computer into a page on a site you allowed, with `upload_file`. The native host reads only the files the agent names, and refuses keys, password files and browser profiles. The names of the files are kept with the last actions.

## The tools in the sidebar

None of them runs until you click it, and what they read stays on your computer.

- **Open Graph** and **Tech** read the page in the current tab, and again when you open another page while the tool is open. Harbor asks the page's own server for it again, without your login, to see what apps get. The preview loads the page's share picture from its address.
- **Tech** fetches a public list of technologies from GitHub (`raw.githubusercontent.com`) on the first use and again after a month. The request says nothing about the page you look at. GitHub sees your IP address.
- **Media** looks at what the current tab played or loaded. If you choose to watch or record a tab, it follows that tab's requests until you stop, close the tab, or leave the sidebar closed for five minutes. It downloads from the page's own media servers and saves to your Downloads folder.
- **Browsers** opens the address of the current tab, or one you type, in an engine on your computer. With **Follow this tab** on it also opens what that tab opens next. Its cookies, logins and cache are separate from your browser's and stay in Harbor's folder on your computer until you choose **Clear logins and cache**. The first use downloads the engines from npm and Playwright's servers. If you have installed device-lab and pick a real Apple device, the page opens on a machine of GitHub's in your own GitHub account.

## What it does not do

- It has no servers of its own and sends nothing to the developer. Apart from the downloads described above, it contacts no third party.
- It does not use analytics, tracking or advertising, and the extension loads no code from any server. The engines of Browsers are programs you download on a click; they run outside the extension. The regular commands never run code written by an agent. The one that does, `evaluate`, runs JavaScript your own agent sends in the page; it is off until you turn on **Let agents run scripts** in the sidebar, and works only on sites you allowed.
- It does not handle messages, conversations or sign-in credentials.
- It does not sell or transfer your data, and does not use it for anything other than the features above.

## Limited Use

The use of information received from Google APIs will adhere to the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/limited-use/), including the Limited Use requirements. Harbor uses your data only to let your own agent use the tabs and sites you allowed, and to show you what the menu's tools found.

## Control

- Turn off **Let agents use this browser** in the sidebar to stop agents from reaching any page.
- Take a tab back in the sidebar to remove it from the "Agent" group.
- Remove a site from the list in the sidebar, and Harbor asks again the next time.
- Block a site to keep agents off it for good.
- Removing the extension deletes its storage. `host/install.sh --uninstall` removes the native host, the saved profile names and Playwright. The engines stay in Playwright's own cache folder (`ms-playwright`), which other programs may use.

## Contact

Open an issue at <https://github.com/azvyae/harbor/issues>.
