// Decides what a network response is, and which finds are worth showing. Pure functions, no browser calls.

const VIDEO = new Set(["mp4", "m4v", "webm", "mkv", "mov", "avi", "flv", "ogv", "3gp", "mpg", "mpeg", "wmv"]);
const AUDIO = new Set(["mp3", "m4a", "aac", "ogg", "oga", "opus", "wav", "flac", "weba", "wma", "mka"]);
const TS = new Set(["ts", "m2ts", "mts"]);
const PIECE = new Set(["m4s", "m4f", "cmfv", "cmfa"]);
const TYPE_EXT = {
  "video/mp4": "mp4", "video/webm": "webm", "video/x-matroska": "mkv", "video/quicktime": "mov", "video/ogg": "ogv",
  "video/x-flv": "flv", "video/3gpp": "3gp", "video/mp2t": "ts", "audio/mpeg": "mp3", "audio/mp3": "mp3",
  "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/aac": "aac", "audio/ogg": "ogg", "audio/webm": "weba",
  "audio/wav": "wav", "audio/x-wav": "wav", "audio/flac": "flac", "audio/x-flac": "flac",
};

export function urlName(url) {
  try {
    const last = new URL(url).pathname.split("/").filter(Boolean).pop() ?? "";
    try {
      return decodeURIComponent(last);
    } catch {
      return last;
    }
  } catch {
    return "";
  }
}

export const extOf = (name) => /\.([a-z0-9]{2,5})$/i.exec(name)?.[1].toLowerCase() ?? "";

/** @returns {{kind: "hls"|"dash"|"file"|"ts"|"piece", ext: string, media: "video"|"audio"} | null} */
export function classify(url, contentType = "") {
  const type = contentType.split(";")[0].trim().toLowerCase();
  const ext = extOf(urlName(url));
  if (/mpegurl/.test(type) || ext === "m3u8") return { kind: "hls", ext: "mp4", media: "video" };
  if (type === "application/dash+xml" || ext === "mpd") return { kind: "dash", ext: "mp4", media: "video" };
  const opaque = !type || /^(application|binary)\/(octet-stream|force-download|x-download)$/.test(type);
  const av = /^(video|audio)\//.exec(type)?.[1];
  if (!av && !opaque) return null; // web pages, scripts (TypeScript is .ts too), images
  if (/iso\.segment/.test(type) || PIECE.has(ext)) return { kind: "piece", ext, media: av ?? "video" };
  if (type === "video/mp2t" || TS.has(ext)) return { kind: "ts", ext: "ts", media: "video" };
  if (av) {
    const known = VIDEO.has(ext) || AUDIO.has(ext);
    return { kind: "file", ext: known ? ext : TYPE_EXT[type] ?? (av === "audio" ? "mp3" : "mp4"), media: av };
  }
  if (VIDEO.has(ext)) return { kind: "file", ext, media: "video" };
  if (AUDIO.has(ext)) return { kind: "file", ext, media: "audio" };
  return null;
}

/** Players fetch streams in hundreds of pieces. Hide pieces and playlists that belong to something already listed. */
export function visible(items, hasPlayerStream) {
  const children = new Set(items.flatMap((i) => i.info?.children ?? []));
  const seen = new Set(); // the same playlist, fetched and then handed to the player as a blob
  const listed = items.filter(
    (i) => (i.kind === "hls" || i.kind === "dash") && !children.has(i.url) && !i.info?.error && !(i.info?.same && (seen.has(i.info.same) || !seen.add(i.info.same))),
  );
  const streaming = listed.length > 0 || hasPlayerStream;
  const loose = items.filter((i) => i.kind === "ts");
  const blobs = new Set(items.filter((i) => i.kind === "blob").map((i) => i.size)); // fetched by a script, then played as a blob
  return [
    ...listed,
    ...items.filter((i) => i.kind === "blob" || (i.kind === "file" && (i.via !== "script" || (!streaming && !(i.size && blobs.has(i.size)))))),
    ...(streaming || loose.length > 2 ? [] : loose),
  ].sort((a, b) => b.at - a.at);
}

/** Size of the whole file from a full or partial response. */
export function totalSize(headers) {
  const range = /\/(\d+)\s*$/.exec(headers["content-range"] ?? "");
  const size = Number(range ? range[1] : headers["content-length"]);
  return Number.isFinite(size) && size > 0 ? size : null;
}

export function dispositionName(value = "") {
  const star = /filename\*\s*=\s*[^']*'[^']*'([^;]+)/i.exec(value);
  if (star) {
    try {
      return decodeURIComponent(star[1].trim());
    } catch {}
  }
  return /filename\s*=\s*(?:"([^"]+)"|([^;]+))/i.exec(value)?.slice(1).find(Boolean)?.trim() ?? "";
}

/** A name every file system takes. */
export function safeName(name, fallback = "media") {
  const clean = name
    .normalize("NFC")
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\ufeff]/g, "")
    .replace(/[\\/:*?"<>|~]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[.\s]+|[.\s]+$/g, "");
  return [...clean].slice(0, 120).join("").trim() || fallback;
}
