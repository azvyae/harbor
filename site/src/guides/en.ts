import { EN_MORE } from "./en-more";
import { type Guide, SERVER, SOURCES } from "./types";

export const EN: readonly Guide[] = [
    {
        slug: "claude-code-side-panel",
        label: "Claude Code in a side panel",
        title: "Claude Code in Chrome's side panel, and what works instead",
        description:
            "Claude Code's Chrome integration keeps the conversation in your terminal or VS Code. Harbor dropped its side panel in 0.8. What each one does now and how to set it up.",
        h1: "Can Claude Code run in Chrome's side panel?",
        lead: "Anthropic's Chrome integration keeps the conversation in your terminal or VS Code while Claude works in Chrome tabs. Harbor had a side panel for Claude Code until version 0.8 and dropped it, so with either tool you talk where Claude Code runs and the agent works in your browser.",
        scene: "order",
        sections: [
            {
                h2: "The official way, `claude --chrome`",
                p: [
                    "Claude Code has a built-in Chrome integration. You install the Claude in Chrome extension from the Chrome Web Store and start Claude Code with `claude --chrome`. You keep talking in the terminal or VS Code while Claude works in new tabs.",
                    "According to its documentation this needs a direct Anthropic plan (Pro, Max, Ultra, Team or Enterprise) and a sign-in through `/login`. An API key does not work for the Chrome part.",
                ],
            },
            {
                h2: "Why Harbor no longer has a side panel",
                p: [
                    "Up to version 0.7, Harbor ran the `claude` program inside Chrome's side panel. The panel could not show Claude Code's approval questions, so replies skipped anything that needed one. Harbor 0.8, dated 18 December 2026, removed the panel and became a fixed set of browser commands that any MCP client can call.",
                    "You now give the order in the terminal, where approvals work as usual, and Claude Code carries it out in your real browser. Harbor is an independent project and is not affiliated with Anthropic.",
                ],
            },
            {
                h2: "Set up Harbor with Claude Code",
                p: ["You do this once. Harbor runs on macOS and Linux and needs Bun."],
                steps: [
                    "Install Claude Code, run `claude` once and sign in.",
                    "Clone Harbor and run `./host/install.sh`.",
                    "Open `chrome://extensions`, turn on Developer mode, click Load unpacked and pick the `extension/` folder.",
                    "Add the browser tools with the command below.",
                    'Open Harbor\'s toolbar menu, turn on "Let agents use this browser" and allow site access when Chrome asks.',
                    "Give Claude Code an order in the terminal. The first time it wants a site, Harbor asks you there whether to allow it.",
                ],
                code: `claude mcp add browser -- bun ${SERVER}`,
            },
            {
                h2: "Which one to pick",
                p: [
                    "Both work in the browser you are signed in to, and with both you talk outside the browser. They differ in what they need and what else they work with.",
                ],
                table: {
                    head: ["", "Claude in Chrome", "Harbor"],
                    rows: [
                        ["Where you talk", "Terminal or VS Code", "Terminal or any MCP client"],
                        ["Installed from", "Chrome Web Store", "Source on GitHub"],
                        ["Other agents", "Claude only", "Codex, OpenCode, T3 Code and other MCP clients"],
                        [
                            "Permission",
                            "Per site",
                            'Per site, asked in your harness, inside the "Agent" group',
                        ],
                        ["GIF recording", "Yes", "No"],
                        ["Windows", "Yes, except in WSL", "Not yet"],
                    ],
                },
            },
        ],
        faq: [
            {
                q: "Can Harbor see my Claude account?",
                a: "No. Claude Code starts Harbor's server as a local program and keeps its own sign-in.",
            },
            {
                q: "Can I install both?",
                a: "Yes, they are separate extensions. Use one of them per tab, so two agents never click on the same page.",
            },
            {
                q: "Whose usage does it count against?",
                a: "Your own Claude Code account, the same as for any other work in the terminal.",
            },
            {
                q: "Where did Harbor's side panel go?",
                a: "Version 0.8 removed it. Your orders go through Claude Code itself, and Harbor's toolbar menu shows the status, the sites you allowed and the recent actions.",
            },
        ],
        sources: [SOURCES.claude, SOURCES.readme],
        next: ["browser-mcp-with-your-real-chrome", "is-it-safe-to-let-ai-control-your-browser"],
    },
    {
        slug: "browser-mcp-with-your-real-chrome",
        label: "Browser MCP for your real Chrome",
        title: "Browser MCP servers that use your real Chrome, compared",
        description:
            "Playwright MCP, Chrome DevTools MCP and Harbor can all use the Chrome you are signed in to. What each lets an agent reach, and which fits your work.",
        h1: "Browser MCP servers that use your real Chrome",
        lead: "Three MCP servers can work in the Chrome you are already signed in to. They differ most in how much of that browser an agent can reach.",
        scene: "open",
        sections: [
            {
                h2: "The short comparison",
                p: ["Checked against each project's documentation in December 2026."],
                table: {
                    head: ["", "Playwright MCP", "Chrome DevTools MCP", "Harbor"],
                    rows: [
                        [
                            "Connects through",
                            "Its extension, with `--extension`, or remote debugging",
                            "Remote debugging, with `--autoConnect`",
                            "Its extension and a native host",
                        ],
                        [
                            "Agent can reach",
                            "Your existing tabs",
                            "All data in the profile, open tabs and cookies included",
                            'Tabs in the "Agent" group, on sites you allowed',
                        ],
                        [
                            "Picks a profile",
                            "With `--profile-dir-name`",
                            "The running browser",
                            "By name, or pinned per project",
                        ],
                        [
                            "Strongest at",
                            "Writing and running tests",
                            "Performance traces and debugging",
                            "Working beside you in signed-in tabs",
                        ],
                    ],
                },
            },
            {
                h2: "When to use Playwright MCP",
                p: [
                    "Pick it for end-to-end tests and for work in a clean browser. It runs on Windows too. With its extension it reuses your signed-in sessions, and by default it attaches to the last used profile that has the extension.",
                ],
            },
            {
                h2: "When to use Chrome DevTools MCP",
                p: [
                    "Pick it to find out why a page is slow or broken. Google's documentation says auto-connect needs Chrome 144 or newer, and that the agent then has access to all data in the profile. It sends usage statistics to Google unless you add `--no-usage-statistics`.",
                ],
            },
            {
                h2: "When to use Harbor",
                p: [
                    'Pick it when you want to keep browsing while an agent works in a few tabs you chose. Everything outside the "Agent" tab group stays out of its sight, and the first time an agent wants a site in this browser profile, Harbor asks you in your harness whether to allow it. Sites on your block list cannot be opened at all.',
                    'Harbor gives an agent a fixed set of commands, such as `read_page`, `click`, `type` and `run`. The 20 regular ones never run code the agent wrote. The one exception, `evaluate`, runs JavaScript in the page and stays off until you turn on "Let agents run scripts" in Harbor\'s toolbar menu. Each command is checked in the MCP server and again in the extension. Besides Chrome 121 and newer and other Chromium browsers, it runs in Firefox 140 and newer as a temporary add-on. It has no tracing or network tools, and it runs on macOS and Linux only.',
                ],
                code: `[mcp_servers.browser]
command = "bun"
args = ["${SERVER}"]`,
            },
        ],
        faq: [
            {
                q: "Can I use more than one of them?",
                a: "Yes. Give each its own name in your agent's MCP settings. One can serve your tests while another works in signed-in pages.",
            },
            {
                q: "Why does Chrome show a debugging bar with Harbor?",
                a: "In Chrome, Harbor clicks and types through the debugger, so sites receive real mouse and keyboard input. Chrome shows the bar for as long as that lasts. Firefox has no such bar, because Harbor sends script events there.",
            },
            {
                q: "Can an agent run its own JavaScript through Harbor?",
                a: 'Only if you let it. Since version 0.8.2 there is one command, `evaluate`, that runs JavaScript in the page like the DevTools console. It is off until you turn on "Let agents run scripts" in Harbor\'s toolbar menu, it works only on sites you allowed and in tabs in the "Agent" group, and each script shows up in the menu\'s Recent actions. Keep it off while an agent handles accounts, money or registrations. The other commands read pages with scripts that ship inside the extension and run in its isolated world.',
            },
            {
                q: "Which agents work with Harbor's server?",
                a: "Any MCP client that can start a local command, such as Codex, Claude Code, OpenCode and T3 Code.",
            },
        ],
        sources: [SOURCES.playwright, SOURCES.devtools, SOURCES.readme],
        next: ["ai-agent-chrome-profiles", "is-it-safe-to-let-ai-control-your-browser"],
    },
    {
        slug: "open-source-ai-side-panel",
        label: "Open source AI side panel",
        title: "Open source AI side panel for Chrome, and why Harbor left it",
        description:
            "Harbor was an MIT-licensed AI side panel for Chrome until version 0.8. Now your agent takes orders in its own app and works in your real browser. What changed.",
        h1: "An open source AI side panel for Chrome, and what Harbor became",
        lead: "Harbor was an MIT-licensed side panel that connected Chrome to the coding agent on your computer, until version 0.8 removed the panel. It is still open source and still brings no model, account or server of its own. You now give orders in the harness you already run, such as T3 Code, OpenCode or Claude Code in a terminal, and the agent works in your real browser.",
        scene: "order",
        sections: [
            {
                h2: "Why the panel went",
                p: [
                    "Up to version 0.7 the panel needed a separate connection for each agent, some with their own sign-in or password, and it could not show a harness's approval questions. Harbor 0.8, dated 18 December 2026, turned it into a protocol, a fixed set of browser commands over MCP that any harness can call. Your harness is where you talk, and the browser is where the agent works.",
                ],
            },
            {
                h2: "What you can do with it now",
                p: ["All of this works with the agent you already use."],
                list: [
                    "Give an order in your harness, and the agent opens, reads, clicks and types in tabs of your real browser.",
                    'Hand it the tab you are on with "Hand this tab to agents" in Harbor\'s toolbar menu.',
                    "Answer one question per site, in your harness, the first time an agent wants to use it.",
                    'Take a tab back by dragging it out of the "Agent" group.',
                    "See the status, the sites you answered for, your blocked sites and the recent actions in the toolbar menu.",
                ],
            },
            {
                h2: "Which agents it works with",
                p: ["Any MCP client that can start a local command. These are the usual ways to add it."],
                table: {
                    head: ["", "How to add Harbor"],
                    rows: [
                        ["Claude Code", `\`claude mcp add browser -- bun ${SERVER}\``],
                        ["Codex", "An entry under `mcp_servers` in `~/.codex/config.toml`"],
                        ["OpenCode", `\`opencode mcp add browser -- bun ${SERVER}\``],
                        ["T3 Code and other MCP clients", `A local server that runs \`bun ${SERVER}\``],
                    ],
                },
            },
            {
                h2: "What open source gets you here",
                p: [
                    'An extension that can read pages asks for a lot of trust. Harbor\'s extension is plain JavaScript, so the folder you load is the files in the repository. The scripts that read pages ship inside it, and the 20 regular commands never run code an agent wrote, so the source shows what they can do. The one command that does, `evaluate`, stays off unless you turn on "Let agents run scripts", and the menu lists each script it ran. You can check that it contacts your harness and nothing else.',
                ],
            },
            {
                h2: "Where it falls short",
                p: [
                    "It installs from source in a terminal and needs Bun. Windows isn't supported yet, and Harbor isn't on the Chrome Web Store or addons.mozilla.org. It has no chat of its own any more, so if you only want page summaries and don't use a coding agent, a regular chat extension is less work.",
                    "If you want a window of its own to talk to an open source agent in, OpenCode 2 has a web interface. Run `opencode pair` and open the link it prints.",
                ],
            },
        ],
        faq: [
            {
                q: "Can I use a local model?",
                a: "Yes, through a harness that supports one. OpenCode can connect to models running on your own computer, and Harbor then gives OpenCode the browser.",
            },
            {
                q: "Does it cost anything?",
                a: "Harbor is free. The agent or model behind it may not be, and you pay its provider directly.",
            },
            {
                q: "Does it work in Edge, Brave or Firefox?",
                a: "Yes. Harbor 0.8 runs in Chrome 121 and newer and in other Chromium browsers such as Brave, Edge and Vivaldi. In Firefox 140 and newer it loads as a temporary add-on, which is gone after a restart.",
            },
        ],
        sources: [SOURCES.opencodeWeb, SOURCES.readme],
        next: ["claude-code-side-panel", "browser-mcp-with-your-real-chrome"],
    },
    {
        slug: "is-it-safe-to-let-ai-control-your-browser",
        label: "Is AI browser control safe",
        title: "Is it safe to let AI control your browser? Risks and limits",
        description:
            "What can go wrong when an AI agent clicks in your signed-in browser, from prompt injection to wrong clicks, and the limits to set before you start.",
        h1: "Is it safe to let AI control your browser?",
        lead: "It depends on what the agent can reach. In your own browser it acts with the accounts you are signed in to, so limit its tabs, allow sites one at a time, block the ones that matter and keep an eye on its steps.",
        scene: "allow",
        sections: [
            {
                h2: "What can go wrong",
                p: ["These apply to every tool of this kind, Harbor included."],
                list: [
                    "Prompt injection. A web page can contain text that tells the AI to do something else. OWASP ranks it first among the risks of applications built on language models.",
                    "Wrong steps. An AI can misread a page and press the wrong button.",
                    "Data leaving your computer. Whatever the agent reads may go to the provider of its model.",
                ],
            },
            {
                h2: "The limits Harbor sets",
                p: ["Harbor starts from what an agent must not reach."],
                list: [
                    'Agents see only tabs in the "Agent" group. Drag a tab out and the connection to it ends at once.',
                    'Before an agent uses a site it hasn\'t been given in this browser profile, Harbor asks you in your harness, with "Allow until the browser closes", "Always allow" or "Reject". If the harness can\'t show the question, the agent asks you itself, and several sites come as one checklist.',
                    "A rejection holds until the browser closes, and the agent is told not to look for another way in.",
                    "Sites on your block list are never asked about and cannot be seen or opened.",
                    'An agent has a fixed set of commands. The 20 regular ones never run code it wrote, and `evaluate`, which runs JavaScript in the page, is off unless you turn on "Let agents run scripts" in Harbor\'s toolbar menu. Keep it off while an agent handles accounts, money or registrations. Each command is checked in the MCP server and again in the extension.',
                    "Password fields, one-time codes and card numbers are hidden when an agent reads a page.",
                    'Recent actions are listed in Harbor\'s toolbar menu, and the switch "Let agents use this browser" stops all of it.',
                ],
            },
            {
                h2: "What it cannot promise",
                p: [
                    'Harbor marks page text as data, but no marking stops every attempt at prompt injection. A site you allowed stays allowed for every task until the browser closes, or for good if you chose "Always allow". A screenshot shows whatever is on the screen, private data and frames from blocked sites included.',
                ],
            },
            {
                h2: "Before you start",
                p: ["Take these steps before the first task."],
                steps: [
                    "Put your bank, mail and admin panels on the block list.",
                    "Make a separate browser profile for agent work, signed in to as little as possible.",
                    'Answer "Allow until the browser closes" for sites you need only today, and keep "Always allow" for the ones you trust.',
                    "Keep approvals on in your harness.",
                    "Never ask an agent to type passwords or payment details.",
                    "Watch the tab while it works on a site you don't know.",
                ],
            },
        ],
        faq: [
            {
                q: "What is prompt injection?",
                a: "Text placed in a page, email or document so that an AI reading it follows those instructions and ignores yours.",
            },
            {
                q: "Is a separate browser safer?",
                a: "Yes, for work that needs no sign-in. An empty browser has no accounts to misuse. When you need to be signed in, a dedicated browser profile is the middle way.",
            },
            {
                q: "How do I stop an agent halfway?",
                a: 'Drag its tab out of the "Agent" group, or turn off "Let agents use this browser" in Harbor\'s toolbar menu. Harbor lets go of the tab at once.',
            },
            {
                q: "Can I change an answer later?",
                a: "Answers for the session are forgotten when the browser closes. The sites you allowed for good are listed in Harbor's toolbar menu with their answers.",
            },
        ],
        sources: [SOURCES.owasp, SOURCES.readme],
        next: ["ai-agent-chrome-profiles", "started-debugging-this-browser"],
    },
    {
        slug: "ai-agent-chrome-profiles",
        label: "AI agents and Chrome profiles",
        title: "Give each AI agent its own Chrome profile",
        description:
            "Keep work and personal accounts apart when an AI agent uses Chrome. How to set up profiles and pin one project's agent to one of them with Harbor.",
        h1: "Give your AI agent the right Chrome profile",
        lead: "A Chrome profile has its own cookies, sign-ins and extensions. Pin an agent to one profile and it works with those accounts only.",
        scene: "open",
        sections: [
            {
                h2: "Why a profile of its own helps",
                p: [
                    "An agent in your browser acts as you. In a work profile it can reach the staging site and the dashboard, and your personal mail isn't signed in there at all. What it can touch ends at that profile.",
                    "Harbor keeps its site answers per profile too. A site you allowed in Work is asked about again the first time an agent wants it in Personal.",
                ],
            },
            {
                h2: "Set it up",
                p: [
                    "There is nothing to name or register in Harbor. It recognises each Chrome or Firefox profile by itself.",
                ],
                steps: [
                    "Click your picture in Chrome's toolbar and add a profile, for example Work.",
                    "In that profile, open `chrome://extensions`, turn on Developer mode, click Load unpacked and pick Harbor's `extension/` folder.",
                    'Open Harbor\'s toolbar menu there, check the profile name it shows, turn on "Let agents use this browser" and allow site access when Chrome asks.',
                    "Sign in only to the accounts the agent needs.",
                ],
            },
            {
                h2: "Pin a project to one profile",
                p: [
                    "Set `HARBOR_PROFILE` for the browser server in that project's MCP settings. The value is the profile's name as the browser shows it, the start of it, or its folder such as `Profile 1`. Agents in that project can then use no other profile.",
                ],
                code: `{
  "mcpServers": {
    "browser": {
      "command": "bun",
      "args": ["${SERVER}"],
      "env": { "HARBOR_PROFILE": "Work" }
    }
  }
}`,
            },
            {
                h2: "Or let the agent choose",
                p: [
                    "Without that setting, an agent uses the one profile that is open. With several open it lists them with the `profile` command and switches by name. If the profile you ask for is closed, the command opens it.",
                ],
            },
        ],
        faq: [
            {
                q: "Can Playwright MCP do this too?",
                a: "Yes. Its extension mode takes `--profile-dir-name` with the folder of the profile, for example `Profile 1`.",
            },
            {
                q: "What does Harbor read from my profiles?",
                a: "The name and folder of each profile that runs Harbor, and how to start its browser. They stay in Harbor's data folder on your computer.",
            },
            {
                q: "Can two agents use two profiles at once?",
                a: "Yes. Each agent has its own connection, so one can work in Work while another works in Personal.",
            },
            {
                q: "Does this work with Firefox profiles?",
                a: "Yes. Harbor 0.8 recognises a Firefox profile by the name Firefox gives it, and the `profile` command can open a closed one.",
            },
        ],
        sources: [SOURCES.readme, SOURCES.playwright],
        next: ["browser-mcp-with-your-real-chrome", "is-it-safe-to-let-ai-control-your-browser"],
    },
    ...EN_MORE,
];
