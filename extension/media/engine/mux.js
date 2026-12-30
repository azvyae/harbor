// Puts sound and picture into one normal file without re-encoding, so quality stays the same and it is fast.
// Every function here closes the file it writes to.
import * as MB from "../vendor/mediabunny.min.mjs";
import { Ahead } from "./net.js";
import { absolutize, isMaster, isPlaylist, onlyVariant, parseMedia } from "./hls.js";

const webmOk = new Set(["vp8", "vp9", "av1", "opus", "vorbis"]);

/** The most widely playable container for these codecs. */
function pickFormat(video, audio) {
  const codecs = [video, audio].filter(Boolean);
  const fits = (format) => codecs.every((c) => format.getSupportedCodecs().includes(c));
  if (!video) {
    if (audio === "aac") return [new MB.Mp4OutputFormat({ fastStart: false }), "m4a"];
    for (const [format, ext] of [[new MB.Mp3OutputFormat(), "mp3"], [new MB.OggOutputFormat(), "ogg"], [new MB.FlacOutputFormat(), "flac"]]) if (fits(format)) return [format, ext];
  }
  if (video !== "av1" && codecs.every((c) => webmOk.has(c))) return [new MB.WebMOutputFormat(), "webm"];
  const mp4 = new MB.Mp4OutputFormat({ fastStart: false });
  return fits(mp4) ? [mp4, video ? "mp4" : "m4a"] : [new MB.MkvOutputFormat(), video ? "mkv" : "mka"];
}

const target = (writable) => new MB.StreamTarget(writable, { chunked: true, chunkSize: 4 * 2 ** 20 });

const nothing = () => new Error("There is no video or sound in this stream that can be saved.");

async function convert(input, writable, { audioOnly, title, signal, onProgress }) {
  const video = audioOnly ? null : await input.getPrimaryVideoTrack();
  const audio = video ? await video.getPrimaryPairableAudioTrack() : await input.getPrimaryAudioTrack();
  const videoCodec = (await video?.getCodec()) ?? null;
  const audioCodec = (await audio?.getCodec()) ?? null;
  if (!videoCodec && !audioCodec) throw nothing();
  const [format, ext] = pickFormat(videoCodec, audioCodec);
  const output = new MB.Output({ format, target: target(writable) });
  const conversion = await MB.Conversion.init({
    input,
    output,
    tracks: "primary",
    video: { discard: !videoCodec },
    copy: { mode: "forced", shiftTolerance: Infinity },
    tags: { title },
    showWarnings: false,
  });
  if (!conversion.isValid) throw nothing();
  conversion.onProgress = (fraction, time) => onProgress?.({ fraction, time });
  const cancel = () => conversion.cancel();
  signal.addEventListener("abort", cancel, { once: true });
  try {
    signal.throwIfAborted();
    await conversion.execute();
  } finally {
    signal.removeEventListener("abort", cancel);
  }
  return ext;
}

/**
 * Downloads an HLS stream. `ending()` turns true when the user stops a live recording.
 * @param {{url: string, text?: string, variant?: {url: string, audioUrl?: string}}} stream
 */
export async function hlsToFile(stream, writable, { net, audioOnly, title, signal, onProgress, ending }) {
  const ahead = new Ahead(net);
  const root = stream.variant ? "harbor://picked/main.m3u8" : stream.url;
  const ranged = new Set(); // one big file cut into byte ranges
  const bytes = (data) => new MB.BufferSource(data);
  const encode = (text) => bytes(new TextEncoder().encode(text));
  const playlists = new Set(stream.variant ? [stream.variant.url, stream.variant.audioUrl].filter(Boolean) : [stream.url]);

  await net.onHosts([...playlists]);
  const source = new MB.CustomPathedSource(root, async ({ path }) => {
    if (path === root && stream.variant) return encode(onlyVariant(stream.variant));
    if (ahead.knows(path)) return bytes(await ahead.get(path));
    if (ranged.has(path)) return new MB.CustomSource({ ...net.blocks(path), maxCacheSize: 32 * 2 ** 20 });
    if (!playlists.has(path)) return bytes(await net.bytes(path)); // a key or a header
    const got = path === stream.url && stream.text ? { text: stream.text, url: stream.base } : await net.text(path);
    if (!isPlaylist(got.text)) throw new Error("The playlist is gone. Reload the page and try again.");
    let text = absolutize(got.text, got.url);
    if (isMaster(text)) throw nothing();
    const media = parseMedia(text, got.url);
    if (media.locked) throw new Error("This stream is copy-protected (DRM), so it can't be saved.");
    if (/#EXT-X-BYTERANGE/.test(text)) media.segments.forEach((s) => ranged.add(s));
    else ahead.plan(media.segments);
    await net.onHosts([...media.segments, ...[...text.matchAll(/URI="([^"]+)"/g)].map((m) => m[1])]);
    if (media.live && ending?.()) text += "\n#EXT-X-ENDLIST\n";
    return encode(text);
  });
  const input = new MB.Input({ source, formats: MB.ALL_FORMATS, formatOptions: { hls: { offsetTimestampsByDateTime: false } } });
  try {
    return await convert(input, writable, { audioOnly, title, signal, onProgress });
  } finally {
    input.dispose();
  }
}

/** Rewraps one file, for example a .ts recording into .mp4. */
export async function blobToFile(blob, writable, options) {
  const input = new MB.Input({ source: new MB.BlobSource(blob), formats: MB.ALL_FORMATS });
  try {
    return await convert(input, writable, { ...options, audioOnly: false });
  } finally {
    input.dispose();
  }
}

// ---------- separate tracks in parts (DASH and recordings) ----------

/** The parameter sets of an H.264 or H.265 header, written the way they go in front of a key frame. */
function parameterSets(codec, description) {
  if (!description || (codec !== "avc" && codec !== "hevc")) return null;
  const d = ArrayBuffer.isView(description) ? new Uint8Array(description.buffer, description.byteOffset, description.byteLength) : new Uint8Array(description);
  const units = [];
  const take = (at, count) => {
    for (let i = 0; i < count; i++) {
      const size = (d[at] << 8) | d[at + 1];
      units.push(d.subarray(at + 2, at + 2 + size));
      at += 2 + size;
    }
    return at;
  };
  if (codec === "avc") {
    const at = take(6, d[5] & 31);
    take(at + 1, d[at]);
  } else {
    for (let i = 0, at = 23; i < d[22]; i++) at = take(at + 3, (d[at + 1] << 8) | d[at + 2]);
  }
  const width = ((codec === "avc" ? d[4] : d[21]) & 3) + 1;
  const out = [];
  for (const unit of units) {
    for (let i = width - 1; i >= 0; i--) out.push((unit.length >>> (8 * i)) & 255);
    out.push(...unit);
  }
  return new Uint8Array(out);
}

const area = (config) => (config.codedWidth ?? 0) * (config.codedHeight ?? 0);
const equal = (a, b) => a?.length === b?.length && (a ?? []).every((v, i) => v === b[i]);

async function openTrack(part, type) {
  const input = new MB.Input({ source: new MB.BlobSource(part.blob), formats: MB.ALL_FORMATS });
  const track = type === "video" ? await input.getPrimaryVideoTrack() : await input.getPrimaryAudioTrack();
  return { input, track, codec: (await track?.getCodec()) ?? null };
}

async function* packets(type, parts, codec, main) {
  let last = -Infinity;
  let mixed = false;
  const mainSets = parameterSets(codec, main.description);
  for (const part of parts) {
    const { input, track, codec: own } = await openTrack(part, type);
    if (own === codec) {
      const sets = parameterSets(codec, (await track.getDecoderConfig())?.description);
      // The file has one header. From the first other quality on, every key frame carries its own settings.
      mixed ||= !!sets && !equal(sets, mainSets);
      let started = false;
      let end = last;
      for await (const packet of new MB.EncodedPacketSink(track).packets()) {
        const timestamp = packet.timestamp + part.offset;
        if (!started && (packet.type !== "key" || timestamp < last - 0.02)) continue; // overlaps the part before it
        started = true;
        end = Math.max(end, timestamp + packet.duration);
        let data = packet.data;
        if (mixed && packet.type === "key") {
          data = new Uint8Array(sets.length + packet.data.length);
          data.set(sets);
          data.set(packet.data, sets.length);
        }
        yield { packet, data, timestamp };
      }
      last = end;
    }
    input.dispose();
  }
}

/** @param {{blob: Blob, offset: number}[][]} lanes one list of parts per buffer; a buffer can hold picture, sound or both */
export async function partsToOne(lanes, writable, { title, signal, onProgress }) {
  const streams = [];
  for (const type of ["video", "audio"]) {
    let best = null;
    for (const parts of lanes) {
      const found = {}; // codec -> how much there is of it, and its largest picture
      for (const part of parts) {
        const { input, track, codec } = await openTrack(part, type);
        if (codec) {
          const entry = (found[codec] ??= { type, codec, parts, bytes: 0, main: null });
          const config = await track.getDecoderConfig();
          entry.bytes += part.blob.size;
          if (!entry.main || area(config) > area(entry.main)) entry.main = config;
        }
        input.dispose();
      }
      const most = Object.values(found).sort((a, b) => b.bytes - a.bytes)[0];
      if (most && (!best || most.bytes > best.bytes)) best = most;
    }
    if (best) streams.push(best);
  }
  if (!streams.length) throw nothing();
  const codecOf = (type) => streams.find((s) => s.type === type)?.codec ?? null;
  const [format, ext] = pickFormat(codecOf("video"), codecOf("audio"));
  const output = new MB.Output({ format, target: target(writable) });
  output.setMetadataTags({ title });
  for (const s of streams) {
    s.source = s.type === "video" ? new MB.EncodedVideoPacketSource(s.codec) : new MB.EncodedAudioPacketSource(s.codec);
    if (s.type === "video") output.addVideoTrack(s.source);
    else output.addAudioTrack(s.source);
    s.packets = packets(s.type, s.parts, s.codec, s.main);
  }
  await output.start();
  try {
    for (const s of streams) s.head = (await s.packets.next()).value;
    const zero = Math.min(...streams.filter((s) => s.head).map((s) => s.head.timestamp));
    if (!Number.isFinite(zero)) throw nothing();
    for (;;) {
      signal.throwIfAborted();
      const s = streams.filter((x) => x.head).sort((a, b) => a.head.timestamp - b.head.timestamp)[0];
      if (!s) break;
      const { packet, data, timestamp } = s.head;
      await s.source.add(packet.clone({ data, timestamp: timestamp - zero }), s.begun ? undefined : { decoderConfig: s.main });
      s.begun = true;
      onProgress?.({ time: timestamp - zero });
      s.head = (await s.packets.next()).value;
      if (!s.head) s.source.close();
    }
    await output.finalize();
  } catch (error) {
    await output.cancel().catch(() => {});
    throw error;
  }
  return ext;
}
