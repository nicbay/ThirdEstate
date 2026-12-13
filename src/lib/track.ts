// Aggregate product events, sent to the host's audience measurement (Vercel Web Analytics: no cookie, no
// identifier, counts only). One place for every event, so what may leave the browser is decided here and
// nowhere else.
//
// Never sent, whatever a caller passes: quiz answers, scores or matched candidate, a party or candidate the
// reader follows or leans to, a scenario's contents, a town, a department or anything tied to an account.
// Political opinions are sensitive personal data: the events say *that* something happened, never *what*.
export type EventName =
  | "primary_cta_click" | "town_search_started" | "town_selected" | "forecast_opened"
  | "scenario_saved" | "quiz_started" | "quiz_completed" | "share_clicked" | "source_opened" | "language_changed"
  | "quiz_concern";

/** The only properties each event may carry, and the only values each may take (a list, or a pattern). */
const ALLOWED: Record<EventName, Record<string, readonly string[] | RegExp>> = {
  primary_cta_click: { action: ["race", "quiz", "town", "my_mp", "assembly", "how_to_vote", "history", "second_round", "daily_note", "quiz_teaser"] },
  town_search_started: { where: ["home", "explorer", "compare", "other"] },
  town_selected: { where: ["home", "explorer", "compare", "other"] },
  forecast_opened: {},
  scenario_saved: {},
  quiz_started: {},
  quiz_completed: {},
  share_clicked: { page: ["quiz", "simulator", "compare", "other"] },
  source_opened: {},
  language_changed: { to: ["fr", "en"] },
  // a reader found fault with a quiz question: which question and what kind of fault, never their answer (it feeds
  // the editors' review list of questions to reword)
  quiz_concern: { q: /^[vm][a-z0-9-]{1,60}$/, why: ["orientee", "contexte", "deux", "connais"] },
};

type Va = (kind: "event", e: { name: string; data?: Record<string, string> }) => void;
type W = Window & { va?: Va; vaq?: unknown[] };

/** The payload that would be sent: unknown properties and values outside the list are dropped. */
export function eventPayload(name: EventName, props: Record<string, unknown> = {}) {
  const rules = ALLOWED[name];
  if (!rules) return null;
  const data: Record<string, string> = {};
  for (const [k, allowed] of Object.entries(rules)) {
    const v = props[k];
    if (typeof v === "string" && (allowed instanceof RegExp ? allowed.test(v) : allowed.includes(v))) data[k] = v;
  }
  return Object.keys(data).length ? { name, data } : { name };
}

export function track(name: EventName, props?: Record<string, unknown>) {
  const e = eventPayload(name, props);
  if (!e) return;
  try {
    const w = window as W;
    // the measurement script loads deferred: queue until it is there (its own documented stub)
    w.va ??= (...a: unknown[]) => void (w.vaq ??= []).push(a);
    w.va("event", e);
  } catch { /* measurement is never worth an error */ }
}
