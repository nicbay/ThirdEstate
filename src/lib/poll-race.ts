// The poll race in the homepage hero (views/hero-day.ts): the first-round polling average of the leading candidates
// over the last six months, each line drawing itself week by week in pixel art, its name and figure riding at its
// head, ending on today's average. Drawn on a canvas at the art's own pixel size and scaled by a whole number, like
// the town strip, so every pixel stays crisp. Still (the end state at once) under reduced motion; "Replay" runs it
// again. The figures are the site's one average (lib/polls.ts `trend`), so the last point is the poll box's number.
import { meta } from "./candidates";
import { trend, type Poll } from "./polls";
import { fmtDate, getLang } from "../i18n";
import { esc } from "../util";

let PX = 3; // screen pixels per art pixel (2 on a phone)
const RUN_MS = 4200;
const TOP_N = 5;
const MIN_SHARE = 4;
// party colours made for paper, lifted on the night band (as the poll chart does)
const NIGHT: Record<string, string> = { "#1c2c6c": "#6a78e0" };

interface Line { name: string; label: string; color: string; v: number[] }

export function mountPollRace(fig: HTMLElement, polls: Poll[], from: string) {
  const stage = fig.querySelector<HTMLElement>(".hday-race-stage");
  const canvas = fig.querySelector<HTMLCanvasElement>("canvas");
  const tags = fig.querySelector<HTMLOListElement>(".hday-race-tags");
  const axis = fig.querySelector<HTMLElement>(".hday-race-axis");
  const when = fig.querySelector<HTMLElement>(".hday-race-when");
  const replay = fig.querySelector<HTMLButtonElement>("[data-race=replay]");
  const ctx = canvas?.getContext("2d");
  if (!stage || !canvas || !tags || !axis || !when || !ctx) return;

  const pts = trend(polls, from);
  const last = pts.at(-1)?.values ?? {};
  const names = Object.keys(last).filter((n) => last[n] >= MIN_SHARE).sort((a, b) => last[b] - last[a]).slice(0, TOP_N);
  if (pts.length < 3 || !names.length) { fig.classList.add("is-empty"); return; }
  const lines: Line[] = names.map((name) => {
    const m = meta(name);
    // a week without a figure for someone (not yet polled) takes their nearest known one
    const raw = pts.map((p) => p.values[name] ?? null);
    const v = raw.map((x, i) => x ?? raw.slice(i).find((y) => y != null) ?? [...raw.slice(0, i)].reverse().find((y) => y != null) ?? 0);
    return { name, label: m.surname, color: NIGHT[m.color.toLowerCase()] ?? m.color, v };
  });
  const all = lines.flatMap((l) => l.v);
  const hi = Math.ceil((Math.max(...all) + 2) / 5) * 5, lo = Math.max(0, Math.floor((Math.min(...all) - 2) / 5) * 5);
  const fr = getLang() === "fr";
  const fmt = (x: number, d: number) => `${x.toFixed(d).replace(".", fr ? "," : ".")}${fr ? " %" : "%"}`;

  // the final figures as text first: what a screen reader (and a reader with no canvas) gets
  tags.innerHTML = lines.map((l) => `<li style="--c:${esc(l.color)}"><b>${esc(l.label)}</b> <span>${fmt(last[l.name], 1)}</span></li>`).join("");
  const tagEls = [...tags.children] as HTMLElement[];
  fig.classList.add("is-ready");

  let W = 0, H = 0, plotW = 0, p = 1, raf = 0, t0 = 0;
  const yOf = (v: number) => Math.round(((hi - v) / (hi - lo)) * (H - 3)) + 1;
  // value of a line at fractional week k
  const at = (l: Line, k: number) => { const i = Math.min(Math.floor(k), l.v.length - 2); const f = k - i; return l.v[i] + (l.v[i + 1] - l.v[i]) * f; };

  const size = () => {
    const cssW = stage.clientWidth, cssH = stage.clientHeight;
    if (!cssW || !cssH) return false;
    PX = cssW < 520 ? 2 : 3;
    W = Math.floor(cssW / PX); H = Math.floor(cssH / PX);
    // room on the right for the widest name and figure (the final ones, the widest the run shows)
    const tagW = Math.max(...tagEls.map((el) => el.offsetWidth));
    plotW = Math.max(20, W - Math.ceil((tagW + 18) / PX));
    canvas.width = W; canvas.height = H;
    canvas.style.width = `${W * PX}px`; canvas.style.height = `${H * PX}px`;
    // the grid's figures, every 10 points (every 5 on a narrow range)
    const step = hi - lo > 25 ? 10 : 5;
    const marks: number[] = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) if (v > lo) marks.push(v);
    axis.innerHTML = marks.map((v) => `<span style="top:${yOf(v) * PX}px">${v}${fr ? " %" : "%"}</span>`).join("");
    return true;
  };

  const paint = () => {
    ctx.clearRect(0, 0, W, H);
    // the grid: dotted rules every 10 points, a solid floor
    const step = hi - lo > 25 ? 10 : 5;
    ctx.fillStyle = "rgba(220, 224, 240, 0.16)";
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) { if (v <= lo) continue; const y = yOf(v); for (let x = 0; x < plotW; x += 3) ctx.fillRect(x, y, 1, 1); }
    ctx.fillRect(0, H - 1, plotW, 1);
    const k = (pts.length - 1) * p; // the head, in weeks
    const head = Math.round((plotW - 1) * p);
    // trailing first, the leader drawn last (on top)
    const heads: { l: Line; y: number; v: number }[] = [];
    for (const l of [...lines].reverse()) {
      ctx.fillStyle = l.color;
      let prev = -1;
      for (let x = 0; x <= head; x++) {
        const y = yOf(at(l, ((pts.length - 1) * x) / (plotW - 1)));
        const a = prev < 0 ? y : Math.min(prev, y), b = prev < 0 ? y : Math.max(prev, y);
        ctx.fillRect(x, a, 1, b - a + 2); // two art pixels thick, steps joined
        prev = y;
      }
      const v = at(l, k);
      heads.push({ l, y: yOf(v), v });
      // the head: a 4x4 block, its centre dark while running so it reads as a moving cursor
      ctx.fillRect(head - 1, yOf(v) - 1, 4, 4);
      if (p < 1) { ctx.fillStyle = "#0d0f1a"; ctx.fillRect(head, yOf(v), 2, 2); }
    }
    // the names ride at the heads, kept apart (16px at least), in the column right of the plot
    const left = (head + 3) * PX + 6;
    const order = heads.map((h, i) => ({ ...h, i })).sort((a, b) => a.y - b.y);
    let floor = -Infinity;
    const gap = 17, maxTop = H * PX - gap;
    const tops = order.map((h) => (floor = Math.max(h.y * PX - 9, floor + gap)));
    const over = Math.max(0, tops.at(-1)! - maxTop);
    order.forEach((h, j) => {
      const el = tagEls[lines.indexOf(h.l)];
      el.style.transform = `translate(${left}px, ${Math.max(0, tops[j] - over)}px)`;
      el.querySelector("span")!.textContent = fmt(p < 1 ? h.v : last[h.l.name], p < 1 ? 0 : 1);
    });
    // the date at the head
    const d = new Date(Date.parse(pts[0].date) + (Date.parse(pts.at(-1)!.date) - Date.parse(pts[0].date)) * p).toISOString().slice(0, 10);
    when.textContent = fmtDate(p < 1 ? d : pts.at(-1)!.date);
  };

  const ease = (x: number) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2);
  const frame = (t: number) => {
    if (!document.body.contains(fig)) return;
    if (!t0) t0 = t;
    p = ease(Math.min(1, (t - t0) / RUN_MS));
    paint();
    if (p < 1) raf = requestAnimationFrame(frame);
    else { fig.classList.remove("is-running"); if (replay) replay.hidden = false; }
  };
  const run = () => {
    cancelAnimationFrame(raf);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { p = 1; paint(); return; }
    t0 = 0; p = 0;
    fig.classList.add("is-running");
    if (replay) replay.hidden = true;
    raf = requestAnimationFrame(frame);
  };

  if (!size()) return;
  run();
  replay?.addEventListener("click", run);
  let lastW = stage.clientWidth;
  const ro = new ResizeObserver(() => {
    if (!document.body.contains(fig)) return ro.disconnect();
    if (stage.clientWidth === lastW) return;
    lastW = stage.clientWidth;
    if (size()) paint();
  });
  ro.observe(stage);
}
