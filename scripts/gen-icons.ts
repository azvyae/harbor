// Draws the extension icons (purple rounded square with a white bridge) as PNGs. Run: bun scripts/gen-icons.ts
import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf: Buffer) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type: string, data: Buffer) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};

function icon(size: number): Buffer {
  const ss = 4; // supersampling
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const r = size * 0.22;
  const inside = (x: number, y: number) => {
    const cx = Math.min(Math.max(x, r), size - r), cy = Math.min(Math.max(y, r), size - r);
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
  };
  // A small bridge: an arch over a deck.
  const white = (x: number, y: number) => {
    const u = x / size, v = y / size;
    const deck = v > 0.6 && v < 0.7 && u > 0.16 && u < 0.84;
    const d = Math.hypot(u - 0.5, (v - 0.66) * 1.15);
    const arch = v < 0.62 && d > 0.2 && d < 0.3;
    const posts = v >= 0.6 && v < 0.8 && ((u > 0.2 && u < 0.29) || (u > 0.71 && u < 0.8));
    return deck || arch || posts;
  };
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let a = 0, w = 0;
      for (let sy = 0; sy < ss; sy++) for (let sx = 0; sx < ss; sx++) {
        const px = x + (sx + 0.5) / ss, py = y + (sy + 0.5) / ss;
        if (inside(px, py)) { a++; if (white(px, py)) w++; }
      }
      const n = ss * ss, o = y * (size * 4 + 1) + 1 + x * 4;
      const t = a ? w / a : 0;
      raw[o] = Math.round(124 + (255 - 124) * t);
      raw[o + 1] = Math.round(58 + (255 - 58) * t);
      raw[o + 2] = Math.round(237 + (255 - 237) * t);
      raw[o + 3] = Math.round((a / n) * 255);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

const dir = join(import.meta.dir, "..", "extension", "icons");
for (const s of [16, 32, 48, 128]) writeFileSync(join(dir, `${s}.png`), icon(s));
console.log("icons written to", dir);
