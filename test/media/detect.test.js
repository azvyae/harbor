import { expect, test } from "bun:test";
import { classify, dispositionName, safeName, totalSize, visible } from "../../extension/media/detect.js";

test("tells streams, files, pieces and code apart", () => {
  expect(classify("https://a.b/x/master.m3u8?t=1", "text/plain").kind).toBe("hls");
  expect(classify("https://a.b/play", "application/vnd.apple.mpegurl").kind).toBe("hls");
  expect(classify("https://a.b/x.mpd").kind).toBe("dash");
  expect(classify("https://a.b/x.ts", "video/mp2t").kind).toBe("ts");
  expect(classify("https://a.b/x.ts", "binary/octet-stream").kind).toBe("ts");
  expect(classify("https://a.b/src/main.ts", "text/javascript")).toBeNull();
  expect(classify("https://a.b/seg1.m4s", "video/iso.segment").kind).toBe("piece");
  expect(classify("https://a.b/get?id=4", "audio/mp4; codecs=mp4a")).toEqual({ kind: "file", ext: "m4a", media: "audio" });
  expect(classify("https://a.b/song.flac", "application/octet-stream")).toEqual({ kind: "file", ext: "flac", media: "audio" });
  expect(classify("https://a.b/x.mp4", "text/html")).toBeNull();
  expect(classify("https://a.b/data.bin", "application/octet-stream")).toBeNull();
});

test("hides pieces and inner playlists once a stream is listed", () => {
  const master = { url: "m", kind: "hls", at: 2, info: { children: ["c"] } };
  const child = { url: "c", kind: "hls", at: 3 };
  const piece = { url: "p", kind: "file", via: "script", at: 4 };
  const advert = { url: "a", kind: "file", via: "element", at: 1 };
  const ts = { url: "t", kind: "ts", via: "script", at: 5 };
  expect(visible([master, child, piece, advert, ts], true).map((i) => i.url)).toEqual(["m", "a"]);
  expect(visible([piece, ts], false).map((i) => i.url)).toEqual(["t", "p"]);
  expect(visible([{ ...piece, size: 9 }, { url: "b", kind: "blob", size: 9, at: 1 }], false).map((i) => i.url)).toEqual(["b"]);
});

test("lists a playlist once when the page fetches it and plays it as a blob", () => {
  const info = { same: "first.ts 12" };
  expect(visible([{ url: "x", kind: "hls", at: 1, info }, { url: "blob:x", kind: "hls", at: 2, info }], true)).toHaveLength(1);
});

test("reads sizes and names", () => {
  expect(totalSize({ "content-range": "bytes 0-99/5000", "content-length": "100" })).toBe(5000);
  expect(totalSize({})).toBeNull();
  expect(dispositionName("attachment; filename=\"a b.mp4\"; filename*=UTF-8''a%20%C3%A9.mp4")).toBe("a é.mp4");
  expect(dispositionName("attachment; filename=x.mp4")).toBe("x.mp4");
  expect(safeName("  ..What? A/B: \"test\" | 1.  ")).toBe("What A B test 1");
  expect(safeName("???")).toBe("media");
});
