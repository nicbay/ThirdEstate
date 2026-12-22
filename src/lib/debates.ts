// Debates: the broadcasts where several candidates spoke, put back together from the fact-check files, which are kept
// one per candidate (public/data/verifications). Nothing to write twice: two files of the same day with the same video
// (or the same replay) are the same broadcast. Pure (no DOM, no fetch): the app (views/debates.ts) and the static pages
// (scripts/prerender.mjs) group them the same way.
export interface CheckRef { id: string; date: string; candidate: string; show: string; outlet: string; kind: string; youtube?: string | null; reviewed: boolean; n: number }
export interface Broadcast {
  /** its address: /debats/<id>, the day and the channels, e.g. 2026-11-16-tf1-lci */
  id: string;
  date: string; show: string; outlet: string; youtube: string | null;
  /** a debate between them, or one evening where they came on one after the other */
  debate: boolean;
  checks: CheckRef[];
  /** claims checked, all candidates together */
  n: number;
}

const slug = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
/** Files name the same show in slightly different ways: the shortest, without its subtitle or a note in brackets. */
const showName = (list: CheckRef[]) => list.map((c) => c.show.replace(/\s*\([^)]*\)\s*$/, "").trim()).sort((a, b) => a.length - b.length || a.localeCompare(b, "fr"))[0];

/** Broadcasts with at least two candidates, latest first. */
export function broadcasts(checks: CheckRef[]): Broadcast[] {
  const groups = new Map<string, CheckRef[]>();
  for (const c of checks) {
    if (!c.youtube) continue; // without a shared video nothing proves two files are about the same broadcast
    const k = `${c.date}|${c.youtube}`;
    groups.set(k, [...(groups.get(k) ?? []), c]);
  }
  const used = new Set<string>();
  return [...groups.values()]
    .filter((g) => new Set(g.map((c) => c.candidate)).size > 1)
    .map((g) => {
      let id = `${g[0].date}-${slug(g[0].outlet)}`;
      while (used.has(id)) id += "-bis";
      used.add(id);
      return { id, date: g[0].date, show: showName(g), outlet: g[0].outlet, youtube: g[0].youtube ?? null, debate: g.some((c) => c.kind === "debat"), checks: g, n: g.reduce((s, c) => s + c.n, 0) };
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** "12:05" or "1:02:40" → seconds */
export const secs = (t: string) => t.split(":").map(Number).reduce((s, x) => s * 60 + x, 0);

/** The marks of one candidate's line, spread over up to three rows so that close ones do not hide each other.
 *  `min`: the smallest gap between two marks of a row, in the unit of `at`. */
export function stack(at: number[], min: number): number[] {
  const last = [-Infinity, -Infinity, -Infinity];
  return at.map((x) => {
    const row = last.findIndex((l) => x - l >= min);
    const r = row >= 0 ? row : last.indexOf(Math.min(...last));
    last[r] = x;
    return r;
  });
}
