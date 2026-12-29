// The hidden page that does the work: it reads playlists, downloads streams, takes in recordings and builds the file.
// Files are written to the browser's private disk space, never held in memory, then handed to Chrome's downloads.
import { Net } from "./engine/net.js";
import { isMaster, isPlaylist, parseMaster, parseMedia } from "./engine/hls.js";
import { parseMpd } from "./engine/dash.js";
import { cut } from "./engine/mse.js";
import { blobToFile, hlsToFile, partsToOne } from "./engine/mux.js";

const tell = (message) => chrome.runtime.sendMessage({ to: "media", ...message }).catch(() => undefined);
// A promise, not a top-level await: the listeners below have to be there as soon as this page has loaded.
const root = (async () => {
  const folder = await navigator.storage.getDirectory();
  for await (const name of folder.keys()) await folder.removeEntry(name, { recursive: true }).catch(() => {}); // left over from a crash
  return folder;
})();

const jobs = new Map(); // id -> { abort, stop, folder, ... }
// media.js needs this to stay alive while there is work, and closes this page when there is none.
setInterval(() => tell({ type: "hold" }), 20_000);

chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  if (message.to !== "off") return;
  if (message.type === "inspect") {
    inspect(message.item).then(reply, (error) => reply({ error: error.message }));
    return true;
  }
  if (message.type === "run") run(message.job);
  if (message.type === "stop") jobs.get(message.id)?.stop();
  if (message.type === "cancel") jobs.get(message.id)?.abort.abort(new Error("Cancelled."));
  if (message.type === "release") release(message.id);
  reply(true);
});

// ---------- looking at a playlist ----------

async function read(item) {
  if (item.text) return { text: item.text, url: item.base };
  await tell({ type: "allow", url: item.url, headers: item.headers });
  return new Net({ signal: AbortSignal.timeout(15_000) }).text(item.url);
}

const quality = (v) => (v.audioOnly ? "Audio" : v.height ? `${v.height}p${v.fps > 30 ? v.fps : ""}` : "");

/** Names each quality; two with the same height also show their data rate. */
function choices(list, duration, extra = () => 0) {
  const labels = list.map(quality);
  return list.map((v, i) => ({
    ...v,
    label: labels[i] && labels.filter((l) => l === labels[i]).length === 1 ? labels[i] : [labels[i], v.bandwidth && `${(v.bandwidth / 1e6).toFixed(1)} Mbps`].filter(Boolean).join(" ") || "Original",
    size: duration && v.bandwidth ? ((v.bandwidth + extra(v)) * duration) / 8 : null,
  }));
}

async function inspect(item) {
  const { text, url } = await read(item);
  if (item.kind === "dash") {
    const mpd = parseMpd(text, url);
    const sound = mpd.audio[0]?.bandwidth ?? 0;
    return {
      live: mpd.live,
      duration: mpd.duration,
      locked: mpd.locked,
      hasAudio: mpd.audio.length > 0,
      variants: choices(mpd.video.length ? mpd.video : mpd.audio.map((a) => ({ ...a, audioOnly: true })), mpd.duration, () => (mpd.video.length ? sound : 0)).map(({ parts, ...v }) => v),
    };
  }
  if (!isPlaylist(text)) throw new Error("Not a playlist.");
  if (!isMaster(text)) {
    const { duration, live, locked, segments } = parseMedia(text, url);
    if (!segments.length && !live) throw new Error("Empty playlist.");
    return { duration, live, locked, hasAudio: true, variants: [], same: `${segments[0]} ${segments.length}` };
  }
  const master = parseMaster(text, url);
  if (!master.variants.length) throw new Error("Empty playlist.");
  const inner = await read({ url: master.variants[0].url, headers: item.headers });
  const { duration, live, locked } = parseMedia(inner.text, inner.url);
  return { duration, live, locked, hasAudio: true, children: master.children, variants: choices(master.variants, live ? 0 : duration) };
}

// ---------- jobs ----------

async function open(id) {
  const folder = await (await root).getDirectoryHandle(id, { create: true });
  return {
    folder,
    async file(name) {
      const handle = await folder.getFileHandle(name, { create: true });
      return { handle, writable: await handle.createWritable() };
    },
  };
}

/** Says which hosts a download needs, before it asks them for anything. */
function hostTeller(id) {
  const known = new Set();
  return async (urls) => {
    const before = known.size;
    for (const url of urls) if (/^https?:/.test(url)) known.add(new URL(url).hostname);
    if (known.size > before) await tell({ type: "hosts", id, hosts: [...known] });
  };
}

/** Sends progress at most four times a second, with the speed over the last three seconds. */
function reporter(id, net) {
  let last = 0;
  const state = { bytes: 0 };
  const seen = [];
  return (change) => {
    Object.assign(state, change);
    const now = Date.now();
    if (now - last < 250) return;
    last = now;
    seen.push([now, state.bytes]);
    while (seen.length > 2 && now - seen[0][0] > 3000) seen.shift();
    const [then, before] = seen[0];
    const speed = now > then ? Math.max(0, ((state.bytes - before) * 1000) / (now - then)) : 0;
    tell({ type: "progress", id, ...state, speed: state.stage ? 0 : speed, connections: state.stage ? 0 : net?.connections });
  };
}

async function run(job) {
  const abort = new AbortController();
  let ending = false;
  const entry = { abort, stop: () => (ending = true) };
  jobs.set(job.id, entry);
  const { signal } = abort;
  let bytes = 0;
  let total = 0; // of whole files, as they become known
  const began = Date.now();
  const net = new Net({
    signal,
    bare: job.bare,
    onHosts: hostTeller(job.id),
    onBytes: (n) => report({ bytes: (bytes += n), ...(job.live ? { time: (Date.now() - began) / 1000 } : {}), ...(total ? { fraction: bytes / total } : {}) }),
  });
  const report = reporter(job.id, net);
  const wholeFile = (url, file) => net.file(url, file, (size) => (total += size));
  try {
    const disk = await open(job.id);
    const out = await disk.file("out");
    const options = { title: job.title, signal, audioOnly: job.audioOnly, net };
    let ext;
    if (job.kind === "hls") {
      ext = await hlsToFile({ url: job.url, text: job.text, base: job.base, variant: job.variant }, out.writable, {
        ...options,
        ending: () => ending,
        onProgress: ({ fraction }) => job.live || report({ fraction }),
      });
    } else if (job.kind === "dash") {
      ext = await dash(job, disk, out.writable, { ...options, report, wholeFile });
    } else {
      // A plain file, or a single .ts to rewrap.
      await wholeFile(job.url, out.writable);
      await out.writable.close();
      if (total && (await out.handle.getFile()).size !== total) throw new Error("The file came out incomplete. Try again.");
      ext = job.ext;
      if (job.kind === "ts") {
        const mp4 = await disk.file("rewrapped");
        try {
          report({ stage: "Building the file" });
          ext = await blobToFile(await out.handle.getFile(), mp4.writable, options);
          out.handle = mp4.handle;
        } catch (error) {
          signal.throwIfAborted();
          console.warn("Kept the .ts as it is:", error);
          await mp4.writable.abort().catch(() => {});
        }
      }
    }
    await deliver(job.id, out.handle, ext);
  } catch (error) {
    const reason = signal.aborted ? signal.reason : error;
    abort.abort(reason); // the other connections of this download
    await fail(job.id, reason);
  }
}

async function dash(job, disk, writable, { net, signal, report, title, audioOnly, wholeFile }) {
  const got = job.text ? { text: job.text, url: job.base } : await net.text(job.url);
  const mpd = parseMpd(got.text, got.url);
  if (mpd.locked) throw new Error("This stream is copy-protected (DRM), so it can't be saved.");
  const video = audioOnly ? null : (mpd.video.find((v) => v.id === job.variant?.id) ?? mpd.video[0]);
  const audio = mpd.audio.find((a) => a.id === job.variant?.id) ?? mpd.audio[0];
  const tracks = [video, audio].filter(Boolean);
  const all = tracks.flatMap((t) => t.parts.flatMap((p) => p.segments));
  await net.onHosts(all.map((s) => s.url));
  let done = 0; // parts, for the progress bar
  const lanes = await Promise.all(
    tracks.map(async (track) => {
      const parts = [];
      for (const [i, part] of track.parts.entries()) {
        const file = await disk.file(`${track.id}-${i}`);
        if (part.segments[0]?.whole) await wholeFile(part.segments[0].url, file.writable);
        else await net.parts(part.segments, file.writable, () => report({ fraction: ++done / all.length }));
        await file.writable.close();
        parts.push({ blob: await file.handle.getFile(), offset: part.offset });
      }
      return parts;
    }),
  );
  report({ stage: "Building the file" });
  return partsToOne(lanes, writable, { title, signal });
}

const TYPES = {
  mp4: "video/mp4", m4v: "video/x-m4v", webm: "video/webm", mkv: "video/x-matroska", mov: "video/quicktime", ts: "video/mp2t",
  m4a: "audio/mp4", mp3: "audio/mpeg", ogg: "audio/ogg", flac: "audio/flac", wav: "audio/wav", aac: "audio/aac",
};

async function deliver(id, handle, ext) {
  const file = await handle.getFile();
  if (!file.size) throw new Error("The file came out empty.");
  // Without a type Chrome guesses one from the content and changes the file's ending.
  const url = URL.createObjectURL(file.slice(0, file.size, TYPES[ext] ?? "application/octet-stream"));
  jobs.get(id).url = url;
  await tell({ type: "file", id, url, ext, bytes: file.size });
}

async function fail(id, error) {
  console.warn(`Job ${id} failed:`, error);
  const full = error?.name === "QuotaExceededError";
  await tell({ type: "failed", id, error: full ? "There is not enough free disk space." : error?.message || String(error) });
  await release(id);
}

/** Frees the disk space once Chrome has its own copy. */
async function release(id) {
  const job = jobs.get(id);
  if (job?.url) URL.revokeObjectURL(job.url);
  jobs.delete(id);
  await (await root).removeEntry(id, { recursive: true }).catch(() => {});
}

// ---------- recordings ----------

const recordings = new Map(); // job id -> Promise of a recording

function recording(id) {
  if (!recordings.has(id))
    recordings.set(
      id,
      (async () => {
        const abort = new AbortController();
        const rec = { id, disk: await open(id), ports: new Set(), sources: new Map(), report: reporter(id), closed: false, abort };
        rec.finish = (key) => finishRecording(rec, key);
        jobs.set(id, { abort, stop: () => rec.finish() });
        abort.signal.addEventListener("abort", () => rec.closed || ((rec.closed = true), endPorts(rec), recordings.delete(id), fail(id, abort.signal.reason)));
        return rec;
      })(),
    );
  return recordings.get(id);
}

const endPorts = (rec) => rec.ports.forEach((port) => port.postMessage({ t: "end" }));

chrome.runtime.onConnect.addListener((port) => {
  if (!port.name.startsWith("record:")) return;
  const id = port.name.slice(7);
  const portKey = crypto.randomUUID();
  const mine = recording(id); // looked up once: after the end, the same id must not start a new, empty recording
  let queue = mine.then((rec) => rec.ports.add(port));
  const next = (work) => (queue = queue.then(async () => work(await mine)).catch((error) => console.warn(error)));

  port.onMessage.addListener((message) =>
    next(async (rec) => {
      if (rec.closed) return;
      const key = `${portKey}:${message.ms}`;
      if (message.t === "chunk") {
        const source = rec.sources.get(key) ?? { buffers: new Map(), bytes: 0 };
        rec.sources.set(key, source);
        let buffer = source.buffers.get(message.sb);
        if (!buffer) source.buffers.set(message.sb, (buffer = { ...(await rec.disk.file(`rec-${portKey}-${message.sb}`)), mime: message.mime, at: 0, log: [] }));
        const bytes = Uint8Array.fromBase64(message.data);
        await buffer.writable.write(bytes);
        buffer.log.push({ start: buffer.at, end: (buffer.at += bytes.length), offset: message.offset, reset: message.reset });
        source.bytes += bytes.length;
        port.postMessage({ t: "ack", size: message.size });
      } else if (message.t === "progress") {
        const source = rec.sources.get(key);
        if (source) rec.report({ bytes: source.bytes, time: message.time, fraction: message.duration ? message.time / message.duration : undefined });
      } else if (message.t === "finish") await rec.finish(key);
    }),
  );
  port.onDisconnect.addListener(() =>
    next(async (rec) => {
      rec.ports.delete(port);
      if (!rec.closed && !rec.ports.size) await rec.finish(); // the page was closed: keep what is there
    }),
  );
});

async function finishRecording(rec, key) {
  if (rec.closed) return;
  rec.closed = true;
  endPorts(rec);
  recordings.delete(rec.id);
  const { title } = (await tell({ type: "recorded", id: rec.id })) ?? {};
  try {
    const source = rec.sources.get(key) ?? [...rec.sources.values()].sort((a, b) => b.bytes - a.bytes)[0];
    if (!source) throw new Error("Nothing was recorded. Press play on the page while recording.");
    rec.report({ stage: "Building the file" });
    for (const s of rec.sources.values()) for (const b of s.buffers.values()) await b.writable.close();
    const lanes = [];
    for (const b of source.buffers.values()) lanes.push(await cut(await b.handle.getFile(), b.log, b.mime));
    const out = await rec.disk.file("out");
    const ext = await partsToOne(lanes, out.writable, { title: title ?? "", signal: rec.abort.signal });
    await deliver(rec.id, out.handle, ext);
  } catch (error) {
    await fail(rec.id, rec.abort.signal.aborted ? rec.abort.signal.reason : error);
  }
}
