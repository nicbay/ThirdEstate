// Look at an article's picture before publishing it: writes a PNG, 6× scale, that any image viewer can open. No dependencies.
//   node scripts/pixel/preview.mjs public/data/articles/<slug>.json /tmp/<slug>.png
// or pass the "image" JSON a scene script printed instead of the article file.
import { readFileSync, writeFileSync } from "node:fs";
import { pngOf } from "./png.mjs";

const [src, out, scaleArg] = process.argv.slice(2);
if (!src || !out) { console.error("usage: node scripts/pixel/preview.mjs <article-or-image.json> <out.png> [scale]"); process.exit(1); }
const j = JSON.parse(readFileSync(src, "utf8"));
const img = j.image ?? j;
writeFileSync(out, pngOf(img, Number(scaleArg) || 6));
console.log(`${out}: ${img.rows[0].length}×${img.rows.length}, ${Object.keys(img.palette).length} colours`);
