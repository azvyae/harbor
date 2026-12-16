/**
 * Amp (https://ampcode.com), driven through its CLI:
 *   amp threads list --json            conversations
 *   amp threads export <id>            a conversation as JSON
 *   amp -x --stream-json ...           start one (execute mode)
 *   amp threads continue <id> -x ...   reply
 * Sign-in is the CLI's own (`amp login` or AMP_API_KEY).
 */
import { basename } from "node:path";
import { HarnessError, type InFile, Runs, type Thread, eachLine, findBin, inlineFiles, isImage, resolveDir, run, ENV, expand } from "./util";

export const NO_PROJECT = "__none__";
type Config = { folders?: string[]; folder?: string };

const runs = new Runs();
const amp = () => findBin("amp", "AMP_BIN");

async function ampJson(args: string[], cwd?: string) {
  const r = await run([amp(), ...args], { cwd, timeoutMs: 60_000 });
  if (r.code !== 0) {
    const err = (r.stderr || r.stdout).trim();
    if (/api key|log ?in|unauthori/i.test(err)) throw new HarnessError("Amp isn't signed in. Run `amp login` in a terminal.", "auth");
    if (/not found|no such thread|404/i.test(err)) throw new HarnessError(err, "thread_not_found");
    throw new HarnessError(`amp ${args[0]} ${args[1] ?? ""} failed: ${err.slice(0, 300)}`);
  }
  return JSON.parse(r.stdout);
}

const textOf = (content: unknown): string => {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter((b: any) => b?.type === "text" && typeof b.text === "string")
    .map((b: any) => b.text)
    .join("\n\n");
};

function stdinMessage(message: string, files: InFile[]) {
  const content: any[] = [{ type: "text", text: inlineFiles(message, files) }];
  for (const f of files.filter(isImage)) content.push({ type: "image", source: { type: "base64", media_type: f.mime, data: f.data } });
  return JSON.stringify({ type: "user", message: { role: "user", content } }) + "\n";
}

/** Runs one execute-mode turn in the background; resolves with the thread id once Amp reports it. */
function startRun(args: string[], cwd: string, message: string, files: InFile[], known?: string): Promise<string> {
  const proc = Bun.spawn([amp(), ...args, "--execute", "--stream-json", "--stream-json-input"], {
    cwd,
    env: ENV,
    stdin: new Blob([stdinMessage(message, files)]),
    stdout: "pipe",
    stderr: "pipe",
  });
  if (known) runs.start(known);
  return new Promise((resolve, reject) => {
    let id = known;
    let failure = "";
    if (id) resolve(id);
    const timer = setTimeout(() => !id && reject(new HarnessError("Amp didn't start the thread in time.")), 90_000);
    eachLine(proc.stdout, (msg) => {
      if (!id && msg.session_id) {
        id = msg.session_id as string;
        runs.start(id);
        clearTimeout(timer);
        resolve(id);
      }
      if (msg.type === "result" && msg.is_error) failure = msg.error || "Amp stopped with an error.";
    }).finally(async () => {
      const code = await proc.exited;
      const stderr = await new Response(proc.stderr).text();
      if (!failure && code !== 0) failure = stderr.trim().slice(0, 400) || `amp exited with ${code}`;
      if (id) runs.finish(id, failure || undefined);
      else {
        clearTimeout(timer);
        reject(new HarnessError(/api key|log ?in/i.test(failure) ? "Amp isn't signed in. Run `amp login` in a terminal." : failure, /api key|log ?in/i.test(failure) ? "auth" : "error"));
      }
    });
  });
}

export const ampHarness = {
  async check() {
    await ampJson(["threads", "list", "--json", "--limit", "1"]);
    return { ok: true };
  },

  listProjects(config: Config) {
    return [{ id: NO_PROJECT, title: "No project" }, ...(config.folders ?? []).map(expand).map((f) => ({ id: f, title: basename(f) || f }))];
  },

  async listThreads(_config: Config) {
    const data = await ampJson(["threads", "list", "--json", "--limit", "50"]);
    const list: any[] = Array.isArray(data) ? data : (data.threads ?? data.items ?? []);
    return list.map((t) => {
      const id = t.id ?? t.threadID ?? t.thread_id;
      return { id, title: t.title || t.name || "Untitled", busy: runs.busy(id) };
    });
  },

  async readThread(_config: Config, { thread }: { thread: string }): Promise<Thread> {
    const busy = runs.busy(thread);
    let data: any;
    try {
      data = await ampJson(["threads", "export", thread]);
    } catch (e) {
      if (busy) return { status: "running", busy, messages: [], link: `https://ampcode.com/threads/${thread}` };
      throw e;
    }
    const raw: any[] = data.messages ?? data.thread?.messages ?? [];
    const messages = raw
      .map((m, i) => ({ id: String(m.id ?? m.messageId ?? i), role: m.role === "user" ? "user" : "assistant", text: textOf(m.content).trim() }))
      .filter((m) => m.text) as Thread["messages"];
    const error = runs.error(thread);
    return {
      status: busy ? "running" : error ? "failed" : "idle",
      busy,
      waiting: error ? `Amp: ${error}` : "",
      model: data.agentMode ?? data.mode ?? data.env?.initial?.agentMode ?? "",
      link: `https://ampcode.com/threads/${thread}`,
      messages,
    };
  },

  listModels() {
    return ["low", "medium", "high", "ultra"].map((m) => ({ id: m, label: m[0].toUpperCase() + m.slice(1), group: "Mode", favorite: m === "medium" }));
  },

  async startThread(config: Config, { project, message, files = [], model }: any) {
    const cwd = resolveDir(project === NO_PROJECT ? config.folder : project);
    const title = message.trim().split("\n")[0].slice(0, 60) || "Harbor";
    return startRun(["--no-archive-after-execute", "--title", title, ...(model ? ["--mode", model] : [])], cwd, message, files);
  },

  async send(config: Config, { thread, project, message, files = [] }: any) {
    if (runs.busy(thread)) throw new HarnessError("Amp is still working on this thread. Wait for it to finish.");
    const cwd = resolveDir(project === NO_PROJECT ? config.folder : project);
    await startRun(["threads", "continue", thread], cwd, message, files, thread);
  },
};
