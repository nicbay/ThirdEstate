// Where the election stands right now, in the browser: src/lib/election-clock.ts read against the time. The forecast is
// computed here in the page, so the switch to silence (law of 19 July 1977, art. 11) happens here too, at the minute,
// without a new build. Always ask at the moment of showing or loading something: a tab can stay open for days.
//
// To look at a state before its time, on localhost only: add ?at= to an address.
//   ?at=campaign | silence | between | silence2 | over     a moment inside that state
//   ?at=2027-04-18T19:59:30+02:00                          an exact time (the clock then runs on, so the change shows)
//   ?at=off                                                back to the real time
// It is kept for the tab (sessionStorage), so links keep it.
import { momentOf, nextChange, stateAt, type ElectionState } from "./election-clock";

const KEY = "te-election-at";
const HOUR = 3600000;

/** How far the preview clock is from the real one (0 everywhere but on a developer's own machine). */
const shift = (() => {
  if (typeof location === "undefined" || !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) return 0;
  try {
    const at = new URLSearchParams(location.search).get("at");
    if (at === "off") sessionStorage.removeItem(KEY);
    else if (at) {
      const t = momentOf(at.replace(" ", "+")); // a "+" of a time zone typed in an address arrives as a space
      if (t != null) sessionStorage.setItem(KEY, String(t - Date.now()));
    }
    return Number(sessionStorage.getItem(KEY)) || 0;
  } catch { return 0; }
})();

/** The time, or the previewed one. */
export const now = () => Date.now() + shift;
export const electionState = (): ElectionState => stateAt(now());
/** The eve and day of a round, until 20:00: nothing drawn from polls or markets may be shown or commented. */
export const isSilent = () => electionState().phase === "silence";
/** Before the first round's silence: the only time when the average, the forecast and the simulator mean something.
 *  All of them describe a first round to come; once it is voted they would be false, whatever the law says. */
export const raceOpen = () => electionState().phase === "campaign";

/** The page's served text (scripts/prerender.mjs) was written for a state that is over: <html data-until> says since when.
 *  Its passages on polls are then hidden (styles/quiet.css) and its title and description are not kept. */
export const servedTooOld = () => now() >= Date.parse(document.documentElement.dataset.until ?? "");

/** Files that hold 2027 polls, market prices, or figures and comments made from them. The loader (src/data.ts) refuses
 *  them during a silence, so a page nobody thought of has nothing to show. */
const POLL_FILES = /^\/data\/(polls\/(2027|pollsters)\.json|markets\.json|forecast\/|daily\/(latest|history)\.json|daily\/(editions|headlines)\/)/;
export class SilenceError extends Error {
  constructor(url: string) { super(`election silence: ${url} is not read`); this.name = "SilenceError"; }
}
export const refusedNow = (url: string) => POLL_FILES.test(url) && isSilent();

/** Calls back each time the state changes, in a page left open (a timer, checked again when the tab comes back). */
export function onElectionChange(cb: (s: ElectionState) => void) {
  let last = electionState();
  let timer = 0;
  const check = () => {
    const s = electionState();
    if (s.phase !== last.phase || s.round !== last.round) { last = s; cb(s); }
    clearTimeout(timer);
    const next = nextChange(now());
    // a device that sleeps loses its timers: never wait more than an hour before looking again
    if (next != null) timer = window.setTimeout(check, Math.min(HOUR, next - now() + 50));
  };
  document.addEventListener("visibilitychange", () => { if (!document.hidden) check(); });
  check();
}
