// A small pixel-art toolkit for the articles' pictures (docs/data-articles.md). A scene script imports it, draws on
// a 128×72 canvas with colours given as "#rrggbb", and prints the article's "image" object:
//
//   import { Canvas, shade, mix } from "../../scripts/pixel/pixel.mjs";   (path relative to the scene script)
//   const c = new Canvas();
//   c.gradient(0, 0, 128, 40, ["#1d2b53", "#7e2553", "#ff7a45"]);   // dithered sky
//   …
//   console.log(JSON.stringify(c.image({ fr: "…", en: "…" })));
//
// Scene scripts are not part of the site: keep them outside public/ (e.g. /tmp). Only the printed JSON goes into the
// article file. Preview with:  node scripts/pixel/preview.mjs <article.json> out.ppm  (or any viewer of the SVG).
export const W = 128, H = 72;

const BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const toHex = (rgb) => "#" + rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
/** a colour lighter (k > 0) or darker (k < 0), k in −1…1 */
export const shade = (c, k) => toHex(hex(c).map((v) => (k >= 0 ? v + (255 - v) * k : v * (1 + k))));
/** colour a towards b by t */
export const mix = (a, b, t) => { const A = hex(a), B = hex(b); return toHex(A.map((v, i) => v + (B[i] - v) * t)); };

export class Canvas {
  constructor(w = W, h = H, bg = "#000000") { this.w = w; this.h = h; this.px = Array.from({ length: h }, () => Array(w).fill(bg)); }
  inside(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h; }
  set(x, y, c) { x = Math.round(x); y = Math.round(y); if (c && this.inside(x, y)) this.px[y][x] = c; }
  get(x, y) { return this.inside(x, y) ? this.px[y][x] : null; }
  rect(x, y, w, h, c) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j, c); }
  hline(x0, x1, y, c) { for (let i = Math.min(x0, x1); i <= Math.max(x0, x1); i++) this.set(i, y, c); }
  vline(x, y0, y1, c) { for (let j = Math.min(y0, y1); j <= Math.max(y0, y1); j++) this.set(x, j, c); }
  /** Bresenham line */
  line(x0, y0, x1, y1, c) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let e = dx + dy;
    for (;;) { this.set(x0, y0, c); if (x0 === x1 && y0 === y1) break; const e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; } }
  }
  /** vertical (or horizontal) gradient through several colours, ordered-dithered between neighbours */
  gradient(x, y, w, h, colours, horizontal = false) {
    const n = colours.length - 1;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const t = (horizontal ? i / Math.max(1, w - 1) : j / Math.max(1, h - 1)) * n;
      const k = Math.min(n - 1, Math.floor(t)), f = t - k;
      this.set(x + i, y + j, f * 16 > BAYER[(y + j) & 3][(x + i) & 3] + 0.5 ? colours[k + 1] : colours[k]);
    }
  }
  /** filled ellipse; fn(x, y) may return a colour per pixel (for shading) */
  ellipse(cx, cy, rx, ry, c) {
    for (let j = Math.floor(cy - ry); j <= Math.ceil(cy + ry); j++) for (let i = Math.floor(cx - rx); i <= Math.ceil(cx + rx); i++) {
      const d = ((i - cx) / rx) ** 2 + ((j - cy) / ry) ** 2;
      if (d <= 1) this.set(i, j, typeof c === "function" ? c(i, j, d) : c);
    }
  }
  /** filled polygon (even-odd scanline); points [[x,y],…] */
  poly(pts, c) {
    const ys = pts.map((p) => p[1]);
    for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++) {
      const xs = [];
      for (let i = 0; i < pts.length; i++) {
        const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % pts.length];
        if ((y0 <= y + 0.5 && y1 > y + 0.5) || (y1 <= y + 0.5 && y0 > y + 0.5)) xs.push(x0 + ((y + 0.5 - y0) / (y1 - y0)) * (x1 - x0));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.round(xs[k]); x < Math.round(xs[k + 1]); x++) this.set(x, y, typeof c === "function" ? c(x, y) : c);
    }
  }
  /** apply fn(colour, x, y) → colour to a region (lighting, vignettes) */
  map(x, y, w, h, fn) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (this.inside(i, j)) this.px[j][i] = fn(this.px[j][i], i, j) ?? this.px[j][i]; }
  /** draw a dark outline around every pixel of colour set `of` that touches a pixel not in it */
  outline(of, c) {
    const S = new Set(of), marks = [];
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) if (!S.has(this.px[y][x])) {
      if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => S.has(this.get(x + a, y + b)))) marks.push([x, y]);
    }
    for (const [x, y] of marks) this.px[y][x] = c;
  }
  /** a soft round glow: lightens towards `c` within radius r */
  glow(cx, cy, r, c, strength = 0.6) {
    this.map(Math.floor(cx - r), Math.floor(cy - r), 2 * r + 2, 2 * r + 2, (old, x, y) => {
      const d = Math.hypot(x - cx, y - cy) / r;
      if (d >= 1) return old;
      const t = (1 - d) ** 2 * strength;
      return BAYER[y & 3][x & 3] / 16 < t * 2 % 1 || t > 0.5 ? mix(old, c, Math.min(1, t)) : old;
    });
  }
  /** merge the closest colours (weighted by how often they are used) until at most `max` remain */
  reduce(max = 64) {
    const counts = new Map();
    for (const row of this.px) for (const c of row) counts.set(c, (counts.get(c) ?? 0) + 1);
    let pal = [...counts].map(([c, n]) => ({ rgb: hex(c), n, members: [c] }));
    const dist = (a, b) => { const r = (a.rgb[0] + b.rgb[0]) / 2; const [dr, dg, db] = [0, 1, 2].map((i) => a.rgb[i] - b.rgb[i]); return (2 + r / 256) * dr * dr + 4 * dg * dg + (2 + (255 - r) / 256) * db * db; };
    while (pal.length > max) {
      let best = Infinity, bi = 0, bj = 1;
      for (let i = 0; i < pal.length; i++) for (let j = i + 1; j < pal.length; j++) {
        const d = dist(pal[i], pal[j]) * Math.min(pal[i].n, pal[j].n);
        if (d < best) { best = d; bi = i; bj = j; }
      }
      const a = pal[bi], b = pal[bj], n = a.n + b.n;
      const keep = a.n >= b.n ? a : b; // keep the more used colour exactly: hand-picked colours survive
      pal[bi] = { rgb: keep.rgb, n, members: [...a.members, ...b.members] };
      pal.splice(bj, 1);
    }
    const to = new Map();
    for (const p of pal) for (const m of p.members) to.set(m, toHex(p.rgb));
    this.px = this.px.map((row) => row.map((c) => to.get(c)));
  }
  /** the article's "image": palette characters assigned to colours, rows of characters */
  image(alt, max = 64) {
    const CH = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!#$%&()*+,-./:;<=>?@[]^_{|}~";
    this.reduce(Math.min(max, CH.length));
    const counts = new Map();
    for (const row of this.px) for (const c of row) counts.set(c, (counts.get(c) ?? 0) + 1);
    const colours = [...counts.keys()];
    const key = new Map(colours.map((c, i) => [c, CH[i]]));
    return { alt, palette: Object.fromEntries(colours.map((c) => [key.get(c), c])), rows: this.px.map((r) => r.map((c) => key.get(c)).join("")) };
  }
}
