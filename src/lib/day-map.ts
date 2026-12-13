// The map of the day in the homepage hero (views/hero-day.ts): France in pixels with the overseas departments in small
// boxes on its left. Two views:
// - "Aujourd'hui": a blinking dot in the party's colour where a candidate is today, a solid square where a known
//   political event takes place;
// - "Prochains jours": a hollow square in the party's colour for each trip announced in the next seven days (a trip
//   abroad is in the list only).
// A cursor visits each place in turn while the list under the map says what, when, and who reported it. The lines come
// from public/data/daily/agenda/<date>.json, researched each morning and checked by scripts/check-agenda.mjs
// (docs/data-daily-agenda.md). Drawn on a canvas at the art's own pixel size, scaled by a whole number; still under
// reduced motion.
import { geoConicConformal } from "d3-geo";
import mask from "../art/france-pixels.json";
import { fetchJson } from "../data";
import { L, getLang } from "../i18n";
import { esc, safeUrl } from "../util";
import { meta } from "./candidates";

export interface AgendaLine { name?: string; date?: string; place: string; label?: string; code: string | null; lon: number | null; lat: number | null; time: string | null; fr: string; en: string; url: string; outlet: string }
interface Agenda { date: string; checked?: boolean; trips: AgendaLine[]; events: AgendaLine[]; upcoming?: AgendaLine[] }
type Kind = "trip" | "event" | "next";
interface Item { l: AgendaLine; kind: Kind; p: readonly [number, number] | null }

const NIGHT = "#0d0f1a";
const EVENT = "#f2c14e";
// party colours made for paper, lifted on the night band (as the poll chart does)
const LIFT: Record<string, string> = { "#1c2c6c": "#6a78e0" };
const OX = 8, OY = 4, AW = mask.W + OX + 8, AH = mask.H + OY + 4; // the art: the mask, a margin for rings and the insets
// the overseas departments: a box each down the left edge, over the Atlantic (art pixels)
const DROM: Record<string, { fr: string; en: string; short: string; y: number }> = {
  "971": { fr: "Guadeloupe", en: "Guadeloupe", short: "Guad.", y: 52 },
  "972": { fr: "Martinique", en: "Martinique", short: "Mart.", y: 61 },
  "973": { fr: "Guyane", en: "French Guiana", short: "Guy.", y: 70 },
  "974": { fr: "La Réunion", en: "Réunion", short: "Réu.", y: 79 },
  "976": { fr: "Mayotte", en: "Mayotte", short: "May.", y: 88 },
};
const BOX = { x: 1, w: 9, h: 7 };

/** A party colour too dark to read on the night band, mixed with white until it reads. */
function lift(c: string) {
  const m = c.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!m) return c;
  const [r, g, b] = m.slice(1).map((h) => parseInt(h, 16));
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  if (lum >= 0.35) return c;
  const k = Math.min(0.6, 0.35 - lum + 0.25);
  const mix = (v: number) => Math.round(v + (255 - v) * k).toString(16).padStart(2, "0");
  return `#${mix(r)}${mix(g)}${mix(b)}`;
}

/** Today in Paris, YYYY-MM-DD (the agenda's day). */
export const parisDay = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });

export async function mountDayMap(fig: HTMLElement) {
  const stage = fig.querySelector<HTMLElement>(".hday-map-stage");
  const canvas = stage?.querySelector("canvas");
  const list = fig.querySelector<HTMLOListElement>(".hday-map-list");
  const key = fig.querySelector<HTMLElement>(".hday-map-key");
  const ctx = canvas?.getContext("2d");
  if (!stage || !canvas || !list || !key || !ctx) return;
  // France drawn at once, still, while the agenda loads (no empty box)
  const sketch = () => {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    const px = Math.max(2, Math.min(4, Math.floor(Math.min(w / AW, h / AH))));
    canvas.width = AW; canvas.height = AH;
    canvas.style.width = `${AW * px}px`; canvas.style.height = `${AH * px}px`;
    canvas.style.left = `${(w - AW * px) / 2}px`; canvas.style.top = `${(h - AH * px) / 2}px`;
    ctx.fillStyle = NIGHT; ctx.fillRect(0, 0, AW, AH);
    for (let j = 0; j < mask.H; j++) for (let i = 0; i < mask.W; i++) if (mask.rows[j][i] === "1") { ctx.fillStyle = (i + j) % 2 ? "#1d2445" : "#222a50"; ctx.fillRect(i + OX, j + OY, 1, 1); }
  };
  sketch();
  const day = parisDay();
  let agenda = await fetchJson<Agenda>(`/data/daily/agenda/${day}.json`).catch(() => null);
  // today's agenda not out yet (or not checked): the latest checked one of the last three days lends its coming trips,
  // those still ahead, so the map is never an empty France; its own day's lines are not today's and stay out
  let lent: string | null = null;
  if (!agenda?.checked) {
    for (let back = 1; back <= 3 && !lent; back++) {
      const d = new Date(Date.parse(`${day}T12:00:00Z`) - back * 86400000).toISOString().slice(0, 10);
      const older = await fetchJson<Agenda>(`/data/daily/agenda/${d}.json`).catch(() => null);
      if (!older?.checked) continue;
      const ahead = (older.upcoming ?? []).filter((l) => (l.date ?? "") >= day);
      agenda = { date: older.date, checked: true, trips: ahead.filter((l) => l.date === day), events: [], upcoming: ahead.filter((l) => l.date !== day) };
      lent = older.date;
    }
  }
  if (!document.body.contains(fig)) return;
  const ok = !!agenda?.checked;
  const fr = getLang() === "fr";
  const proj = geoConicConformal().parallels(mask.parallels as [number, number]).rotate(mask.rotate as [number, number]).scale(mask.scale).translate(mask.translate as [number, number]);
  const drom = (l: AgendaLine) => (l.code ? DROM[l.code.slice(0, 3)] : undefined);
  const at = (l: AgendaLine): readonly [number, number] | null => {
    const d = drom(l);
    if (d) return [BOX.x + Math.floor(BOX.w / 2), d.y + Math.floor(BOX.h / 2)];
    if (l.lon == null || l.lat == null) return null; // abroad: in the list only
    const p = proj([l.lon, l.lat]);
    return p ? [Math.round(p[0]) + OX, Math.round(p[1]) + OY] : null;
  };
  const colour = (l: AgendaLine) => { const c = meta(l.name ?? "").color; return LIFT[c.toLowerCase()] ?? lift(c); };
  // "Paris 6e Arrondissement" → "Paris 6e"; an overseas town goes by its department's name on the map
  const placeOf = (l: AgendaLine) => { if (l.label) return l.label; const d = drom(l); return d ? `${l.place.replace(/\s+Arrondissement$/i, "")} (${L(d.fr, d.en)})` : l.place.replace(/\s+Arrondissement$/i, ""); };
  const when = (t: string | null) => (t ? (fr ? t.replace(":", " h ").replace(/ h 00$/, " h") : t) : "");
  const dayName = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(fr ? "fr-FR" : "en-GB", { weekday: "short", day: "numeric", timeZone: "UTC" });
  const byTime = (a: AgendaLine, b: AgendaLine) => (a.time ?? "99").localeCompare(b.time ?? "99");

  // the overseas boxes' names, beside their boxes
  for (const d of Object.values(DROM)) {
    const s = document.createElement("span");
    s.className = "hday-map-drom"; s.textContent = d.short; s.setAttribute("aria-hidden", "true"); s.dataset.y = String(d.y);
    stage.appendChild(s);
  }
  const tip = document.createElement("p");
  tip.className = "hday-map-tip"; tip.setAttribute("aria-hidden", "true");
  stage.appendChild(tip);

  let mode: "today" | "next" = "today";
  let items: Item[] = [];
  let labels: { s: HTMLSpanElement; it: Item }[] = [];
  const build = () => {
    const lines: Item[] = mode === "today"
      ? [...[...(agenda?.trips ?? [])].sort(byTime).map((l) => ({ l, kind: "trip" as Kind, p: null })), ...[...(agenda?.events ?? [])].sort(byTime).map((l) => ({ l, kind: "event" as Kind, p: null }))]
      : (agenda?.upcoming ?? []).map((l) => ({ l, kind: "next" as Kind, p: null }));
    const all = ok ? lines.map((x) => ({ ...x, p: at(x.l) })) : [];
    // several lines in one place (Paris often): side by side, four art pixels apart, never on one pixel
    all.forEach((it, i) => {
      if (!it.p) return;
      const near = all.slice(0, i).filter((o) => o.p && Math.abs(o.p[0] - it.p![0]) < 4 && Math.abs(o.p[1] - it.p![1]) < 4).length;
      if (near) it.p = [it.p[0] + 4 * near, it.p[1]];
    });
    items = all.filter((x) => x.p);
    const none = !ok
      ? (agenda ? "" : L("L’agenda du jour paraît chaque matin vers 7 h.", "The day’s agenda comes out each morning around 7 a.m."))
      : mode === "today" ? L("Aucun déplacement ni rendez-vous annoncé pour aujourd’hui.", "No trip or event announced for today.") : L("Aucun déplacement annoncé pour les prochains jours.", "No trip announced for the coming days.");
    list.innerHTML = all.length
      ? all.map((it) => {
        const { l, kind } = it, i = items.indexOf(it);
        const c = kind === "event" ? EVENT : colour(l);
        return `<li${i >= 0 ? ` data-i="${i}" tabindex="0"` : ""} style="--c:${esc(c)}"><i class="is-${kind}" aria-hidden="true"></i><span class="hday-map-what">${kind === "next" ? `<span class="hday-map-day">${esc(dayName(l.date!))}</span> ` : ""}${kind !== "event" ? `<b>${esc(meta(l.name!).surname)}</b> · ` : ""}${esc(placeOf(l))}${l.time ? ` · ${esc(when(l.time))}` : ""} — ${esc(L(l.fr, l.en))}</span> <a href="${esc(safeUrl(l.url))}" target="_blank" rel="noopener">${esc(l.outlet)}</a></li>`;
      }).join("")
      : `<li class="hday-map-none">${none}</li>`;
    if (lent) list.insertAdjacentHTML("afterbegin", `<li class="hday-map-none">${esc(L(`L’agenda du jour paraît vers 7 h ; en attendant, celui du ${new Date(`${lent}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" })}.`, `Today’s agenda comes out around 7 a.m.; meanwhile, the one from ${new Date(`${lent}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" })}.`))}</li>`);
    key.innerHTML = mode === "today"
      ? `<span><i class="is-trip" aria-hidden="true"></i>${L("point : en déplacement", "dot: on a trip")}</span><span><i class="is-event" aria-hidden="true"></i>${L("carré jaune : rendez-vous connu", "yellow square: known event")}</span>`
      : `<span><i class="is-next" aria-hidden="true"></i>${L("contour : annoncé dans les 7 jours", "outline: announced for the next 7 days")}</span>`;
    // the candidates' names beside their dots; events are named in the list only
    labels.forEach(({ s }) => s.remove());
    // (over the next days a candidate is named once, at their first stop; never in an overseas box, which keeps its
    // own name: the cursor's tip and the list say who)
    const named = new Set<string>();
    labels = items.filter((x) => x.kind !== "event" && !drom(x.l) && (x.kind !== "next" || (!named.has(x.l.name!) && named.add(x.l.name!)))).map((it) => {
      const s = document.createElement("span");
      s.className = "hday-map-name"; s.style.color = colour(it.l); s.textContent = meta(it.l.name!).surname; s.setAttribute("aria-hidden", "true");
      stage.insertBefore(s, tip);
      return { s, it };
    });
    fig.classList.add("is-ready");
  };

  let PX = 3, left = 0, top = 0;
  const size = () => {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return false;
    PX = Math.max(2, Math.min(4, Math.floor(Math.min(w / AW, h / AH))));
    canvas.width = AW; canvas.height = AH;
    canvas.style.width = `${AW * PX}px`; canvas.style.height = `${AH * PX}px`;
    left = (w - AW * PX) / 2; top = (h - AH * PX) / 2;
    canvas.style.left = `${left}px`; canvas.style.top = `${top}px`;
    stage.querySelectorAll<HTMLElement>(".hday-map-drom").forEach((s) => { s.style.transform = `translate(${Math.round(left + (BOX.x + BOX.w + 1) * PX)}px, ${Math.round(top + (Number(s.dataset.y) + 1) * PX)}px)`; });
    // labels to the right of their dot; one sitting on another moves down a line
    const placed: { x: number; y: number; w: number }[] = [];
    for (const { s, it } of labels) {
      const [X, Y] = it.p!;
      let lx = left + (X + 3) * PX, ly = top + (Y - 3) * PX;
      const lw = s.offsetWidth;
      if (lx + lw > w) lx = left + (X - 3) * PX - lw;
      const lh = (s.offsetHeight || 12) + 3;
      while (placed.some((q) => Math.abs(q.y - ly) < lh && lx < q.x + q.w + 4 && q.x < lx + lw + 4)) ly += lh;
      placed.push({ x: lx, y: ly, w: lw });
      s.style.transform = `translate(${Math.round(lx)}px, ${Math.round(ly)}px)`;
    }
    return true;
  };

  const land = (i: number, j: number) => j >= 0 && j < mask.H && i >= 0 && i < mask.W && mask.rows[j][i] === "1";
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let cur = 0, hold = -1, t0 = 0, raf = 0, done = false, seen = true;
  const paint = (t: number) => {
    ctx.fillStyle = NIGHT; ctx.fillRect(0, 0, AW, AH);
    for (let j = 0; j < mask.H; j++) for (let i = 0; i < mask.W; i++) {
      if (!land(i, j)) continue;
      const coast = !land(i - 1, j) || !land(i + 1, j) || !land(i, j - 1) || !land(i, j + 1);
      ctx.fillStyle = coast ? "#46518f" : (i + j) % 2 ? "#1d2445" : "#222a50";
      ctx.fillRect(i + OX, j + OY, 1, 1);
    }
    // the overseas boxes: a frame and a small dithered island in each
    for (const d of Object.values(DROM)) {
      ctx.fillStyle = "#2c355e";
      ctx.fillRect(BOX.x, d.y, BOX.w, 1); ctx.fillRect(BOX.x, d.y + BOX.h - 1, BOX.w, 1); ctx.fillRect(BOX.x, d.y, 1, BOX.h); ctx.fillRect(BOX.x + BOX.w - 1, d.y, 1, BOX.h);
      for (let j = 2; j < BOX.h - 2; j++) for (let i = 2; i < BOX.w - 2; i++) { ctx.fillStyle = (i + j) % 2 ? "#1d2445" : "#2a3360"; ctx.fillRect(BOX.x + i, d.y + j, 1, 1); }
    }
    items.forEach(({ l, kind, p }, k) => {
      const [X, Y] = p!;
      if (kind === "event") { ctx.fillStyle = EVENT; ctx.fillRect(X - 1, Y - 1, 3, 3); ctx.fillStyle = NIGHT; ctx.fillRect(X, Y, 1, 1); return; }
      const c = colour(l);
      if (kind === "next") { ctx.fillStyle = c; ctx.fillRect(X - 1, Y - 1, 3, 1); ctx.fillRect(X - 1, Y + 1, 3, 1); ctx.fillRect(X - 1, Y, 1, 1); ctx.fillRect(X + 1, Y, 1, 1); return; }
      ctx.fillStyle = c; ctx.fillRect(X - 1, Y - 1, 3, 3);
      ctx.fillStyle = "#fff"; ctx.fillRect(X, Y, 1, 1);
    });
    // the place being shown: four still ticks around it, and one slow ring that grows out of it (every 2 s), the
    // hero's only motion; none once the tour is over or under reduced motion
    const it = items[cur];
    if (it) {
      const [X, Y] = it.p!;
      const ph = (t / 2000) % 1;
      if (!still && !done) {
        const r = 2 + Math.floor(ph * 4), c = it.kind === "event" ? EVENT : colour(it.l);
        ctx.globalAlpha = 1 - ph; ctx.fillStyle = c;
        ctx.fillRect(X - r, Y - r, 2 * r + 1, 1); ctx.fillRect(X - r, Y + r, 2 * r + 1, 1); ctx.fillRect(X - r, Y - r, 1, 2 * r + 1); ctx.fillRect(X + r, Y - r, 1, 2 * r + 1);
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = "#fff";
      ctx.fillRect(X - 5, Y, 2, 1); ctx.fillRect(X + 4, Y, 2, 1); ctx.fillRect(X, Y - 5, 1, 2); ctx.fillRect(X, Y + 4, 1, 2);
    }
  };
  const show = (i: number) => {
    cur = i;
    list.querySelectorAll("li[data-i]").forEach((li) => li.classList.toggle("is-on", Number((li as HTMLElement).dataset.i) === i));
    const it = items[i];
    if (!it) { tip.hidden = true; return; }
    tip.hidden = false;
    tip.textContent = `${it.kind === "next" ? `${dayName(it.l.date!)} · ` : ""}${it.kind !== "event" ? `${meta(it.l.name!).surname} · ` : ""}${placeOf(it.l)}${it.l.time ? ` · ${when(it.l.time)}` : ""}`;
    const w = stage.clientWidth, h = stage.clientHeight;
    const x = left + (it.p![0] + 7) * PX, y = top + (it.p![1] + 4) * PX;
    tip.style.transform = `translate(${Math.round(Math.max(4, Math.min(x, w - tip.offsetWidth - 4)))}px, ${Math.round(Math.min(y, h - 28))}px)`;
  };
  // one tour of the day's places, 3.2 s each, then the map rests on the first; paused off screen
  const frame = (t: number) => {
    raf = 0;
    if (!document.body.contains(fig)) return;
    if (!t0) t0 = t;
    const step = Math.floor((t - t0) / 3200);
    if (hold < 0 && !done) {
      if (step >= Math.max(1, items.length)) { done = true; show(0); }
      else if (items.length > 1 && step !== cur) show(step);
    }
    paint(t - t0);
    if (!still && !done && seen) raf = requestAnimationFrame(frame);
  };
  const io = new IntersectionObserver((es) => { seen = es.some((e) => e.isIntersecting); if (seen && !raf && !still && !done) raf = requestAnimationFrame(frame); });
  io.observe(stage);

  // the two views: today, the next days
  const tabs = [...fig.querySelectorAll<HTMLButtonElement>("[data-view]")];
  const setMode = (m: "today" | "next") => {
    mode = m;
    tabs.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === m)));
    build(); size(); t0 = 0; hold = -1; done = false; show(0);
    if (!still && !raf) raf = requestAnimationFrame(frame);
    if (still) paint(0);
  };
  tabs.forEach((b) => b.addEventListener("click", () => setMode(b.dataset.view === "next" ? "next" : "today")));
  // with nothing today but trips coming, open on the next days
  build();
  if (!size()) return;
  if (ok && !items.length && (agenda?.upcoming?.length ?? 0) > 0) setMode("next"); else show(0);
  if (still) paint(0); else if (!raf) raf = requestAnimationFrame(frame);
  // pointing at a line (or focusing it) holds the cursor there
  const pin = (e: Event) => { const li = (e.target as Element).closest<HTMLElement>("li[data-i]"); if (!li) return; hold = Number(li.dataset.i); show(hold); if (still || done || !raf) paint(0); };
  list.addEventListener("mouseover", pin); list.addEventListener("focusin", pin);
  list.addEventListener("mouseleave", () => { hold = -1; });
  list.addEventListener("focusout", () => { hold = -1; });
  const ro = new ResizeObserver(() => { if (!document.body.contains(fig)) { cancelAnimationFrame(raf); io.disconnect(); return ro.disconnect(); } if (size()) { show(cur); if (still || done || !raf) paint(0); } });
  ro.observe(stage);
}
