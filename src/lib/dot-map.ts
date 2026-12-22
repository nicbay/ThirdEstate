// The homepage's map of France: one dot per commune (public/data/geo/commune-dots.json, built by
// scripts/build-commune-dots.mjs), sized by population and coloured by the 2024 legislative first round in its
// constituency, left (red) to right (blue). A click or a tap picks the commune nearest to it. The wheel zooms where the
// pointer is (the page does not scroll while the pointer is over the map), a drag pans; with a finger, the page scrolls
// over the whole country and the map pans once it is zoomed in, two fingers zoom. The names (commune-names.json) load
// only once a mouse points at the map. Drawn on a canvas; no map tiles, no service.
import { fetchJson } from "../data";
import { L } from "../i18n";

interface Dots { c: string; x: number[]; y: number[]; p: string; s: string }
export interface DotMap {
  /** Ring the commune last looked at. The view stays where the reader left it, unless the ring would be out of sight. */
  mark(code: string): void;
  stop(): void;
}

/** Left (0) to right (8), bright on night. */
const PAL = ["#ff3d55", "#ff5a6a", "#ff7f88", "#d98fa8", "#8e86c9", "#6f9cf0", "#4f9dff", "#3b7bff", "#2f5fe0"];
const COSLAT = Math.cos((46.5 * Math.PI) / 180);
const X0 = -5.2, X1 = 9.7, Y0 = 41.3, Y1 = 51.15; // metropolitan France and Corsica, in degrees
const KMAX = 48;

let dotsP: Promise<Dots> | null = null;
let namesP: Promise<string[]> | null = null;
const loadDots = () => (dotsP ??= fetchJson<Dots>("/data/geo/commune-dots.json"));
const loadNames = () => (namesP ??= fetchJson<{ n: string }>("/data/geo/commune-names.json").then((j) => j.n.split("|")).catch(() => []));

export async function mountDotMap(host: HTMLElement, opts: { label: string; onPick: (code: string) => void }): Promise<DotMap> {
  const d = await loadDots();
  const n = d.p.length;
  const codes = d.c.split(",");
  const lon = new Float32Array(n), lat = new Float32Array(n);
  for (let i = 0, x = 0, y = 0; i < n; i++) { x += d.x[i]; y += d.y[i]; lon[i] = x / 100; lat[i] = y / 100; }
  const pop = Uint8Array.from(d.p, (ch) => +ch), side = Uint8Array.from(d.s, (ch) => +ch);
  // draw order: by colour then size, so each colour is one batch and the towns sit on top of the villages
  const order = Uint32Array.from({ length: n }, (_, i) => i).sort((a, b) => side[a] - side[b] || pop[a] - pop[b]);
  let names: string[] | null = null;

  const cv = document.createElement("canvas");
  cv.setAttribute("role", "img");
  cv.setAttribute("aria-label", opts.label);
  const tip = document.createElement("p");
  tip.className = "dmap-tip";
  tip.hidden = true;
  const tools = document.createElement("div");
  tools.className = "dmap-tools";
  tools.innerHTML = `<button type="button" data-z="in" aria-label="${L("Agrandir", "Zoom in")}">+</button><button type="button" data-z="out" aria-label="${L("Réduire", "Zoom out")}">−</button><button type="button" data-z="reset" aria-label="${L("Toute la France", "The whole of France")}">⟲</button>`;
  host.replaceChildren(cv, tip, tools);

  // base projection (k = 1, CSS px), the view (scale k, offset tx/ty), and a grid to find the dot under the pointer
  let W = 0, H = 0, s0 = 1, ox = 0, oy = 0;
  let k = 1, tx = 0, ty = 0;
  const bx = new Float32Array(n), by = new Float32Array(n);
  const CELL = 6;
  let grid = new Map<number, number[]>();
  const layout = () => {
    const r = host.getBoundingClientRect();
    if (!r.width) return; // hidden behind a town: drawn when it comes back
    W = Math.max(1, r.width); H = Math.max(1, r.height);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    cv.style.width = `${W}px`; cv.style.height = `${H}px`;
    s0 = Math.min((W - 24) / ((X1 - X0) * COSLAT), (H - 24) / (Y1 - Y0));
    ox = (W - (X1 - X0) * COSLAT * s0) / 2; oy = (H - (Y1 - Y0) * s0) / 2;
    grid = new Map();
    for (let i = 0; i < n; i++) {
      bx[i] = ox + (lon[i] - X0) * COSLAT * s0; by[i] = oy + (Y1 - lat[i]) * s0;
      const key = Math.floor(bx[i] / CELL) * 4096 + Math.floor(by[i] / CELL);
      const a = grid.get(key); a ? a.push(i) : grid.set(key, [i]);
    }
    clamp(); dirty();
  };
  const clamp = () => {
    k = Math.min(KMAX, Math.max(1, k));
    // the whole country in view: a finger scrolls the page; zoomed in: it pans the map
    cv.style.touchAction = k === 1 ? "pan-y" : "none";
    if (k === 1) { tx = 0; ty = 0; return; }
    // any commune can come to the middle, the coasts and borders included
    tx = Math.min(W / 2, Math.max(W / 2 - W * k, tx));
    ty = Math.min(H / 2, Math.max(H / 2 - H * k, ty));
  };

  let hover = -1, picked = -1, raf = 0;
  const dirty = () => { if (!raf) raf = requestAnimationFrame(draw); };
  function draw() {
    raf = 0;
    const g = cv.getContext("2d")!;
    const dpr = cv.width / W;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    // dots grow slower than the zoom, so the towns separate; never under 0.7px, so no village fades out
    const grow = Math.sqrt(k) * (W / 900);
    let col = -1;
    for (let j = 0; j < n; j++) {
      const i = order[j];
      if (side[i] !== col) { col = side[i]; g.fillStyle = PAL[col]; }
      const x = bx[i] * k + tx, y = by[i] * k + ty;
      if (x < -4 || y < -4 || x > W + 4 || y > H + 4) continue;
      const r = Math.max(0.6, (0.3 + pop[i] * 0.13) * grow);
      g.globalAlpha = 0.5 + pop[i] * 0.05;
      if (r < 1.4) g.fillRect(x - r, y - r, r * 2, r * 2);
      else { g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill(); }
    }
    g.globalAlpha = 1;
    for (const [i, w] of [[picked, 2], [hover, 1.5]] as const) {
      if (i < 0) continue;
      const x = bx[i] * k + tx, y = by[i] * k + ty;
      g.strokeStyle = "#fff"; g.lineWidth = w;
      g.beginPath(); g.arc(x, y, Math.max(6, (1.5 + pop[i] * 0.4) * grow), 0, 6.2832); g.stroke();
    }
  }

  /** The dot nearest the pointer, within `far` pixels on screen (more for a finger). */
  const at = (px: number, py: number, far = 10) => {
    const x = (px - tx) / k, y = (py - ty) / k, reach = Math.max(2, far / k);
    let best = -1, bd = reach * reach;
    const c0 = Math.floor((x - reach) / CELL), c1 = Math.floor((x + reach) / CELL), r0 = Math.floor((y - reach) / CELL), r1 = Math.floor((y + reach) / CELL);
    for (let cx = c0; cx <= c1; cx++) for (let cy = r0; cy <= r1; cy++) for (const i of grid.get(cx * 4096 + cy) ?? []) {
      const dd = (bx[i] - x) ** 2 + (by[i] - y) ** 2;
      if (dd < bd || (dd === bd && pop[i] > pop[best])) { bd = dd; best = i; }
    }
    return best;
  };
  const zoomAt = (px: number, py: number, f: number) => {
    const k2 = Math.min(KMAX, Math.max(1, k * f));
    tx = px - ((px - tx) * k2) / k; ty = py - ((py - ty) * k2) / k; k = k2;
    clamp(); dirty();
  };

  // the view moves smoothly to a target (the buttons)
  let anim = 0;
  const flyTo = (k2: number, cx: number, cy: number, animate = true) => {
    cancelAnimationFrame(anim);
    const tk = Math.min(KMAX, Math.max(1, k2));
    const ttx = W / 2 - cx * tk, tty = H / 2 - cy * tk;
    const from = { k, tx, ty };
    if (!animate || matchMedia("(prefers-reduced-motion: reduce)").matches) { k = tk; tx = ttx; ty = tty; clamp(); dirty(); return; }
    const t0 = performance.now();
    const step = (t: number) => {
      const u = Math.min(1, (t - t0) / 700), e = 1 - (1 - u) ** 3;
      k = from.k + (tk - from.k) * e; tx = from.tx + (ttx - from.tx) * e; ty = from.ty + (tty - from.ty) * e;
      clamp(); draw();
      if (u < 1) anim = requestAnimationFrame(step);
    };
    anim = requestAnimationFrame(step);
  };

  const local = (e: { clientX: number; clientY: number }) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as const; };
  const showTip = (i: number, px: number, py: number) => {
    const name = names?.[i];
    if (i < 0 || !name) { tip.hidden = true; return; } // the names are still on their way: nothing rather than a code
    tip.textContent = name;
    tip.hidden = false;
    tip.style.transform = `translate(${Math.min(W - 160, px + 14)}px, ${Math.max(0, py - 30)}px)`;
  };

  // the wheel zooms; with the whole country in view, scrolling down has nothing left to zoom out of and moves the page
  const onWheel = (e: WheelEvent) => { if (k <= 1.001 && e.deltaY > 0) return; e.preventDefault(); const [px, py] = local(e); zoomAt(px, py, Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0018))); };
  let drag: { x: number; y: number; tx: number; ty: number; moved: boolean } | null = null;
  // the fingers on the map; with two, their distance zooms and their middle pans
  const fingers = new Map<number, { x: number; y: number }>();
  let pinch: { d: number; x: number; y: number } | null = null;
  const span = () => { const [a, b] = [...fingers.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  const onDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    cancelAnimationFrame(anim);
    if (e.pointerType === "touch") {
      const [x, y] = local(e);
      fingers.set(e.pointerId, { x, y });
      if (fingers.size === 2) { pinch = span(); drag = null; return; }
      if (fingers.size > 2) return;
    }
    drag = { x: e.clientX, y: e.clientY, tx, ty, moved: false };
    cv.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    const [px, py] = local(e);
    const touch = e.pointerType === "touch";
    if (touch && fingers.has(e.pointerId)) fingers.set(e.pointerId, { x: px, y: py });
    if (pinch && fingers.size === 2) {
      const now = span();
      tx += now.x - pinch.x; ty += now.y - pinch.y;
      zoomAt(now.x, now.y, now.d / pinch.d);
      pinch = now;
      return;
    }
    if (!touch && !names) void loadNames().then((a) => { if (names || a.length !== n) return; names = a; if (hover >= 0) showTip(hover, px, py); });
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > (touch ? 10 : 4)) drag.moved = true;
      if (drag.moved && k > 1) { tx = drag.tx + dx; ty = drag.ty + dy; clamp(); dirty(); cv.classList.add("is-dragging"); return; }
    }
    if (touch) return; // no hovering with a finger
    const i = at(px, py);
    if (i !== hover) { hover = i; dirty(); }
    cv.style.cursor = i >= 0 ? "pointer" : k > 1 ? "grab" : "default";
    showTip(i, px, py);
  };
  const lift = (e: PointerEvent) => { fingers.delete(e.pointerId); if (fingers.size < 2) pinch = null; cv.classList.remove("is-dragging"); };
  const onUp = (e: PointerEvent) => {
    lift(e);
    const d0 = drag; drag = null;
    if (!d0 || d0.moved) return;
    const [px, py] = local(e);
    const i = at(px, py, e.pointerType === "touch" ? 26 : 10);
    if (i < 0) return;
    hover = -1; tip.hidden = true;
    opts.onPick(codes[i]);
  };
  // the browser took the finger over to scroll the page
  const onCancel = (e: PointerEvent) => { lift(e); drag = null; };
  const onLeave = () => { hover = -1; tip.hidden = true; dirty(); };
  const onTools = (e: Event) => {
    const z = (e.target as Element).closest<HTMLElement>("[data-z]")?.dataset.z;
    if (z === "in") flyTo(k * 2, (W / 2 - tx) / k, (H / 2 - ty) / k);
    if (z === "out") flyTo(k / 2, (W / 2 - tx) / k, (H / 2 - ty) / k);
    if (z === "reset") flyTo(1, W / 2, H / 2);
  };
  cv.addEventListener("wheel", onWheel, { passive: false });
  cv.addEventListener("pointerdown", onDown);
  cv.addEventListener("pointermove", onMove);
  cv.addEventListener("pointerup", onUp);
  cv.addEventListener("pointercancel", onCancel);
  cv.addEventListener("pointerleave", onLeave);
  tools.addEventListener("click", onTools);
  const ro = new ResizeObserver(() => { const r = host.getBoundingClientRect(); if (Math.abs(r.width - W) > 1 || Math.abs(r.height - H) > 1) layout(); });
  ro.observe(host);
  layout();

  return {
    mark(code) {
      picked = codes.indexOf(code); // overseas: no dot
      const x = bx[picked] * k + tx, y = by[picked] * k + ty;
      if (picked >= 0 && (x < 0 || y < 0 || x > W || y > H)) { k = 1; clamp(); }
      dirty();
    },
    stop() { cancelAnimationFrame(raf); cancelAnimationFrame(anim); ro.disconnect(); },
  };
}
