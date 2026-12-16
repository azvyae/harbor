// Harnesses without an HTTP API (herdr, Amp, Claude Code). The side panel asks
// the service worker, which forwards to Harbor's native host (host/src/harnesses).
import { AuthRequired, NO_PROJECT, ThreadGone } from "./common.js";

const SETUP_CODES = new Set(["host", "auth", "not_installed", "unreachable"]);

/** Settings a local provider keeps in storage under cfg:<id>. */
export async function getConfig(id) {
  const key = `cfg:${id}`;
  return (await chrome.storage.local.get(key))[key] ?? {};
}

async function toPayload(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { name: file.name, mime: (file.type || "application/octet-stream").split(";")[0].trim(), data: btoa(binary) };
}

function makeLocal(def) {
  const rpc = async (method, params = {}) => {
    const config = await getConfig(def.id);
    const reply = await chrome.runtime.sendMessage({ type: "host-rpc", harness: def.id, method, config, params });
    if (!reply) throw new Error("Harbor's background worker didn't answer. Reload the extension.");
    if (reply.ok) return reply.result;
    if (reply.code === "thread_not_found") throw new ThreadGone(reply.error);
    if (SETUP_CODES.has(reply.code)) throw new AuthRequired(reply.error);
    throw new Error(reply.error || reply.message || `${def.label} failed`);
  };
  const files = (list) => Promise.all((list ?? []).map(toPayload));
  return {
    local: true,
    signInLabel: "Check again",
    maxFiles: 8,
    maxFileBytes: () => 20 * 1024 * 1024,
    ...def,
    async isSignedIn() {
      return true; // problems show up on the first call, with setup help
    },
    async signIn() {
      await rpc("check");
    },
    listProjects: () => rpc("listProjects"),
    listThreads: (project) => rpc("listThreads", { project }),
    readThread: (thread, project) => rpc("readThread", { thread, project }),
    listModels: () => rpc("listModels"),
    startThread: async (project, message, list, model) => rpc("startThread", { project, message, files: await files(list), model }),
    send: async (thread, message, project, list) => rpc("send", { thread, project, message, files: await files(list) }),
    keys: def.keys ? (thread, keys) => rpc("keys", { thread, keys }) : undefined,
  };
}

const FOLDERS = {
  key: "folders",
  label: "Project folders",
  kind: "lines",
  placeholder: "~/code/my-app\n~/code/other",
  help: "One per line. They show up as projects.",
};
const FOLDER = { key: "folder", label: "Folder for “No project”", kind: "text", placeholder: "~ (home)" };

export const herdrProvider = makeLocal({
  id: "herdr",
  label: "herdr",
  terminal: true,
  keys: true,
  noProjectLabel: "All workspaces",
  modelLabel: "Agent to start",
  signInHelp:
    "Harbor reaches herdr through its native host. Install it once with <code>host/install.sh</code>, then start herdr (<code>herdr</code>) in a terminal.",
  fields: [
    { key: "url", label: "Socket path", kind: "text", placeholder: "~/.config/herdr/herdr.sock" },
    { ...FOLDER, label: "Folder for new workspaces" },
  ],
});

export const ampProvider = makeLocal({
  id: "amp",
  label: "Amp",
  modelLabel: "Mode",
  signInHelp:
    "Harbor runs the <code>amp</code> CLI through its native host. Install the host once with <code>host/install.sh</code>, then run <code>amp login</code> in a terminal.",
  fields: [FOLDERS, FOLDER],
});

export const claudeProvider = makeLocal({
  id: "claude",
  label: "Claude Code",
  signInHelp:
    "Harbor runs the <code>claude</code> CLI through its native host. Install the host once with <code>host/install.sh</code>, and sign in to Claude Code in a terminal.",
  fields: [
    FOLDERS,
    FOLDER,
    {
      key: "permissionMode",
      label: "Permissions for replies",
      kind: "select",
      options: [
        ["acceptEdits", "Auto-accept file edits"],
        ["default", "Ask (anything needing approval is skipped)"],
        ["plan", "Plan only, no changes"],
        ["bypassPermissions", "Full access (no permission checks)"],
      ],
    },
  ],
});

export { NO_PROJECT };
