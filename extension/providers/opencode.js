// OpenCode provider: talks to `opencode serve` over its HTTP API.
// Auth is optional HTTP basic auth (OPENCODE_SERVER_PASSWORD, user "opencode" by default).
import { AuthRequired, NO_PROJECT, ThreadGone, friendlyFetchError, getUrl } from "./common.js";

export const DEFAULT_OPENCODE_URL = "http://127.0.0.1:4096";

async function request(path, { method = "GET", body, directory, query = {} } = {}) {
  const base = await getUrl("opencode", DEFAULT_OPENCODE_URL);
  const { "password:opencode": password = "", "username:opencode": username = "opencode" } = await chrome.storage.local.get([
    "password:opencode",
    "username:opencode",
  ]);
  const url = new URL(base + path);
  if (directory) url.searchParams.set("directory", directory);
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, String(v));
  const headers = {};
  if (body) headers["content-type"] = "application/json";
  if (password) headers.authorization = "Basic " + btoa(`${username}:${password}`);
  let res;
  try {
    res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  } catch (e) {
    throw friendlyFetchError(e, "OpenCode (start it with `opencode serve --port 4096`)");
  }
  if (res.status === 401) throw new AuthRequired("OpenCode needs its server password. Add it in ⚙.");
  if (res.status === 404 && /^\/session\/(?!status\b)[^/]+/.test(path)) throw new ThreadGone(`OpenCode session not found`);
  if (!res.ok) throw new Error(`OpenCode returned ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.status === 204 ? null : res.json();
}

// OpenCode parses data URLs as data:<type>;base64,…, so drop parameters like charset.
const mimeOf = (blob) => (blob.type || "application/octet-stream").split(";")[0].trim();

async function toDataUrl(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${mimeOf(blob)};base64,${btoa(binary)}`;
}

const basename = (p) => p.replace(/\/+$/, "").split("/").pop() || p;
const sessionDirs = new Map(); // sessionID -> directory, so session calls hit the right instance

export const opencodeProvider = {
  id: "opencode",
  label: "OpenCode",
  defaultUrl: DEFAULT_OPENCODE_URL,
  passwordLabel: "Server password (OPENCODE_SERVER_PASSWORD, if set)",

  async isSignedIn() {
    return true; // no sign-in step; a 401 asks for the password instead
  },

  async listProjects() {
    const projects = (await request("/project")) ?? [];
    const real = projects
      .filter((p) => p.worktree && p.worktree !== "/" && p.id !== "global")
      .map((p) => ({ id: p.worktree, title: p.name || basename(p.worktree) }));
    return [{ id: NO_PROJECT, title: "No project (server folder)" }, ...real];
  },

  async listThreads(projectId) {
    const directory = projectId === NO_PROJECT ? undefined : projectId;
    const [sessions, status] = await Promise.all([
      request("/session", { directory, query: { roots: true, limit: 50 } }),
      request("/session/status", { directory }).catch(() => ({})),
    ]);
    return (sessions ?? [])
      .sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0))
      .map((s) => {
        sessionDirs.set(s.id, s.directory);
        return { id: s.id, title: s.title || s.slug || "Untitled", busy: !!status?.[s.id] && status[s.id].type !== "idle" };
      });
  },

  async readThread(sessionId, projectId) {
    const directory = sessionDirs.get(sessionId) ?? (projectId === NO_PROJECT ? undefined : projectId);
    const [messages, status] = await Promise.all([
      request(`/session/${encodeURIComponent(sessionId)}/message`, { directory, query: { limit: 60 } }),
      request("/session/status", { directory }).catch(() => ({})),
    ]);
    const state = status?.[sessionId]?.type ?? "idle";
    const last = (messages ?? []).at(-1)?.info;
    const failed = last?.role === "assistant" && last.error;
    return {
      status: failed ? "failed" : state === "idle" ? "idle" : state === "retry" ? "retrying" : "running",
      busy: state !== "idle",
      waiting: false,
      model: last?.modelID ?? last?.model?.modelID ?? "",
      link: null,
      messages: (messages ?? []).map(({ info, parts = [] }) => ({
        id: info.id,
        role: info.role === "user" ? "user" : "assistant",
        text: parts
          .filter((p) => p.type === "text" && !p.synthetic && !p.ignored)
          .map((p) => p.text)
          .join("\n\n"),
        files: parts.filter((p) => p.type === "file").map((p) => p.filename || "file"),
      })),
    };
  },

  maxFiles: 8,
  maxFileBytes: () => 20 * 1024 * 1024,

  async startThread(projectId, message, files = []) {
    const directory = projectId === NO_PROJECT ? undefined : projectId;
    const title = (message || files[0]?.name || "New conversation").split("\n")[0].slice(0, 60);
    const session = await request("/session", { method: "POST", directory, body: { title } });
    sessionDirs.set(session.id, session.directory);
    await this.send(session.id, message, projectId, files);
    return session.id;
  },

  async send(sessionId, message, projectId, files = []) {
    const directory = sessionDirs.get(sessionId) ?? (projectId === NO_PROJECT ? undefined : projectId);
    const parts = message ? [{ type: "text", text: message }] : [];
    for (const file of files)
      parts.push({ type: "file", mime: mimeOf(file), filename: file.name, url: await toDataUrl(file) });
    await request(`/session/${encodeURIComponent(sessionId)}/prompt_async`, { method: "POST", directory, body: { parts } });
  },
};
