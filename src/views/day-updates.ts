// "Du nouveau aujourd'hui": a small box on the homepage. Everything is read from the data files at page load, so the
// box can never go stale on its own.
//   A first visit: the polls and programme pieces of the last days, and the day's surprise.
//   A reader who comes back: what is new since the visit before (lib/last-visit.ts keeps, in this browser only, its date
//   and the lists shown then). A line whose file did not load is left out: never a false "nothing new".
//   polls:      public/data/polls/2027.json
//   programmes: public/data/programmes/updates.json (dated log, written when a candidate publishes: own documents only)
//   checks:     public/data/verifications/index.json    articles: public/data/articles/index.json
//   surprise:   the latest edition (public/data/daily/editions/<date>.json), under its own date
import { fetchJson, loadPolls } from "../data";
import { L, colon, fmtDate, fmtNum } from "../i18n";
import { meta, registerParties } from "../lib/candidates";
import { changesSince, forgetVisits, peekVisit, recordVisit, rememberVisits, type Seen, type Snapshot } from "../lib/last-visit";
import { average, latestPollDate, type Poll } from "../lib/polls";
import { now, raceOpen } from "../lib/election-state";
import { parisDay } from "../lib/election-clock";
import { hush } from "./quiet";
import { track } from "../lib/track";
import { esc, safeUrl } from "../util";

type T = { fr: string; en: string };
type ProgUpdate = { date: string; slug: string; candidate: string; fr: string; en: string; url?: string };
type EdLite = { date: string; insight?: { surprise?: { fr: string; en: string } | null } | null };
type Check = { id: string; date: string; candidate: string; outlet: string; n: number };
type Art = { slug: string; date: string; title: T; dek?: T; tags?: string[] };

const DAY = 86400000;
const daysAgo = (iso: string) => Math.floor((now() - Date.parse(iso)) / DAY);
const short = (iso: string) => fmtDate(iso).replace(/\s\d{4}$/, "");
const today = () => parisDay(now());
const pollId = (p: Poll) => `${p.pollster}|${p.end}`;
const progId = (u: ProgUpdate) => `${u.slug}|${u.date}|${u.fr.slice(0, 60)}`;

const pollLink = (p: Poll) => `${p.url ? `<a href="${esc(safeUrl(p.url))}" target="_blank" rel="noopener">${esc(p.pollster)}</a>` : esc(p.pollster)} <span class="du-d">${esc(short(p.end))}</span>`;
const progLine = (u: ProgUpdate) => `<a href="#/programmes/${esc(u.slug)}"><b>${esc(u.candidate)}</b></a>${colon()}${esc(L(u.fr, u.en))} <span class="du-d">${esc(short(u.date))}</span>${u.url ? ` <a class="du-src" href="${esc(safeUrl(u.url))}" target="_blank" rel="noopener">${L("source", "source")}</a>` : ""}`;
const row = (k: string, html: string) => `<li class="is-new"><span class="du-k">${k}</span><span class="du-v">${html}</span></li>`;
/** the first few, then how many more */
const few = (items: string[], max: number, sep: string) => items.slice(0, max).join(sep) + (items.length > max ? `${sep}${L(`et ${items.length - max} de plus`, `and ${items.length - max} more`)}` : "");
const pct1 = (v: number) => `${fmtNum(Math.round(v * 10) / 10)}${L(" %", "%")}`;

const visitDay = (base: Seen) => (short(base.at) === short(new Date().toISOString()) ? L("Depuis votre dernière visite", "Since your last visit") : L(`Depuis votre visite du ${short(base.at)}`, `Since your visit of ${short(base.at)}`));
const frame = (title: string, right: string, body: string, foot = "") => `
    <div class="ed-nav"><span></span><p class="ed-k"><b>${esc(title)}</b><span>${esc(right)}</span></p><span></span></div>
    ${body}${foot}`;

/** Before any data has loaded: does this reader come back? (home.ts then puts the box first) */
export const isReturning = () => peekVisit().kind === "since";

export async function mountDayUpdates(box: HTMLElement) {
  const early = peekVisit();
  if (early.kind === "since") box.innerHTML = frame(visitDay(early.base), "", `<p class="hday-small">${L("On regarde ce qui a changé…", "Checking what has changed…")}</p>`);
  // polls off (lib/election-state.ts): no poll row, no move of the average, no surprise of the day; what the box leaves out
  // of the snapshot keeps the value of the visit before, so nothing is lost for the next one
  const open = raceOpen();
  const [polls, progs, idx, checks, arts] = await Promise.all([
    open ? loadPolls("2027").catch(() => null) : null,
    fetchJson<{ updates: ProgUpdate[] }>("/data/programmes/updates.json").then((d) => d.updates.filter((u) => !hush(u.fr, u.en))).catch(() => null),
    open ? fetchJson<{ date: string }[]>("/data/daily/editions/index.json").catch(() => null) : null,
    fetchJson<{ checks: Check[] }>("/data/verifications/index.json").then((d) => d.checks).catch(() => null),
    fetchJson<{ articles: Art[] }>("/data/articles/index.json").then((d) => d.articles.filter((a) => !hush(a.title, a.dek, a.tags))).catch(() => null),
  ]);
  const ed = idx?.length ? await fetchJson<EdLite>(`/data/daily/editions/${idx.at(-1)!.date}.json`).catch(() => null) : null;
  if (!document.body.contains(box)) return;
  if (polls) registerParties(polls.parties);
  const byEnd = [...(polls?.firstRound ?? [])].sort((a, b) => b.end.localeCompare(a.end));
  const snap: Snapshot = {
    avg: polls ? Object.fromEntries(average(polls.firstRound, latestPollDate(polls.firstRound)).map((r) => [r.name, Math.round(r.avg * 10) / 10])) : {},
    polls: polls ? [...new Set(byEnd.map(pollId))].slice(0, 100) : null,
    programmes: progs ? progs.map(progId).slice(-100) : null,
    checks: checks ? checks.map((c) => c.id).slice(0, 100) : null,
    articles: arts ? arts.map((a) => a.slug).slice(0, 100) : null,
  };
  const visit = recordVisit(snap);

  // the day's surprise, under the date of the edition it comes from: before the morning's note is out, that is yesterday's
  const s = ed?.insight?.surprise;
  const surprise = ed && s && daysAgo(ed.date) <= 2 ? row(ed.date === today() ? L("La surprise du jour", "Today’s surprise") : L(`La surprise du ${short(ed.date)}`, `The surprise of ${short(ed.date)}`), esc(L(s.fr, s.en))) : "";

  if (visit.kind === "since") {
    const c = changesSince(visit.base, snap);
    const newPolls = byEnd.filter((p, i) => c.polls?.includes(pollId(p)) && byEnd.findIndex((q) => pollId(q) === pollId(p)) === i);
    const move = c.move ? L(`Plus grand mouvement de la moyenne : ${esc(meta(c.move.name).surname)}, de ${pct1(c.move.from)} à ${pct1(c.move.to)}.`, `Largest move in the average: ${esc(meta(c.move.name).surname)}, from ${pct1(c.move.from)} to ${pct1(c.move.to)}.`)
      : L("La moyenne n’a pas bougé d’un demi-point.", "The average has not moved by half a point.");
    const np = newPolls.length, nc = c.checks?.length ?? 0, na = c.articles?.length ?? 0;
    const newProgs = (progs ?? []).filter((u) => c.programmes?.includes(progId(u))).sort((a, b) => b.date.localeCompare(a.date));
    const newChecks = (checks ?? []).filter((x) => c.checks?.includes(x.id)), newArts = (arts ?? []).filter((x) => c.articles?.includes(x.slug)).sort((a, b) => b.date.localeCompare(a.date));
    const rows = [
      np ? row(L("Sondages", "Polls"), `<b>${np} ${L(np > 1 ? "nouveaux sondages" : "nouveau sondage", np > 1 ? "new polls" : "new poll")}</b> · ${few(newPolls.map(pollLink), 4, ", ")} · ${move} <a href="#/sondages">${L("Tous les sondages", "All polls")}</a>`) : "",
      newProgs.length ? row(L("Programmes", "Programs"), few(newProgs.map(progLine), 3, "<br>")) : "",
      nc ? row(L("Vérifié", "Fact-checks"), `<b>${nc} ${L(nc > 1 ? "nouvelles vérifications" : "nouvelle vérification", nc > 1 ? "new fact-checks" : "new fact-check")}</b> · ${few(newChecks.map((x) => `<a href="#/verifications/${esc(x.candidate)}">${esc(x.outlet)}</a> <span class="du-d">${esc(short(x.date))}</span>`), 3, ", ")} · <a href="#/verifications">${L("Toutes", "All")}</a>`) : "",
      na ? row(L("Articles", "Articles"), few(newArts.map((a) => `<a href="#/articles/${esc(a.slug)}">${esc(L(a.title.fr, a.title.en))}</a>`), 3, "<br>")) : "",
    ].filter(Boolean);
    const unknown = (open && !c.polls) || !c.programmes || !c.checks || !c.articles;
    const body = rows.length ? `<ul class="du-list">${rows.join("")}${rows.length < 4 ? surprise : ""}</ul>`
      : `<p class="hday-small">${unknown ? L("Une partie des données n’a pas pu être lue : nous ne savons pas dire ce qui est nouveau. Rechargez la page pour réessayer.", "Some data could not be read, so we cannot tell what is new. Reload the page to try again.")
        : open ? L("Pas de nouveau sondage, programme, vérification ni article.", "No new poll, program, fact-check or article.")
          : L("Pas de nouveau programme, vérification ni article.", "No new program, fact-check or article.")} <a href="#/2027/calendrier">${L("Les prochaines dates", "The next dates")}</a></p>`;
    box.innerHTML = frame(visitDay(visit.base), "", body, `<p class="hday-small du-foot">${L("La date de votre visite reste dans ce navigateur.", "The date of your visit stays in this browser.")} <button type="button" class="du-forget">${L("Ne plus la retenir", "Stop keeping it")}</button></p>`);
    box.addEventListener("click", (e) => { if ((e.target as Element).closest("a")) track("primary_cta_click", { action: "since_visit" }); });
    memory(box, snap);
    return;
  }

  // ---- a first visit (or a reader who asked not to be remembered): only the rows with something new. A box that opens on
  // "nothing new" tells a first-time reader the site is quiet; with nothing at all it stays out, and the day's note leads.
  const fresh = byEnd.filter((p) => daysAgo(p.end) <= 3), newProgs = (progs ?? []).filter((u) => daysAgo(u.date) <= 7).sort((a, b) => b.date.localeCompare(a.date));
  const rows = (fresh.length ? row(L("Sondages", "Polls"), `<b>${fresh.length} ${L(fresh.length > 1 ? "nouveaux sondages" : "nouveau sondage", fresh.length > 1 ? "new polls" : "new poll")}</b> · ${fresh.map(pollLink).join(", ")} · <a href="#/sondages">${L("Tous les sondages", "All polls")}</a>`) : "")
    + (newProgs.length ? row(L("Programmes", "Programs"), newProgs.map(progLine).join("<br>")) : "") + surprise;
  const foot = visit.kind === "off" ? `<p class="hday-small du-foot"><button type="button" class="du-remember">${L("Montrer ce qui a changé depuis ma visite précédente", "Show what changed since my previous visit")}</button> ${L("(sa date reste dans ce navigateur)", "(its date stays in this browser)")}</p>` : "";
  if (!rows && !foot) { box.hidden = true; return; }
  box.innerHTML = frame(L("Du nouveau aujourd’hui", "What’s new today"), fmtDate(today()), rows ? `<ul class="du-list">${rows}</ul>` : "", foot);
  memory(box, snap);
}

/** The reader decides whether the browser keeps the date of the visit, and can change their mind either way. */
function memory(box: HTMLElement, snap: Snapshot) {
  const foot = box.querySelector<HTMLElement>(".du-foot");
  const say = (text: string, cls: string, action: string) => {
    foot!.innerHTML = `<span role="status">${text}</span> <button type="button" class="${cls}">${action}</button>`;
    foot!.querySelector("button")!.focus();
  };
  foot?.addEventListener("click", (e) => {
    const b = (e.target as Element).closest("button");
    if (b?.classList.contains("du-forget")) { forgetVisits(); say(L("C’est noté : la date de vos visites n’est plus retenue.", "Done: the date of your visits is no longer kept."), "du-remember", L("La retenir à nouveau", "Keep it again")); }
    else if (b?.classList.contains("du-remember")) { rememberVisits(snap); say(L("C’est noté : à votre prochaine visite, vous verrez ce qui a changé.", "Done: on your next visit you will see what has changed."), "du-forget", L("Ne plus la retenir", "Stop keeping it")); }
  });
}
