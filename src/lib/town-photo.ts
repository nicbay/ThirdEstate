// A town's photo (Wikidata P18, on Wikimedia Commons, the one its card shows) turned into its landmark for the night
// strip: the sky is taken out, what stands against it is shrunk to the strip's pixel size, its colours are snapped
// to the town art's own palette and it is outlined in ink like the houses. Only photos that read as a landmark are
// used: a building or a skyline standing clear against the sky. Views from above, collages, facades filling the
// frame and trees are left out, and the town is drawn around its church instead.
// Readers' browsers already load this photo for the town card; Commons serves it with CORS, so it can be read.

type RGB = [number, number, number];
type Lab = [number, number, number];

function lab(r: number, g: number, b: number): Lab {
  const f = (c: number) => { c /= 255; return c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92; };
  const R = f(r), G = f(g), B = f(b);
  const t = (v: number) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
  const x = t((R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047), y = t(R * 0.2126 + G * 0.7152 + B * 0.0722), z = t((R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const d2 = (a: Lab, b: Lab) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
const chroma = (p: Lab) => Math.hypot(p[1], p[2]);

interface Grab { w: number; h: number; L: Lab[] }
function grab(img: HTMLImageElement, sx: number, sy: number, sw: number, sh: number, w: number, h: number): Grab {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const x = c.getContext("2d", { willReadFrequently: true })!;
  x.imageSmoothingQuality = "high";
  x.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data;
  const L: Lab[] = new Array(w * h);
  for (let i = 0; i < w * h; i++) L[i] = lab(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
  return { w, h, L };
}

/** What stands on the ground: the sky is flooded in from the top edge (its own colour, gradients, white clouds), and
 *  only the mass joined to the bottom edge is kept. `tops` is each column's first kept row. */
function standing({ w, h, L }: Grab) {
  const med = [0, 1, 2].map((k) => L.slice(0, w).map((p) => p[k]).sort((a, b) => a - b)[w >> 1]) as Lab;
  const sky = new Uint8Array(w * h);
  const q: number[] = [];
  for (let x = 0; x < w; x++) if (d2(L[x], med) < 900 || (L[x][0] > 68 && chroma(L[x]) < 22)) { sky[x] = 1; q.push(x); }
  const near = (i: number) => { const x = i % w, y = (i - x) / w; return [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]; };
  while (q.length) {
    const i = q.pop()!;
    for (const j of near(i)) {
      if (j < 0 || sky[j]) continue;
      const a = L[i], b = L[j];
      const cloud = b[0] > 66 && chroma(b) < 20;
      if ((d2(a, b) < 81 && d2(b, med) < 1444) || (cloud && d2(a, b) < 256)) { sky[j] = 1; q.push(j); }
    }
  }
  const keep = new Uint8Array(w * h);
  const s: number[] = [];
  for (let x = 0; x < w; x++) { const j = (h - 1) * w + x; if (!sky[j]) { keep[j] = 1; s.push(j); } }
  while (s.length) for (const j of near(s.pop()!)) if (j >= 0 && !keep[j] && !sky[j]) { keep[j] = 1; s.push(j); }
  const tops: number[] = [];
  for (let x = 0; x < w; x++) { let y = 0; while (y < h && !keep[y * w + x]) y++; tops.push(y); }
  return { keep, tops };
}

/** Whether the photo reads as a landmark, and the part of it to draw. */
function frame(img: HTMLImageElement) {
  const h0 = 120, w0 = Math.max(16, Math.round((h0 * img.naturalWidth) / img.naturalHeight));
  const g = grab(img, 0, 0, img.naturalWidth, img.naturalHeight, w0, h0);
  const { keep, tops } = standing(g);
  const sorted = [...tops].sort((a, b) => a - b);
  const minTop = sorted[0], medTop = sorted[w0 >> 1];
  let skyN = 0, skyTopQ = 0, mass = 0, unclear = 0;
  for (let i = 0; i < w0 * h0; i++) if (!keep[i]) { skyN++; if (i < (w0 * h0) / 4) skyTopQ++; }
  // trees and shadow at the top of what stands: not a landmark
  for (let y = minTop; y < minTop + (h0 - minTop) / 2; y++) for (let x = 0; x < w0; x++) {
    const i = y * w0 + x; if (!keep[i]) continue;
    mass++; const p = g.L[i]; if ((p[1] < -4 && p[2] > 2) || p[0] < 22) unclear++;
  }
  const ok = tops.filter((t) => t > 0).length / w0 > 0.6 // sky along the top edge
    && tops.filter((t) => t < h0).length / w0 > 0.9 // ground along the bottom edge
    && skyN / (w0 * h0) > 0.15 && skyN / (w0 * h0) < 0.8
    && skyTopQ / ((w0 * h0) / 4) > 0.6 // a clear sky over the top quarter
    && (medTop - minTop) / h0 > 0.18 // something rises above the rest
    && unclear / Math.max(1, mass) < 0.3;
  if (!ok) return null;
  // around the highest point, at most 1.3 times as wide as it is tall, its ends moved to low points of the skyline
  const peak = tops.indexOf(minTop);
  const half = Math.round(Math.min(w0, (h0 - minTop) * 1.3) / 2);
  let x0 = Math.max(0, Math.min(w0 - 2 * half, peak - half)), x1 = Math.min(w0, x0 + 2 * half);
  const low = (a: number, b: number) => { let best = a, bv = -1; for (let x = Math.max(0, a); x < Math.min(w0, b); x++) if (tops[x] > bv) { bv = tops[x]; best = x; } return best; };
  const span = x1 - x0;
  x0 = low(x0, x0 + Math.round(span * 0.2));
  x1 = low(x1 - Math.round(span * 0.2), x1) + 1;
  return { x0, x1, minTop, h0 };
}

const INK: RGB = [17, 18, 22];
const nameSaysNo = /montage|collage|mosa[iï]|panoram|a[ée]rien|aerial|infobox|carte|\bmap\b|\bplan\b|blason|logo|drapeau|flag/i;

/** The landmark drawn from the photo, `height` pixels tall (outline included), or null if the photo won't do.
 *  `palette`: the town art's colours, so the landmark matches the houses. */
export async function photoLandmark(thumb: string, file: string, palette: RGB[], height = 96): Promise<ImageData | null> {
  if (nameSaysNo.test(file) || !/^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(thumb)) return null;
  const url = thumb.includes("/thumb/") ? thumb.replace(/\/\d+px-/, "/330px-") : thumb;
  const img = await new Promise<HTMLImageElement | null>((ok) => {
    const im = new Image();
    im.crossOrigin = "anonymous"; im.decoding = "async";
    im.onload = () => ok(im); im.onerror = () => ok(null);
    im.src = url;
  });
  if (!img || !img.naturalWidth) return null;
  try {
    const f = frame(img);
    if (!f) return null;
    const H = height - 1;
    const k = img.naturalHeight / f.h0;
    const sy = Math.max(0, (f.minTop - 2) * k), sh = img.naturalHeight - sy, sx = f.x0 * k, sw = (f.x1 - f.x0) * k;
    const w = Math.max(8, Math.round((H * sw) / sh));
    const g = grab(img, sx, sy, sw, sh, w, H);
    const { keep } = standing(g);
    // a little darker than daylight, in the ten palette colours it uses most
    const pal = palette.map((c) => ({ c, l: lab(...c) }));
    const near = (p: Lab, set: typeof pal) => { let best = set[0], bd = Infinity; for (const s of set) { const d = d2(p, s.l); if (d < bd) { bd = d; best = s; } } return best; };
    const dim = (p: Lab): Lab => [p[0] * 0.8, p[1] * 0.8, p[2] * 0.8];
    const count = new Map<(typeof pal)[number], number>();
    for (let i = 0; i < w * H; i++) if (keep[i]) { const s = near(dim(g.L[i]), pal); count.set(s, (count.get(s) ?? 0) + 1); }
    const few = [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([s]) => s);
    if (!few.length) return null;
    const out = new ImageData(w + 2, H + 1);
    const put = (x: number, y: number, c: RGB) => { const o = (y * (w + 2) + x) * 4; out.data[o] = c[0]; out.data[o + 1] = c[1]; out.data[o + 2] = c[2]; out.data[o + 3] = 255; };
    for (let y = 0; y < H; y++) for (let x = 0; x < w; x++) if (keep[y * w + x]) put(x + 1, y + 1, near(dim(g.L[y * w + x]), few).c);
    // one pixel of ink against the sky
    const at = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < H && keep[y * w + x] === 1;
    for (let y = 0; y < H + 1; y++) for (let x = 0; x < w + 2; x++) {
      if (at(x - 1, y - 1)) continue;
      if (at(x - 2, y - 1) || at(x, y - 1) || at(x - 1, y) || at(x - 1, y - 2)) put(x, y, INK);
    }
    return out;
  } catch {
    return null; // served without CORS after all: no landmark rather than a broken one
  }
}
