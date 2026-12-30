// Runs inside the page, before its own scripts. Watches what the page hands to its player, because a blob: address
// says nothing about where the video comes from. Copies data only while the user records this tab.
(() => {
  if (!window.MediaSource && !window.URL) return;

  let port = null;
  let recording = null; // null: not known yet, so keep copies until the answer comes
  let nextId = 1;
  const early = [];
  const waiting = [];
  const kept = new Map(); // blob: address -> Blob, so it can still be saved after the page lets go of it

  const send = (message, transfer = []) => (port ? port.postMessage(message, transfer) : early.push([message, transfer]));

  addEventListener(
    "message",
    function take(event) {
      if (event.source !== window || event.data !== "harbor:port" || !event.ports[0]) return;
      event.stopImmediatePropagation();
      removeEventListener("message", take, true);
      port = event.ports[0];
      port.onmessage = ({ data }) => {
        if (data.t === "record") {
          recording = data.on;
          for (const [message, transfer] of waiting.splice(0)) if (recording) send(message, transfer);
        } else if (data.t === "get-blob") {
          send({ t: "blob-data", url: data.url, blob: kept.get(data.url) ?? null });
        }
      };
      for (const [message, transfer] of early.splice(0)) send(message, transfer);
    },
    true,
  );

  // ---------- blobs ----------

  const looksLikeText = /^$|^text\/|^application\/(?!javascript|json|pdf|zip|wasm)/;
  const createObjectURL = URL.createObjectURL;
  const sources = new WeakMap(); // MediaSource -> id
  const idOf = (source) => {
    if (!sources.has(source)) sources.set(source, nextId++);
    return sources.get(source);
  };

  URL.createObjectURL = function (object) {
    const url = createObjectURL.apply(this, arguments);
    try {
      if (window.MediaSource && object instanceof MediaSource) send({ t: "source", ms: idOf(object), url });
      else if (object instanceof Blob) {
        const type = object.type.toLowerCase();
        const media = /^(video|audio)\//.test(type) && !/mpegurl/.test(type);
        if (media || (looksLikeText.test(type) && object.size > 200_000)) {
          kept.set(url, object);
          if (kept.size > 8) kept.delete(kept.keys().next().value);
          if (media) send({ t: "blob", url, type, size: object.size });
        } else if (object.size > 20 && object.size < 5e6 && (looksLikeText.test(type) || /mpegurl/.test(type))) {
          // Some pages build the playlist themselves and hand it to the player as a blob.
          object
            .slice(0, 2048)
            .text()
            .then(async (start) => {
              if (/^\uFEFF?\s*#EXTM3U/.test(start)) send({ t: "playlist", kind: "hls", url, text: await object.text() });
              else if (/<MPD[\s>]/.test(start)) send({ t: "playlist", kind: "dash", url, text: await object.text() });
            })
            .catch(() => {});
        }
      }
    } catch {}
    return url;
  };

  // ---------- Media Source Extensions ----------

  if (!window.MediaSource || !window.SourceBuffer) return;
  const buffers = new WeakMap(); // SourceBuffer -> { ms, sb, mime, reset }
  const { addSourceBuffer, endOfStream } = MediaSource.prototype;
  const { appendBuffer, abort, changeType } = SourceBuffer.prototype;

  MediaSource.prototype.addSourceBuffer = function (mime) {
    const buffer = addSourceBuffer.apply(this, arguments);
    const info = { ms: idOf(this), sb: nextId++, mime: String(mime), reset: false };
    buffers.set(buffer, info);
    send({ t: "buffer", ms: info.ms, mime: info.mime });
    return buffer;
  };

  SourceBuffer.prototype.appendBuffer = function (data) {
    const info = recording !== false && buffers.get(this);
    if (!info) return appendBuffer.apply(this, arguments);
    const offset = this.timestampOffset;
    const copy = (ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data)).slice().buffer;
    const result = appendBuffer.apply(this, arguments); // throws when the player's buffer is full; the page then retries
    const message = { t: "chunk", ms: info.ms, sb: info.sb, mime: info.mime, offset, reset: info.reset, data: copy };
    info.reset = false;
    if (recording) send(message, [copy]);
    else waiting.push([message, [copy]]);
    return result;
  };

  SourceBuffer.prototype.abort = function () {
    const info = buffers.get(this);
    if (info) info.reset = true;
    return abort.apply(this, arguments);
  };

  if (changeType)
    SourceBuffer.prototype.changeType = function (mime) {
      const info = buffers.get(this);
      if (info) Object.assign(info, { mime: String(mime), reset: true });
      return changeType.apply(this, arguments);
    };

  MediaSource.prototype.endOfStream = function () {
    send({ t: "end", ms: idOf(this) });
    return endOfStream.apply(this, arguments);
  };

  // ---------- copy protection ----------

  const media = window.HTMLMediaElement?.prototype;
  const setMediaKeys = media?.setMediaKeys;
  if (setMediaKeys)
    media.setMediaKeys = function (keys) {
      if (keys) send({ t: "locked" });
      return setMediaKeys.apply(this, arguments);
    };
})();
