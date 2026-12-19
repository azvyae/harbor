import { type Guide, SERVER, SOURCES } from "./types";

export const EN_MORE: readonly Guide[] = [
    {
        slug: "codex-in-chrome",
        label: "Codex in Chrome",
        title: "Codex in Chrome, the official extension and the MCP way",
        description:
            "Two ways to give Codex your Chrome. The ChatGPT browser extension works through the desktop app, and an MCP server works from the Codex CLI. What each needs.",
        h1: "Use Codex in Chrome",
        lead: "If you work in the ChatGPT desktop app, install OpenAI's browser extension. If you work in the Codex CLI, add a browser MCP server to `config.toml` and Codex gets the tools in your terminal.",
        scene: "open",
        sections: [
            {
                h2: "Which is better for Codex, the extension or an MCP server?",
                p: [
                    "The extension suits people who start tasks in the desktop app. OpenAI maintains it, it asks before each new website, and it also runs in Edge, Brave, Opera and Vivaldi. An MCP server suits people who live in the terminal, want to choose which tabs an agent may see, or use the same browser tools with more than one agent.",
                ],
                table: {
                    head: ["", "ChatGPT extension", "Harbor's MCP server"],
                    rows: [
                        ["You work in", "The ChatGPT desktop app or side chat", "The Codex CLI"],
                        [
                            "Limits",
                            "Asks per website, with an allowlist and a blocklist",
                            'Asks per site, inside the "Agent" tab group, with a blocklist',
                        ],
                        [
                            "Browsers",
                            "Chrome, Edge, Brave, Opera and Vivaldi",
                            "Chrome, other Chromium browsers and Firefox 140 or newer",
                        ],
                        ["Windows", "Yes", "No"],
                        ["Other agents", "No", "Any MCP client"],
                        ["Chat beside the page", "Yes, except in Opera", "No, you talk in the Codex CLI"],
                    ],
                },
            },
            {
                h2: "Set up the official extension",
                p: ["These are the steps in OpenAI's documentation as of December 2026."],
                steps: [
                    "Update the ChatGPT desktop app and open Settings, then Computer Use.",
                    "Pick your browser and follow the prompt to install the plugin it asks for.",
                    "Press Install beside the browser and add the extension from its store page.",
                    "Go back to Computer Use and check that the browser shows Manage.",
                    "Start a chat and name the browser with an `@` mention.",
                ],
            },
            {
                h2: "Give the Codex CLI a browser",
                p: [
                    "Install Harbor, then add its server to `~/.codex/config.toml`. A `.codex/config.toml` inside a trusted project works too and keeps the browser to that project. Run `codex mcp list` to see whether Codex has read it.",
                ],
                code: `[mcp_servers.browser]
command = "bun"
args = ["${SERVER}"]`,
            },
            {
                h2: "A first task to try",
                p: [
                    'Ask Codex to open your local site and read one page back to you. The tab appears in a group named "Agent", and every step is listed under recent actions in Harbor\'s toolbar menu.',
                    "The first time Codex wants a site, Harbor asks whether to allow it, until the browser closes or for good. It asks in the Codex CLI when the CLI can show the question, and otherwise in a small Harbor window in the browser.",
                ],
            },
        ],
        faq: [
            {
                q: "Why does the extension say it isn't connected?",
                a: "OpenAI's checklist starts with updating the desktop app, restarting the browser and making sure you are in the profile where the extension is installed. If it still shows Install under Computer Use, go through the setup again.",
            },
            {
                q: "Can I use Playwright MCP with Codex instead?",
                a: "Yes. It is the better pick for tests in a clean browser. Harbor is for pages you are already signed in to.",
            },
            {
                q: "Does Harbor see my OpenAI account?",
                a: "No. Codex starts Harbor's server as a local program and keeps its own sign-in.",
            },
        ],
        sources: [SOURCES.chatgptExtension, SOURCES.codexMcp, SOURCES.codexCli, SOURCES.readme],
        next: [
            "browser-mcp-with-your-real-chrome",
            "started-debugging-this-browser",
            "test-localhost-with-claude-code",
        ],
    },
    {
        slug: "opencode-browser-mcp",
        label: "OpenCode with a browser",
        title: "Give OpenCode a browser with an MCP server",
        description:
            "How to add browser tools to OpenCode 2 with one command, what changed in the MCP config since version 1, and which browser server fits which job.",
        h1: "Give OpenCode a browser",
        lead: "OpenCode gets a browser through an MCP server. Run `opencode mcp add`, name the server and give the command that starts it. In version 2 the entry lands under `mcp.servers` in your config.",
        scene: "open",
        sections: [
            {
                h2: "Add the browser tools",
                p: [
                    "Run this in the project that should use the browser. Add `--global` to have it in every project. `opencode mcp list` shows whether it is connected.",
                ],
                code: `opencode mcp add browser -- bun ${SERVER}`,
            },
            {
                h2: "The config changed in version 2",
                p: [
                    "Many guides still show server names directly under `mcp`. OpenCode 2 expects them one level deeper, under `mcp.servers`, and uses `disabled` where version 1 had `enabled`. If your server is missing from the list, check this first.",
                ],
                code: `{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "servers": {
      "browser": {
        "type": "local",
        "command": ["bun", "${SERVER}"]
      }
    }
  }
}`,
            },
            {
                h2: "Which browser server should you add?",
                p: [
                    "MCP tools take up room in the model's context, so OpenCode's documentation advises adding only the servers you need.",
                ],
                table: {
                    head: ["", "Best for", "Browser it uses"],
                    rows: [
                        ["Playwright MCP", "Tests and work without a sign-in", "One it starts itself"],
                        ["Chrome DevTools MCP", "Slow or broken pages", "Chrome with remote debugging"],
                        [
                            "Harbor",
                            "Pages you are signed in to",
                            'Your Chrome or Firefox, in the "Agent" tab group',
                        ],
                    ],
                },
            },
            {
                h2: "Where do you talk to it?",
                p: [
                    "In OpenCode itself. Harbor had a side panel that could chat with OpenCode 1's server until version 0.8, which removed it on 18 December 2026. The browser tools never depended on that server, so they work from OpenCode 1 and 2 alike.",
                    "OpenCode 2 has a web interface of its own if you'd rather not use the terminal. Run `opencode pair` and open the link it prints.",
                ],
            },
        ],
        faq: [
            {
                q: "Can I limit OpenCode to one Chrome profile?",
                a: "Yes. Pass `--env HARBOR_PROFILE=Work` to `opencode mcp add`, with the name your browser shows for that profile.",
            },
            {
                q: "Does this work with local models?",
                a: "Yes, if the model can call tools. OpenCode finds models from a running Ollama by itself.",
            },
            {
                q: "Does it work on Windows?",
                a: "OpenCode does. Harbor doesn't yet, so use Playwright MCP there.",
            },
            {
                q: "Will I be asked before it uses a site?",
                a: "Yes. The first time the agent wants a site in this browser profile, Harbor asks whether to allow it. If OpenCode can't show the question, a small Harbor window in the browser asks instead.",
            },
        ],
        sources: [SOURCES.opencodeMcp, SOURCES.opencodeWeb, SOURCES.playwrightIntro, SOURCES.readme],
        next: ["local-llm-browser-agent", "browser-mcp-with-your-real-chrome", "ai-agent-chrome-profiles"],
    },
    {
        slug: "started-debugging-this-browser",
        label: '"Started debugging this browser"',
        title: '"Started debugging this browser", and how to hide it',
        description:
            "Chrome shows this bar when an extension uses its debugger, as AI agents do to click and type. When it is normal, when to worry, and the switch that hides it.",
        h1: 'What "started debugging this browser" means',
        lead: "An extension has attached Chrome's debugger to one of your tabs. AI agents do this to click and type like a person would. If you started such a task, the bar is normal. If you didn't, find the extension it names.",
        scene: "take",
        sections: [
            {
                h2: "Why Chrome shows the bar",
                p: [
                    "The debugger lets an extension read a page, press keys and run code in it. That is a lot of power, so Chrome shows a warning in every window of the profile for as long as an extension is attached. Claude, ChatGPT, Harbor and several test recorders all ask for this permission.",
                    "Harbor uses it for real mouse and keyboard input, which canvas editors such as Word on the web, Canva and CapCut's web editor need. It also uses it for `evaluate`, the one command that runs JavaScript an agent sent, but only after you turn on \"Let agents run scripts\" in Harbor's toolbar menu. With that switch off, the debugger only clicks, types and answers dialogs.",
                ],
            },
            {
                h2: "When should you worry?",
                p: ["Look at the name in the bar, then go through these."],
                steps: [
                    "If it names an agent you are using right now, carry on.",
                    "If it names an extension you know but nothing should be running, press Cancel.",
                    "If you don't know the name, open `chrome://extensions`, read its details and remove it.",
                    "Change the passwords you used while an unknown extension was attached.",
                ],
            },
            {
                h2: "What Cancel does",
                p: [
                    'Cancel ends the debugging session at once, so the agent loses its grip on the tab in the middle of a step. The bar comes back when the extension attaches again. To stop Harbor for good, drag the tab out of the "Agent" group or turn off "Let agents use this browser" in Harbor\'s toolbar menu.',
                ],
            },
            {
                h2: "How to hide it",
                p: [
                    "Chrome has no setting for this. Starting it with `--silent-debugger-extension-api` hides the bar for every extension. Close all Chrome windows first, because the switch counts only when Chrome starts.",
                    "Think twice before you keep it on. With the bar hidden, an extension you forgot about can attach without you noticing. A separate profile for agent work is the calmer answer.",
                ],
                code: `# Linux
google-chrome --silent-debugger-extension-api

# macOS
open -b com.google.Chrome --args --silent-debugger-extension-api`,
            },
        ],
        faq: [
            {
                q: "Can a website see that the debugger is attached?",
                a: "Chrome doesn't tell the page. A site can still notice unusual behaviour, such as very fast clicks.",
            },
            {
                q: "Why does it push the page down?",
                a: "The bar takes a strip at the top of the window, so the page gets a little shorter. It goes back when the extension lets go.",
            },
            {
                q: "Does Harbor keep the debugger attached all the time?",
                a: "No. It attaches when an agent clicks, types or presses keys in a tab. Listing tabs and reading text work without it.",
            },
            {
                q: "Does Firefox show this bar with Harbor?",
                a: "No. Firefox has no debugger for extensions, so Harbor sends script events from inside the page there. Some editors ignore those events.",
            },
        ],
        sources: [SOURCES.debuggerApi, SOURCES.debuggerSwitch, SOURCES.chatgptExtension, SOURCES.readme],
        next: ["is-it-safe-to-let-ai-control-your-browser", "ai-agent-chrome-profiles", "codex-in-chrome"],
    },
    {
        slug: "chrome-native-messaging-host",
        label: "Chrome native messaging host",
        title: "Chrome native messaging host, how it works and how to fix it",
        description:
            "A native messaging host lets a Chrome extension talk to a program on your computer. Where its manifest goes, what each error means and how to read the log.",
        h1: "How a Chrome native messaging host works",
        lead: "A native messaging host is a program on your computer that Chrome starts when an extension asks for it. The two exchange JSON over standard input and output. When it fails, the manifest file is the first place to look.",
        scene: "open",
        sections: [
            {
                h2: "The parts",
                p: [
                    "The extension needs the `nativeMessaging` permission. The program needs a small JSON file, the host manifest, which tells Chrome where the program is and which extensions may start it. Harbor's looks like this on Linux.",
                ],
                code: `{
  "name": "io.github.azvyae.harbor",
  "description": "Harbor native host",
  "path": "/home/you/.local/share/harbor/native-host",
  "type": "stdio",
  "allowed_origins": ["chrome-extension://jakhaiahmgnoakgcloldbnheighfnkga/"]
}`,
            },
            {
                h2: "Where the manifest goes",
                p: ["The file is named after the host, for example `io.github.azvyae.harbor.json`."],
                table: {
                    head: ["", "For one user, Google Chrome"],
                    rows: [
                        ["Linux", "`~/.config/google-chrome/NativeMessagingHosts/`"],
                        ["macOS", "`~/Library/Application Support/Google/Chrome/NativeMessagingHosts/`"],
                        [
                            "Windows",
                            "Anywhere, with its path in the registry under `HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts`",
                        ],
                    ],
                },
            },
            {
                h2: "What the errors mean",
                p: ["Chrome reports these through `chrome.runtime.lastError`."],
                table: {
                    head: ["", "Likely cause"],
                    rows: [
                        [
                            "Specified native messaging host not found",
                            "Manifest missing, misnamed, invalid JSON, or a `path` that doesn't exist",
                        ],
                        [
                            "Access to the specified native messaging host is forbidden",
                            "The extension's ID isn't in `allowed_origins`",
                        ],
                        ["Failed to start native messaging host", "The program isn't executable"],
                        ["Native host has exited", "The program crashed or quit before it answered"],
                        [
                            "Error when communicating with the native messaging host",
                            "Something other than framed JSON was written to standard output",
                        ],
                    ],
                },
            },
            {
                h2: "Read Chrome's own log",
                p: [
                    "Close Chrome, start it from a terminal with logging on and repeat what failed. Keep the level at 1, because manifest problems are logged as warnings.",
                ],
                code: `google-chrome --enable-logging=stderr --log-level=1 2>&1 | \\
  grep -E "native_messag|launch_context"`,
            },
            {
                h2: "Two traps from building one",
                p: [
                    "Chrome starts the host with a short `PATH`, so a program that runs in your terminal may not be found. Harbor's installer saves your `PATH` in a small launcher script for that reason.",
                    "A stray `console.log` in the host breaks the protocol. Send every debug line to standard error.",
                ],
            },
        ],
        faq: [
            {
                q: "Does the host run all the time?",
                a: "Only while the extension keeps the connection open. With `sendNativeMessage`, Chrome starts a new process for each message. Harbor keeps one connection per browser profile, so the browser starts its host and stops it.",
            },
            {
                q: "How large can a message be?",
                a: "1 MB from the host to Chrome and 64 MiB from Chrome to the host.",
            },
            {
                q: "Can a content script call the host?",
                a: "No. It has to pass the message to the service worker, which should check the sender before it forwards anything.",
            },
        ],
        sources: [SOURCES.nativeMessaging, SOURCES.readme],
        next: ["chrome-side-panel", "open-source-ai-side-panel", "started-debugging-this-browser"],
    },
    {
        slug: "claude-code-screenshots",
        label: "Screenshots in Claude Code",
        title: "Claude Code screenshots, paste them or let it take its own",
        description:
            "Paste a screenshot into Claude Code with Ctrl+V, drop in a file or give a path. Then let Claude take screenshots of the page itself and check its own work.",
        h1: "Give Claude Code a screenshot",
        lead: "Press Ctrl+V in the terminal to paste a copied image, or Alt+V on Windows and WSL. You can also drop a file into the window or write its path. For web pages, a browser tool lets Claude take the screenshot itself.",
        scene: "order",
        sections: [
            {
                h2: "Three ways to add one by hand",
                p: ["All three are in Claude Code's documentation."],
                list: [
                    "Copy the image and press Ctrl+V. Cmd+V works in iTerm2, and Windows and WSL use Alt+V.",
                    "Drag the file into the Claude Code window.",
                    "Name the file in your message, such as `Look at /home/you/error.png`.",
                ],
            },
            {
                h2: "Why pasting sometimes does nothing",
                p: [
                    "The usual mistake on a Mac is Cmd+V in a terminal other than iTerm2, which pastes text only. Use Ctrl+V there. On WSL your terminal may keep Ctrl+V for itself, and Alt+V gets through. If neither works, save the image and give Claude the path.",
                ],
            },
            {
                h2: "Let Claude take the screenshot",
                p: [
                    "Pasting gets old when you are changing a page ten times an hour. With browser tools connected, ask Claude to open the page, look at it and fix what is off.",
                ],
                table: {
                    head: ["", "What you get"],
                    rows: [
                        [
                            "`claude --chrome`",
                            "Screenshots from the official extension, which can also be saved to disk",
                        ],
                        [
                            "Playwright MCP",
                            "Screenshots from a browser it starts, good for pages without a sign-in",
                        ],
                        ["Harbor", "The visible part of a tab in your own browser, signed in as you"],
                    ],
                },
            },
            {
                h2: "Set it up with Harbor",
                p: [
                    "Install Harbor, add its server once and ask Claude for a screenshot of the page you have open. Harbor brings that tab to the front, because Chrome can only capture what it is showing.",
                ],
                code: `claude mcp add browser -- bun ${SERVER}`,
            },
            {
                h2: "When text is better than a picture",
                p: [
                    "For wording, links and form fields, ask Claude to read the page. Text is exact and takes less of the context window. Keep screenshots for layout, colour and spacing. A screenshot also shows everything on the screen, private data included, while reading a page through Harbor hides passwords and card numbers.",
                ],
            },
        ],
        faq: [
            {
                q: "Can I paste more than one image?",
                a: "Yes. Each one gets a label such as [Image #1], which you can use in your message.",
            },
            {
                q: "Can Harbor capture a whole long page?",
                a: "Not in one picture. It captures the visible part, and the agent can scroll and take the next one.",
            },
            {
                q: "Will Harbor ask before the first screenshot?",
                a: "The first time Claude wants a site in this browser profile, Harbor asks you in the terminal whether to allow it. After that it only asks for new sites.",
            },
        ],
        sources: [SOURCES.claudeImages, SOURCES.claude, SOURCES.playwrightIntro, SOURCES.readme],
        next: ["test-localhost-with-claude-code", "claude-code-side-panel", "claude-code-gui"],
    },
    {
        slug: "test-localhost-with-claude-code",
        label: "Test a local site with Claude Code",
        title: "Test a website on localhost with Claude Code",
        description:
            "Let Claude Code open your local site, click through it and fix what breaks. Three setups compared, a prompt that works, and what to check yourself.",
        h1: "Test your local website with Claude Code",
        lead: "Start your dev server, give Claude Code a browser and tell it which path to walk and what should happen. It can open `localhost` like any other address, because the browser runs on your own computer.",
        scene: "open",
        sections: [
            {
                h2: "Which setup should you use?",
                p: [
                    "Use the official Chrome integration if you have a Claude plan and want console errors. Use Playwright MCP if you want test files you can keep. Use Harbor if the page needs your existing sign-in and you want to keep browsing in other tabs.",
                ],
                table: {
                    head: ["", "`claude --chrome`", "Playwright MCP", "Harbor"],
                    rows: [
                        ["Reads the console", "Yes", "Yes", "No"],
                        ["Uses your sign-in", "Yes", "With its extension", "Yes"],
                        ["Runs on Windows", "Yes, except in WSL", "Yes", "No"],
                        ["Works with an API key", "No", "Yes", "Yes"],
                    ],
                },
            },
            {
                h2: "The steps with Harbor",
                p: ["You do the first three once."],
                steps: [
                    "Install Harbor and load the extension.",
                    "Run `claude mcp add browser -- bun /path/to/harbor/host/src/mcp-server.ts`.",
                    'Turn on "Let agents use this browser" in Harbor\'s toolbar menu and allow site access when Chrome asks.',
                    "Start your dev server and note its address.",
                    "Start `claude` in the project and send the prompt below. The first time it opens `localhost`, Harbor asks you in the terminal whether to allow it.",
                ],
            },
            {
                h2: "A prompt that gets a useful answer",
                p: [
                    "Say where to go, what to do and what counts as right. Ask for the list of problems before any fix, so you can see whether it looked properly. With Harbor, steps Claude is sure of, such as filling in a form and submitting it, can go in one `run` call of up to 100 steps.",
                ],
                code: `Open http://localhost:3000/signup in the browser.
1. Submit the form empty. Every field should show an error.
2. Fill it in with a test address and submit.
   I expect to land on /welcome.
Tell me what you saw at each step before you change any code.`,
            },
            {
                h2: "What to check yourself",
                p: [
                    "An agent can report success because a page looked right. Look at the tab while it works, and read the diff. Use test accounts and a test database, since a click on a real Delete button is real.",
                    "When a flow works and matters, ask Claude to write it down as a Playwright test. That runs on every change without an agent.",
                ],
            },
        ],
        faq: [
            {
                q: "Can it open an HTML file from my disk?",
                a: "Not through Harbor, which opens web pages only. Serve the folder with `bunx serve` or `python3 -m http.server` and use that address.",
            },
            {
                q: "Can it test a phone layout?",
                a: "Make the window narrow yourself, or use Playwright MCP, which has a tool to resize the browser.",
            },
            {
                q: "Why does Claude say it can't see the tab?",
                a: 'The tab isn\'t in the "Agent" group. Ask Claude to open the address itself, or choose "Hand this tab to agents" in Harbor\'s toolbar menu while you are on that page.',
            },
        ],
        sources: [SOURCES.claude, SOURCES.playwrightIntro, SOURCES.readme],
        next: ["claude-code-screenshots", "browser-mcp-with-your-real-chrome", "codex-in-chrome"],
    },
    {
        slug: "chatgpt-atlas-alternatives",
        label: "ChatGPT Atlas alternatives",
        title: "ChatGPT Atlas alternatives for Mac, Windows and Linux",
        description:
            "ChatGPT Atlas was shut down in August 2026. What OpenAI offers now, and how Comet, BrowserOS neo, Claude in Chrome and Harbor compare, Linux included.",
        h1: "What to use now that ChatGPT Atlas is gone",
        lead: "OpenAI retired ChatGPT Atlas in August 2026. The closest replacement is the ChatGPT extension in the browser you already have. On Linux, look at BrowserOS neo if you want a new browser, or at Harbor if you want to stay in Chrome or Firefox.",
        scene: "order",
        sections: [
            {
                h2: "Which Atlas alternative fits you?",
                p: [
                    "Choose by what you pay for already. With a ChatGPT plan, stay with ChatGPT. If you use a coding agent such as Claude Code or OpenCode, pick a tool that connects to it, so you don't pay for a second assistant. Checked in December 2026.",
                ],
                table: {
                    head: ["", "What it is", "Whose AI", "Linux"],
                    rows: [
                        [
                            "ChatGPT extension",
                            "Side chat and control in Chrome, Edge, Brave and Vivaldi, with the desktop app",
                            "ChatGPT",
                            "The desktop app is in preview",
                        ],
                        ["Comet", "A browser by Perplexity", "Perplexity", "Not listed"],
                        [
                            "BrowserOS neo",
                            "An open source browser, AGPL-3.0",
                            "Your own agent, over MCP",
                            "Yes, AppImage and .deb",
                        ],
                        ["Claude in Chrome", "An extension", "Claude", "Yes"],
                        [
                            "Harbor",
                            "An open source extension for Chrome and Firefox, MIT",
                            "Your own coding agent",
                            "Yes",
                        ],
                    ],
                },
            },
            {
                h2: "If you want the same thing back",
                p: [
                    "Take the ChatGPT extension. It opens ChatGPT beside the page, works with your open tabs and can act on sites you are signed in to. It asks before it uses a new website. Your old chats are still in your ChatGPT account.",
                ],
            },
            {
                h2: "If you don't want another browser",
                p: [
                    "An extension leaves your bookmarks, passwords and other extensions where they are. Harbor lets the coding agent you already use, such as Claude Code, Codex, OpenCode or T3 Code, work in your real Chrome or Firefox, only in a tab group you can see. It has no chat of its own, so you give orders in that agent's app or terminal. It is made for people who already use a coding agent, and it installs from source.",
                ],
            },
            {
                h2: "Bring your Atlas data along",
                p: [
                    "Bookmarks don't move by themselves. If you exported them as an HTML file before the shutdown, open Chrome's menu, choose Bookmarks and lists, then Import bookmarks and settings. OpenAI says data that wasn't exported may be lost. Delete an exported password file once you have imported it, because anyone can read it.",
                ],
            },
        ],
        faq: [
            {
                q: "Is there an Atlas for Linux or Windows?",
                a: "No. Atlas ran on macOS and is no longer offered or updated.",
            },
            {
                q: "Is there a free and open source option?",
                a: "BrowserOS neo and Harbor are both open source and free. The model behind your agent may still cost money, unless you run one on your own computer.",
            },
            {
                q: "Are AI browsers safe?",
                a: "They share one weakness. A web page can contain text meant to steer the AI. Keep your bank and mail away from any agent, whichever tool you choose.",
            },
        ],
        sources: [
            SOURCES.atlas,
            SOURCES.atlasDate,
            SOURCES.chatgptExtension,
            SOURCES.chatgptLinux,
            SOURCES.comet,
            SOURCES.browseros,
            SOURCES.claude,
            SOURCES.readme,
        ],
        next: ["open-source-ai-side-panel", "codex-in-chrome", "is-it-safe-to-let-ai-control-your-browser"],
    },
    {
        slug: "chrome-side-panel",
        label: "Chrome's side panel",
        title: "Chrome's side panel, how to open, move, pin and fix it",
        description:
            "Open Chrome's side panel, move it to the left or right, pin it, set a shortcut for an extension's panel, and what to do when the panel doesn't show.",
        h1: "Open, move and fix Chrome's side panel",
        lead: "Open a panel from its toolbar icon or from Chrome's menu. To move it, go to Settings, then Appearance, and choose left or right under Side panel. A panel that belongs to an extension opens from that extension's icon.",
        scene: "open",
        sections: [
            {
                h2: "Open it",
                p: [
                    "Chrome's own panels are in the three-dot menu. Bookmarks, Reading list and History each have a Show entry there, and Reading mode sits under More tools. Pin one and it stays in the toolbar.",
                    "Extensions bring their own panels. Click the puzzle icon, pin the extension, then click its icon. Not every extension has one.",
                ],
            },
            {
                h2: "Move it to the other side",
                p: ["The choice counts for every panel."],
                steps: [
                    "Open Chrome's menu and choose Settings.",
                    "Choose Appearance.",
                    "Under Side panel, pick the side you want.",
                    "Drag the panel's edge to make it wider or narrower.",
                ],
            },
            {
                h2: "Set a keyboard shortcut",
                p: [
                    "Open `chrome://extensions/shortcuts`, find the extension and click the pencil beside its action. If another extension took the combination it suggests, the field is empty and you can choose your own.",
                ],
            },
            {
                h2: "When the panel doesn't show",
                p: ["Go from the simple causes to the less likely ones."],
                table: {
                    head: ["", "What to do"],
                    rows: [
                        ["The icon is missing", "Pin the extension through the puzzle icon"],
                        ["Nothing happens on a click", "Reload the extension in `chrome://extensions`"],
                        [
                            "It closes when you change tabs",
                            "The extension ties its panel to one tab, so open it again there",
                        ],
                        ["An old Chrome", "Extension panels need Chrome 114"],
                        ["A work computer", "Ask your administrator, who can block extensions"],
                    ],
                },
            },
            {
                h2: "What about a coding agent in the panel?",
                p: [
                    "Harbor had a side panel for chatting with the coding agent on your computer until version 0.8, which removed it on 18 December 2026. It now works without a panel. You give orders in your harness, such as Claude Code in a terminal or T3 Code, the agent works in your real browser, and Harbor's toolbar menu shows its status, the sites you allowed and the recent actions.",
                    "For a chat beside the page, the ChatGPT browser extension opens one, according to OpenAI's documentation.",
                ],
            },
        ],
        faq: [
            {
                q: "What can an extension's panel see?",
                a: "Only what you allowed that extension to see. Open its Details page in `chrome://extensions` and look at Site access.",
            },
            {
                q: "Does Chrome on a phone have a side panel?",
                a: "No, it is part of Chrome on computers.",
            },
            {
                q: "How do I close it?",
                a: "Use the cross at the top of the panel, or click the same toolbar icon again in extensions that allow it.",
            },
        ],
        sources: [SOURCES.sidePanelHelp, SOURCES.sidePanelApi, SOURCES.chatgptExtension, SOURCES.readme],
        next: ["open-source-ai-side-panel", "claude-code-side-panel", "chrome-native-messaging-host"],
    },
    {
        slug: "local-llm-browser-agent",
        label: "A browser agent on a local model",
        title: "Run a browser agent on a local LLM with Ollama",
        description:
            "Connect Ollama, OpenCode and your own Chrome, so a model on your computer reads and clicks pages. The setup, the hardware question and what to expect.",
        h1: "Run a browser agent on a local model",
        lead: "Ollama runs the model, OpenCode is the agent and an MCP server gives it the browser. What the agent reads then stays on your computer. Expect it to be slower and to need smaller tasks than a large cloud model.",
        scene: "open",
        sections: [
            {
                h2: "What each part does",
                p: ["All three are free and run on your machine."],
                table: {
                    head: ["", "Job"],
                    rows: [
                        ["Ollama", "Downloads models and runs them"],
                        ["OpenCode", "Plans the steps and calls tools"],
                        ["Harbor", "Opens, reads and clicks tabs in your browser"],
                    ],
                },
            },
            {
                h2: "Set it up",
                p: ["This is for Linux. On a Mac, install Ollama from its app."],
                steps: [
                    "Install Ollama and OpenCode with the commands below.",
                    "Pick a model that supports tools from Ollama's library and pull it.",
                    "Set a context length of at least 64k, which Ollama's documentation asks for with OpenCode.",
                    "Install Harbor and add it with `opencode mcp add`.",
                    "Start `opencode`, choose the model with `/models` and ask it to open a page.",
                ],
                code: `curl -fsSL https://ollama.com/install.sh | sh
curl -fsSL https://opencode.ai/v2/install | bash
ollama pull qwen3:8b
opencode mcp add browser -- bun ${SERVER}`,
            },
            {
                h2: "Will your computer manage?",
                p: [
                    "Model files take from a few to hundreds of gigabytes. A model that fits in the memory of your graphics card answers at a usable pace, and one that doesn't falls back to the processor and gets slow. A long context needs extra memory on top, and web pages are long. Start with a small model and see how it feels.",
                ],
            },
            {
                h2: "Make it easier for a small model",
                p: ["These habits matter more than the prompt's wording."],
                list: [
                    "Give one page and one question at a time.",
                    "Ask it to find a heading or button before it reads the whole page.",
                    "Turn off MCP servers you don't need, since each adds text to the context.",
                    "Watch the tab. Small models misread pages more often.",
                ],
            },
        ],
        faq: [
            {
                q: "Does anything leave my computer?",
                a: "Not the page text, as long as the model is local. Ollama also offers cloud models, so check which one you picked. The websites themselves are visited over the internet as usual.",
            },
            {
                q: "Can I use LM Studio instead?",
                a: "Yes. OpenCode also finds a running LM Studio or vLLM server by itself.",
            },
            {
                q: "Where do I type my orders?",
                a: "In OpenCode, in its terminal or its web interface. Harbor had a side panel that could chat with OpenCode 1 until version 0.8 removed it. The browser tools work with either version.",
            },
        ],
        sources: [
            SOURCES.ollamaOpencode,
            SOURCES.ollamaLinux,
            SOURCES.opencodeProviders,
            SOURCES.opencode,
            SOURCES.readme,
        ],
        next: [
            "opencode-browser-mcp",
            "open-source-ai-side-panel",
            "is-it-safe-to-let-ai-control-your-browser",
        ],
    },
    {
        slug: "claude-code-gui",
        label: "GUIs for Claude Code",
        title: "Claude Code GUI options, and when the terminal is better",
        description:
            "Ways to use Claude Code without living in the terminal. The desktop app, VS Code, JetBrains and the web compared, Linux support noted, and where Harbor fits now.",
        h1: "Use Claude Code with a GUI",
        lead: "Anthropic's desktop app is the fullest GUI, with a diff viewer and parallel sessions. If you write code in VS Code or a JetBrains editor, use the extension there. If your work is mostly in the browser, keep Claude Code where you like it and give it your browser through an MCP server.",
        scene: "order",
        sections: [
            {
                h2: "Which is better, a GUI or the terminal?",
                p: [
                    "The terminal has the full feature set and is the best place for scripts, remote servers and long command output. A GUI is better for reviewing changes, following several sessions and talking about something you can see. Nothing stops you from using both.",
                ],
            },
            {
                h2: "The options compared",
                p: ["Checked against each documentation in December 2026."],
                table: {
                    head: ["", "Best for", "Runs on"],
                    rows: [
                        [
                            "Claude desktop app",
                            "Reviewing diffs, parallel sessions",
                            "macOS, Windows, and Ubuntu or Debian in beta",
                        ],
                        ["VS Code extension", "Inline diffs while you edit", "VS Code 1.94 or newer"],
                        ["JetBrains plugin", "IntelliJ, PyCharm, WebStorm", "JetBrains editors"],
                        [
                            "Claude Code on the web",
                            "Long tasks that go on without you",
                            "Any browser, code in the cloud",
                        ],
                    ],
                },
            },
            {
                h2: "On Linux",
                p: [
                    "The desktop app is in beta for Ubuntu 22.04 and Debian 12 or newer. Fedora and Arch aren't covered, and Anthropic points to the terminal there. The VS Code extension runs on those too, and so does Harbor's browser server.",
                ],
            },
            {
                h2: "Where Harbor fits now",
                p: [
                    "Harbor offered a side panel for Claude Code until version 0.8, which removed it on 18 December 2026. The panel couldn't show approval questions, so heavy work belonged in the terminal anyway.",
                    "Harbor is now a set of browser commands. Add its server with `claude mcp add` and Claude Code can open, read and click tabs in your real browser while you keep talking where you already do.",
                ],
                code: `claude mcp add browser -- bun ${SERVER}`,
            },
        ],
        faq: [
            {
                q: "Do I need a paid plan for a GUI?",
                a: "Yes, as in the terminal. Claude Code needs a Pro, Max, Ultra, Team, Enterprise or Console account.",
            },
            {
                q: "Can Harbor still continue my terminal conversations?",
                a: "No. That came with the side panel, which version 0.8 removed. Continue them where you started them.",
            },
            {
                q: "Is Harbor made by Anthropic?",
                a: "No. It is an independent open source project.",
            },
        ],
        sources: [
            SOURCES.claudePlaces,
            SOURCES.claudeLinux,
            SOURCES.claudeVsCode,
            SOURCES.claudeSetup,
            SOURCES.readme,
        ],
        next: ["claude-code-side-panel", "claude-code-screenshots", "test-localhost-with-claude-code"],
    },
];
