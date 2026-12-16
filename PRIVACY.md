# Privacy policy

_Last updated: 2026-12-15_

Harbor is an open-source Chrome extension that connects Chrome to coding-agent harnesses you run yourself, such as T3 Code, OpenCode, herdr, Amp and Claude Code. This policy covers the extension and the native host in this repository.

## What it handles

- **Your messages and conversations.** What you type in the side panel, plus the conversations it shows, are sent to and read from the harness you chose. T3 Code and OpenCode are reached on the server URL you configured (by default your own computer, `127.0.0.1`). herdr, Amp and Claude Code are reached through the native host on your computer, which talks to herdr's local socket or runs the `amp` / `claude` command-line tools you installed. Files you attach are passed to the harness the same way.
- **Page content you choose to share.** When you send with **Include this tab**, the extension reads that tab's URL, title and selected text (and its visible text if you tick **+ page text**). It adds them to your message.
- **Pages agents act on.** If you turn on **Let agents use the browser**, agents running in your harness can read, screenshot and interact with tabs in the "Agent" tab group: tabs they opened and tabs you shared. Results go to the agent through the native host on your computer.
- **Credentials.** The T3 Code sign-in token, and the OpenCode password if you set one, are stored in Chrome's extension storage on your device. They are sent only to the server they belong to.
- **Settings.** Your chosen harness, server URLs, project folders, last project and conversation, and toggles are stored locally.

## What it does not do

- It has no servers of its own and sends nothing to the developer or to any third party.
- It does not use analytics, tracking, advertising or remote code.
- It does not sell or transfer your data, and does not use it for anything other than the features above.

Your harness may send your messages and page content to the AI model provider you configured in it. That is governed by the harness's and the provider's own policies.

## Control

- Turn off **Let agents use the browser**, or remove a tab from the "Agent" group, to stop agents from accessing pages.
- Sign out from the side panel settings to revoke the T3 Code token.
- Removing the extension deletes its local storage. `host/install.sh --uninstall` removes the native host.

## Contact

Open an issue at <https://github.com/azvyae/harbor/issues>.
