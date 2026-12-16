# Privacy policy

_Last updated: 2026-12-16_

Harbor is an open-source Chrome extension that connects Chrome to coding-agent harnesses you run yourself, such as T3 Code, OpenCode, herdr, Amp and Claude Code. This policy covers the extension and the native host in this repository.

## What it handles

- **Your messages and conversations.** What you type in the side panel, plus the conversations it shows, are sent to and read from the harness you chose. T3 Code and OpenCode are reached on the server URL you configured (by default your own computer, `127.0.0.1`). herdr, Amp and Claude Code are reached through the native host on your computer, which talks to herdr's local socket or runs the `amp` / `claude` command-line tools you installed. Files you attach are passed to the harness the same way.
- **The page you are on when you send a message.** While **Let agents use the browser** is on, Harbor reads that page's address, title and selected text, adds them to your message, and puts its tab in the "Agent" tab group. Sites you block in Settings are left out. Pages you only visit are not read.
- **Pages agents act on.** You agree to this on the first screen and can turn it off in Settings. Agents running in your harness can read, screenshot and interact with tabs in the "Agent" tab group: tabs they opened and tabs you sent a message from, except blocked sites. Results go to the agent through the native host on your computer. The last 40 actions are kept in memory for the Agent activity list until Chrome closes.
- **Credentials.** The T3 Code sign-in token, and the OpenCode password if you set one, are stored in Chrome's extension storage on your device. They are sent only to the server they belong to, over https unless the server is on your own computer.
- **Settings.** Your chosen harness, server URLs, project folders, blocked sites, last project and conversation, and toggles are stored locally.
- **Chrome profile name.** The native host looks up the name and folder of each Chrome profile that runs Harbor, keeps them in Harbor's data folder on your computer, and tells agents the names so they can pick one. It reads nothing else from your profiles.

## What it does not do

- It has no servers of its own and sends nothing to the developer or to any third party.
- It does not use analytics, tracking, advertising or remote code.
- It does not sell or transfer your data, and does not use it for anything other than the features above.

Your harness may send your messages and page content to the AI model provider you configured in it. That is governed by the harness's and the provider's own policies.

## Limited Use

The use of information received from Google APIs will adhere to the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/limited-use/), including the Limited Use requirements. Harbor uses your data only to let you chat with your own agent and to let that agent use the tabs you share.

## Control

- Turn off **Let agents use the browser**, or remove a tab from the "Agent" group, to stop agents from accessing pages. Block a site to keep them off it for good.
- Sign out from the side panel settings to revoke the T3 Code token.
- Removing the extension deletes its local storage. `host/install.sh --uninstall` removes the native host and the saved profile names.

## Contact

Open an issue at <https://github.com/azvyae/harbor/issues>.
