// The one place that holds the dates of the 2027 presidential election. Everything that mentions one of them (the
// pages, the forecast, the calendar, the prerendered text, the daily scripts and the GitHub workflows) reads it here.
//
// IF THE DATES CHANGE, EDIT FIRST_ROUND, AND NOTHING ELSE. The law fixes every other date from it: the second round
// (Constitution, art. 7), the deadlines for registering and for the sponsorships, the official campaign, the hours
// when no poll may be published. When the decree calling the voters is out, write its day in DECREE: the pages then stop
// calling these dates expected.
//
// No import and no browser API here, and only TypeScript that Node can strip: the scripts read this very file, through
// scripts/lib/election.mjs. What each state changes on the site, and how to look at one: docs/election-clock.md.

/** First round, a Sunday, as announced by the Élysée on 23 December 2026 (a week earlier than first chosen on 1 July). */
export const FIRST_ROUND = "2027-04-11";
/** The other first-round date still being discussed (the parties were consulted in December 2026), or null once settled. */
export const ALTERNATIVE: string | null = null;
/** The day the decree calling the voters came out in the Journal officiel ("2027-02-03"), or null while it has not. */
export const DECREE: string | null = null;

export type Phase = "campaign" | "silence" | "between" | "over";
/** Where we are: in "silence", `round` is the round being voted; in "between" it is the one to come. */
export interface ElectionState { phase: Phase; round: 1 | 2 }
/** A stretch during which no election poll may be published or commented: [start, end) in milliseconds. */
export interface SilenceWindow { round: 1 | 2; start: number; end: number }

const DAY = 86400000;
const pad = (n: number) => String(n).padStart(2, "0");
/** A plain day moved by n days. */
export const addDays = (iso: string, n: number) => new Date(Date.parse(iso) + n * DAY).toISOString().slice(0, 10);
/** Whole days from one plain day to another. */
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);

/** Hours Paris is ahead of UTC at a moment: summer time runs from the last Sunday of March to the last Sunday of
 *  October, changing at 01:00 UTC (EU directive 2000/84). Computed, so it does not depend on the device's data. */
function parisOffset(t: number): 1 | 2 {
  const y = new Date(t).getUTCFullYear();
  const lastSunday = (month: number) => { const d = new Date(Date.UTC(y, month + 1, 0, 1)); return d.getTime() - d.getUTCDay() * DAY; };
  return t >= lastSunday(2) && t < lastSunday(9) ? 2 : 1;
}
/** The moment it is `hour` o'clock in Paris on a day (no clock change happens at the hours used here). */
export const parisTime = (day: string, hour: number) => { const utc = Date.parse(day) + hour * 3600000; return utc - parisOffset(utc) * 3600000; };
/** The day it is in Paris at a moment. */
export const parisDay = (t: number) => new Date(t + parisOffset(t) * 3600000).toISOString().slice(0, 10);

/** Every date of the election, from its first round. */
export function makeClock(firstRound: string) {
  const d = (n: number) => addDays(firstRound, n);
  const secondRound = d(14); // the 14th day after (Constitution, art. 7)
  const registration = d(-37); // the sixth Friday before
  return {
    firstRound,
    secondRound,
    /** last day for the decree calling the voters (at least ten weeks before) */
    decree: d(-70),
    /** last day to register to vote, and to send a sponsorship: the sixth Friday before */
    registration,
    /** the sponsorships close that day at 18:00, Paris time */
    sponsorshipDeadline: `${registration}T18:00:00+${pad(parisOffset(parisTime(registration, 18)))}:00`,
    /** the list of candidates is published by the fourth Friday before */
    listBy: d(-23),
    /** the day before the official campaign, when equitable airtime ends */
    fairnessEnd: d(-14),
    /** the official campaign: from the second Monday before, to the Friday before */
    campaignStart: d(-13),
    campaignEnd: d(-2),
    /** the last Friday before each round, the sensible limit for a proxy */
    proxy1: d(-2),
    proxy2: d(12),
    /** the day before each round: the overseas territories and the Americas vote then */
    eve1: d(-1),
    eve2: d(13),
    /** campaign accounts are filed by the eleventh Friday after the first round */
    accounts: d(75),
    /** Law of 19 July 1977, art. 11: from the Saturday at 00:00 until the last polling stations close, Sunday 20:00 */
    silence: [
      { round: 1, start: parisTime(d(-1), 0), end: parisTime(firstRound, 20) },
      { round: 2, start: parisTime(d(13), 0), end: parisTime(secondRound, 20) },
    ] as [SilenceWindow, SilenceWindow],
  };
}
export type ElectionClock = ReturnType<typeof makeClock>;
export type ClockDate = Exclude<keyof ElectionClock, "silence" | "sponsorshipDeadline">;

export const CLOCK = makeClock(FIRST_ROUND);
/** The clock on the other dates being discussed; null when there are none, or once the decree has settled it. */
export const OTHER_CLOCK = !DECREE && ALTERNATIVE && ALTERNATIVE !== FIRST_ROUND ? makeClock(ALTERNATIVE) : null;

export function stateAt(t: number, clock: ElectionClock = CLOCK): ElectionState {
  const [a, b] = clock.silence;
  if (t < a.start) return { phase: "campaign", round: 1 };
  if (t < a.end) return { phase: "silence", round: 1 };
  if (t < b.start) return { phase: "between", round: 2 };
  if (t < b.end) return { phase: "silence", round: 2 };
  return { phase: "over", round: 2 };
}
/** The next moment the state changes, or null after the second round. */
export const nextChange = (t: number, clock: ElectionClock = CLOCK): number | null =>
  clock.silence.flatMap((w) => [w.start, w.end]).find((x) => x > t) ?? null;

const HOUR = 3600000;
/** A moment to look at the site from, by name ("campaign", "silence", "between", "silence2", "over") or as a date and time:
 *  used by the ?at= preview (src/lib/election-state.ts) and by ELECTION_AT for the scripts. Null when it is neither. */
export function momentOf(at: string, clock: ElectionClock = CLOCK): number | null {
  const names: Record<string, number> = {
    campaign: clock.silence[0].start - 48 * HOUR,
    silence: parisTime(clock.eve1, 10),
    between: parisTime(clock.firstRound, 21),
    silence2: parisTime(clock.eve2, 10),
    over: parisTime(clock.secondRound, 21),
  };
  const t = names[at] ?? Date.parse(at);
  return Number.isFinite(t) ? t : null;
}

/** The moment the static pages are written for. They cannot switch by themselves: a build made in the twelve hours before
 *  a silence (the Friday from noon) is already written without polls, so that one build covers the whole weekend. */
export const buildMoment = (t: number, clock: ElectionClock = CLOCK): number =>
  clock.silence.find((w) => t < w.start && t >= w.start - 12 * HOUR)?.start ?? t;

const MONTHS = {
  fr: ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"],
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
};
/** "1er mai" / "1 May", with the year when asked: "18 avril 2027". */
export function dayMonth(iso: string, lang: "fr" | "en", year = false): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${d === 1 && lang === "fr" ? "1er" : d} ${MONTHS[lang][m - 1]}${year ? ` ${y}` : ""}`;
}
/** Two days said together: "17 avril et 1er mai", "11 et 25 avril"; "17 April and 1 May", "11 and 25 April". */
export function twoDays(a: string, b: string, lang: "fr" | "en", year = false): string {
  const and = lang === "fr" ? "et" : "and";
  const same = a.slice(0, 7) === b.slice(0, 7);
  return `${same ? dayMonth(a, lang).split(" ")[0] : dayMonth(a, lang)} ${and} ${dayMonth(b, lang, year)}`;
}

/** Fills the dates of public/data/2027/calendar.json. There, "{firstRound}" alone is the plain day, and inside a
 *  sentence it is the day in words ("18 avril", "18 April"); the names are those of the clock above. Items come back
 *  in order, since a date that moves can pass another one. Once the decree is out, the dates that follow from it are
 *  confirmed, and the two rounds say so. */
export function fillCalendar<T extends { items: { date: string }[] }>(cal: T, clock: ElectionClock = CLOCK, decree: string | null = DECREE): T {
  const at = (name: string) => {
    const v = (clock as unknown as Record<string, unknown>)[name];
    if (typeof v !== "string") throw new Error(`calendar.json: unknown date {${name}}`);
    return v;
  };
  const walk = (v: unknown, lang: "fr" | "en"): unknown => {
    if (typeof v === "string") {
      const alone = /^\{(\w+)\}$/.exec(v);
      return alone ? at(alone[1]) : v.replace(/\{(\w+)\}/g, (_, name: string) => dayMonth(at(name), lang));
    }
    if (Array.isArray(v)) return v.map((x) => walk(x, lang));
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, k === "en" ? "en" : k === "fr" ? "fr" : lang)]));
    return v;
  };
  const official = (it: { date: string; status?: string; round?: number }) => (!decree || it.status !== "expected" || !it.date.startsWith("{") ? it : {
    ...it, status: "confirmed",
    ...(it.round ? { basis: { fr: `Décret de convocation des électeurs publié le ${dayMonth(decree, "fr", true)}`, en: `Decree calling the voters, published on ${dayMonth(decree, "en", true)}` } } : {}),
  });
  const out = walk({ ...cal, items: cal.items.map(official) }, "fr") as T;
  return { ...out, items: [...out.items].sort((a, b) => a.date.localeCompare(b.date)) };
}
