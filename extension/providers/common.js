// Shared pieces of the harness provider interface.
//
// A provider is an object with:
//   id, label, defaultUrl, signInLabel?, signInHelp?, passwordLabel?
//   isSignedIn(), signIn()?, signOut()?
//   listProjects()                -> [{ id, title }]   (first entry is NO_PROJECT)
//   listThreads(projectId)        -> [{ id, title, busy, locked? }]
//     locked: { note, link } when Harbor may read but not write; the panel then
//     sends to a new conversation that links back to this one
//   readThread(threadId, projectId) -> { status, busy, waiting, model, link, messages: [{ id, role, text }] }
//   maxFiles, maxFileBytes(file)
//   listModels()?                 -> [{ id, label, group, favorite }]
//   startThread(projectId, message, files?, modelId?, context?) -> threadId    (files: File[])
//   send(threadId, message, projectId, files?, context?)
// The panel adds the shared page to the message itself. Terminal harnesses get it
// apart, as context, because page text must never be typed into a shell.

export const NO_PROJECT = "__none__";

export class AuthRequired extends Error {}

// The user gave Harbor less access than this conversation runs with.
export class AccessLimit extends Error {}

// The conversation was deleted on the harness side; the panel clears it.
export class ThreadGone extends Error {}

export async function getUrl(id, fallback) {
  const key = `url:${id}`;
  const stored = (await chrome.storage.local.get(key))[key];
  return (stored || fallback).replace(/\/+$/, "");
}

export function friendlyFetchError(e, label) {
  return e instanceof TypeError ? new Error(`Can't reach ${label}. Is it running?`) : e;
}
