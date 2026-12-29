/**
 * Files an agent puts into a page with upload_file. The agent names paths; this program checks and reads them, and
 * hands the extension one piece at a time. The extension never gets to name a path itself: it only knows the ids of
 * the files of the call it is working on.
 */
import { accessSync, constants, realpathSync, statSync } from "node:fs";
import { open } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, isAbsolute, join } from "node:path";

/** A message to the browser can hold 1 MB, and base64 takes a third more. */
const PIECE = 720 * 1024;
const MAX_TOTAL = 1024 ** 3;

// A page can trick an agent into sending what it shouldn't, so keys, passwords and browser profiles never leave.
const SECRET_FOLDER =
  /\/(\.ssh|\.gnupg|\.aws|\.azure|\.kube|\.docker|\.password-store|\.mozilla|\.thunderbird|keyrings|Keychains|\.config\/(google-chrome[^/]*|chromium|BraveSoftware|microsoft-edge[^/]*|vivaldi|gh|gcloud|op)|Application Support\/(Google|Chromium|BraveSoftware|Microsoft Edge|Vivaldi|Firefox))\//i;
const SECRET_NAME = /^(\.env(\..+)?|\.netrc|\.npmrc|\.pypirc|\.git-credentials|\.pgpass|id_(rsa|dsa|ecdsa|ed25519)|.+\.(pem|key|p12|pfx|jks|keystore|kdbx|agekey))$/i;

type Picked = { id: string; name: string; type: string; size: number };
const paths = new Map<string, string>(); // id -> path, while the call that named it runs

/** Checks the paths of one call. Throws a sentence for the agent when one can't be used. */
export function pickFiles(list: unknown): Picked[] {
  if (!Array.isArray(list) || !list.length) throw new Error("upload_file needs at least one file.");
  let total = 0;
  const picked = list.map((given) => {
    const named = String(given).replace(/^~(?=\/)/, homedir());
    if (!isAbsolute(named)) throw new Error(`${given} isn't an absolute path. Give the whole path, such as ${join(homedir(), "Pictures/photo.jpg")}.`);
    let path: string;
    try {
      path = realpathSync(named);
      accessSync(path, constants.R_OK);
    } catch {
      throw new Error(`There is no readable file at ${given}.`);
    }
    const info = statSync(path);
    if (!info.isFile()) throw new Error(`${given} is a folder or a device, not a file.`);
    if (SECRET_FOLDER.test(path) || SECRET_NAME.test(basename(path))) throw new Error(`${given} looks like a key, a password file or browser data. Harbor never uploads those. If the user really wants it on this page, they have to pick it themselves.`);
    total += info.size;
    return { path, name: basename(named), type: Bun.file(path).type.split(";")[0], size: info.size };
  });
  if (total > MAX_TOTAL) throw new Error("These files are larger than 1 GB together. Upload fewer at a time.");
  return picked.map(({ path, ...file }) => {
    const id = crypto.randomUUID();
    paths.set(id, path);
    return { id, ...file };
  });
}

/** The piece of a file that starts at offset, as base64. Empty past the end. */
export async function readPiece(id: string, offset: number): Promise<string> {
  const path = paths.get(id);
  if (!path) throw new Error("Unknown file.");
  const file = await open(path);
  try {
    const { buffer, bytesRead } = await file.read(Buffer.alloc(PIECE), 0, PIECE, offset);
    return buffer.subarray(0, bytesRead).toString("base64");
  } finally {
    await file.close();
  }
}

export const dropFiles = (files: Picked[] = []) => files.forEach((f) => paths.delete(f.id));
