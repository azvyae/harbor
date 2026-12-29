// Fetching, over many connections at once. One big file is cut into pieces that download side by side, and a
// connection that runs out of work takes half of the largest piece left. Streams fetch many parts at the same time.
//
// Chrome opens at most 6 connections to one HTTP/1.1 server, but keeps requests with and without cookies apart. Where
// the page itself sent no cookies ("bare" hosts), using both kinds gives 12.

const PER_KIND = 6;
const MIN_PIECE = 512 * 1024; // not worth a connection of its own below this
const MIN_STEAL = 64 * 1024;
const BLOCK = 2 ** 20;
const BUDGET = 160 * 2 ** 20; // memory for stream parts that wait for their turn
const STALL_MS = 20_000;

export class HttpError extends Error {
  constructor(status) {
    super(status === 403 || status === 401 ? "The site refused the download. Reload the page and try again." : `The site answered with error ${status}.`);
    this.status = status;
  }
}

const sleep = (ms, signal) =>
  new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const stop = () => (clearTimeout(timer), reject(signal.reason));
    const timer = setTimeout(() => (signal?.removeEventListener("abort", stop), resolve()), ms);
    signal?.addEventListener("abort", stop, { once: true });
  });

const pause = (attempt, signal) => sleep(Math.min(10_000, 400 * 2 ** attempt), signal);
const offline = (error) => (error instanceof TypeError ? new Error("The connection was lost.") : error);

async function retry(signal, work) {
  for (let attempt = 0; ; attempt++) {
    signal?.throwIfAborted();
    try {
      return await work(attempt);
    } catch (error) {
      signal?.throwIfAborted();
      const final = error instanceof HttpError && error.status < 500 && ![408, 425, 429].includes(error.status);
      if (attempt >= (final ? 1 : 5)) throw offline(error);
      await pause(attempt, signal);
    }
  }
}

// ---------- who may use which connection, shared by all downloads ----------

const hosts = new Map();
const hostOf = (url) => new URL(url).host;

class Host {
  include = 0;
  omit = 0;
  limit = 2 * PER_KIND;
  queue = [];
  held = new Map(); // download -> its connections

  seat(net, bare) {
    if (this.include + this.omit >= this.limit) return null;
    const kinds = bare && this.omit < this.include ? ["omit", "include"] : bare ? ["include", "omit"] : ["include"];
    const kind = kinds.find((k) => this[k] < PER_KIND);
    if (!kind) return null;
    this[kind]++;
    this.held.set(net, (this.held.get(net) ?? 0) + 1);
    return kind;
  }

  take(net, bare) {
    const kind = this.seat(net, bare);
    if (kind) return kind;
    return new Promise((resolve, reject) => {
      const stop = () => {
        this.queue = this.queue.filter((w) => w !== waiter);
        reject(net.signal.reason);
      };
      const waiter = { net, bare, resolve: (kind) => (net.signal?.removeEventListener("abort", stop), resolve(kind)) };
      this.queue.push(waiter);
      net.signal?.addEventListener("abort", stop);
    });
  }

  free(net, kind) {
    this[kind]--;
    const left = this.held.get(net) - 1;
    if (left) this.held.set(net, left);
    else this.held.delete(net);
    // Whoever has the least goes first, so a second download doesn't wait for the first one to end.
    for (const waiter of this.queue.toSorted((a, b) => (this.held.get(a.net) ?? 0) - (this.held.get(b.net) ?? 0))) {
      const next = this.seat(waiter.net, waiter.bare);
      if (!next) continue;
      this.queue.splice(this.queue.indexOf(waiter), 1);
      waiter.resolve(next);
    }
  }

  /** Should this download give a connection back to one that has fewer than its share? */
  crowded(net) {
    if (!this.queue.length) return false;
    const share = Math.max(1, Math.floor(this.limit / new Set([...this.held.keys(), ...this.queue.map((w) => w.net)]).size));
    return this.held.get(net) > share && this.queue.some((w) => w.net !== net && (this.held.get(w.net) ?? 0) < share);
  }
}

// ---------- one download's way to the network ----------

export class Net {
  /** @param {{signal?: AbortSignal, onBytes?: (n: number) => void, onHosts?: (urls: string[]) => unknown, bare?: string[]}} options */
  constructor({ signal, onBytes, onHosts, bare = [] } = {}) {
    Object.assign(this, { signal, onBytes: onBytes ?? (() => {}), onHosts: onHosts ?? (() => {}), bare: new Set(bare), connections: 0 });
  }

  lanes(url) {
    return this.bare.has(hostOf(url)) ? 2 * PER_KIND : PER_KIND;
  }

  /** One request. The connection stays taken until it is read to the end or closed. */
  async open(url, range) {
    const name = hostOf(url);
    if (!hosts.has(name)) hosts.set(name, new Host());
    const host = hosts.get(name);
    const kind = await host.take(this, this.bare.has(name));
    const local = new AbortController();
    let timer = 0;
    let stalled = false;
    const alive = () => {
      clearTimeout(timer);
      timer = setTimeout(() => ((stalled = true), local.abort()), STALL_MS);
    };
    const reason = (error) => (stalled ? new TypeError("stalled") : error);
    let open = true;
    this.connections++;
    const close = () => {
      if (!open) return;
      open = false;
      clearTimeout(timer);
      local.abort();
      this.connections--;
      host.free(this, kind);
      if (!host.include && !host.omit && !host.queue.length) hosts.delete(name);
    };
    try {
      alive();
      const signal = this.signal ? AbortSignal.any([this.signal, local.signal]) : local.signal;
      const response = await fetch(url, { signal, credentials: kind, cache: "no-store", headers: range ? { Range: range } : {} });
      if (!response.ok) {
        const error = new HttpError(response.status);
        close();
        if (kind === "omit" && response.status < 500 && response.status !== 429) {
          this.bare.delete(name); // it does want cookies
          error.again = true;
        } else if ([429, 503, 509].includes(response.status)) host.limit = Math.max(1, Math.min(host.limit, host.include + host.omit)); // it wants fewer connections
        throw error;
      }
      async function* chunks() {
        const reader = response.body.getReader();
        try {
          for (;;) {
            alive();
            const { done, value } = await reader.read();
            if (done) return;
            yield value;
          }
        } catch (error) {
          throw reason(error);
        } finally {
          close();
        }
      }
      return { response, chunks, close, crowded: () => host.crowded(this) };
    } catch (error) {
      close();
      throw reason(error);
    }
  }

  text(url) {
    return retry(this.signal, async () => {
      const { response, close } = await this.open(url);
      try {
        return { text: await response.text(), url: response.url || url };
      } finally {
        close();
      }
    });
  }

  /** A stream part, a key or a header, whole and in memory. */
  async bytes(url, range) {
    const { bytes } = await this.#fetch(url, range);
    return range ? bytes : unwrap(bytes);
  }

  #fetch(url, range) {
    return retry(this.signal, async () => {
      const connection = await this.open(url, range);
      const list = [];
      let size = 0;
      try {
        for await (const chunk of connection.chunks()) {
          list.push(chunk);
          size += chunk.length;
          this.onBytes(chunk.length);
        }
      } catch (error) {
        this.onBytes(-size); // it will be fetched again
        throw error;
      }
      const { response } = connection;
      const all = join(list, size);
      if (!range || response.status === 206) return { bytes: all, total: Number(/\/(\d+)$/.exec(response.headers.get("content-range") ?? "")?.[1]) || size };
      const [from, to] = range.slice(6).split("-"); // the server sent everything
      return { bytes: all.subarray(Number(from), to ? Number(to) + 1 : undefined), total: size, all };
    });
  }

  /** How many parts to fetch ahead: every connection busy, within the memory budget. */
  ahead(url, largest) {
    return Math.min(this.lanes(url), Math.max(3, Math.floor(BUDGET / Math.max(1, largest))));
  }

  /** Downloads parts side by side and writes them in order into one file. */
  async parts(segments, file, onPart) {
    const jobs = [];
    let next = 0;
    let largest = 0;
    const fill = () => {
      while (next < segments.length && jobs.length < this.ahead(segments[next].url, largest)) {
        const { url, range } = segments[next++];
        const job = this.bytes(url, range);
        job.catch(() => {}); // reported when it is this part's turn
        jobs.push(job);
      }
    };
    for (fill(); jobs.length; fill()) {
      const bytes = await jobs.shift();
      largest = Math.max(largest, bytes.length);
      await file.write(bytes);
      onPart?.();
    }
  }

  /**
   * Downloads one big file over many connections.
   * @param {{write: (chunk: object) => Promise<void>, truncate: (size: number) => Promise<void>}} file
   */
  async file(url, file, onTotal) {
    const first = await retry(this.signal, async () => {
      try {
        return await this.open(url, "bytes=0-");
      } catch (error) {
        if (!(error instanceof HttpError) || error.again || error.status >= 500 || error.status === 429) throw error;
        return this.open(url); // some servers refuse any request for a piece
      }
    });
    const { response } = first;
    if (/^text\/html/.test(response.headers.get("content-type") ?? "")) {
      first.close();
      throw new Error("The site sent a web page instead of the file.");
    }
    const packed = !!response.headers.get("content-encoding");
    const range = /^bytes 0-(\d+)\/(\d+)$/.exec(response.headers.get("content-range") ?? "");
    if (response.status !== 206 || !range || packed) return this.#single(url, first, file, packed ? null : Number(response.headers.get("content-length")) || null, onTotal);

    const total = Number(range[2]);
    onTotal?.(total);
    let target = response.redirected ? response.url : url; // skips the detour for every further connection
    if (target !== url) await this.onHosts([target]);
    const lanes = Math.max(1, Math.min(this.lanes(target), Math.floor(total / MIN_PIECE)));

    const pending = [];
    const active = new Set();
    for (let i = 0; i < lanes; i++) pending.push({ pos: Math.floor((total * i) / lanes), end: Math.floor((total * (i + 1)) / lanes) });
    const answered = Number(range[1]) + 1; // some servers give less than asked
    if (answered < pending[0].end) pending.push({ pos: answered, end: pending[0].end }), (pending[0].end = answered);

    const steal = () => {
      const big = [...active].reduce((a, b) => (b.end - b.pos > a.end - a.pos ? b : a), { pos: 0, end: 0 });
      const left = big.end - big.pos;
      if (left < 2 * MIN_STEAL) return null;
      const piece = { pos: big.pos + Math.ceil(left / 2), end: big.end };
      big.end = piece.pos;
      return piece;
    };

    const pull = async (piece, given) => {
      const asked = piece.end;
      const connection = given ?? (await this.open(target, `bytes=${piece.pos}-${asked - 1}`));
      const got = /^bytes (\d+)-\d+\/(\d+)$/.exec(connection.response.headers.get("content-range") ?? "");
      if (Number(got?.[1]) !== piece.pos || Number(got[2]) !== total) {
        connection.close();
        throw new Error("The file changed while it was downloading. Try again.");
      }
      const block = new Uint8Array(BLOCK);
      let size = 0;
      let at = piece.pos;
      const flush = async () => {
        if (!size) return;
        await file.write({ type: "write", position: at, data: block.subarray(0, size) });
        at += size;
        size = 0;
      };
      try {
        for await (const chunk of connection.chunks()) {
          let data = chunk.subarray(0, Math.max(0, piece.end - piece.pos));
          piece.pos += data.length;
          this.onBytes(data.length);
          while (data.length) {
            const fits = Math.min(data.length, BLOCK - size);
            block.set(data.subarray(0, fits), size);
            size += fits;
            data = data.subarray(fits);
            if (size === BLOCK) await flush();
          }
          // Stop early when another connection took the rest, or another download is waiting for its share.
          if (piece.pos >= piece.end && (piece.end < asked || given)) break;
          if (connection.crowded()) break;
        }
      } finally {
        connection.close();
        await flush();
      }
    };

    let working = lanes;
    const lane = async (piece, given) => {
      let trouble = 0;
      while ((piece ??= pending.shift() ?? steal())) {
        const from = piece.pos;
        active.add(piece);
        let error = null;
        try {
          await pull(piece, given);
        } catch (e) {
          this.signal?.throwIfAborted();
          error = e;
        }
        given = null;
        active.delete(piece);
        if (piece.pos < piece.end) pending.unshift(piece);
        if (piece.pos > from) trouble = 0;
        piece = null;
        if (!error || error.again) continue;
        if (error instanceof HttpError && target !== url && error.status < 500) {
          target = url; // the shortcut stopped working
          if (trouble++ < 8) continue;
        }
        if (error instanceof HttpError && working > 1) break; // the server allows fewer connections
        if (!(error instanceof HttpError) && !(error instanceof TypeError)) throw error;
        if (++trouble > (error instanceof HttpError && error.status < 500 && error.status !== 429 ? 2 : 8)) throw offline(error);
        await pause(trouble, this.signal);
      }
      working--;
    };
    const opening = pending.shift();
    await Promise.all([lane(opening, first), ...Array.from({ length: lanes - 1 }, () => lane())]);
    if (pending.length) throw new Error("Some pieces of the file are missing. Try again.");
  }

  /** For servers that only send a file from start to end. */
  async #single(url, connection, file, total, onTotal) {
    if (total) onTotal?.(total);
    await retry(this.signal, async () => {
      connection ??= await this.open(url);
      let at = 0;
      try {
        for await (const chunk of connection.chunks()) {
          await file.write({ type: "write", position: at, data: chunk });
          at += chunk.length;
          this.onBytes(chunk.length);
        }
        if (total && at < total) throw new TypeError("short");
      } catch (error) {
        this.onBytes(-at);
        await file.truncate(0);
        throw error;
      } finally {
        connection = null;
      }
    });
  }

  /** Lets a reader jump around in one big remote file, fetching the blocks after the current spot side by side. */
  blocks(url) {
    const cache = new Map(); // block number -> bytes on their way
    let whole = null; // when the server only sends everything
    const get = (n) => {
      let block = cache.get(n);
      if (!block) {
        block = this.#fetch(url, `bytes=${n * BLOCK}-${(n + 1) * BLOCK - 1}`);
        block.catch(() => cache.delete(n));
      }
      cache.delete(n); // to the end of the list: the ones used longest ago go first
      cache.set(n, block);
      while (cache.size > 64) cache.delete(cache.keys().next().value);
      return block;
    };
    const opened = get(0).then(({ total, all }) => ((whole = all ?? null), total));
    opened.catch(() => {}); // reported by whoever reads first
    const read = async (start, end) => {
      const last = Math.floor(((await opened) - 1) / BLOCK);
      if (whole) return whole.subarray(start, end);
      const from = Math.floor(start / BLOCK);
      const to = Math.floor((end - 1) / BLOCK);
      const wanted = [];
      for (let n = from; n <= to; n++) wanted.push(get(n));
      for (let n = to + 1; n <= Math.min(last, to + this.lanes(url)); n++) get(n);
      const list = (await Promise.all(wanted)).map((b) => b.bytes);
      return join(list, list.reduce((sum, b) => sum + b.length, 0)).subarray(start - from * BLOCK, end - from * BLOCK);
    };
    return { getSize: () => opened, read };
  }
}

function join(list, size) {
  if (list.length === 1) return list[0];
  const all = new Uint8Array(size);
  let at = 0;
  for (const bytes of list) all.set(bytes, at), (at += bytes.length);
  return all;
}

/** Some sites hide .ts parts behind a fake image header. Cut it off when real TS packets start a bit later. */
export function unwrap(bytes) {
  const isTs = (at) => bytes[at] === 0x47 && bytes[at + 188] === 0x47 && bytes[at + 376] === 0x47;
  const image = (bytes[0] === 0x89 && bytes[1] === 0x50) || (bytes[0] === 0xff && bytes[1] === 0xd8) || (bytes[0] === 0x47 && bytes[1] === 0x49);
  if (!image || isTs(0)) return bytes;
  for (let at = 1; at < Math.min(65536, bytes.length - 376); at++) if (isTs(at)) return bytes.subarray(at);
  return bytes;
}

/** Hands out a stream's parts in order while the next ones are already on their way. */
export class Ahead {
  constructor(net) {
    this.net = net;
    this.lists = new Map(); // address -> [the whole list, its place in it]
    this.running = new Map();
    this.largest = 0;
  }
  plan(urls) {
    urls.forEach((url, i) => this.lists.set(url, [urls, i]));
  }
  knows(url) {
    return this.lists.has(url);
  }
  start(url) {
    if (!this.running.has(url)) {
      const job = this.net.bytes(url);
      job.catch(() => {}); // reported when it is this part's turn
      this.running.set(url, job);
    }
    return this.running.get(url);
  }
  async get(url) {
    const job = this.start(url);
    const [list, i] = this.lists.get(url);
    for (const later of list.slice(i + 1, i + 1 + this.net.ahead(url, this.largest))) this.start(later);
    try {
      const bytes = await job;
      this.largest = Math.max(this.largest, bytes.length);
      return bytes;
    } finally {
      this.running.delete(url);
    }
  }
}
