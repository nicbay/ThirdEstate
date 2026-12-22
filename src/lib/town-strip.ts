// The night strip of a commune at the foot of the homepage's dark band. Its landscape; its town in the region's
// architecture, a darker back row of houses behind a front row built wall to wall, the town hall with its flag and
// the church; its landmark rising behind the roofs, flying the town's coat of arms. The landmark is a big city's own
// drawing, else the town's photo turned to pixels (lib/town-photo.ts) when it shows one, else the church stands in
// the middle. Drawn on a canvas at the art's own pixel size and scaled by a whole number, so every pixel stays
// square. Loaded lazily, after the page is up: the art is one 160 KB image (src/art/towns-atlas.png).
import meta from "../art/towns-atlas.json";
import atlasUrl from "../art/towns-atlas.png?url";
import { townLook, type TownFacts, type TownLook } from "./town-style";
import { photoLandmark } from "./town-photo";
import { armsPixels } from "./arms";
import { L } from "../i18n";
import { esc, safeUrl } from "../util";
import "../styles/town-sky.css";

type Rect = [number, number, number, number];
type RGB = [number, number, number];
interface Atlas {
  w: number; h: number; sprites: Record<string, Rect>;
  styles: Record<string, { house: string[]; mairie: string; church: string; signature: string }>;
  landmarks: Record<string, string>; ranges: Record<string, string>;
}
const A = meta as unknown as Atlas;
const MOUNTAINS = new Set(["alpes", "pyrenees", "massif-central", "vosges", "jura", "corse"]);
const STREET = "#0d0f1a", GROUND = "#16261d", GROUND2 = "#213a2b", POLE = "#aab0bb";
/** The back row stands further up the street: this much higher, and in the dark. */
const BACK = 7, NIGHT = "rgba(11, 13, 24, 0.52)";

interface Art { img: HTMLImageElement; px: Uint8ClampedArray; palette: RGB[] }
let artP: Promise<Art> | null = null;
const loadArt = () => (artP ??= new Promise<HTMLImageElement>((ok, fail) => {
  const im = new Image(); im.decoding = "async"; im.onload = () => ok(im); im.onerror = fail; im.src = atlasUrl;
}).then((img) => {
  // its pixels (to find roofs) and its colours (for landmarks drawn from photos)
  const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight;
  const x = c.getContext("2d", { willReadFrequently: true })!; x.drawImage(img, 0, 0);
  const px = x.getImageData(0, 0, c.width, c.height).data;
  const seen = new Map<number, number>();
  for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 200) { const k = (px[i] << 16) | (px[i + 1] << 8) | px[i + 2]; seen.set(k, (seen.get(k) ?? 0) + 1); }
  const palette = [...seen].filter(([, n]) => n > 20).map(([k]): RGB => [k >> 16, (k >> 8) & 255, k & 255]);
  return { img, px, palette };
}));

/** A small seeded generator (mulberry32): the same town always draws the same street. */
function random(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** A building ready to draw: mirrored or not, in the dark or not. */
const pieces = new Map<string, HTMLCanvasElement>();
function piece(art: Art, key: string, flip: boolean, dark: boolean) {
  const id = `${key}|${+flip}|${+dark}`;
  let c = pieces.get(id);
  if (c) return c;
  const r = A.sprites[key];
  c = document.createElement("canvas"); c.width = r[2]; c.height = r[3];
  const x = c.getContext("2d")!;
  x.imageSmoothingEnabled = false;
  if (flip) { x.translate(r[2], 0); x.scale(-1, 1); }
  x.drawImage(art.img, r[0], r[1], r[2], r[3], 0, 0, r[2], r[3]);
  if (dark) { x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = "source-atop"; x.fillStyle = NIGHT; x.fillRect(0, 0, r[2], r[3]); }
  pieces.set(id, c);
  return c;
}
/** First solid row of a sprite's column: where its roof is. */
function roofAt(art: Art, key: string, col: number) {
  const r = A.sprites[key];
  for (let y = 0; y < r[3]; y++) if (art.px[((r[1] + y) * A.w + r[0] + col) * 4 + 3] > 128) return y;
  return r[3];
}
/** The highest point of an image (a landmark's tip): [x, y]. */
function tipOf(data: ImageData): [number, number] {
  for (let y = 0; y < data.height; y++) {
    const xs: number[] = [];
    for (let x = 0; x < data.width; x++) if (data.data[(y * data.width + x) * 4 + 3] > 128) xs.push(x);
    if (xs.length) return [xs[xs.length >> 1], y];
  }
  return [data.width >> 1, 0];
}

/** The region's houses in an order that doesn't repeat itself: each house once each way round before any again,
 *  never the same one twice in a row. */
function houses(list: string[], rnd: () => number) {
  let pool: [string, boolean][] = [];
  let last = "";
  return () => {
    if (!pool.length) {
      pool = list.flatMap((k): [string, boolean][] => [[k, false], [k, true]]);
      for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    }
    const i = Math.max(0, pool.findIndex(([k]) => k !== last));
    const [key, flip] = pool.splice(i, 1)[0];
    last = key;
    return { key, flip };
  };
}

interface Placed { key: string; flip: boolean; x: number }
/** A row of buildings centred on `cx`, about `span` wide: the civic ones at their places along it, houses between,
 *  each overlapping the last by `overlap()` (wall to wall) or leaving `gapAfter(i)` between groups (a village). */
function row(next: () => { key: string; flip: boolean }, cx: number, span: number, civic: { key: string; at: number }[], overlap: () => number, gapAfter: (i: number) => number) {
  const w = (k: string) => A.sprites[k][2];
  const list: { key: string; flip: boolean }[] = [];
  let total = civic.reduce((t, c) => t + w(c.key) - 3, 0);
  while (total < span || list.length < 2) { const h = next(); list.push(h); total += w(h.key) - 3; }
  const n = list.length + civic.length;
  for (const c of [...civic].sort((a, b) => a.at - b.at)) list.splice(Math.min(list.length, Math.round(c.at * (n - 1))), 0, { key: c.key, flip: false });
  const out: Placed[] = [];
  let x = 0;
  list.forEach((it, i) => { out.push({ ...it, x }); x += w(it.key) - overlap() + gapAfter(i); });
  const end = out.length ? out[out.length - 1].x + w(out[out.length - 1].key) : 0;
  const shift = Math.round(cx - end / 2);
  for (const p of out) p.x += shift;
  return out;
}

export interface Extras { photo?: ImageData | null; flag?: ImageData | null; low?: boolean }

/** Draws the strip for a look on the canvas, `cssWidth` wide, each art pixel `scale` screen pixels. */
export function drawStrip(canvas: HTMLCanvasElement, art: Art, look: TownLook, cssWidth: number, scale: number, ex: Extras = {}) {
  const W = Math.max(120, Math.ceil(cssWidth / scale));
  const narrow = W < 260;
  const st = A.styles[look.style];
  const rnd = random(look.seed);
  const sp = (k: string) => A.sprites[k];
  const range = sp(A.ranges[look.range] ?? A.ranges["campagne"]);
  const lift = MOUNTAINS.has(look.range) ? 22 : 0;
  // the landmark: the city's own drawing, else the photo's; it stands behind the back row, its foot hidden
  const hand = look.landmark ? sp(A.landmarks[look.landmark]) : null;
  const photo = !hand && ex.photo ? ex.photo : null;
  // (in the town card, the tallest towers go down behind the houses, and the flag flies on the town hall)
  const lm = hand ? { w: hand[2], h: hand[3], sink: ex.low ? Math.max(2, hand[3] - 108) : 2 } : photo ? { w: photo.width, h: photo.height, sink: 10 } : null;
  const flagH = ex.flag ? ex.flag.height + 4 : 0;
  const tallest = Math.max(...[...st.house, st.church, st.signature].map((k) => sp(k)[3]));
  const H = Math.max(range[3] + lift, tallest + BACK, sp(st.mairie)[3] + (lm && !ex.low ? 0 : flagH), lm ? lm.h - lm.sink + BACK + (ex.low ? 0 : flagH) : 0, 64) + 4;
  canvas.width = W; canvas.height = H;
  canvas.style.width = `${W * scale}px`; canvas.style.height = `${H * scale}px`;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, W, H);
  const base = H - 2;

  // the landscape, tiled from a seeded offset; mountains stand back behind a strip of fields
  const off = Math.floor(rnd() * range[2]);
  for (let x = -off; x < W; x += range[2]) ctx.drawImage(art.img, range[0], range[1], range[2], range[3], x, base - range[3] - lift, range[2], range[3]);
  if (lift) {
    ctx.fillStyle = GROUND; ctx.fillRect(0, base - lift, W, lift);
    ctx.fillStyle = GROUND2; for (let x = 0; x < W; x += 3) ctx.fillRect(x, base - lift, 1, 1);
  }

  // how much of the strip the town takes: a hamlet a little, a city all of it; the town a little off centre
  const size = look.size;
  const span = size >= 4 ? W + 24 : Math.min(W - 8, [96, 150, 230, 340][size]);
  const cx = Math.round(W / 2 + (narrow || size >= 4 ? 0 : (rnd() - 0.5) * W * 0.16));

  let lmX = 0, lmY = 0;
  if (lm) {
    lmX = Math.round(Math.max(0, Math.min(W - lm.w, (ex.low ? W * 0.76 : cx) - lm.w / 2))); // in the card, clear of the town's name (top left)
    lmY = base - BACK - lm.h + lm.sink;
    if (hand) ctx.drawImage(art.img, hand[0], hand[1], hand[2], hand[3], lmX, lmY, hand[2], hand[3]);
    else if (photo) { const c = document.createElement("canvas"); c.width = photo.width; c.height = photo.height; c.getContext("2d")!.putImageData(photo, 0, 0); ctx.drawImage(c, lmX, lmY); }
  }

  // the back row: further up the street, in the dark, closer together
  const draw = (p: Placed, dark: boolean, foot: number) => { const r = sp(p.key); ctx.drawImage(piece(art, p.key, p.flip, dark), p.x, foot - r[3]); };
  if (size >= 1) {
    const back = row(houses(st.house, random(look.seed ^ 0x9e3779b9)), cx, span * (size >= 4 ? 1 : size === 1 ? 0.45 : 0.75), [], () => 6 + Math.floor(rnd() * 5), () => 0);
    for (const p of back) draw(p, true, base - BACK);
  }

  // the front row: the town hall, the church in the middle when no landmark stands there, the region's building
  const civic = [{ key: st.mairie, at: 0.3 }, ...(lm ? [] : [{ key: st.church, at: 0.5 }]), ...(size >= 1 ? [{ key: st.signature, at: 0.8 }] : [])];
  // a village: houses in twos and threes with gardens between; a town: wall to wall
  const groups = size <= 1;
  let run = 0, runLen = 2 + Math.floor(rnd() * 2);
  const gapAfter = () => { if (!groups) return 0; if (++run < runLen) return 0; run = 0; runLen = 2 + Math.floor(rnd() * 2); return 8 + Math.floor(rnd() * 10); };
  const front = row(houses(st.house, rnd), cx, span, civic, () => (groups ? 2 : 3 + Math.floor(rnd() * 3)), gapAfter);
  for (const p of front) draw(p, false, base);
  ctx.fillStyle = STREET; ctx.fillRect(0, base, W, 2);

  // the town's flag: its coat of arms on a pole, from the landmark's highest point, else beside the town hall's
  if (ex.flag) {
    let px = -1, py = 0;
    if (hand && !ex.low) {
      let best = hand[3], col = 0;
      for (let c = 0; c < hand[2]; c++) { const t = roofAt(art, A.landmarks[look.landmark!], c); if (t < best) { best = t; col = c; } }
      px = lmX + col; py = lmY + best;
    } else if (photo && !ex.low) {
      const [tx, ty] = tipOf(photo); px = lmX + tx; py = lmY + ty;
    } else {
      const m = front.find((p) => p.key === st.mairie);
      if (m) { const col = Math.round(sp(st.mairie)[2] * 0.8); px = m.x + col; py = base - sp(st.mairie)[3] + roofAt(art, st.mairie, col); }
    }
    if (px >= 0) {
      const pole = ex.flag.height + 3;
      const c = document.createElement("canvas"); c.width = ex.flag.width; c.height = ex.flag.height; c.getContext("2d")!.putImageData(ex.flag, 0, 0);
      ctx.fillStyle = POLE; ctx.fillRect(px, py - pole, 1, pole);
      // hang it on the side with room
      const fx = px + 1 + ex.flag.width <= W ? px + 1 : px - ex.flag.width;
      ctx.drawImage(c, fx, py - pole);
    }
  }
  return { look, width: W, height: H };
}

export interface TownPhoto { thumb: string; file: string; author?: string; licence?: string; page?: string }

/** A landmark drawn from a photo is this tall, by the town's size (art pixels); lower in the town card. */
const PHOTO_H = [92, 100, 112, 126, 136], PHOTO_H_LOW = [62, 68, 76, 84, 90];

/** Puts the strip of a commune (or, with no town, a village of France) into `host`, and keeps it the right width.
 *  `photo` and `arms` are the town's picture and coat of arms on Wikimedia Commons, when it has them. In the town card
 *  (`low`) the town is drawn a size larger when that fits under what stands above it, `clear` pixels tall. */
export async function mountTownStrip(host: HTMLElement, town: TownFacts, extra: { photo?: TownPhoto | null; arms?: string | null; low?: boolean; clear?: () => number } = {}) {
  const art = await loadArt();
  const look = townLook(town, Object.keys(A.styles));
  const late = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<null>((ok) => setTimeout(() => ok(null), ms))]);
  const photoP = !look.landmark && extra.photo ? photoLandmark(extra.photo.thumb, extra.photo.file, art.palette, (extra.low ? PHOTO_H_LOW : PHOTO_H)[look.size]).catch(() => null) : Promise.resolve(null);
  const flagP = extra.arms ? armsPixels(extra.arms, 10, 12).catch(() => null) : Promise.resolve(null);
  // the town card answers a click: it draws the town at once and adds its photo landmark and its flag when they arrive
  const wait = extra.low ? 700 : 5000;
  let [photo, flag] = await Promise.all([late(photoP, wait), late(flagP, wait)]);
  // behind the houses the clouds, in front of them the rain or snow and the fog (styles/town-sky.css; data-sky,
  // set by the page from the weather, decides which show); above them the notes: the sky, the photo's author
  const layer = (cls: string) => { const d = document.createElement("div"); d.className = cls; d.setAttribute("aria-hidden", "true"); return d; };
  const notes = document.createElement("div"); notes.className = "town-notes";
  const canvas = document.createElement("canvas"); canvas.setAttribute("aria-hidden", "true");
  host.append(layer("sky-clouds"), notes, canvas, layer("sky-fall"), layer("sky-fog"));
  const label = () => {
    if (photo && extra.photo) {
      // a drawing made from a Commons photo: its author and licence, as the licence asks
      const p = extra.photo;
      const who = esc((p.author ?? "").replace(/<[^>]*>/g, "").trim().slice(0, 60) || L("un contributeur", "a contributor"));
      notes.insertAdjacentHTML("beforeend", `<p class="town-credit">${L("Dessin d’après une photo de", "Drawn from a photo by")} ${p.page ? `<a href="${esc(safeUrl(p.page))}" target="_blank" rel="noopener">${who}</a>` : who}${p.licence ? `, ${esc(p.licence).replace(/ /g, "&nbsp;")}` : ""}</p>`);
    }
    host.dataset.landmark = look.landmark ?? (photo ? "photo" : "");
  };
  label();
  host.dataset.style = look.style;
  let lastW = -1, scale = 0;
  const paint = (w: number, to: number) => { scale = to; drawStrip(canvas, art, look, w, to, { photo, flag, low: extra.low }); };
  const draw = () => {
    const w = host.clientWidth, base = w >= 1600 ? 3 : 2;
    if (!w) return;
    if (w !== lastW) { lastW = w; paint(w, base); }
    if (!extra.clear) return;
    const tall = parseFloat(canvas.style.height) / scale, want = tall * (base + 1) <= host.clientHeight - extra.clear() ? base + 1 : base;
    if (want !== scale) paint(w, want);
  };
  draw();
  const ro = new ResizeObserver(() => requestAnimationFrame(draw));
  ro.observe(host);
  let stopped = false;
  if (extra.low) void Promise.all([late(photoP, 12000), late(flagP, 12000)]).then(([p, f]) => {
    if (stopped || (p === photo && f === flag)) return;
    const first = !photo && p;
    photo = p; flag = f; lastW = -1;
    draw();
    if (first) label();
  });
  return { look, notes, stop: () => { stopped = true; ro.disconnect(); } };
}
