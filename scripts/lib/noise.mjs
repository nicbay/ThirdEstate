// Is a market move news, or the usual noise? Kalshi and Polymarket quotes move every day: a normal day is 1.6 points for
// a front-runner, and a single order can move one market alone. A move is reported only when both markets agree and it is
// clearly larger than that candidate's own usual moves. Used by daily-brief.ts; tested in scripts/test-lib.mjs.
const r1 = (x) => Math.round(x * 10) / 10;
/** a market's change for a candidate between two snapshots, null when one is missing */
const diff = (a, b, src, name) => (a?.[src]?.[name] != null && b?.[src]?.[name] != null ? r1(b[src][name] - a[src][name]) : null);
const sd = (xs) => { const m = xs.reduce((s, x) => s + x, 0) / xs.length; return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / xs.length); };
const before = (date, n) => new Date(Date.parse(date) - n * 86400000).toISOString().slice(0, 10);

/**
 * @param {{ date: string, kalshi: Record<string, number> | null, poly: Record<string, number> | null }[]} days every snapshot
 * @param {string} date the day judged
 * @param {1 | 7} span over a day, or over a week
 * @returns {{ kalshi: number, poly: number, bar: number } | null} the two moves, or null when it is noise
 */
export function marketMove(days, name, date, span) {
  const by = new Map(days.map((d) => [d.date, d]));
  const at = (d) => { const a = by.get(before(d, span)), b = by.get(d), k = diff(a, b, "kalshi", name), p = diff(a, b, "poly", name); return k == null || p == null ? null : { k, p, mean: (k + p) / 2 }; };
  const now = at(date);
  if (!now || Math.sign(now.k) !== Math.sign(now.p) || Math.abs(now.k) < 1.5 || Math.abs(now.p) < 1) return null;
  const past = Array.from({ length: 30 }, (_, i) => at(before(date, i + 1))?.mean).filter((x) => x != null);
  const floor = span === 1 ? 2 : 4;
  const bar = past.length < 10 ? floor * 1.5 : Math.max(floor, 2 * sd(past));
  return Math.abs(now.mean) >= bar ? { kalshi: now.k, poly: now.p, bar: r1(bar) } : null;
}
