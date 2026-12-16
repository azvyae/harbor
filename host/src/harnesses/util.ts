import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";

/**
 * Chrome starts the native host with a bare environment, so CLIs installed by
 * version managers or per-user installers are often missing from PATH. Look in
 * the usual places too.
 */
const home = homedir();
const EXTRA_DIRS = [
  join(home, ".local/bin"),
  join(home, ".amp/bin"),
  join(home, ".bun/bin"),
  join(home, ".cargo/bin"),
  join(home, ".proto/shims"),
  join(home, ".proto/bin"),
  join(home, ".local/share/mise/shims"),
  join(home, ".volta/bin"),
  join(home, ".npm-global/bin"),
  join(home, ".claude/local"),
  "/opt/homebrew/bin",
  "/usr/local/bin",
  "/usr/bin",
  "/bin",
];

export const PATH = [...new Set([...(process.env.PATH ?? "").split(delimiter).filter(Boolean), ...EXTRA_DIRS])].join(delimiter);
export const ENV = { ...process.env, PATH } as Record<string, string>;

export class HarnessError extends Error {
  constructor(
    message: string,
    public code = "error",
  ) {
    super(message);
  }
}

const binCache = new Map<string, string>();
export function findBin(name: string, envVar?: string): string {
  const override = envVar && process.env[envVar];
  if (override) return override;
  const hit = binCache.get(name);
  if (hit) return hit;
  for (const dir of PATH.split(delimiter)) {
    const p = join(dir, name);
    if (existsSync(p)) {
      binCache.set(name, p);
      return p;
    }
  }
  throw new HarnessError(`Can't find \`${name}\`. Install it, or set ${envVar ?? "PATH"} and run host/install.sh again.`, "not_installed");
}

export async function run(cmd: string[], opts: { cwd?: string; input?: string; timeoutMs?: number } = {}) {
  const proc = Bun.spawn(cmd, {
    cwd: opts.cwd,
    env: ENV,
    stdin: opts.input === undefined ? "ignore" : new Blob([opts.input]),
    stdout: "pipe",
    stderr: "pipe",
  });
  const timer = setTimeout(() => proc.kill(), opts.timeoutMs ?? 30_000);
  const [stdout, stderr, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
  clearTimeout(timer);
  return { stdout, stderr, code };
}

/** Expand a leading ~ in a folder the user typed. */
export const expand = (dir: string) => (dir.startsWith("~") ? join(home, dir.slice(1)) : dir).replace(/\/+$/, "") || "/";

/** Resolve a folder the user typed: expands ~ and checks it exists. */
export function resolveDir(dir?: string | null): string {
  if (!dir) return home;
  const p = expand(dir);
  if (!existsSync(p)) throw new HarnessError(`Folder not found: ${dir}`);
  return p;
}

export const HOME = home;

/** Uploaded file from the side panel. */
export type InFile = { name: string; mime: string; data: string /* base64 */ };

export const isImage = (f: InFile) => /^image\/(png|jpe?g|gif|webp)$/.test(f.mime);

/** Text files get pasted into the prompt; binary ones are named only. */
export function inlineFiles(message: string, files: InFile[]): string {
  const parts = [message];
  for (const f of files) {
    if (isImage(f)) continue;
    const bytes = Buffer.from(f.data, "base64");
    const text = bytes.toString("utf8");
    if (text.includes("\u0000") || bytes.length > 200_000) parts.push(`\n[Attached ${f.name} (${f.mime}, ${bytes.length} bytes) can't be shown as text.]`);
    else parts.push(`\n\n<file name="${f.name}">\n${text}\n</file>`);
  }
  return parts.join("");
}

/** Last N chars, cut at a line start. */
export function tail(text: string, max: number) {
  if (text.length <= max) return text;
  const cut = text.slice(-max);
  const nl = cut.indexOf("\n");
  return nl >= 0 ? cut.slice(nl + 1) : cut;
}

export type Message = { id: string; role: "user" | "assistant"; text: string; files?: string[] };
export type Thread = {
  status: string;
  busy: boolean;
  waiting?: string;
  model?: string;
  link?: string;
  messages: Message[];
  terminal?: string;
  error?: string;
};

/**
 * Background runs of CLI agents (one per thread). The host lives as long as
 * Chrome, so a run keeps going when the side panel closes.
 */
export class Runs {
  private runs = new Map<string, { error?: string; done: boolean }>();
  start(id: string) {
    this.runs.set(id, { done: false });
  }
  finish(id: string, error?: string) {
    this.runs.set(id, { done: true, error });
  }
  busy(id: string) {
    const r = this.runs.get(id);
    return !!r && !r.done;
  }
  error(id: string) {
    return this.runs.get(id)?.error;
  }
}

/** Reads stream-json lines (Claude Code / Amp format) from a process. */
export async function eachLine(stream: ReadableStream<Uint8Array>, fn: (obj: any) => void) {
  const dec = new TextDecoder();
  let buf = "";
  for await (const chunk of stream as any) {
    buf += dec.decode(chunk, { stream: true });
    let i: number;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      try {
        fn(JSON.parse(line));
      } catch {}
    }
  }
}
