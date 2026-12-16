import { EN_MORE } from "./en-more";
import { type Guide, SOURCES } from "./types";

export const EN: readonly Guide[] = [
    {
        slug: "claude-code-side-panel",
        label: "Claude Code in a side panel",
        title: "Use Claude Code in Chrome's side panel, two ways compared",
        description:
            "Run Claude Code beside any page in Chrome. How the official extension and Harbor's side panel differ, what each one needs, and how to set it up.",
        h1: "Use Claude Code in Chrome's side panel",
        lead: "Anthropic's own extension connects your terminal session to Chrome. Harbor moves the conversation itself into Chrome's side panel, next to the page you are working on.",
        scene: "ask",
        sections: [
            {
                h2: "The official way, `claude --chrome`",
                p: [
                    "Claude Code has a built-in Chrome integration. You install the Claude in Chrome extension from the Chrome Web Store and start Claude Code with `claude --chrome`. You keep talking in the terminal or VS Code while Claude works in new tabs.",
                    "According to its documentation this needs a direct Anthropic plan (Pro, Max, Ultra, Team or Enterprise) and a sign-in through `/login`. An API key does not work for the Chrome part.",
                ],
            },
            {
                h2: "With Harbor, the chat moves into the panel",
                p: [
                    "Harbor runs the `claude` program you already installed, with your own sign-in. Conversations you started in the terminal appear in the panel and can be continued. Each message carries the address, title and selected text of the page you are on.",
                    "Harbor is an independent project and is not affiliated with Anthropic.",
                ],
                steps: [
                    "Install Claude Code, run `claude` once and sign in.",
                    "Clone Harbor and run `./host/install.sh`.",
                    "Open `chrome://extensions`, turn on Developer mode, click Load unpacked and pick the `extension/` folder.",
                    "Open the side panel with Ctrl+Shift+Y, choose Claude Code, then a project.",
                    "Add the browser tools once with the command below, so Claude Code can read and click tabs.",
                ],
                code: "claude mcp add browser -- bun /path/to/harbor/host/src/mcp-server.ts",
            },
            {
                h2: "Which one to pick",
                p: [
                    "Both work in the browser you are signed in to. They differ in where you talk and what they need.",
                ],
                table: {
                    head: ["", "Claude in Chrome", "Harbor"],
                    rows: [
                        ["Where you talk", "Terminal or VS Code", "Chrome's side panel"],
                        ["Installed from", "Chrome Web Store", "Source on GitHub"],
                        [
                            "Other agents",
                            "Claude only",
                            "T3 Code, OpenCode, herdr, Amp, Claude Code and other MCP clients",
                        ],
                        ["Permission", "Per site", 'Once, limited by the "Agent" group and a block list'],
                        ["GIF recording", "Yes", "No"],
                        ["Windows", "Yes, except in WSL", "Not yet"],
                    ],
                },
            },
            {
                h2: "Approvals in Harbor",
                p: [
                    "In the side panel, Claude Code skips anything that needs an approval, because the panel cannot show that question. You can allow file edits in Settings. For work that takes many shell commands, the terminal remains the better place.",
                ],
            },
        ],
        faq: [
            {
                q: "Can Harbor see my Claude account?",
                a: "No. Harbor starts the `claude` program on your computer, and that program handles its own sign-in.",
            },
            {
                q: "Can I install both?",
                a: "Yes, they are separate extensions. Use one of them per tab, so two agents never click on the same page.",
            },
            {
                q: "Whose usage does it count against?",
                a: "Your own Claude Code account, the same as in the terminal.",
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
                            'Tabs in the "Agent" group',
                        ],
                        [
                            "Picks a profile",
                            "With `--profile-dir-name`",
                            "The running browser",
                            "By name, or pinned per project",
                        ],
                        ["Chat in the browser", "No", "No", "Yes, in the side panel"],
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
                    'Pick it when you want to keep browsing while an agent works in a few tabs you chose. Everything outside the "Agent" tab group stays out of its sight, and sites on your block list cannot be opened at all. It has no tracing or network tools, and it runs on macOS and Linux only.',
                ],
                code: `[mcp_servers.browser]
command = "bun"
args = ["/path/to/harbor/host/src/mcp-server.ts"]`,
            },
        ],
        faq: [
            {
                q: "Can I use more than one of them?",
                a: "Yes. Give each its own name in your agent's MCP settings. One can serve your tests while another works in signed-in pages.",
            },
            {
                q: "Why does Chrome show a debugging bar with Harbor?",
                a: "Harbor clicks and types through Chrome's debugger, so sites receive real input. Chrome shows the bar for as long as that lasts.",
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
        title: "An open source AI side panel for Chrome that uses your agent",
        description:
            "Harbor is an MIT-licensed side panel for Chrome. It brings no model of its own and talks to T3 Code, OpenCode, herdr, Amp or Claude Code on your computer.",
        h1: "An open source AI side panel for Chrome",
        lead: "Most AI side panels come with their own model, account and server. Harbor has none of those. It opens Chrome's side panel to the coding agent already running on your computer.",
        scene: "ask",
        sections: [
            {
                h2: "What you can do in it",
                p: ["The panel stays open beside any page and changes tabs with you."],
                list: [
                    "Ask about the page you are on. Its address, title and your selection go along with each message.",
                    "Start a conversation in one of your projects, so the agent can change the code behind the page.",
                    "Continue a conversation you began in the terminal or another app.",
                    "Attach files by pasting, dropping or picking them.",
                    "Let the agent open tabs, read, click and type in a tab group you can see.",
                ],
            },
            {
                h2: "Which agents it talks to",
                p: ["Each one is reached in the way its own project offers."],
                table: {
                    head: ["", "Connection", "Before you start"],
                    rows: [
                        ["T3 Code", "Its MCP server, with a sign-in", "Run `t3 auth pairing create`"],
                        ["OpenCode 1", "`opencode serve`", "Run `opencode serve --port 4096`"],
                        ["herdr", "Its local socket", "Start `herdr`"],
                        ["Amp", "The `amp` command", "Run `amp login`"],
                        ["Claude Code", "The `claude` command", "Sign in to `claude`"],
                    ],
                },
            },
            {
                h2: "What open source gets you here",
                p: [
                    "An extension that can read pages asks for a lot of trust. Harbor is plain JavaScript without a build step, so the files Chrome loads are the files in the repository. You can check that it contacts your harness and nothing else.",
                ],
            },
            {
                h2: "Where it falls short",
                p: [
                    "It installs from source in a terminal and needs Bun. Windows isn't supported. If you only want page summaries and don't use a coding agent, a regular chat extension is less work.",
                ],
            },
        ],
        faq: [
            {
                q: "Can I use a local model?",
                a: "Yes, through a harness that supports one. OpenCode can connect to models running on your own computer, and Harbor then talks to OpenCode.",
            },
            {
                q: "Does it cost anything?",
                a: "Harbor is free. The agent or model behind it may not be, and you pay its provider directly.",
            },
            {
                q: "Does it work in Edge or Brave?",
                a: "Harbor is made for and tried in Chrome. Other Chromium browsers are untested.",
            },
        ],
        sources: [SOURCES.readme],
        next: ["claude-code-side-panel", "browser-mcp-with-your-real-chrome"],
    },
    {
        slug: "is-it-safe-to-let-ai-control-your-browser",
        label: "Is AI browser control safe",
        title: "Is it safe to let AI control your browser? Risks and limits",
        description:
            "What can go wrong when an AI agent clicks in your signed-in browser, from prompt injection to wrong clicks, and the limits to set before you start.",
        h1: "Is it safe to let AI control your browser?",
        lead: "It depends on what the agent can reach. In your own browser it acts with the accounts you are signed in to, so limit its tabs, block the sites that matter and keep an eye on its steps.",
        scene: "take",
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
                    "Sites on your block list cannot be seen, opened or sent with a message.",
                    "Password fields, one-time codes and card numbers are hidden when an agent reads a page.",
                    "Every action is listed under Agent activity, and one switch stops all of it.",
                ],
            },
            {
                h2: "What it cannot promise",
                p: [
                    "Harbor marks page text as data, but no marking stops every attempt at prompt injection. A screenshot shows whatever is on the screen. A blocked site embedded in another page isn't covered yet.",
                ],
            },
            {
                h2: "Before you start",
                p: ["Take these five steps before the first task."],
                steps: [
                    "Put your bank, mail and admin panels on the block list.",
                    "Make a separate Chrome profile for agent work, signed in to as little as possible.",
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
                a: "Yes, for work that needs no sign-in. An empty browser has no accounts to misuse. When you need to be signed in, a dedicated Chrome profile is the middle way.",
            },
            {
                q: "How do I stop an agent halfway?",
                a: 'Drag its tab out of the "Agent" group, or turn off "Let agents use the browser" in Settings. Harbor lets go of the tab at once.',
            },
        ],
        sources: [SOURCES.owasp, SOURCES.readme],
        next: ["ai-agent-chrome-profiles", "claude-code-side-panel"],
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
                ],
            },
            {
                h2: "Set it up",
                p: ["There is nothing to name or register in Harbor. It recognises each profile by itself."],
                steps: [
                    "Click your picture in Chrome's toolbar and add a profile, for example Work.",
                    "In that profile, open `chrome://extensions`, turn on Developer mode, click Load unpacked and pick Harbor's `extension/` folder.",
                    "Open the side panel there once and agree on the first screen.",
                    "Sign in only to the accounts the agent needs.",
                ],
            },
            {
                h2: "Pin a project to one profile",
                p: [
                    "Set `HARBOR_PROFILE` for the browser server in that project's MCP settings. The value is the profile's name as Chrome shows it, the start of it, or its folder such as `Profile 1`. Agents in that project can then use no other profile.",
                ],
                code: `{
  "mcpServers": {
    "browser": {
      "command": "bun",
      "args": ["/path/to/harbor/host/src/mcp-server.ts"],
      "env": { "HARBOR_PROFILE": "Work" }
    }
  }
}`,
            },
            {
                h2: "Or let the agent choose",
                p: [
                    "Without that setting, an agent uses the one profile that is open. With several open it lists them with the `profile` tool and switches by name. If the profile you ask for is closed, the tool opens it.",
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
                a: "The name and folder of each profile that runs Harbor. They stay in Harbor's data folder on your computer.",
            },
            {
                q: "Can two agents use two profiles at once?",
                a: "Yes. Each agent has its own connection, so one can work in Work while another works in Personal.",
            },
        ],
        sources: [SOURCES.readme, SOURCES.playwright],
        next: ["browser-mcp-with-your-real-chrome", "is-it-safe-to-let-ai-control-your-browser"],
    },
    ...EN_MORE,
];
