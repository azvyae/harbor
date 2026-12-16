/**
 * Claude Code, driven through its CLI. Conversations are the session files it
 * keeps in ~/.claude/projects/<folder slug>/<session id>.jsonl; replies run
 * `claude -p --resume <id> --output-format stream-json` in that folder.
 */
import { randomUUID } from "node:crypto";
import { existsSync, readdirSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { ENV, HOME, HarnessError, type InFile, Runs, type Thread, eachLine, findBin, inlineFiles, isImage, resolveDir, expand } from "./util";

export const NO_PROJECT = "__none__";
type Config = { folders?: string[]; folder?: string; permissionMode?: string };

/**
 * Messages can carry text from web pages, so there is no "skip all checks" mode
 * here, and nothing changes on disk unless the user picked acceptEdits.
 */
const MODES = ["default", "acceptEdits", "plan"];

const runs = new Runs();
const root = () => join(process.env.CLAUDE_CONFIG_DIR || join(HOME, ".claude"), "projects");
/** Claude Code names a project's folder after its path with every non-alphanumeric character turned into "-". */
export const slugOf = (cwd: string) => cwd.replace(/[^a-zA-Z0-9]/g, "-");

async function readLines(file: string, maxBytes = 4_000_000): Promise<any[]> {
  const f = Bun.file(file);
  const size = f.size;
  let text: string;
  if (size <= maxBytes) text = await f.text();
  else text = (await f.slice(0, maxBytes / 4).text()) + "\n" + (await f.slice(size - (maxBytes * 3) / 4).text());
  const out: any[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      out.push(JSON.parse(line));
    } catch {}
  }
  return out;
}

function sessions(dir: string) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".jsonl"))
    .map((f) => ({ id: f.slice(0, -6), file: join(dir, f), mtime: statSync(join(dir, f)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);
}

const cwdCache = new Map<string, { mtime: number; cwd: string | null }>();
async function cwdOfDir(dir: string): Promise<string | null> {
  const latest = sessions(dir)[0];
  if (!latest) return null;
  const hit = cwdCache.get(dir);
  if (hit && hit.mtime === latest.mtime) return hit.cwd;
  const head = await Bun.file(latest.file).slice(0, 200_000).text();
  const m = head.match(/"cwd":"((?:[^"\\]|\\.)*)"/);
  const cwd = m ? JSON.parse(`"${m[1]}"`) : null;
  cwdCache.set(dir, { mtime: latest.mtime, cwd });
  return cwd;
}

const userText = (content: unknown): { text: string; files: string[] } => {
  if (typeof content === "string") return { text: content, files: [] };
  if (!Array.isArray(content)) return { text: "", files: [] };
  if (content.some((b: any) => b?.type === "tool_result")) return { text: "", files: [] };
  return {
    text: content.filter((b: any) => b?.type === "text").map((b: any) => b.text).join("\n\n"),
    files: content.filter((b: any) => b?.type === "image" || b?.type === "document").map((b: any) => (b.type === "image" ? "image" : "document")),
  };
};

function title(lines: any[]): string {
  let t = "";
  for (const l of lines) if (l.type === "custom-title" && l.customTitle) t = l.customTitle;
  if (t) return t;
  for (const l of lines) if ((l.type === "agent-name" && l.agentName) || (l.type === "summary" && l.summary)) t = l.agentName || l.summary;
  if (t) return t;
  for (const l of lines) {
    if (l.type !== "user" || l.isMeta || l.isSidechain) continue;
    const { text } = userText(l.message?.content);
    if (text && !text.startsWith("<")) return text.split("\n")[0].slice(0, 80);
  }
  return "Untitled";
}

function message(message: string, files: InFile[]) {
  const content: any[] = [{ type: "text", text: inlineFiles(message, files) }];
  for (const f of files.filter(isImage)) content.push({ type: "image", source: { type: "base64", media_type: f.mime, data: f.data } });
  return JSON.stringify({ type: "user", message: { role: "user", content } }) + "\n";
}

function startRun(id: string, args: string[], cwd: string, text: string, files: InFile[], config: Config) {
  const claude = findBin("claude", "CLAUDE_BIN");
  const proc = Bun.spawn(
    [claude, "-p", ...args, "--output-format", "stream-json", "--input-format", "stream-json", "--verbose", "--permission-mode", MODES.includes(config.permissionMode!) ? config.permissionMode! : MODES[0]],
    { cwd, env: ENV, stdin: new Blob([message(text, files)]), stdout: "pipe", stderr: "pipe" },
  );
  runs.start(id);
  let failure = "";
  eachLine(proc.stdout, (msg) => {
    if (msg.type === "result" && msg.is_error) failure = msg.result || msg.error || "Claude Code stopped with an error.";
  }).finally(async () => {
    const code = await proc.exited;
    const stderr = await new Response(proc.stderr).text();
    if (!failure && code !== 0) failure = stderr.trim().slice(0, 400) || `claude exited with ${code}`;
    runs.finish(id, failure || undefined);
  });
}

export const claudeHarness = {
  async check() {
    findBin("claude", "CLAUDE_BIN");
    return { ok: true };
  },

  async listProjects(config: Config) {
    const dirs = existsSync(root())
      ? readdirSync(root())
          .map((d) => join(root(), d))
          .filter((d) => statSync(d).isDirectory())
      : [];
    const recent = dirs
      .map((d) => ({ d, mtime: sessions(d)[0]?.mtime ?? 0 }))
      .filter((x) => x.mtime)
      .sort((a, b) => b.mtime - a.mtime)
      .slice(0, 60);
    const seen = new Set<string>();
    const out = [{ id: NO_PROJECT, title: "No project" }];
    for (const f of (config.folders ?? []).map(expand)) {
      seen.add(f);
      out.push({ id: f, title: basename(f) || f });
    }
    for (const { d } of recent) {
      const cwd = await cwdOfDir(d);
      if (!cwd || seen.has(cwd) || cwd === HOME || !existsSync(cwd)) continue;
      seen.add(cwd);
      out.push({ id: cwd, title: basename(cwd) || cwd });
    }
    return out;
  },

  async listThreads(config: Config, { project }: { project: string }) {
    const cwd = resolveDir(project === NO_PROJECT ? config.folder : project);
    const list = sessions(join(root(), slugOf(cwd))).slice(0, 50);
    return Promise.all(
      list.map(async (s) => ({ id: s.id, title: title(await readLines(s.file, 1_000_000)), busy: runs.busy(s.id) })),
    );
  },

  async readThread(config: Config, { thread, project }: { thread: string; project: string }): Promise<Thread> {
    const cwd = resolveDir(project === NO_PROJECT ? config.folder : project);
    const file = join(root(), slugOf(cwd), `${thread}.jsonl`);
    const busy = runs.busy(thread);
    if (!existsSync(file)) {
      if (busy) return { status: "running", busy, messages: [] };
      throw new HarnessError("Claude Code session not found.", "thread_not_found");
    }
    const lines = await readLines(file);
    const messages: Thread["messages"] = [];
    const byMsgId = new Map<string, Thread["messages"][number]>();
    let model = "";
    for (const l of lines) {
      if (l.isSidechain || l.isMeta) continue;
      if (l.type === "user") {
        const { text, files } = userText(l.message?.content);
        if (!text && !files.length) continue;
        if (/^<(command-|local-command|system-reminder)/.test(text)) continue;
        messages.push({ id: l.uuid, role: "user", text, files });
      } else if (l.type === "assistant") {
        model = l.message?.model || model;
        const text = (l.message?.content ?? []).filter((b: any) => b?.type === "text").map((b: any) => b.text).join("\n\n");
        if (!text) continue;
        const key = l.message?.id ?? l.uuid;
        const prev = byMsgId.get(key);
        if (prev) prev.text += "\n\n" + text;
        else {
          const m = { id: l.uuid, role: "assistant" as const, text };
          byMsgId.set(key, m);
          messages.push(m);
        }
      }
    }
    const error = runs.error(thread);
    return {
      status: busy ? "running" : error ? "failed" : "idle",
      busy,
      waiting: error ? `Claude Code: ${error}` : "",
      model,
      messages: messages.slice(-80),
    };
  },

  listModels() {
    return [
      { id: "claude-opus-5-5", label: "Opus 5.5", group: "Claude", favorite: true },
      { id: "claude-sonnet-5-5", label: "Sonnet 5.5", group: "Claude" },
      { id: "claude-fable-5-2", label: "Fable 5.2", group: "Claude" },
      { id: "claude-haiku-5-5", label: "Haiku 5.5", group: "Claude" },
    ];
  },

  async startThread(config: Config, { project, message, files = [], model }: any) {
    const cwd = resolveDir(project === NO_PROJECT ? config.folder : project);
    const id = randomUUID();
    startRun(id, ["--session-id", id, ...(model ? ["--model", model] : [])], cwd, message, files, config);
    return id;
  },

  async send(config: Config, { thread, project, message, files = [] }: any) {
    if (runs.busy(thread)) throw new HarnessError("Claude Code is still working on this conversation. Wait for it to finish.");
    const cwd = resolveDir(project === NO_PROJECT ? config.folder : project);
    startRun(thread, ["--resume", thread], cwd, message, files, config);
  },
};
