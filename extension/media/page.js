// Between a watched page and the extension: reports players and blobs, and passes a recording on while the user records.
// Also put into a page that isn't watched when the user saves a finished blob: from it.
(() => {
  if (window.__harborMedia) return;
  window.__harborMedia = true;
  const channel = new MessageChannel();
  const hook = channel.port1;
  window.postMessage("harbor:port", "*", [channel.port2]);

  const tell = (message) => chrome.runtime.sendMessage({ to: "media", ...message }).catch(() => undefined);

  const sources = new Map(); // id -> { url, mimes, bytes, done, video }
  const source = (ms) => sources.get(ms) ?? sources.set(ms, { ms, url: null, bytes: 0, done: [], ended: false }).get(ms);
  let asked = null;
  let jobId = null;
  let line = null; // open while recording
  let unsent = 0;

  // ---------- what the page's own world reports ----------

  hook.onmessage = async ({ data }) => {
    if (data.t === "source") source(data.ms).url = data.url;
    else if (data.t === "end") source(data.ms).ended = true;
    else if (data.t === "locked") tell({ type: "locked" });
    else if (data.t === "blob") tell({ type: "blob", url: data.url, contentType: data.type, size: data.size });
    else if (data.t === "playlist") tell({ type: "playlist", kind: data.kind, url: data.url, text: data.text, base: location.href });
    else if (data.t === "blob-data") saveBlob(data);
    else if (data.t === "buffer") {
      source(data.ms);
      asked ??= tell({ type: "player" }).then((answer) => {
        jobId = answer?.record ?? null;
        hook.postMessage({ t: "record", on: !!jobId });
      });
    } else if (data.t === "chunk" && jobId) record(data);
  };

  // Media events don't bubble, but they can be caught on the way down.
  document.addEventListener(
    "loadedmetadata",
    ({ target: el }) => {
      if (!(el instanceof HTMLMediaElement)) return;
      const url = el.currentSrc;
      if (!url || url.startsWith("data:") || [...sources.values()].some((s) => s.url === url)) return;
      tell({
        type: "element",
        url,
        duration: Number.isFinite(el.duration) ? el.duration : null,
        height: el.videoHeight || 0,
        media: el.videoHeight ? "video" : "audio",
        page: location.href,
      });
    },
    true,
  );

  // ---------- saving a finished blob ----------

  const names = new Map();
  chrome.runtime.onMessage.addListener((message) => {
    if (message.to !== "page" || message.type !== "save-blob") return;
    names.set(message.url, message.name);
    hook.postMessage({ t: "get-blob", url: message.url });
    setTimeout(() => names.has(message.url) && saveBlob({ url: message.url }), 1000); // the hook isn't in this page
  });

  async function saveBlob({ url, blob }) {
    const name = names.get(url);
    names.delete(url);
    try {
      blob ??= await (await fetch(url)).blob();
      const b = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
      const text = String.fromCharCode(...b);
      const ext =
        text.slice(4, 8) === "ftyp" ? (/^M4A/.test(text.slice(8)) ? "m4a" : "mp4")
        : b[0] === 0x1a && b[1] === 0x45 ? "webm"
        : text.startsWith("OggS") ? "ogg"
        : text.startsWith("fLaC") ? "flac"
        : text.startsWith("RIFF") ? "wav"
        : text.startsWith("ID3") || (b[0] === 0xff && (b[1] & 0xe6) === 0xe2) ? "mp3"
        : b[0] === 0xff && (b[1] & 0xf6) === 0xf0 ? "aac"
        : b[0] === 0x47 ? "ts"
        : blob.type.startsWith("audio/") ? "mp3" : "mp4";
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = `${name}.${ext}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
      tell({ type: "blob-saved", url, ok: true });
    } catch {
      tell({ type: "blob-saved", url, ok: false });
    }
  }

  // ---------- recording ----------

  const PIECE = 6 * 2 ** 20; // messages between browser parts have a size limit

  function record({ ms, sb, mime, offset, reset, data }) {
    const bytes = new Uint8Array(data);
    if (!line) connect();
    source(ms).bytes += bytes.length;
    for (let at = 0; at < bytes.length; at += PIECE) {
      const part = bytes.subarray(at, at + PIECE);
      unsent += part.length;
      line.postMessage({ t: "chunk", ms, sb, mime, offset, reset: reset && at === 0, size: part.length, data: part.toBase64() });
    }
  }

  function connect() {
    line = chrome.runtime.connect({ name: `record:${jobId}` });
    line.onMessage.addListener((message) => {
      if (message.t === "ack") unsent -= message.size;
      else if (message.t === "end") finish();
    });
    line.onDisconnect.addListener(finish);
    timer = setInterval(step, 250);
  }

  let timer = 0;
  let restore = null;

  function finish() {
    clearInterval(timer);
    hook.postMessage({ t: "record", on: false });
    jobId = null;
    restore?.();
    restore = null;
  }

  function* players(root = document) {
    for (const el of root.querySelectorAll("*")) {
      if (el instanceof HTMLMediaElement) yield el;
      const shadow = el.localName.includes("-") ? chrome.dom.openOrClosedShadowRoot(el) : null;
      if (shadow) yield* players(shadow);
    }
  }

  function merge(done, buffered) {
    for (let i = 0; i < buffered.length; i++) done.push([buffered.start(i), buffered.end(i)]);
    done.sort((a, b) => a[0] - b[0]);
    const out = [];
    for (const [from, to] of done) {
      const last = out.at(-1);
      if (last && from <= last[1] + 0.3) last[1] = Math.max(last[1], to);
      else out.push([from, to]);
    }
    return out;
  }

  /** Runs through the video: jump to the end of what is loaded, so the page fetches the next part right away. */
  function step() {
    for (const s of sources.values()) {
      if (!s.bytes || s.sent) continue;
      if (!s.video?.isConnected) {
        const all = [...players()];
        s.video = all.find((v) => v.currentSrc === s.url) ?? all.find((v) => v.srcObject) ?? null;
      }
      const video = s.video;
      if (!video) continue;
      restore ??= ((muted) => () => {
        video.pause();
        video.muted = muted;
      })(video.muted);
      s.done = merge(s.done, video.buffered);
      const duration = video.duration;
      const finite = Number.isFinite(duration) && duration > 0;
      line.postMessage({ t: "progress", ms: s.ms, time: s.done.reduce((sum, [a, b]) => sum + b - a, 0), duration: finite ? duration : null });
      if (!finite) continue; // live: record at normal speed until the user stops

      const [first] = s.done;
      const complete = first && first[0] < 1 && first[1] >= duration - 0.5;
      if (complete || video.ended) {
        // Something short may be an advert before the real video. Give the next one a moment to show up.
        s.finishedAt ??= Date.now();
        const newer = [...sources.values()].some((o) => o.ms > s.ms && o.bytes);
        if (newer) s.sent = true;
        else if (duration >= 45 || Date.now() - s.finishedAt > 6000) {
          s.sent = true;
          line.postMessage({ t: "finish", ms: s.ms });
        }
        continue;
      }
      if (unsent > 48 * 2 ** 20) continue; // let the disk catch up
      video.muted = true;
      const gap = s.done.find(([, to]) => to < duration - 0.5)?.[1] ?? 0; // the first spot still missing
      const now = video.currentTime;
      const inside = [...Array(video.buffered.length).keys()].find((i) => video.buffered.start(i) <= now + 0.1 && video.buffered.end(i) >= now);
      const end = inside === undefined ? null : video.buffered.end(inside);
      if (first && first[0] >= 1 && !s.rewound) {
        s.rewound = true;
        video.currentTime = 0; // it resumed somewhere in the middle
      } else if (end !== null && end - now > 2 && !video.seeking) video.currentTime = Math.max(now, end - 0.5);
      else if (now > gap + 5 && gap && !video.seeking && s.jumpedTo !== gap) {
        s.jumpedTo = gap;
        video.currentTime = Math.max(0, gap - 0.5);
      }
      if (video.paused) video.play().catch(() => {});
    }
  }
})();
