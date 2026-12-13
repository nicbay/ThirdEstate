// Look at an article's picture before publishing it: writes a PNG, 6× scale, that an image viewer (or Claude's Read
// tool) can open. No dependencies.
//   node scripts/pixel/preview.mjs public/data/articles/<slug>.json /tmp/<slug>.png
// or pass the "image" JSON a scene script printed instead of the article file.
import { readFileSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

const [src, out, scaleArg] = process.argv.slice(2);
if (!src || !out) { console.error("usage: node scripts/pixel/preview.mjs <article-or-image.json> <out.png> [scale]"); process.exit(1); }
const j = JSON.parse(readFileSync(src, "utf8"));
const img = j.image ?? j;
const S = Number(scaleArg) || 6, h = img.rows.length, w = img.rows[0].length;
const rgb = Object.fromEntries(Object.entries(img.palette).map(([k, v]) => [k, [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16))]));
const raw = Buffer.alloc((w * S * 3 + 1) * h * S);
let p = 0;
for (let y = 0; y < h * S; y++) {
  raw[p++] = 0;
  const row = img.rows[Math.floor(y / S)];
  for (let x = 0; x < w * S; x++) { const c = rgb[row[Math.floor(x / S)]] ?? [255, 0, 255]; raw[p++] = c[0]; raw[p++] = c[1]; raw[p++] = c[2]; }
}
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const cr = Buffer.alloc(4); cr.writeUInt32BE(crc(td)); return Buffer.concat([len, td, cr]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w * S, 0); ihdr.writeUInt32BE(h * S, 4); ihdr[8] = 8; ihdr[9] = 2;
writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]));
console.log(`${out}: ${w}×${h} at ${S}×, ${Object.keys(img.palette).length} colours`);
