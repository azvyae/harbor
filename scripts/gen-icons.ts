// Draws the extension icons (purple rounded square with a white anchor) as PNGs. Run: bun scripts/gen-icons.ts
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
  // An anchor, the harbor symbol: ring, shank, stock, curved arms with flukes.
  const inTri = (px: number, py: number, [ax, ay]: number[], [bx, by]: number[], [cx, cy]: number[]) => {
    const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
    const d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
    const d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
    return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
  };
  const white = (x: number, y: number) => {
    const u = x / size, v = y / size;
    const ringD = Math.hypot(u - 0.5, v - 0.215);
    const ring = ringD > 0.052 && ringD < 0.1;
    const shank = Math.abs(u - 0.5) < 0.045 && v > 0.3 && v < 0.8;
    const stock = Math.abs(v - 0.385) < 0.035 && Math.abs(u - 0.5) < 0.17;
    const stockCaps = Math.hypot(Math.abs(u - 0.5) - 0.17, v - 0.385) < 0.035;
    const armD = Math.hypot(u - 0.5, v - 0.5);
    const arms = armD > 0.255 && armD < 0.315 && v > 0.56;
    const flukes =
      inTri(u, v, [0.12, 0.5], [0.3, 0.6], [0.165, 0.665]) || inTri(u, v, [0.88, 0.5], [0.7, 0.6], [0.835, 0.665]);
    return ring || shank || stock || stockCaps || arms || flukes;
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
