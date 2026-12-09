// The map of the day in the homepage hero (views/hero-day.ts): France in pixels, a blinking dot in the party's colour
// where a candidate is travelling today, a solid square where a known political event takes place, and a cursor that
// visits each in turn while the list under the map says what, when, and who reported it. The day's lines come from
// public/data/daily/agenda/<date>.json, researched each morning and checked by scripts/check-agenda.mjs
// (docs/data-daily-agenda.md). Drawn on a canvas at the art's own pixel size, scaled by a whole number; still under
// reduced motion.
import { geoConicConformal } from "d3-geo";
import mask from "../art/france-pixels.json";
import { fetchJson } from "../data";
import { L, getLang } from "../i18n";
import { esc, safeUrl } from "../util";
import { meta } from "./candidates";

export interface AgendaLine { name?: string; place: string; code: string; lon: number; lat: number; time: string | null; fr: string; en: string; url: string; outlet: string }
interface Agenda { date: string; checked?: boolean; trips: AgendaLine[]; events: AgendaLine[] }

const NIGHT = "#0d0f1a";
const EVENT = "#f2c14e";
// party colours made for paper, lifted on the night band (as the poll chart does)
const LIFT: Record<string, string> = { "#1c2c6c": "#6a78e0" };
const AW = mask.W + 16, AH = mask.H + 8, OX = 8, OY = 4; // the art: the mask with a margin for rings and labels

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
  const ctx = canvas?.getContext("2d");
  if (!stage || !canvas || !list || !ctx) return;
  const day = parisDay();
  const agenda = await fetchJson<Agenda>(`/data/daily/agenda/${day}.json`).catch(() => null);
  if (!document.body.contains(fig)) return;
  const trips = agenda?.checked ? agenda.trips : [], events = agenda?.checked ? agenda.events : [];
  const proj = geoConicConformal().parallels(mask.parallels as [number, number]).rotate(mask.rotate as [number, number]).scale(mask.scale).translate(mask.translate as [number, number]);
  const at = (l: AgendaLine) => { const p = proj([l.lon, l.lat]); return p ? [Math.round(p[0]) + OX, Math.round(p[1]) + OY] as const : null; };
  const colour = (l: AgendaLine) => { const c = meta(l.name ?? "").color; return LIFT[c.toLowerCase()] ?? lift(c); };
  // "Paris 6e Arrondissement" → "Paris 6e"
  for (const l of [...trips, ...events]) l.place = l.place.replace(/\s+Arrondissement$/i, "");
  // trips first (the candidates), then the events, each in the day's order
  const byTime = (a: AgendaLine, b: AgendaLine) => (a.time ?? "99").localeCompare(b.time ?? "99");
  const items = [...[...trips].sort(byTime).map((l) => ({ l, trip: true })), ...[...events].sort(byTime).map((l) => ({ l, trip: false }))]
    .map((x) => ({ ...x, p: at(x.l) })).filter((x): x is typeof x & { p: readonly [number, number] } => !!x.p);

  const fr = getLang() === "fr";
  const when = (t: string | null) => (t ? (fr ? t.replace(":", " h ").replace(/ h 00$/, " h") : t) : "");
  list.innerHTML = items.length
    ? items.map(({ l, trip }, i) => `<li data-i="${i}" tabindex="0" style="--c:${trip ? esc(colour(l)) : EVENT}"><i class="${trip ? "is-trip" : "is-event"}" aria-hidden="true"></i><span class="hday-map-what">${trip ? `<b>${esc(meta(l.name!).surname)}</b> · ` : ""}${esc(l.place)}${l.time ? ` · ${esc(when(l.time))}` : ""} — ${esc(L(l.fr, l.en))}</span> <a href="${esc(safeUrl(l.url))}" target="_blank" rel="noopener">${esc(l.outlet)}</a></li>`).join("")
    : `<li class="hday-map-none">${agenda ? L("Aucun déplacement ni rendez-vous annoncé pour aujourd’hui.", "No trip or event announced for today.") : L("L’agenda du jour paraît chaque matin vers 7 h.", "The day’s agenda comes out each morning around 7 a.m.")}</li>`;
  fig.classList.add("is-ready");

  // the candidates' names beside their dots, kept apart; events are named in the list only
  const labels = items.filter((x) => x.trip).map((x) => {
    const s = document.createElement("span");
    s.className = "hday-map-name"; s.style.color = colour(x.l); s.textContent = meta(x.l.name!).surname; s.setAttribute("aria-hidden", "true");
    stage.appendChild(s);
    return { s, x };
  });
  const tip = document.createElement("p");
  tip.className = "hday-map-tip"; tip.setAttribute("aria-hidden", "true");
  stage.appendChild(tip);

  let PX = 3;
  const size = () => {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return false;
    PX = Math.max(2, Math.min(4, Math.floor(Math.min(w / AW, h / AH))));
    canvas.width = AW; canvas.height = AH;
    canvas.style.width = `${AW * PX}px`; canvas.style.height = `${AH * PX}px`;
    const left = (w - AW * PX) / 2, top = (h - AH * PX) / 2;
    canvas.style.left = `${left}px`; canvas.style.top = `${top}px`;
    // labels to the right of their dot; one sitting on another moves down a line
    const placed: { x: number; y: number; w: number }[] = [];
    for (const { s, x } of labels) {
      let lx = left + (x.p[0] + 3) * PX, ly = top + (x.p[1] - 3) * PX;
      const lw = s.offsetWidth;
      if (lx + lw > w) lx = left + (x.p[0] - 3) * PX - lw;
      while (placed.some((q) => Math.abs(q.y - ly) < 14 && lx < q.x + q.w && q.x < lx + lw)) ly += 14;
      placed.push({ x: lx, y: ly, w: lw });
      s.style.transform = `translate(${Math.round(lx)}px, ${Math.round(ly)}px)`;
    }
    return true;
  };

  const land = (i: number, j: number) => j >= 0 && j < mask.H && i >= 0 && i < mask.W && mask.rows[j][i] === "1";
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let cur = 0, hold = -1, t0 = 0, raf = 0;
  const paint = (t: number) => {
    ctx.fillStyle = NIGHT; ctx.fillRect(0, 0, AW, AH);
    for (let j = 0; j < mask.H; j++) for (let i = 0; i < mask.W; i++) {
      if (!land(i, j)) continue;
      const coast = !land(i - 1, j) || !land(i + 1, j) || !land(i, j - 1) || !land(i, j + 1);
      ctx.fillStyle = coast ? "#46518f" : (i + j) % 2 ? "#1d2445" : "#222a50";
      ctx.fillRect(i + OX, j + OY, 1, 1);
    }
    items.forEach(({ l, trip, p: [X, Y] }, k) => {
      if (!trip) { ctx.fillStyle = EVENT; ctx.fillRect(X - 1, Y - 1, 3, 3); ctx.fillStyle = NIGHT; ctx.fillRect(X, Y, 1, 1); return; }
      const c = colour(l);
      // a ring grows out of the dot, one pixel at a time, and fades
      const ph = (t / 1000 + k * 0.37) % 1.6;
      if (!still && ph < 1) {
        const r = 2 + Math.floor(ph * 5);
        ctx.globalAlpha = 1 - ph; ctx.fillStyle = c;
        ctx.fillRect(X - r, Y - r, 2 * r + 1, 1); ctx.fillRect(X - r, Y + r, 2 * r + 1, 1); ctx.fillRect(X - r, Y - r, 1, 2 * r + 1); ctx.fillRect(X + r, Y - r, 1, 2 * r + 1);
        ctx.globalAlpha = 1;
      }
      const on = still || Math.floor(t / 420 + k) % 2 === 0;
      ctx.fillStyle = on ? c : "rgba(255,255,255,0.35)"; ctx.fillRect(X - 1, Y - 1, 3, 3);
      if (on) { ctx.fillStyle = "#fff"; ctx.fillRect(X, Y, 1, 1); }
    });
    // the cursor: four ticks around the current line's place
    const it = items[cur];
    if (it && (still || Math.floor(t / 250) % 2 === 0)) {
      const [X, Y] = it.p; ctx.fillStyle = "#fff";
      ctx.fillRect(X - 5, Y, 2, 1); ctx.fillRect(X + 4, Y, 2, 1); ctx.fillRect(X, Y - 5, 1, 2); ctx.fillRect(X, Y + 4, 1, 2);
    }
  };
  const show = (i: number) => {
    cur = i;
    list.querySelectorAll("li[data-i]").forEach((li) => li.classList.toggle("is-on", Number((li as HTMLElement).dataset.i) === i));
    const it = items[i];
    if (!it) { tip.hidden = true; return; }
    tip.hidden = false;
    tip.textContent = `${it.trip ? `${meta(it.l.name!).surname} · ` : ""}${it.l.place}${it.l.time ? ` · ${when(it.l.time)}` : ""}`;
    const r = canvas.getBoundingClientRect(), sr = stage.getBoundingClientRect();
    const x = r.left - sr.left + (it.p[0] + 7) * PX, y = r.top - sr.top + (it.p[1] + 4) * PX;
    tip.style.transform = `translate(${Math.round(Math.min(x, sr.width - tip.offsetWidth - 4))}px, ${Math.round(Math.min(y, sr.height - 28))}px)`;
  };
  const frame = (t: number) => {
    if (!document.body.contains(fig)) return;
    if (!t0) t0 = t;
    if (hold < 0 && items.length > 1) { const i = Math.floor((t - t0) / 3200) % items.length; if (i !== cur) show(i); }
    paint(t - t0);
    if (!still) raf = requestAnimationFrame(frame);
  };
  if (!size()) return;
  show(0);
  if (still) paint(0); else raf = requestAnimationFrame(frame);
  // pointing at a line (or focusing it) holds the cursor there
  const pin = (e: Event) => { const li = (e.target as Element).closest<HTMLElement>("li[data-i]"); if (!li) return; hold = Number(li.dataset.i); show(hold); if (still) paint(0); };
  list.addEventListener("mouseover", pin); list.addEventListener("focusin", pin);
  list.addEventListener("mouseleave", () => { hold = -1; });
  list.addEventListener("focusout", () => { hold = -1; });
  const ro = new ResizeObserver(() => { if (!document.body.contains(fig)) { cancelAnimationFrame(raf); return ro.disconnect(); } if (size()) { show(cur); if (still) paint(0); } });
  ro.observe(stage);
}
