import { afterAll, expect, test } from "bun:test";
import { Ahead, Net, unwrap } from "../../extension/media/engine/net.js";

// ---------- a media server with every bad habit ----------

const data = new Uint8Array(12 * 2 ** 20 + 12345);
for (let i = 0, x = 7; i < data.length; i++) data[i] = x = (x * 31 + (i >> 8) + 11) & 255;

const seen = {}; // path -> { now, peak, count }
const server = Bun.serve({
  port: 0,
  idleTimeout: 30,
  development: false,
  error: () => new Response("", { status: 500 }),
  async fetch(request) {
    const { pathname } = new URL(request.url);
    const [, habit] = pathname.split("/");
    const s = (seen[pathname] ??= { now: 0, peak: 0, count: 0 });
    s.count++;
    if (habit === "moved") return Response.redirect(`${server.url}slow/moved`, 302);
    const range = /bytes=(\d+)-(\d*)/.exec(request.headers.get("range") ?? "");
    if (habit === "picky" && range) return new Response("", { status: 403 });
    if (habit === "stingy" && s.now >= 3) return new Response("", { status: 503 });
    if (habit === "page") return new Response("<p>log in</p>", { headers: { "content-type": "text/html" } });
    let from = range ? Number(range[1]) : 0;
    let to = range?.[2] ? Number(range[2]) + 1 : data.length;
    const partial = range && habit !== "deaf";
    if (!partial) (from = 0), (to = data.length);
    if (habit === "capped") to = Math.min(to, from + 300_000);
    s.peak = Math.max(s.peak, ++s.now);
    let at = from;
    let open = true;
    const leave = () => open && ((open = false), s.now--);
    const speed = ["slow", "stingy", "uneven"].includes(habit) ? 64 * 1024 : 512 * 1024;
    const body = new ReadableStream({
      async pull(c) {
        if (habit === "flaky" && at - from > 700_000) return leave(), c.close(); // ends early, without a word
        if (at >= to) return leave(), c.close();
        await Bun.sleep(habit === "uneven" && from === 0 ? 400 : habit === "slow" || habit === "stingy" ? 8 : 0);
        c.enqueue(data.slice(at, Math.min(to, at + speed)));
        at += speed;
      },
      cancel: leave,
    });
    return new Response(body, {
      status: partial ? 206 : 200,
      headers: { "content-type": "video/mp4", ...(partial ? { "content-range": `bytes ${from}-${to - 1}/${data.length}` } : {}) },
    });
  },
});
afterAll(() => server.stop(true));

function memoryFile() {
  const bytes = new Uint8Array(data.length + 1000);
  let end = 0;
  return {
    async write(chunk) {
      const { position, data: part } = chunk.type ? chunk : { position: end, data: chunk };
      const copy = part.slice();
      await Bun.sleep(0);
      bytes.set(copy, position);
      end = Math.max(end, position + copy.length);
    },
    truncate: async (size) => void (end = size),
    same: () => end === data.length && Buffer.compare(bytes.subarray(0, end), data) === 0,
  };
}

const get = async (path, options = {}) => {
  const file = memoryFile();
  let bytes = 0;
  const net = new Net({ bare: [server.url.host], onBytes: (n) => (bytes += n), ...options });
  await net.file(`${server.url}${path}`, file);
  return { same: file.same(), bytes, connections: net.connections };
};
const good = { same: true, bytes: data.length, connections: 0 };

// ---------- big files ----------

test("downloads one file over 12 connections, or 6 where cookies are needed", async () => {
  expect(await get("slow/a")).toEqual(good);
  expect(seen["/slow/a"].peak).toBe(12);
  expect(await get("slow/b", { bare: [] })).toEqual(good);
  expect(seen["/slow/b"].peak).toBe(6);
});

test("follows a redirect once and then goes straight to the file", async () => {
  expect(await get("moved/x")).toEqual(good);
  expect(seen["/moved/x"].count).toBe(1);
});

for (const [habit, what] of Object.entries({
  stingy: "allows only 3 connections",
  flaky: "cuts every connection off",
  picky: "refuses requests for a piece",
  deaf: "ignores requests for a piece",
  capped: "sends less than asked",
}))
  test(`copes with a server that ${what}`, async () => expect(await get(`${habit}/x`)).toEqual(good), 20_000);

test("takes over the work of a crawling connection", async () => {
  // Its twelfth of the file alone would take 17 steps of 400 ms.
  const start = Date.now();
  expect(await get("uneven/c")).toEqual(good);
  expect(seen["/uneven/c"].count).toBeGreaterThan(12);
  expect(Date.now() - start).toBeLessThan(2500);
});

test("shares the connections between two downloads from one server", async () => {
  const first = get("slow/d");
  await Bun.sleep(60);
  const [a, b] = await Promise.all([first, get("slow/e")]);
  expect([a, b]).toEqual([good, good]);
  expect(seen["/slow/e"].peak).toBeGreaterThanOrEqual(6);
});

test("stops at once when cancelled, and says when it got a web page", async () => {
  const abort = new AbortController();
  const running = get("slow/f", { signal: abort.signal });
  setTimeout(() => abort.abort(new Error("Cancelled.")), 40);
  await expect(running).rejects.toThrow("Cancelled.");
  await expect(get("page/x")).rejects.toThrow("web page");
});

// ---------- parts of streams ----------

test("writes parts in order while fetching them side by side", async () => {
  let failures = 2;
  using parts = Bun.serve({
    port: 0,
    async fetch(request) {
      const n = Number(new URL(request.url).pathname.slice(1));
      if (n === 3 && failures-- > 0) return new Response("", { status: 503 });
      await Bun.sleep(30 - n * 5);
      return new Response(new Uint8Array([n, n + 100]));
    },
  });
  const urls = [0, 1, 2, 3, 4, 5].map((n) => `${parts.url}${n}`);
  const written = [];
  const net = new Net();
  await net.parts([...urls.slice(0, 5).map((url) => ({ url })), { url: urls[5], range: "bytes=1-1" }], { write: async (b) => written.push(...b) });
  expect(written).toEqual([0, 100, 1, 101, 2, 102, 3, 103, 4, 104, 105]);

  const ahead = new Ahead(net);
  ahead.plan(urls);
  expect([...(await ahead.get(urls[0]))]).toEqual([0, 100]);
  expect(ahead.running.size).toBe(5);
  await expect(new Net({ signal: AbortSignal.abort(new Error("stop")) }).bytes(urls[0])).rejects.toThrow("stop");
});

test("reads anywhere in a big remote file", async () => {
  for (const habit of ["quick", "deaf"]) {
    const { getSize, read } = new Net({ bare: [server.url.host] }).blocks(`${server.url}${habit}/z`);
    expect(await getSize()).toBe(data.length);
    for (const [from, to] of [[0, 10], [2 ** 20 - 5, 2 ** 20 + 5], [3_000_000, 6_500_000], [data.length - 7, data.length]]) expect(Buffer.compare(await read(from, to), data.subarray(from, to))).toBe(0);
  }
});

test("cuts a fake image header off TS data", () => {
  const ts = new Uint8Array(188 * 4);
  for (let i = 0; i < 4; i++) ts[i * 188] = 0x47;
  const png = new Uint8Array(70 + ts.length);
  png.set([0x89, 0x50, 0x4e, 0x47]);
  png.set(ts, 70);
  expect(unwrap(png)).toEqual(ts);
  expect(unwrap(ts)).toBe(ts);
});
