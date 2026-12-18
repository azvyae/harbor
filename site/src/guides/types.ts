export interface Section {
    h2: string;
    p: readonly string[];
    steps?: readonly string[];
    list?: readonly string[];
    code?: string;
    table?: { head: readonly string[]; rows: readonly (readonly string[])[] };
}

export interface Guide {
    slug: string;
    /** Short name for links. */
    label: string;
    title: string;
    description: string;
    h1: string;
    lead: string;
    /** The demo scene shown under the lead. */
    scene: "order" | "allow" | "open" | "take";
    sections: readonly Section[];
    faq: readonly { q: string; a: string }[];
    sources?: readonly { name: string; url: string }[];
    /** Slugs to read next, in the same language. */
    next: readonly string[];
}

export const SOURCES = {
    claude: {
        name: "Claude Code docs, Use Claude Code with Chrome",
        url: "https://code.claude.com/docs/en/chrome",
    },
    devtools: {
        name: "Chrome for Developers, auto-connect",
        url: "https://developer.chrome.com/docs/devtools/agents/use-cases/auto-connect",
    },
    playwright: {
        name: "Playwright MCP, Connecting to Browsers",
        url: "https://playwright.dev/mcp/configuration/browser-extension",
    },
    mcp: {
        name: "Model Context Protocol, introduction",
        url: "https://modelcontextprotocol.io/docs/getting-started/intro",
    },
    owasp: {
        name: "OWASP, LLM01 Prompt Injection",
        url: "https://genai.owasp.org/llmrisk/llm01-prompt-injection/",
    },
    unpacked: {
        name: "Chrome for Developers, Load an unpacked extension",
        url: "https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked",
    },
    distribute: {
        name: "Chrome for Developers, Distribute your extension",
        url: "https://developer.chrome.com/docs/extensions/how-to/distribute",
    },
    claudeSetup: { name: "Claude Code docs, Advanced setup", url: "https://code.claude.com/docs/en/setup" },
    claudeImages: {
        name: "Claude Code docs, Work with images",
        url: "https://code.claude.com/docs/en/common-workflows#work-with-images",
    },
    claudePlaces: { name: "Claude Code docs, Platforms", url: "https://code.claude.com/docs/en/platforms" },
    claudeLinux: {
        name: "Claude Code docs, Claude Desktop on Linux",
        url: "https://code.claude.com/docs/en/desktop-linux",
    },
    claudeVsCode: { name: "Claude Code docs, VS Code", url: "https://code.claude.com/docs/en/vs-code" },
    codexCli: { name: "OpenAI docs, Codex CLI", url: "https://learn.chatgpt.com/docs/codex/cli" },
    codexMcp: {
        name: "OpenAI docs, Model Context Protocol",
        url: "https://learn.chatgpt.com/docs/extend/mcp",
    },
    codexPricing: { name: "OpenAI docs, Codex pricing", url: "https://learn.chatgpt.com/docs/pricing" },
    chatgptExtension: {
        name: "OpenAI docs, Browser extension",
        url: "https://learn.chatgpt.com/docs/chrome-extension",
    },
    chatgptLinux: {
        name: "OpenAI docs, ChatGPT desktop app for Linux",
        url: "https://learn.chatgpt.com/docs/linux/linux-app",
    },
    atlas: {
        name: "OpenAI Help Center, ChatGPT Atlas retirement",
        url: "https://help.openai.com/en/articles/20001371-chatgpt-atlas-retirement",
    },
    atlasDate: { name: "Wikipedia, ChatGPT Atlas", url: "https://en.wikipedia.org/wiki/ChatGPT_Atlas" },
    comet: { name: "Perplexity, Comet", url: "https://www.perplexity.ai/comet" },
    browseros: { name: "BrowserOS on GitHub", url: "https://github.com/browseros-ai/BrowserOS" },
    opencode: { name: "OpenCode docs, Intro", url: "https://opencode.ai/docs/" },
    opencodeMcp: { name: "OpenCode docs, MCP servers", url: "https://opencode.ai/docs/mcp-servers/" },
    opencodeWeb: { name: "OpenCode docs, Web", url: "https://opencode.ai/docs/cli/web/" },
    opencodeProviders: { name: "OpenCode docs, Providers", url: "https://opencode.ai/docs/providers/" },
    ollamaOpencode: {
        name: "Ollama docs, OpenCode",
        url: "https://docs.ollama.com/integrations/opencode",
    },
    ollamaLinux: { name: "Ollama docs, Linux", url: "https://docs.ollama.com/linux" },
    ollamaWindows: { name: "Ollama docs, Windows", url: "https://docs.ollama.com/windows" },
    playwrightIntro: { name: "Playwright MCP, introduction", url: "https://playwright.dev/mcp/introduction" },
    debuggerApi: {
        name: "Chrome for Developers, chrome.debugger",
        url: "https://developer.chrome.com/docs/extensions/reference/api/debugger",
    },
    debuggerSwitch: {
        name: "UiPath docs, debugging banner",
        url: "https://docs.uipath.com/studio-web/automation-cloud/latest/user-guide/debugging-banner-notification-after-extension-upgrade-to-manifest-v3",
    },
    nativeMessaging: {
        name: "Chrome for Developers, Native messaging",
        url: "https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging",
    },
    sidePanelHelp: {
        name: "Google Chrome Help, Manage Chrome side panel",
        url: "https://support.google.com/chrome/answer/13156494?hl=en",
    },
    sidePanelApi: {
        name: "Chrome for Developers, chrome.sidePanel",
        url: "https://developer.chrome.com/docs/extensions/reference/api/sidePanel",
    },
    tabGroups: {
        name: "Bantuan Google Chrome, Mengelola tab",
        url: "https://support.google.com/chrome/answer/2391819?hl=id&co=GENIE.Platform%3DDesktop",
    },
    profiles: {
        name: "Bantuan Google Chrome, Beberapa profil",
        url: "https://support.google.com/chrome/answer/2364824?hl=id&co=GENIE.Platform%3DDesktop",
    },
    readme: { name: "Harbor README", url: "https://github.com/azvyae/harbor#readme" },
};

export const INSTALL = `git clone https://github.com/azvyae/harbor
cd harbor
./host/install.sh`;

export const SERVER = "/path/to/harbor/host/src/mcp-server.ts";
