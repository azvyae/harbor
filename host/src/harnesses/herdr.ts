/**
 * herdr (https://herdr.dev): a terminal multiplexer for coding agents.
 * Talks to its socket API: newline-delimited JSON, one request per connection.
 *
 * Mapping: project = herdr workspace, conversation = pane. Reading a pane shows
 * its terminal text; sending types into the pane (agent.prompt when an agent is
 * detected, plain text + Enter otherwise).
 */
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { HOME, HarnessError, type InFile, type Thread, inlineFiles, isImage, resolveDir, tail } from "./util";

export const NO_PROJECT = "__none__";

const AGENT_KINDS = [
  "claude", "codex", "opencode", "amp", "gemini", "cursor", "copilot", "pi", "droid", "cline", "kilo", "kimi", "kiro",
  "grok", "qwen", "agy", "devin", "hermes", "letta", "qodercli", "maki", "muse",
];

type Config = { url?: string };

export function socketPath(config: Config = {}) {
  const custom = config.url?.trim();
  if (custom) return custom.startsWith("~") ? join(HOME, custom.slice(1)) : custom;
  if (process.env.HERDR_SOCKET_PATH) return process.env.HERDR_SOCKET_PATH;
  const base = join(process.env.XDG_CONFIG_HOME || join(HOME, ".config"), "herdr");
  return process.env.HERDR_SESSION ? join(base, "sessions", process.env.HERDR_SESSION, "herdr.sock") : join(base, "herdr.sock");
}

let nextId = 1;
export async function herdr(config: Config, method: string, params: Record<string, unknown> = {}): Promise<any> {
  const path = socketPath(config);
  const id = `harbor-${nextId++}`;
  return new Promise((resolve, reject) => {
    let buf = "";
    let done = false;
    const finish = (fn: () => void) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      fn();
    };
    const timer = setTimeout(() => finish(() => reject(new HarnessError(`herdr didn't answer ${method}.`))), 90_000);
    Bun.connect({
      unix: path,
      socket: {
        open(s) {
          s.write(JSON.stringify({ id, method, params }) + "\n");
        },
        data(s, chunk) {
          buf += chunk.toString();
          const i = buf.indexOf("\n");
          if (i < 0) return;
          let msg: any;
          try {
            msg = JSON.parse(buf.slice(0, i));
          } catch {
            return finish(() => reject(new HarnessError("herdr sent a reply Harbor can't read.")));
          }
          if (msg.error) {
            const code = msg.error.code === "not_found" ? "thread_not_found" : msg.error.code;
            finish(() => reject(new HarnessError(`herdr: ${msg.error.message}`, code)));
          } else finish(() => resolve(msg.result));
          s.end();
        },
        close() {
          finish(() => reject(new HarnessError("herdr closed the connection without replying.")));
        },
        connectError() {
          finish(() => reject(new HarnessError(`herdr isn't running (no socket at ${path}). Start it with \`herdr\`.`, "unreachable")));
        },
      },
    }).catch(() => finish(() => reject(new HarnessError(`herdr isn't running (no socket at ${path}). Start it with \`herdr\`.`, "unreachable"))));
  });
}

async function agentsByPane(config: Config) {
  const { agents = [] } = await herdr(config, "agent.list");
  return new Map<string, any>(agents.map((a: any) => [a.pane_id, a]));
}

const agentLabel = (a: any) => a?.display_agent || a?.agent || a?.name || "";

/** Images can't be typed into a terminal: save them and pass the path. */
function withFiles(message: string, files: InFile[]) {
  let out = inlineFiles(message, files);
  const images = files.filter(isImage);
  if (images.length) {
    const dir = mkdtempSync(join(tmpdir(), "harbor-")); // new and private to this user
    for (const [i, f] of images.entries()) {
      const p = join(dir, `${i}-${basename(f.name).replace(/[^\w.-]/g, "_")}`);
      writeFileSync(p, Buffer.from(f.data, "base64"), { mode: 0o600 });
      out += `\n[Image: ${p}]`;
    }
  }
  return out;
}

/**
 * Plain shells run every line they get. A page's title or text, or a file, must
 * never be typed there: a site could put a command in its title.
 */
function assertPlain(files: InFile[], context: string) {
  if (files.length || context) throw new HarnessError("No agent is ready for a prompt in this pane, so Harbor won't type a page or file into it. Send plain text only.");
}

export const herdrHarness = {
  async check(config: Config) {
    await herdr(config, "ping");
    return { ok: true };
  },

  async listProjects(config: Config) {
    const { workspaces = [] } = await herdr(config, "workspace.list");
    return [
      { id: NO_PROJECT, title: "All workspaces" },
      ...workspaces.map((w: any) => ({ id: w.workspace_id, title: w.label || `Workspace ${w.number}` })),
    ];
  },

  async listThreads(config: Config, { project }: { project: string }) {
    const workspace_id = project === NO_PROJECT ? null : project;
    const [{ panes = [] }, { tabs = [] }, agents, { workspaces = [] }] = await Promise.all([
      herdr(config, "pane.list", { workspace_id }),
      herdr(config, "tab.list", { workspace_id }),
      agentsByPane(config),
      herdr(config, "workspace.list"),
    ]);
    const tabLabel = new Map(tabs.map((t: any) => [t.tab_id, t.label]));
    const wsLabel = new Map(workspaces.map((w: any) => [w.workspace_id, w.label || `Workspace ${w.number}`]));
    return panes.map((p: any) => {
      const a = agents.get(p.pane_id);
      const where = basename(p.foreground_cwd || p.cwd || "") || "~";
      const parts = [agentLabel(a) || "shell", `tab ${tabLabel.get(p.tab_id) ?? p.tab_id}`, where];
      if (project === NO_PROJECT) parts.splice(1, 0, String(wsLabel.get(p.workspace_id) ?? p.workspace_id));
      return { id: p.pane_id, title: parts.join(" · "), busy: (a?.agent_status ?? p.agent_status) === "working" };
    });
  },

  async readThread(config: Config, { thread }: { thread: string }): Promise<Thread> {
    const [{ pane }, read, agents] = await Promise.all([
      herdr(config, "pane.get", { pane_id: thread }),
      herdr(config, "pane.read", { pane_id: thread, source: "recent_unwrapped", lines: 400, strip_ansi: true }),
      agentsByPane(config),
    ]);
    const a = agents.get(thread);
    const status: string = a?.agent_status ?? pane.agent_status ?? "unknown";
    return {
      status: status === "working" ? "running" : status,
      busy: status === "working",
      waiting: status === "blocked" ? "The agent is asking something in the terminal. Answer below or use the keys." : "",
      model: agentLabel(a) || "shell",
      terminal: tail(String(read?.read?.text ?? "").replace(/\s+$/, ""), 60_000),
      messages: [],
    };
  },

  listModels() {
    return [
      { id: "shell", label: "Shell", group: "Terminal" },
      ...AGENT_KINDS.map((k) => ({ id: k, label: k, group: "Agent", favorite: k === "claude" })),
    ];
  },

  async startThread(config: Config & { folder?: string }, { project, message, files = [], context = "", model }: any) {
    const kind = model && model !== "shell" ? model : null;
    if (!kind) assertPlain(files, context);
    let pane: string;
    if (project === NO_PROJECT) {
      const r = await herdr(config, "workspace.create", { cwd: resolveDir(config.folder), label: "Harbor", focus: false });
      pane = r.root_pane.pane_id;
    } else {
      const r = await herdr(config, "tab.create", { workspace_id: project, focus: false });
      pane = r.root_pane.pane_id;
    }
    const text = kind ? withFiles(message, files) + context : message;
    if (kind) {
      await Bun.sleep(400); // let the shell print its prompt
      await herdr(config, "agent.start", { name: `${kind}-${Math.random().toString(36).slice(2, 6)}`, kind, pane_id: pane, args: [], timeout_ms: 60_000 });
      if (text.trim()) await herdr(config, "agent.prompt", { target: pane, text });
    } else if (text.trim()) {
      await Bun.sleep(300);
      await herdr(config, "pane.send_input", { pane_id: pane, text, keys: ["enter"] });
    }
    return pane;
  },

  async send(config: Config, { thread, message, files = [], context = "" }: any) {
    const a = (await agentsByPane(config)).get(thread);
    if (a && a.agent_status !== "blocked") return void (await herdr(config, "agent.prompt", { target: thread, text: withFiles(message, files) + context }));
    assertPlain(files, context);
    await herdr(config, "pane.send_input", { pane_id: thread, text: message, keys: ["enter"] });
  },

  async keys(config: Config, { thread, keys }: { thread: string; keys: string[] }) {
    await herdr(config, "pane.send_keys", { pane_id: thread, keys });
  },
};
