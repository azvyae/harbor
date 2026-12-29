// Sorts out what a page fed into its player (Media Source Extensions). The recording is a list of raw chunks per
// buffer. This cuts it into headers and fragments, drops repeats from seeking, and puts the rest in time order.

const text4 = (b, at) => String.fromCharCode(b[at], b[at + 1], b[at + 2], b[at + 3]);
const u32 = (b, at) => ((b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]) >>> 0;
const u64 = (b, at) => u32(b, at) * 2 ** 32 + u32(b, at + 4);

export class LockedError extends Error {
  constructor() {
    super("This stream is copy-protected (DRM), so it can't be saved.");
  }
}

function* boxes(bytes, from = 0, to = bytes.length) {
  while (from + 8 <= to) {
    let size = u32(bytes, from);
    let head = 8;
    if (size === 1) (size = u64(bytes, from + 8)), (head = 16);
    if (size < head) return;
    yield { type: text4(bytes, from + 4), start: from + head, end: Math.min(to, from + size) };
    from += size;
  }
}

function findBox(bytes, path, from = 0, to = bytes.length) {
  for (const box of boxes(bytes, from, to)) {
    if (box.type !== path[0]) continue;
    return path.length === 1 ? box : findBox(bytes, path.slice(1), box.start, box.end);
  }
  return null;
}

/** Track id -> ticks per second, from a moov. */
function timescales(bytes) {
  const out = new Map();
  const moov = findBox(bytes, ["moov"]);
  for (const trak of moov ? boxes(bytes, moov.start, moov.end) : []) {
    if (trak.type !== "trak") continue;
    const tkhd = findBox(bytes, ["tkhd"], trak.start, trak.end);
    const mdhd = findBox(bytes, ["mdia", "mdhd"], trak.start, trak.end);
    if (tkhd && mdhd) out.set(u32(bytes, tkhd.start + (bytes[tkhd.start] ? 20 : 12)), u32(bytes, mdhd.start + (bytes[mdhd.start] ? 20 : 12)));
  }
  return out;
}

function fragmentTime(bytes, scales) {
  const moof = findBox(bytes, ["moof"]);
  for (const traf of moof ? boxes(bytes, moof.start, moof.end) : []) {
    if (traf.type !== "traf") continue;
    const tfhd = findBox(bytes, ["tfhd"], traf.start, traf.end);
    const tfdt = findBox(bytes, ["tfdt"], traf.start, traf.end);
    if (tfhd && tfdt) return (bytes[tfdt.start] ? u64(bytes, tfdt.start + 4) : u32(bytes, tfdt.start + 4)) / (scales.get(u32(bytes, tfhd.start + 4)) || 1);
  }
  return null;
}

const includes = (bytes, word) => {
  const codes = [...word].map((c) => c.charCodeAt(0));
  outer: for (let i = bytes.indexOf(codes[0]); i !== -1; i = bytes.indexOf(codes[0], i + 1)) {
    for (let k = 1; k < codes.length; k++) if (bytes[i + k] !== codes[k]) continue outer;
    return true;
  }
  return false;
};

/** Reads small pieces of a Blob without asking for each one separately. */
class Peek {
  constructor(blob) {
    this.blob = blob;
    this.at = 0;
    this.window = new Uint8Array(0);
  }
  async bytes(from, length) {
    if (from < this.at || from + length > this.at + this.window.length) {
      this.window = new Uint8Array(await this.blob.slice(from, from + Math.max(length, 65536)).arrayBuffer());
      this.at = from;
    }
    return this.window.subarray(from - this.at, from - this.at + length);
  }
}

async function readMp4(peek, from, to, found) {
  while (from + 8 <= to) {
    const head = await peek.bytes(from, 16);
    let size = u32(head, 0);
    if (size === 1) size = u64(head, 8);
    const type = text4(head, 4);
    if (size < 8 || from + size > to) return; // cut off by a seek
    if (type === "moov") {
      const bytes = (await peek.bytes(from, size)).slice();
      if (includes(bytes, "encv") || includes(bytes, "enca")) throw new LockedError();
      found.header({ head: [bytes], scales: timescales(bytes) });
    } else if (type === "moof") {
      const bytes = await peek.bytes(from, size);
      const mdat = await peek.bytes(from + size, 16);
      let length = mdat.length >= 8 && text4(mdat, 4) === "mdat" ? u32(mdat, 0) : 0;
      if (length === 1) length = u64(mdat, 8);
      if (!length || from + size + length > to) return;
      const time = found.current && fragmentTime(bytes, found.current.scales);
      if (time !== null && time !== undefined) found.fragment(time, from, from + size + length);
      size += length;
    }
    from += size;
  }
}

// ---------- WebM ----------

function vint(bytes, at, keepMarker) {
  const first = bytes[at];
  if (!first) return null;
  const length = Math.clz32(first) - 23;
  let value = keepMarker ? first : first & (0xff >> length);
  let ones = (first & (0xff >> length)) === 0xff >> length;
  for (let i = 1; i < length; i++) {
    value = value * 256 + bytes[at + i];
    ones &&= bytes[at + i] === 0xff;
  }
  return { value, length, unknown: ones && !keepMarker };
}

const IN_CLUSTER = new Set([0xe7, 0xa3, 0xa0, 0xab, 0xa7, 0x5854, 0xec, 0xbf, 0xaf]);

async function readWebm(peek, from, to, found) {
  let ebml = null;
  let info = null;
  const element = async (at) => {
    const head = await peek.bytes(at, 12);
    const id = vint(head, 0, true);
    const size = id && vint(head, id.length, false);
    return size && at + id.length + size.length <= to ? { id: id.value, body: at + id.length + size.length, size: size.value, unknown: size.unknown } : null;
  };
  while (from < to) {
    const e = await element(from);
    if (!e) return;
    const end = e.body + e.size;
    if (e.id === 0x18538067) {
      from = e.body; // the Segment: step inside
      continue;
    }
    if (e.id === 0x1f43b675) {
      let stop = end;
      let time = null;
      for (let at = e.body; at < (e.unknown ? to : Math.min(end, to)); ) {
        const child = await element(at);
        if (!child || (e.unknown && !IN_CLUSTER.has(child.id)) || child.body + child.size > to) {
          if (e.unknown) stop = at;
          break;
        }
        if (child.id === 0xe7) time = (await peek.bytes(child.body, child.size)).reduce((a, b) => a * 256 + b, 0);
        at = child.body + child.size;
        if (!e.unknown && time !== null) break;
        if (e.unknown) stop = at;
      }
      if (stop > to) return;
      if (time !== null && found.current) found.fragment((time * found.current.scale) / 1e9, from, stop);
      if (stop <= from) return;
      from = stop;
      continue;
    }
    if (e.unknown || end > to) return;
    if (e.id === 0x1a45dfa3) ebml = (await peek.bytes(from, end - from)).slice();
    else if (e.id === 0x1549a966) info = (await peek.bytes(from, end - from)).slice();
    else if (e.id === 0x1654ae6b) {
      const tracks = (await peek.bytes(from, end - from)).slice();
      if (includes(tracks, "\x6d\x80") && includes(tracks, "\x50\x35")) throw new LockedError(); // ContentEncodings holding a ContentEncryption
      let scale = 1e6;
      for (let i = 0; info && i < info.length - 4; i++)
        if (info[i] === 0x2a && info[i + 1] === 0xd7 && info[i + 2] === 0xb1) {
          const size = info[i + 3] & 0x7f;
          scale = info.subarray(i + 4, i + 4 + size).reduce((a, b) => a * 256 + b, 0) || 1e6;
          break;
        }
      const segment = new Uint8Array([0x18, 0x53, 0x80, 0x67, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]);
      found.header({ head: [ebml, segment, info, tracks].filter(Boolean), scale });
    }
    from = end;
  }
}

// ---------- together ----------

const same = (a, b) => a.length === b.length && a.every((bytes, i) => bytes.length === b[i].length && bytes.every((v, k) => v === b[i][k]));

/**
 * @param {Blob} blob everything appended to one buffer
 * @param {{start: number, end: number, offset: number, reset?: boolean}[]} log one entry per append
 * @returns {Promise<{blob: Blob, offset: number}[]>} playable parts, in time order
 */
export async function cut(blob, log, mime = "") {
  if (!log.length) return [];
  if (!/(mp4|webm)/.test(mime)) return [{ blob: blob.slice(0, log.at(-1).end), offset: 0 }]; // bare MP3 or AAC
  const headers = [];
  const pieces = [];
  let entry = 0;
  const found = {
    current: null,
    header(h) {
      this.current = headers.find((known) => same(known.head, h.head)) ?? (headers.push(h), h);
    },
    fragment(time, start, end) {
      while (entry < log.length - 1 && log[entry].end <= start) entry++;
      pieces.push({ time: time + log[entry].offset, offset: log[entry].offset, header: this.current, start, end });
    },
  };
  const peek = new Peek(blob);
  const read = /webm/.test(mime) ? readWebm : readMp4;
  for (let i = 0; i < log.length; ) {
    let last = i;
    while (last + 1 < log.length && !log[last + 1].reset) last++;
    await read(peek, log[i].start, log[last].end, found);
    i = last + 1;
  }
  // A later copy of the same moment replaces the earlier one: the player re-fetched it, often in better quality.
  const byTime = new Map(pieces.map((p) => [Math.round(p.time * 1000), p]));
  const parts = [];
  for (const p of [...byTime.values()].sort((a, b) => a.time - b.time)) {
    const last = parts.at(-1);
    if (last && last.header === p.header && last.offset === p.offset) last.pieces.push(p);
    else parts.push({ header: p.header, offset: p.offset, pieces: [p] });
  }
  return parts.map((part) => ({ blob: new Blob([...part.header.head, ...part.pieces.map((p) => blob.slice(p.start, p.end))]), offset: part.offset }));
}
