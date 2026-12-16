// T3 Code provider: an MCP client for T3 Code's own server (/mcp on its origin),
// signed in with the standard MCP OAuth flow (dynamic registration + PKCE via chrome.identity).
import { AccessLimit, AuthRequired, NO_PROJECT, ThreadGone, getUrl } from "./common.js";

export const DEFAULT_T3_URL = "http://127.0.0.1:3773";
const SCOPES = "orchestration:read orchestration:operate";
const PROTOCOL = "2025-06-18";

const getT3Url = () => getUrl("t3", DEFAULT_T3_URL);

const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const randomString = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));

async function getJson(url, init) {
  const res = await fetch(url, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error_description || body.error || `${url} failed (${res.status})`);
  return body;
}

async function loadAuth(base) {
  const { t3Auth } = await chrome.storage.local.get("t3Auth");
  return t3Auth?.base === base ? t3Auth : null;
}

export async function isSignedIn() {
  const auth = await loadAuth(await getT3Url());
  return !!auth?.accessToken && (!auth.expiresAt || auth.expiresAt > Date.now() + 30_000);
}

/** Interactive sign-in. T3 Code shows its approval page; the user approves or enters a pairing code. */
export async function signIn() {
  const base = await getT3Url();
  const meta = await getJson(`${base}/.well-known/oauth-authorization-server`);
  const redirectUri = chrome.identity.getRedirectURL("t3");

  let auth = await loadAuth(base);
  let clientId = auth?.clientId;
  if (!clientId) {
    const reg = await getJson(meta.registration_endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        client_name: "Harbor",
        redirect_uris: [redirectUri],
        grant_types: ["authorization_code"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
      }),
    });
    clientId = reg.client_id;
  }

  const verifier = randomString(48);
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const state = randomString(16);
  const url = new URL(meta.authorization_endpoint);
  Object.entries({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    code_challenge: challenge,
    code_challenge_method: "S256",
    state,
    scope: SCOPES,
    resource: `${base}/mcp`,
  }).forEach(([k, v]) => url.searchParams.set(k, v));

  const returned = new URL(await chrome.identity.launchWebAuthFlow({ url: url.href, interactive: true }));
  if (returned.searchParams.get("error")) throw new Error(returned.searchParams.get("error_description") || returned.searchParams.get("error"));
  if (returned.searchParams.get("state") !== state) throw new Error("Sign-in was interrupted (state mismatch). Try again.");

  const token = await getJson(meta.token_endpoint, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: returned.searchParams.get("code"),
      redirect_uri: redirectUri,
      client_id: clientId,
      code_verifier: verifier,
      resource: `${base}/mcp`,
    }),
  });

  auth = {
    base,
    clientId,
    accessToken: token.access_token,
    expiresAt: token.expires_in ? Date.now() + token.expires_in * 1000 : null,
    revocationEndpoint: meta.revocation_endpoint,
  };
  await chrome.storage.local.set({ t3Auth: auth });
  session = null;
}

export async function signOut() {
  const auth = await loadAuth(await getT3Url());
  if (auth?.revocationEndpoint && auth.accessToken) {
    fetch(auth.revocationEndpoint, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token: auth.accessToken, client_id: auth.clientId }),
    }).catch(() => {});
  }
  await chrome.storage.local.set({ t3Auth: auth ? { base: auth.base, clientId: auth.clientId } : null });
  session = null;
}

// ---------- MCP over Streamable HTTP ----------

let session = null; // { base, token, id }
let rpcId = 1;

/** Read a JSON-RPC reply from a JSON or SSE response. */
async function readReply(res, id) {
  const type = res.headers.get("content-type") || "";
  if (type.includes("text/event-stream")) {
    const text = await res.text();
    for (const event of text.split(/\r?\n\r?\n/)) {
      const data = event
        .split(/\r?\n/)
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).trimStart())
        .join("\n");
      if (!data) continue;
      const msg = JSON.parse(data);
      if (msg.id === id) return msg;
    }
    throw new Error("T3 Code closed the stream without replying.");
  }
  return res.json();
}

async function post(s, body) {
  const headers = {
    authorization: `Bearer ${s.token}`,
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    "mcp-protocol-version": PROTOCOL,
  };
  if (s.id) headers["mcp-session-id"] = s.id;
  const res = await fetch(`${s.base}/mcp`, { method: "POST", headers, body: JSON.stringify(body) });
  if (res.status === 401) {
    await signOut();
    throw new AuthRequired("Your T3 Code sign-in expired. Sign in again.");
  }
  if (res.status === 403) {
    const detail = await res.text().catch(() => "");
    throw new Error(`T3 Code refused the request (403)${detail ? `: ${detail.slice(0, 200)}` : ""}. Reload the extension and try again.`);
  }
  return res;
}

async function openSession() {
  // Make sure the service worker's Origin-stripping rule is in place first.
  await chrome.runtime.sendMessage({ type: "sync-rules" }).catch(() => {});
  const base = await getT3Url();
  const auth = await loadAuth(base);
  if (!auth?.accessToken) throw new AuthRequired("Sign in to T3 Code.");
  const s = { base, token: auth.accessToken, id: null };
  const id = rpcId++;
  const res = await post(s, {
    jsonrpc: "2.0",
    id,
    method: "initialize",
    params: { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: "harbor", version: chrome.runtime.getManifest().version } },
  });
  if (!res.ok) throw new Error(`T3 Code MCP initialize failed (${res.status})`);
  s.id = res.headers.get("mcp-session-id");
  const reply = await readReply(res, id);
  if (reply.error) throw new Error(reply.error.message);
  await post(s, { jsonrpc: "2.0", method: "notifications/initialized" });
  return s;
}

/** T3 Code's tools answer errors as JSON: { code, message }. */
export function t3Error(text) {
  let code = "";
  let message = text;
  try {
    ({ code = "", message = text } = JSON.parse(text));
  } catch {}
  if (/thread_not_found/.test(text)) return new ThreadGone(message);
  if (code === "runtime_mode_escalation_denied") return new AccessLimit(message);
  return new Error(message);
}

/** Call one of T3 Code's MCP tools and return its parsed JSON (or text). */
export async function callT3(name, args = {}, retried = false) {
  try {
    session ??= await openSession();
  } catch (e) {
    session = null;
    if (e instanceof TypeError) throw new Error("Can't reach T3 Code. Is the app running?");
    throw e;
  }
  const id = rpcId++;
  let res;
  try {
    res = await post(session, { jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } });
  } catch (e) {
    session = null;
    if (e instanceof TypeError) throw new Error("Can't reach T3 Code. Is the app running?");
    throw e;
  }
  if (res.status === 404 && !retried) {
    session = null; // MCP session expired on the server
    return callT3(name, args, true);
  }
  if (!res.ok) throw new Error(`T3 Code returned ${res.status}`);
  const reply = await readReply(res, id);
  if (reply.error) throw t3Error(reply.error.message ?? `${name} failed`);
  const result = reply.result ?? {};
  const textPart = (result.content ?? []).find((c) => c.type === "text")?.text ?? "";
  if (result.isError) throw t3Error(textPart || `${name} failed`);
  if (result.structuredContent) return result.structuredContent;
  try {
    return JSON.parse(textPart);
  } catch {
    return textPart;
  }
}

// ---------- provider interface (see common.js) ----------

const BUSY = new Set(["preparing", "queued", "starting", "running"]);
const IMAGE_MIME = /^image\/(gif|jpeg|png|webp)$/;

/** Upload files through T3 Code's signed upload URLs; returns attachment refs for a message. */
async function uploadFiles(files) {
  const out = [];
  for (const file of files) {
    const type = IMAGE_MIME.test(file.type) ? "image" : "file";
    const mimeType = file.type || "application/octet-stream";
    const up = await callT3("t3_attachment_prepare_upload", { upload: { type, name: file.name, mimeType, sizeBytes: file.size } });
    const url = up.uploadUrl ?? (await getT3Url()) + up.relativeUrl;
    const res = await fetch(url, { method: "POST", headers: { "content-type": mimeType }, body: file });
    if (!res.ok) throw new Error(`Uploading ${file.name} failed (${res.status}).`);
    out.push({ type, id: up.attachmentId, name: file.name, mimeType, sizeBytes: file.size });
  }
  return out;
}

/** Access levels on T3 Code's approval page, lowest first. A thread can only be written to from the same level or above. */
const MODES = ["approval-required", "auto-accept-edits", "auto", "full-access"];
const MODE_LABELS = ["Supervised", "Auto-accept edits", "Auto", "Full access"];

/** T3 Code doesn't say which level the user picked until it refuses something, so remember it from there. */
async function noteAccess(error) {
  const access = /above this caller's ([\w-]+)\//.exec(error.message)?.[1];
  const { t3Auth } = await chrome.storage.local.get("t3Auth");
  if (MODES.includes(access) && t3Auth) await chrome.storage.local.set({ t3Auth: { ...t3Auth, access } });
}

function lockOf(thread, access) {
  const mine = MODES.indexOf(access);
  const its = MODES.indexOf(thread.runtimeMode);
  if (mine < 0 || its <= mine) return undefined;
  return { note: `This conversation runs in ${MODE_LABELS[its]} and you gave Harbor ${MODE_LABELS[mine]}. Your message starts a new one that links back here.`, link: thread.link };
}

const isScratch = (p) => p.title === "No project" || /\/\.t3\/scratch\/?$/.test(p.workspaceRoot ?? "");
let scratchProjectId = null;

export const t3Provider = {
  id: "t3",
  label: "T3 Code",
  defaultUrl: DEFAULT_T3_URL,
  signInLabel: "Sign in to T3 Code",
  signInHelp: "Run <code>t3 auth pairing create</code> in a terminal, then paste the code on the page that opens. Pick any access there; Harbor stays within it.",
  isSignedIn,
  signIn,
  signOut,

  async listProjects() {
    const { projects = [] } = await callT3("t3_project_list", { limit: 100 });
    scratchProjectId = projects.find(isScratch)?.id ?? null;
    const real = projects
      .filter((p) => !isScratch(p) && !p.archivedAt && !p.deletedAt)
      .sort((a, b) => (b.pinnedAt ? 1 : 0) - (a.pinnedAt ? 1 : 0))
      .map((p) => ({ id: p.id, title: `${p.pinnedAt ? "★ " : ""}${p.title}` }));
    return [{ id: NO_PROJECT, title: "No project" }, ...real];
  },

  async listThreads(projectId) {
    const id = projectId === NO_PROJECT ? scratchProjectId : projectId;
    if (!id) return [];
    const { threads = [] } = await callT3("t3_thread_list", { projectId: id, limit: 50 });
    const { t3Auth } = await chrome.storage.local.get("t3Auth");
    return threads.map((t) => ({ id: t.threadId, title: t.title, busy: BUSY.has(t.status), locked: lockOf(t, t3Auth?.access) }));
  },

  async readThread(threadId) {
    const data = await callT3("t3_thread_read", { threadId, view: "messages", limit: 60, maxCharsPerItem: 20000 });
    const t = data.thread;
    const waiting = t.pendingRequestCount > 0 || t.waitingForInput || t.status === "waiting";
    return {
      status: waiting ? "waiting for you" : t.status,
      busy: BUSY.has(t.status),
      waiting,
      model: t.model ?? "",
      link: /\]\(([^)]+)\)/.exec(t.link ?? "")?.[1] ?? null,
      messages: (data.items ?? [])
        .filter((i) => i.type === "user_message" || i.type === "assistant_message")
        .sort((a, b) => a.position - b.position)
        .map((i) => ({
          id: i.itemId,
          role: i.type === "user_message" ? "user" : "assistant",
          text: i.text ?? "",
          files: (i.attachments ?? []).map((a) => a.name).filter(Boolean),
        })),
    };
  },

  maxFiles: 8,
  maxFileBytes: (file) => (IMAGE_MIME.test(file.type) ? 10 * 1024 * 1024 : 50 * 1024 * 1024),

  /** Models from enabled T3 providers, favorites first. ids are "instance::model". */
  async listModels() {
    const caps = await callT3("orchestrator_capabilities", {});
    const out = [];
    for (const p of caps.providers ?? []) {
      if ((p.constraints ?? []).some((c) => /disabled/i.test(c))) continue;
      for (const m of p.models ?? [])
        out.push({ id: `${p.providerInstanceId}::${m.id}`, label: m.label || m.id, group: p.displayName, favorite: !!m.favorite });
    }
    return out.sort((a, b) => Number(b.favorite) - Number(a.favorite));
  },

  async startThread(projectId, message, files = [], modelId) {
    const title = (message || files[0]?.name || "New conversation").split("\n")[0].slice(0, 60);
    const target = projectId === NO_PROJECT ? { scratch: true } : { projectId };
    const attachments = await uploadFiles(files);
    const res = await callT3("t3_thread_launch", {
      title,
      ...(message ? { message } : {}),
      ...(attachments.length ? { attachments } : {}),
      generateTitle: true,
      ...target,
      ...(modelId ? { modelSelection: { instanceId: modelId.split("::")[0], model: modelId.split("::").slice(1).join("::") } } : {}),
      clientRequestId: crypto.randomUUID(),
    });
    return res?.threadId ?? res?.thread?.threadId;
  },

  async send(threadId, message, _projectId, files = []) {
    try {
      if (!files.length) return void (await callT3("t3_thread_send", { threadId, message, mode: "auto" }));
      const attachments = await uploadFiles(files);
      await callT3("t3_thread_send_attachments", { threadId, attachments, ...(message ? { message } : {}) });
    } catch (e) {
      if (e instanceof AccessLimit) await noteAccess(e);
      throw e;
    }
  },
};
