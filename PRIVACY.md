# Privacy policy

_Last updated: 2026-12-19_

Harbor is an open-source browser extension for Chrome, other Chromium browsers and Firefox. It lets a coding agent that you run in your own harness (T3 Code, Claude Code, Codex, OpenCode or another MCP client) work in your browser, one site at a time, after you allow it. This policy covers the extension and the native host in this repository.

## What it handles

- **Pages in the "Agent" tab group, on sites you allowed.** An agent can read their text and structure, take screenshots of them, and click, type and scroll there. The tabs in the group are the ones the agent opened and the ones you handed over with **Hand this tab to agents**. Harbor also reads the address and title of those tabs. Pages outside the group are not read. Blocked sites are never read.
- **Your answers about sites.** Sites you allow always are kept in the extension's local storage. Sites you allow or reject until the browser closes are kept in its session storage and are gone when the browser closes. Your blocked sites and the **Let agents run scripts** switch are kept in local storage. Each browser profile keeps its own answers.
- **The last actions.** The last 40 agent actions are kept in memory for the toolbar menu until the browser closes.
- **Browser profile names.** The native host looks up the name and folder of each browser profile that runs Harbor (Chrome family or Firefox), keeps them in Harbor's data folder on your computer, and tells agents the names so they can pick one. It reads nothing else from your profiles.

Results of an agent's commands go to that agent through the native host on your computer. Your harness may send them to the AI model provider you configured in it. That is governed by the harness's and the provider's own policies.

## What it does not do

- It has no servers of its own and sends nothing to the developer or to any third party.
- It does not use analytics, tracking or advertising, and loads no code from any server. The regular commands never run code written by an agent. The one that does, `evaluate`, runs JavaScript your own agent sends in the page; it is off until you turn on **Let agents run scripts** in the toolbar menu, and works only on sites you allowed.
- It does not handle messages, conversations, attachments or sign-in credentials.
- It does not sell or transfer your data, and does not use it for anything other than the features above.

## Limited Use

The use of information received from Google APIs will adhere to the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/limited-use/), including the Limited Use requirements. Harbor uses your data only to let your own agent use the tabs and sites you allowed.

## Control

- Turn off **Let agents use this browser** in the toolbar menu to stop agents from reaching any page.
- Take a tab back in the toolbar menu to remove it from the "Agent" group.
- Remove a site from the list in the toolbar menu, and Harbor asks again the next time.
- Block a site to keep agents off it for good.
- Removing the extension deletes its storage. `host/install.sh --uninstall` removes the native host and the saved profile names.

## Contact

Open an issue at <https://github.com/azvyae/harbor/issues>.
