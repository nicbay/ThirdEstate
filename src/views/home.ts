// Front page, top to bottom. On the night band: the countdown and the headline, France in dots with the town search (a
// click or a search brings up the town's card, views/town-card.ts), the scoreboard and the quiz beside it. On paper: the
// note of the day's headline beside the next dates, the week's articles, the day's updates (first for a reader who comes
// back), the whole note, the quiz in one question, three doors; the reader's own town (when known), then two widgets,
// the readers' live map and the shift map. Order of loading: the words and the board first; the map, the note and the
// dates next; the articles, the widgets and the reader's town when they come near. Parts: views/hero-day.ts.
import { loadMarkets, loadPolls } from "../data";
import { L, getLang } from "../i18n";
import { registerParties } from "../lib/candidates";
import { getHome, onHome } from "../lib/cloud";
import { latestPollDate } from "../lib/polls";
import { colon } from "../lib/format";
import { esc, safeUrl } from "../util";
import { mpChip, townBrief } from "./brief";
import { bindSearch, byTownHall, depOf, eventItem, loadDepartmentTowns, loadTownBundle, townExtra, upcoming } from "./explore";
import { fetchJson } from "../data";
import { armsSlot, loadCommuneArms, loadDepartmentArms, paintArms } from "../lib/arms";
import { scenarioForecast } from "./forecast-chart";
import { doorsHtml, forecastLine, heroHead, heroWidgets, paintFreshness, startHead } from "./hero-day";
import { mountEdition, mountEditionTeaser } from "./edition";
import { pixelArtSvg } from "../lib/pixel-art";
import type { ArticleSummary } from "./articles";
import { isReturning, mountDayUpdates } from "./day-updates";
import { mountFox } from "../lib/fox-pet";
import { track } from "../lib/track";
import { mountBoard } from "./hero-board";
import { mountTownCard, mountTownReps } from "./town-card";
import { CLOCK, DECREE, dayMonth, fillCalendar } from "../lib/election-clock";
import { electionState, now, raceOpen } from "../lib/election-state";
import { voteBox } from "../lib/quiet-text";
import { hush, parisToday, say } from "./quiet";

export async function renderHome(app: HTMLElement) {
  // the eve and day of a round, and once a round is voted: no board, no note of the day, no forecast (lib/election-state.ts)
  const open = raceOpen(), box = open ? null : voteBox(electionState(), parisToday());
  app.innerHTML = `
    <section class="page home">
      <section class="hero-x hday is-plain" aria-labelledby="hday-title">
        ${heroHead()}
      </section>

      <div class="hp-paper">
        <div class="hp-pair">
          ${open ? `<section class="hp-card hday-teaser" id="hday-teaser" aria-labelledby="hday-teaser-h" aria-busy="true"><p class="hp-k" id="hday-teaser-h">${L("La note du jour", "Note of the day")}</p></section>` : ""}
          ${box ? `<section class="hp-card hday-teaser" aria-labelledby="hday-teaser-h"><p class="hp-k">${L("Voter", "Voting")}</p>
            <h2 id="hday-teaser-h">${esc(say(box.title))}</h2>
            <p class="hday-teaser-text">${esc(say(box.text))}</p>
            <a class="hp-more" href="#/2027/voter" data-cta="how_to_vote">${L("Comment voter, étape par étape", "How to vote, step by step")}</a></section>` : ""}
          <section class="hp-card" id="hp-dates" aria-labelledby="hp-dates-h"><h2 class="hp-k" id="hp-dates-h">${L("Les prochaines dates", "The next dates")}</h2></section>
        </div>
        <section class="hday-week" id="hday-week" aria-labelledby="hday-week-k" hidden>
          <div class="hday-week-head"><h2 class="hp-h" id="hday-week-k">${L("Cette semaine", "This week")}</h2><a class="hp-more" href="#/articles">${L("Tous les articles", "All the articles")}</a></div>
          <div class="hday-arts"></div>
        </section>
        <section id="day-updates" class="ed ed-updates" aria-label="${L("Du nouveau aujourd’hui", "What’s new today")}"></section>
        ${open ? `<div class="ed-wrap"><div class="ed-perch"></div>
        <section id="edition" class="ed" aria-label="${L("L’édition du jour", "The day’s edition")}"></section></div>
        <p class="ed-follow">${L("Une nouvelle note chaque matin vers 7 h.", "A new note every morning around 7 a.m.")} <a href="/articles/feed.xml">${L("Flux RSS", "RSS feed")}</a></p>` : ""}
        <section class="ed ed-teaser" id="quiz-teaser" aria-labelledby="qt-k"><p class="hday-small" id="qt-k">${L("Le quiz en une question…", "The quiz in one question…")}</p></section>
        ${doorsHtml()}
      </div>

      <div id="mine"></div>

      <h2 class="hp-h">${L("L’histoire et les données", "History and data")}</h2>
      <div class="hw-row" id="hw-row"></div>
      <div id="home-debt"></div>
    </section>`;
  const $ = (sel: string) => app.querySelector<HTMLElement>(sel)!;
  const page = $(".page.home"), alive = () => document.body.contains(page);
  // a reader who comes back sees first what changed since
  if (isReturning()) $(".hp-pair").before($("#day-updates"));
  startHead(app);
  measureHome(app);
  startMap(app);
  void drawDates($("#hp-dates"));
  void mountDayUpdates($("#day-updates"));
  if (open) {
    mountBoard(app, firstTap);
    void mountEditionTeaser($("#hday-teaser"));
    void mountEdition($("#edition"));
    // the fox lives on the note of the day's top edge (its own perch, so changing day doesn't redraw it)
    mountFox($(".ed-perch"));
    void drawPolls(app);
  }
  // the rest only when the reader comes near it (the maps' outlines, the shift data and the town's own file are the
  // page's heaviest)
  const near = (sel: string, go: () => void) => whenNear(app.querySelector(sel), () => { if (alive()) go(); });
  // the week's articles: watched from the row above them, as theirs stays hidden (never seen) until it is filled
  near(".hp-pair", () => void drawWeek($("#hday-week")));
  near("#quiz-teaser", () => void drawTeaser($("#quiz-teaser")));
  near("#mine", () => {
    const paint = () => { const h = getHome(); if (h?.code) void drawMine($("#mine"), h.code, h.commune ?? h.code); else $("#mine").innerHTML = ""; };
    paint();
    let shown = getHome()?.code;
    const off = onHome(() => { if (!alive()) return off(); const c = getHome()?.code; if (c !== shown) { shown = c; paint(); } });
  });
  near("#hw-row", () => void drawWidgets(app));
  near("#home-debt", () => void import("./economy").then((m) => m.mountDebtStrip($("#home-debt"))).catch(() => {}));
}

/** France in dots, and in its place the town the reader picks there or in the search box, with the way back. The reader's own town, once
 *  claimed, is open from the start. The dots load when the map comes near (on a phone it stands under the board). */
function startMap(app: HTMLElement) {
  const stage = app.querySelector<HTMLElement>(".hp-stage")!, host = app.querySelector<HTMLElement>("#dmap")!;
  const input = stage.querySelector<HTMLInputElement>(".town-search input")!;
  let map: import("../lib/dot-map").DotMap | null = null;
  // on a phone the town is taller than the screen: bring it, or the map after it, to the top
  const toMap = () => { if (matchMedia("(max-width: 899px)").matches) stage.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }); };
  const reps = mountTownReps(app.querySelector<HTMLElement>("#town-reps")!);
  const card = mountTownCard(app.querySelector<HTMLElement>("#town-card")!, {
    onChange(code) {
      void reps(code);
      stage.classList.toggle("has-town", !!code);
      if (code) map?.mark(code);
      history.replaceState({ ...history.state, town: code }, ""); // the browser's Back returns to this town (from the comparison, its page)
    },
    onBack() { input.value = ""; host.focus({ preventScroll: true }); toMap(); }, // not the search box: a phone would open its keyboard
  });
  const pick = async (code: string, focus: boolean) => {
    if (!(await card.open(code, { focus }))) { location.hash = `#/ville/${code}`; return; } // no card for it: its page
    track("primary_cta_click", { action: "map_town" });
    toMap();
  };
  bindSearch(stage, (code) => void pick(code, true), "home");
  let shown = ""; // the reader's own town opens once: back on the map, they are looking for another
  const mine = () => { const c = getHome()?.code ?? ""; if (c === shown) return; shown = c; if (c && !card.code) void card.open(c); };
  const left = history.state?.town;
  if (left !== undefined) { shown = getHome()?.code ?? ""; if (left) void card.open(left); } // null: they had gone back to the map
  whenNear(stage, async () => {
    if (!document.body.contains(stage)) return;
    mine();
    const off = onHome(() => { if (!document.body.contains(stage)) { map?.stop(); return off(); } mine(); });
    try {
      const m = await import("../lib/dot-map");
      map = await m.mountDotMap(host, {
        label: L("Carte de France, une commune par point, colorée selon le premier tour des législatives 2024", "Map of France, one dot per town, coloured by the 2024 legislative first round"),
        onPick: (code) => void pick(code, false),
      });
      if (card.code) map.mark(card.code);
    } catch { stage.classList.add("no-map"); } // the search and the card work without it
  }, "15% 0px");
}

/** The next dates of the campaign (public/data/2027/calendar.json, its days filled by the election clock), always with the
 *  round to come. A round is over when its last polling stations close, not at midnight. */
async function drawDates(box: HTMLElement) {
  type Item = { date: string; end?: string; kind: string; round?: 1 | 2; fr: string; en: string };
  const cal = await fetchJson<{ items: Item[] }>("/data/2027/calendar.json").then((c) => fillCalendar(c)).catch(() => null);
  if (!document.body.contains(box)) return;
  const today = parisToday();
  const past = (i: Item) => (i.kind === "vote" && i.round ? now() >= CLOCK.silence[i.round - 1].end : (i.end ?? i.date) < today);
  const next = (cal?.items ?? []).filter((i) => !past(i)); // fillCalendar puts them in order
  if (!cal || !next.length) { box.remove(); return; }
  const { phase, round } = electionState();
  const vote = phase === "over" ? undefined : next.find((i) => i.kind === "vote" && i.round === round), shown = next.slice(0, 5);
  if (vote && !shown.includes(vote)) shown[shown.length - 1] = vote;
  // the calendar's own words, up to the first full stop, bracket or semicolon: the rest is on its page
  const short = (t: string) => t.split(/\. | \(| ?; /)[0];
  box.insertAdjacentHTML("beforeend", `<dl class="hp-dates">${shown.map((i) => `<div><dt><time datetime="${esc(i.date)}">${esc(dayMonth(i.date, getLang()))}</time></dt><dd>${esc(short(L(i.fr, i.en)))}</dd></div>`).join("")}</dl>
    ${!DECREE && raceOpen() ? `<p class="hp-note">${L("Dates prévues : le décret officiel n’est pas encore paru, elles peuvent changer.", "Expected dates: the official decree is not out yet, they may change.")}</p>` : ""}
    <a class="hp-more" href="#/2027/calendrier">${L("Tout le calendrier", "The full calendar")}</a>`);
}

/** The quiz in one question: a real Assembly vote, a different one each day (rotating across subjects, so no camp is
 *  favoured), and the way in. No candidate is named before the reader has answered. */
async function drawTeaser(box: HTMLElement) {
  type Qz = { questions: { id: string; n: number; d: string; theme: string; hook: boolean; fr: { q: string; c: string }; en: { q: string; c: string } }[] };
  const d = await fetchJson<Qz>("/data/an/quiz.json").catch(() => null);
  const pool = d?.questions.filter((q) => q.hook) ?? [];
  if (!pool.length || !document.body.contains(box)) { box.remove(); return; }
  const q = pool[Math.floor(Date.now() / 86400000) % pool.length];
  box.innerHTML = `<p class="hp-k" id="qt-k">${L("Le quiz en une question, tirée d’un vote réel de l’Assemblée", "The quiz in one question, from a real Assembly vote")}</p>
    <p class="qt-q">${esc(L(q.fr.q, q.en.q))}</p>
    <p class="hday-small">${esc(L(q.fr.c, q.en.c))}</p>
    <p class="qt-go"><a class="qt-cta" href="#/quiz" data-cta="quiz_teaser">${L("Pour ou contre ? Répondre dans le quiz", "For or against? Answer in the quiz")}</a></p>
    <p class="hday-small">${L("Une douzaine de questions tirées de votes réels et des programmes, puis le candidat le plus proche de vos réponses. Sans compte ; vos réponses restent dans ce navigateur.", "A dozen questions from real votes and the programmes, then the candidate closest to your answers. No account; your answers stay in this browser.")}</p>`;
}

/** Runs `go` once `el` comes within `margin` of the viewport, a screen by default (at once without IntersectionObserver). */
function whenNear(el: Element | null, go: () => void, margin = "100% 0px") {
  if (!el) return;
  if (!("IntersectionObserver" in window)) { go(); return; }
  const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); go(); } }, { rootMargin: margin });
  io.observe(el);
}

/** The polls, for two lines only (the chart is on the board's polls tab and on #/sondages): our forecast under the
 *  board, and how fresh the latest poll is on the trust line. */
async function drawPolls(app: HTMLElement) {
  const [polls, markets] = await Promise.all([loadPolls("2027"), loadMarkets().catch(() => null)]).catch(() => [null, null] as const);
  if (!polls || !app.querySelector(".page.home")) return;
  registerParties(polls.parties);
  paintFreshness(app, latestPollDate(polls.firstRound));
  const sbFc = app.querySelector<HTMLElement>("#sb-fc");
  if (sbFc) sbFc.innerHTML = forecastLine(scenarioForecast(polls, markets, []));
}

/** The week's articles, the three latest with their pixel pictures (public/data/articles/index.json, read live). */
async function drawWeek(box: HTMLElement) {
  const d = await fetchJson<{ articles: ArticleSummary[] }>("/data/articles/index.json").catch(() => null);
  const list = [...(d?.articles ?? [])].filter((a) => !hush(a.title, a.dek, a.tags)).sort((x, y) => y.date.localeCompare(x.date)).slice(0, 3);
  if (!list.length || !document.body.contains(box)) return;
  const day = (iso: string) => new Date(iso).toLocaleDateString(L("fr-FR", "en-GB"), { day: "numeric", month: "short", timeZone: "Europe/Paris" });
  box.querySelector(".hday-arts")!.innerHTML = list.map((a) => `<a class="box hday-art" href="#/articles/${esc(a.slug)}" data-cta="week_article">
    ${a.image ? `<span class="hday-art-pic">${pixelArtSvg(a.image)}</span>` : ""}
    <span class="hday-art-text"><span class="hday-art-day">${esc(day(a.date))}</span><b>${esc(L(a.title.fr, a.title.en))}</b></span>
  </a>`).join("");
  box.hidden = false;
}

/** The two widgets at the foot of the page; on failure they simply stay out. */
async function drawWidgets(app: HTMLElement) {
  const row = app.querySelector<HTMLElement>("#hw-row");
  try {
    const hero = await heroWidgets();
    if (!row || !document.body.contains(row)) return;
    row.innerHTML = hero.parliamentHtml + hero.shiftsHtml;
    hero.start(app);
  } catch {
    /* no widgets */
  }
}

/** The reader's own town, under the hero: the four-sentence brief, their MPs, shortcuts into the town page. */
async function drawMine(box: HTMLElement, code: string, name: string) {
  box.innerHTML = `<section class="card mine"><header class="card-head"><h2>${L("Chez vous", "Where you live")}${colon()}${esc(name)}</h2><a href="#/ville/${code}">${L("Toute la commune", "The whole town")}</a></header><p class="muted small">${L("Chargement…", "Loading…")}</p></section>`;
  try {
    const dep = depOf(code);
    const [b, bundle, ca, da] = await Promise.all([townBrief(code, name), loadTownBundle(dep), loadCommuneArms(dep), loadDepartmentArms()]);
    const photo = townExtra(bundle[code])?.photo;
    // coming up: the town's own events (town hall first), else the district's nearest ones
    const { towns } = await loadDepartmentTowns(dep).catch(() => ({ towns: new Map() }));
    const t = towns.get(code);
    let evs: { start: string; end?: string; commune?: string; publisher?: string }[] = upcoming(t?.events ?? []);
    let nearby = false;
    if (!evs.length && t?.districts?.[0]) {
      const ev = await fetchJson<{ events: { start: string; end?: string; commune?: string; publisher?: string }[] }>(`/data/districts/events/${t.districts[0].code}.json`).catch(() => null);
      evs = upcoming(ev?.events ?? []);
      nearby = true;
    }
    evs = [...evs].sort((a, b) => Number(byTownHall(b)) - Number(byTownHall(a)) || a.start.localeCompare(b.start)).slice(0, 5);
    const eventsHtml = evs.length ? `<section class="mine-events"><h3>${nearby ? L("À venir près de chez vous", "Coming up nearby") : L(`À venir à ${esc(name)}`, `Coming up in ${esc(name)}`)}</h3><ul class="events">${evs.map((e) => eventItem(e, nearby)).join("")}</ul></section>` : "";
    // the town's own picture and coat of arms; the department's arms lead to the department, its towns and MPs
    const compare = `<a class="button cmp-cta" href="#/comparer/${code}">${L(`Comparer ${esc(name)} avec une autre commune`, `Compare ${esc(name)} with another town`)} →</a>`;
    const ident = `<div class="mine-id">${photo ? `<a class="mine-photo" href="#/ville/${code}"><img src="${esc(safeUrl(photo.url))}" alt="${esc(name)}" loading="lazy"/></a>` : ""}<div class="mine-arms">${armsSlot(ca[code], L(`Armoiries : ${name}`, `Coat of arms: ${name}`), "xl")}${armsSlot(da[dep], L("Le département, ses communes et ses députés", "The department, its towns and MPs"), "xl", `#/explorer/${dep}`)}</div></div>`;
    box.innerHTML = `<section class="card mine">
      <header class="card-head"><h2>${L("Chez vous", "Where you live")}${colon()}<a href="#/ville/${code}">${esc(name)}</a></h2><a href="#/ville/${code}">${L("Toute la commune", "The whole town")}</a></header>
      ${ident}${compare}${eventsHtml}
      <div class="mine-grid">
        <div class="brief-text">${b.sentences.length ? `<p>${b.sentences.join(" ")}</p>` : `<p class="muted">${L("Pas assez de données publiées pour résumer cette commune.", "Not enough published data to sum up this town.")}</p>`}</div>
        <aside>
          ${b.mps.length ? `<p class="mine-k">${L(b.mps.length > 1 ? "Vos députés" : "Votre député", b.mps.length > 1 ? "Your MPs" : "Your MP")}</p>${b.mps.slice(0, 3).map((x) => mpChip(x.mp)).join("")}` : ""}
          <nav class="jump">${[["securite", "Sécurité", "Safety"], ["chiffres", "Chiffres", "Figures"], ["ecoles", "Écoles", "Schools"], ["town-quartiers", "Quartiers", "Neighbourhoods"]].map(([id, f, e]) => `<a href="#/ville/${code}#${id}">${L(f, e)}</a>`).join("")}${b.vote ? `<a href="#/circo/${b.vote.circo}">${L("Votre circonscription", "Your district")}</a>` : ""}</nav>
        </aside>
      </div>
    </section>`;
    paintArms(box);
  } catch {
    box.innerHTML = "";
  }
}

export const shiftDays = (iso: string, d: number) => new Date(Date.parse(iso) + d * 86400000).toISOString().slice(0, 10);

// ---------------------------------------------------------------- measure (lib/track.ts: counts, never content)
let tapAt = 0, tapped = false;
/** The first tap anywhere in the hero, once per visit of the page: how soon, in buckets. */
function firstTap() {
  if (tapped || !tapAt) return;
  tapped = true;
  const s = (performance.now() - tapAt) / 1000;
  track("hero_first_tap", { after: s < 3 ? "lt3s" : s < 10 ? "3to10s" : s < 30 ? "10to30s" : "gt30s" });
}
/** The page seen (the denominator), the first tap in the hero, and how far down the reader went. */
function measureHome(app: HTMLElement) {
  tapAt = performance.now(); tapped = false;
  track("home_view", { visit: isReturning() ? "return" : "first" });
  // the first screen: the board, the quiz, the map (a click on the map counts too)
  app.querySelector(".hp")?.addEventListener("click", (e) => { if ((e.target as Element).closest("a, button, canvas")) firstTap(); });
  const marks: [string, "hero" | "half" | "end"][] = [[".hp-pair", "hero"], [".ed-wrap", "half"], ["#hw-row", "end"]];
  const seen = new Set<string>();
  const io = new IntersectionObserver((es) => {
    for (const e of es) {
      const d = (e.target as HTMLElement).dataset.depth as "hero" | "half" | "end";
      if (!e.isIntersecting || seen.has(d)) continue;
      seen.add(d); io.unobserve(e.target);
      track("home_scrolled", { depth: d });
    }
  });
  for (const [sel, d] of marks) {
    const el = app.querySelector<HTMLElement>(sel);
    if (el) { el.dataset.depth = d; io.observe(el); }
  }
}
