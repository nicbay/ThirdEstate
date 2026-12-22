// What was on the homepage the last time this reader came, so that the next visit can say what changed.
// Kept in this browser only (localStorage, `te-last-visit`), never sent, and never tied to an account. It holds what the
// SITE showed (poll keys, averages, article and fact-check ids), nothing about the reader: no town, no candidate, no
// quiz answer. "Don't remember my visits" (forget) erases it and stops it from being written again.
//
// Lists of ids rather than a date alone: a poll comes out days after its fieldwork ends, so "polls that ended since your
// visit" would miss most of the new ones.

/** What the homepage could list at one moment. A list is null when its file could not be loaded. */
export interface Snapshot {
  /** average shown, by candidate name, in points */
  avg: Record<string, number>;
  polls: string[] | null;
  programmes: string[] | null;
  checks: string[] | null;
  articles: string[] | null;
}
export interface Seen extends Snapshot { at: string }
/** `at`: last time the page was open. `seen`: what it showed then. `base`: what this visit is compared with. */
interface Rec { v: 1; at: string; seen: Seen; base: Seen | null }
type Stored = Rec | { v: 1; off: true };

export type Visit =
  | { kind: "off" }                              // the reader asked not to be remembered
  | { kind: "first" }                            // no earlier visit (or no storage)
  | { kind: "since"; base: Seen; days: number }; // compared with an earlier visit, `days` ago

export interface Changes {
  polls: string[] | null;
  programmes: string[] | null;
  checks: string[] | null;
  articles: string[] | null;
  /** largest move of an average since then, when it is at least MOVE_MIN points; null: stable or not comparable */
  move: { name: string; from: number; to: number } | null;
}

const KEY = "te-last-visit";
/** A new visit starts after this long away: a reload or a trip to another page is the same visit. */
export const VISIT_GAP = 6 * 3600_000;
/** Under this, an average has not moved (same bar as the site's own "stable"). */
export const MOVE_MIN = 0.5;
const LISTS = ["polls", "programmes", "checks", "articles"] as const;
const MAX_IDS = 120;

type Store = Pick<Storage, "getItem" | "setItem">;
const browser = (): Store | null => { try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; } };

const isIds = (x: unknown): x is string[] => Array.isArray(x) && x.length <= MAX_IDS && x.every((s) => typeof s === "string" && s.length <= 200);
function cleanSeen(x: unknown): Seen | null {
  const o = x as Seen | null;
  if (!o || typeof o !== "object" || !Number.isFinite(Date.parse(o.at)) || !o.avg || typeof o.avg !== "object") return null;
  const avg: Record<string, number> = {};
  for (const [k, v] of Object.entries(o.avg)) if (typeof v === "number" && Number.isFinite(v)) avg[k] = v;
  return { at: o.at, avg, polls: isIds(o.polls) ? o.polls : null, programmes: isIds(o.programmes) ? o.programmes : null, checks: isIds(o.checks) ? o.checks : null, articles: isIds(o.articles) ? o.articles : null };
}
function read(store: Store | null): Stored | null {
  try {
    const o = JSON.parse(store?.getItem(KEY) ?? "null");
    if (o?.v !== 1) return null;
    if (o.off === true) return { v: 1, off: true };
    const seen = cleanSeen(o.seen);
    return seen && Number.isFinite(Date.parse(o.at)) ? { v: 1, at: o.at, seen, base: cleanSeen(o.base) } : null;
  } catch { return null; }
}
function write(store: Store | null, rec: Stored) {
  try { store?.setItem(KEY, JSON.stringify(rec)); } catch { /* private mode, or storage full: the box stays the daily one */ }
}

const toVisit = (base: Seen | null, now: number): Visit =>
  base ? { kind: "since", base, days: Math.max(0, Math.floor((now - Date.parse(base.at)) / 86400_000)) } : { kind: "first" };

/** Which visit this is, without recording anything (decides the box's place before any data has loaded). */
export function peekVisit(now = Date.now(), store = browser()): Visit {
  const r = read(store);
  if (!r) return { kind: "first" };
  if ("off" in r) return { kind: "off" };
  return toVisit(now - Date.parse(r.at) >= VISIT_GAP ? r.seen : r.base, now);
}

/** Records what the page shows now and says what to compare it with. A list that failed to load keeps what was known. */
export function recordVisit(snap: Snapshot, now = Date.now(), store = browser()): Visit {
  const r = read(store);
  if (r && "off" in r) return { kind: "off" };
  const at = new Date(now).toISOString();
  const base = !r ? null : now - Date.parse(r.at) >= VISIT_GAP ? r.seen : r.base;
  const seen: Seen = { ...snap, at, avg: Object.keys(snap.avg).length ? snap.avg : r?.seen.avg ?? {} };
  for (const k of LISTS) seen[k] = snap[k]?.slice(0, MAX_IDS) ?? r?.seen[k] ?? null;
  write(store, { v: 1, at, seen, base });
  return toVisit(base, now);
}

/** What is new against an earlier visit. A list unknown on either side is null: say nothing rather than "nothing new". */
export function changesSince(base: Seen, now: Snapshot): Changes {
  const fresh = (k: (typeof LISTS)[number]) => {
    const then = base[k], cur = now[k];
    if (!then || !cur) return null;
    const known = new Set(then);
    return cur.filter((id) => !known.has(id));
  };
  let move: Changes["move"] = null;
  for (const [name, to] of Object.entries(now.avg)) {
    const from = base.avg[name];
    if (from === undefined) continue;
    const d = Math.abs(Math.round((to - from) * 10) / 10);
    if (d >= MOVE_MIN && (!move || d > Math.abs(move.to - move.from))) move = { name, from, to };
  }
  return { polls: fresh("polls"), programmes: fresh("programmes"), checks: fresh("checks"), articles: fresh("articles"), move };
}

export const forgetVisits = (store = browser()) => write(store, { v: 1, off: true });
/** Start remembering again, from now. */
export const rememberVisits = (snap: Snapshot, now = Date.now(), store = browser()) => {
  const at = new Date(now).toISOString();
  write(store, { v: 1, at, seen: { ...snap, at }, base: null });
};
