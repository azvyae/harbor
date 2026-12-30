import { expect, test } from "bun:test";
import { absolutize, onlyVariant, parseMaster, parseMedia } from "../../extension/media/engine/hls.js";

const master = `#EXTM3U
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="English",AUTOSELECT=YES,URI="en.m3u8"
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="Indonesia",DEFAULT=YES,URI="id.m3u8"
#EXT-X-STREAM-INF:BANDWIDTH=900000,RESOLUTION=640x360,CODECS="avc1.4d401e,mp4a.40.2",AUDIO="a"
low/v.m3u8

#EXT-X-STREAM-INF:BANDWIDTH=5000000,AVERAGE-BANDWIDTH=4000000,RESOLUTION=1920x1080,FRAME-RATE=59.94,AUDIO="a"
/high/v.m3u8?x=1,2
#EXT-X-STREAM-INF:BANDWIDTH=64000,CODECS="mp4a.40.5"
sound.m3u8
`;

test("reads qualities and picks the default sound", () => {
  const { variants, children } = parseMaster(master, "https://a.b/c/m.m3u8?q=1");
  expect(variants.map((v) => [v.height, v.fps, v.bandwidth, v.audioOnly])).toEqual([[1080, 60, 4000000, false], [360, 0, 900000, false], [0, 0, 64000, true]]);
  expect(variants[0].url).toBe("https://a.b/high/v.m3u8?x=1,2");
  expect(variants[0].audioUrl).toBe("https://a.b/c/id.m3u8");
  expect(variants[2].audioUrl).toBeNull();
  expect(children).toHaveLength(5);
});

test("adds up a media playlist and spots live and protected ones", () => {
  const text = '#EXTM3U\r\n#EXT-X-KEY:METHOD=AES-128,URI="k.bin"\r\n#EXTINF:4.5,\r\n1.ts\r\n#EXTINF:3,\r\n2.ts\r\n#EXT-X-ENDLIST';
  expect(parseMedia(text, "https://a.b/")).toEqual({ segments: ["https://a.b/1.ts", "https://a.b/2.ts"], duration: 7.5, live: false, locked: false });
  expect(absolutize(text, "https://a.b/")).toContain('URI="https://a.b/k.bin"');
  expect(parseMedia("#EXTM3U\n#EXTINF:4,\na.ts", "https://a.b/").live).toBe(true);
  expect(parseMedia('#EXTM3U\n#EXT-X-KEY:METHOD=SAMPLE-AES,URI="skd://x",KEYFORMAT="com.apple.streamingkeydelivery"\n#EXTINF:4,\na.ts', "https://a.b/").locked).toBe(true);
});

test("offers only the picked quality", () => {
  expect(onlyVariant({ url: "https://v", audioUrl: "https://s" })).toContain('AUDIO="a"\nhttps://v');
  expect(onlyVariant({ url: "https://v" })).not.toContain("EXT-X-MEDIA");
});
