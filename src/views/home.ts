// Front page, top to bottom: what the site is and where to start beside the map of the day (on the dark hero, the
// words drawn at once, the map once the agenda is in), four doors into the rest of the site, then the day's updates, the
// reader's town drawn under its own sky on a line of its own, the note of the day and the polls carried forward to
// the first round; the reader's own town (when known); two widgets, the readers' live map and the shift map.
// Order of loading: the words and doors first; the agenda and the polls next (the map, the chart, the forecast); the town's
// drawing, the maps and the shift data last, once the first screen is up. The parts are built in views/hero-day.ts.
import { loadMarkets, loadPolls } from "../data";
import { L, fmtDate } from "../i18n";
import { registerParties } from "../lib/candidates";
import { getHome, onHome } from "../lib/cloud";
import { average, latestPollDate, pollsInWindow, WINDOW } from "../lib/polls";
import { colon } from "../lib/format";
import { esc, safeUrl } from "../util";
import { mpChip, townBrief } from "./brief";
import { byTownHall, depOf, eventItem, loadDepartmentTowns, loadTownBundle, townExtra, upcoming } from "./explore";
import { fetchJson } from "../data";
import { armsSlot, loadCommuneArms, loadDepartmentArms, paintArms } from "../lib/arms";
import { mountForecastChart, scenarioForecast, scenarioFromUrl } from "./forecast-chart";
import { forecastLine, heroHead, heroWidgets, paintFreshness, startHead, townLine } from "./hero-day";
import { mountOcean } from "../lib/ocean";
import { mountEdition } from "./edition";
import { mountDayUpdates } from "./day-updates";
import { mountFox } from "../lib/fox-pet";
import { track } from "../lib/track";
import { mountBoard } from "./hero-board";

export async function renderHome(app: HTMLElement) {
  const home = getHome();
  app.innerHTML = `
    <section class="page home">
      <section class="hero-x hday has-ocean" aria-labelledby="hday-title">
        ${heroHead()}
        <div class="hday-chart">
          <h2 class="hday-chapter">${L("Comprendre la course", "Understand the race")}</h2>
          <section class="ed ed-pollbox" aria-labelledby="ed-pollbox-k" aria-busy="true">
            <div class="ed-nav"><span></span><p class="ed-k" id="ed-pollbox-k"><b>${L("Les sondages", "The polls")}</b><span id="pollbox-date"></span></p><span></span></div>
            <div id="trend" class="reveal is-waiting"><p class="hday-small hday-wait">${L("Chargement des sondages…", "Loading the polls…")}</p></div>
            <div id="hq-num"></div>
            <div id="hq-foot" class="hday-small"></div>
          </section>
          <section class="ed ed-teaser" id="quiz-teaser" aria-labelledby="qt-k"><p class="hday-small hday-wait" id="qt-k">${L("Le quiz en une question…", "The quiz in one question…")}</p></section>
          <section id="day-updates" class="ed ed-updates" aria-label="${L("Du nouveau aujourd’hui", "What’s new today")}"></section>
          <div class="ed-wrap"><div class="ed-perch"></div>
          <section id="edition" class="ed" aria-label="${L("L’édition du jour", "The day’s edition")}"></section></div>
          <p class="ed-follow">${L("Une nouvelle note chaque matin vers 7 h", "A new note every morning around 7 a.m.")} · <a href="#/articles">${L("Les articles", "The articles")}</a> · <a href="/articles/feed.xml">${L("Flux RSS", "RSS feed")}</a></p>
          <h2 class="hday-chapter">${L("Vous et vos élus", "You and your representatives")}</h2>
          ${townLine()}
        </div>
        <div class="px-edge" aria-hidden="true"></div>
      </section>

      <div id="mine"></div>

      <h2 class="hday-chapter is-paper">${L("L’histoire et les données", "History and data")}</h2>
      <div class="hw-row" id="hw-row"></div>
      <div id="home-debt"></div>
    </section>`;
  startHead(app);
  measureHome(app);
  mountBoard(app, firstTap);
  const dayMap = app.querySelector<HTMLElement>(".hday-map");
  if (dayMap) void import("../lib/day-map").then((m) => m.mountDayMap(dayMap)).catch(() => dayMap.classList.add("is-empty"));
  // the pixel ocean only on wide screens (on a phone it is masked almost everywhere and its canvas would be the whole
  // band, ~13,000px tall, past what phones allow), and only once the first screen is painted: its shader costs ~0.5s
  const band = app.querySelector<HTMLElement>(".hday")!;
  if (matchMedia("(min-width: 761px)").matches) {
    const idle = (window as Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => void }).requestIdleCallback ?? ((f: () => void) => setTimeout(f, 300));
    idle(() => { if (document.body.contains(band)) mountOcean(band); }, { timeout: 2000 });
  }
  void mountDayUpdates(app.querySelector<HTMLElement>("#day-updates")!);
  void mountEdition(app.querySelector<HTMLElement>("#edition")!);
  // the fox lives on the note of the day's top edge (its own perch, so changing day doesn't redraw it)
  const perch = app.querySelector<HTMLElement>(".ed-perch");
  if (perch) mountFox(perch);
  if (home?.code) void drawMine(app.querySelector<HTMLElement>("#mine")!, home.code, home.commune ?? home.code);
  // the polls next; the town's drawing, the maps and the debt strip only when the reader comes near them (they sit
  // lower down, and the maps' outlines and the shift data are the page's heaviest files)
  void drawPolls(app);
  whenNear(app.querySelector("#quiz-teaser"), () => void drawTeaser(app.querySelector<HTMLElement>("#quiz-teaser")!));
  const alive = () => document.body.contains(app.querySelector(".hday"));
  whenNear(app.querySelector("#town-strip"), () => { if (alive()) void drawTown(app); });
  whenNear(app.querySelector("#hw-row"), () => { if (alive()) void drawWidgets(app); });
  whenNear(app.querySelector("#home-debt"), () => { if (alive()) void import("./economy").then((m) => m.mountDebtStrip(app.querySelector<HTMLElement>("#home-debt")!)).catch(() => {}); });
}

/** The quiz in one question: a real Assembly vote, a different one each day (rotating across subjects, so no camp is
 *  favoured), and the way in. No candidate is named before the reader has answered. */
async function drawTeaser(box: HTMLElement) {
  type Qz = { questions: { id: string; n: number; d: string; theme: string; hook: boolean; fr: { q: string; c: string }; en: { q: string; c: string } }[] };
  const d = await fetchJson<Qz>("/data/an/quiz.json").catch(() => null);
  const pool = d?.questions.filter((q) => q.hook) ?? [];
  if (!pool.length || !document.body.contains(box)) { box.remove(); return; }
  const q = pool[Math.floor(Date.now() / 86400000) % pool.length];
  box.innerHTML = `<div class="ed-nav"><span></span><p class="ed-k" id="qt-k"><b>${L("Le quiz en une question", "The quiz in one question")}</b><span>${L("vote réel de l’Assemblée", "a real Assembly vote")}</span></p><span></span></div>
    <p class="qt-q">${esc(L(q.fr.q, q.en.q))}</p>
    <p class="hday-small">${esc(L(q.fr.c, q.en.c))}</p>
    <p class="qt-go"><a class="qt-cta" href="#/quiz" data-cta="quiz_teaser">${L("Pour ou contre ? Répondre dans le quiz · 3 min", "For or against? Answer in the quiz · 3 min")} <span aria-hidden="true">→</span></a></p>
    <p class="hday-small">${L("Une douzaine de questions tirées de votes réels et des programmes, puis le candidat le plus proche de vos réponses. Sans compte ; vos réponses restent dans ce navigateur.", "A dozen questions from real votes and the programmes, then the candidate closest to your answers. No account; your answers stay in this browser.")}</p>`;
  box.querySelector(".qt-cta")?.addEventListener("click", () => track("primary_cta_click", { action: "quiz_teaser" }));
}

/** Runs `go` once `el` comes within a screen of the viewport (at once without IntersectionObserver). */
function whenNear(el: Element | null, go: () => void) {
  if (!el) return;
  if (!("IntersectionObserver" in window)) { go(); return; }
  const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); go(); } }, { rootMargin: "100% 0px" });
  io.observe(el);
}

/** The poll average carried forward to the first round, the forecast line under it, and the method folded below. */
async function drawPolls(app: HTMLElement) {
  const box = app.querySelector<HTMLElement>(".ed-pollbox");
  const trendBox = app.querySelector<HTMLElement>("#trend");
  if (!box || !trendBox) return;
  let polls, markets;
  try {
    [polls, markets] = await Promise.all([loadPolls("2027"), loadMarkets().catch(() => null)]);
  } catch {
    if (!document.body.contains(box)) return;
    box.removeAttribute("aria-busy");
    trendBox.innerHTML = `<p class="hday-small">${L("Les sondages n’ont pas pu être chargés. Ils restent consultables sur", "The polls could not be loaded. They are still on")} <a href="#/sondages">${L("la page des sondages", "the polls page")}</a>.</p>`;
    return;
  }
  if (!document.body.contains(box)) return; // the reader left the page meanwhile
  registerParties(polls.parties);
  const latest = latestPollDate(polls.firstRound);
  const now = average(polls.firstRound, latest);
  const nPolls = pollsInWindow(polls.firstRound, latest).length;
  app.querySelector("#pollbox-date")!.textContent = `${L("Moyenne au", "Average as of")} ${fmtDate(latest)}`;
  paintFreshness(app, latest);
  const num = app.querySelector<HTMLElement>("#hq-num");
  if (num) num.innerHTML = forecastLine(scenarioForecast(polls, markets, scenarioFromUrl()));
  const sbFc = app.querySelector<HTMLElement>("#sb-fc");
  if (sbFc) sbFc.innerHTML = forecastLine(scenarioForecast(polls, markets, []));
  trendBox.innerHTML = "";
  trendBox.classList.remove("is-waiting");
  box.removeAttribute("aria-busy");

  // five months back on a wide screen, about three on a phone: the projection to the first round gets as much room
  const from = shiftDays(latest, window.innerWidth < 640 ? -100 : -150);
  // every candidate in the model (polled at least FIELD_MIN_POLLS times lately), largest first; the chart leaves out
  // those under 4 %
  const field = scenarioForecast(polls, markets, []).projection.map((p) => p.name);
  const rank = (n: string) => now.find((r) => r.name === n)?.avg ?? 0;
  const shown = [...field].sort((a, b) => rank(b) - rank(a));
  const foot = app.querySelector<HTMLElement>("#hq-foot")!;
  const redraw = mountForecastChart(trendBox, {
    polls, markets, from: () => from, shown: () => shown, height: 340, after: foot, views: true, minShare: 4,
    onChange: (fc) => { if (num) num.innerHTML = forecastLine(fc, fc.scenarios.length ? scenarioForecast(polls, markets, []) : undefined); },
  });
  // the method behind the average, folded with the rest of the method
  foot.querySelector(".scn-more")?.insertAdjacentHTML("beforeend", `<p>${L(`Moyenne des sondages du premier tour sur ${WINDOW} jours, pondérée par la note des instituts et corrigée de leurs penchants (<a href="#/sondages/instituts">le classement</a>), jusqu’au dernier sondage (${fmtDate(latest)}, ${nPolls} sondages dans la fenêtre). Points : sondages individuels.`, `First-round polling average over ${WINDOW} days, weighted by each institute’s grade and corrected for their leans (<a href="#/sondages/instituts">the ranking</a>), up to the latest poll (${fmtDate(latest)}, ${nPolls} polls in the window). Dots: individual polls.`)}</p>`);
  // phones get a narrower canvas: redraw when the window crosses the 640px line
  const narrow = matchMedia("(max-width: 639px)");
  const onNarrow = () => { if (!document.body.contains(trendBox)) return narrow.removeEventListener("change", onNarrow); redraw(); };
  narrow.addEventListener("change", onNarrow);

  // draw-in when scrolled into view
  const io = new IntersectionObserver((entries) => entries.forEach((e) => e.isIntersecting && (e.target.classList.add("in"), io.unobserve(e.target))), { threshold: 0.25 });
  app.querySelectorAll(".reveal").forEach((el) => io.observe(el));
}

/** The reader's town at night at the top of the town card (a village of France until they claim one); drawn again
 *  when they claim, change or forget their town. The renderer and its art load only now, after the page is up. */
async function drawTown(app: HTMLElement) {
  const host = app.querySelector<HTMLElement>("#town-strip");
  if (!host) return;
  let current: { stop: () => void; notes: HTMLElement } | null = null;
  const paint = async () => {
    const home = getHome();
    let town = {};
    let extra: { photo?: { thumb: string; file: string; author?: string; licence?: string; page?: string } | null; arms?: string | null } = {};
    if (home?.code) {
      const dep = depOf(home.code);
      const [bundle, arms] = await Promise.all([loadTownBundle(dep).catch(() => ({})), loadCommuneArms(dep)]);
      const c = (bundle as Record<string, any>)[home.code]; // eslint-disable-line @typescript-eslint/no-explicit-any
      town = { code: home.code, dep, pop: c?.population?.value, centroid: c?.centroid };
      // its photo (the one its card shows) may become its landmark; its coat of arms flies as its flag
      const img = c?.media?.image;
      extra = { photo: img?.status === "ok" && img.thumb ? { thumb: img.thumb, file: img.file ?? "", author: img.author, licence: img.licence, page: img.page } : null, arms: arms[home.code] ?? null };
    }
    try {
      const m = await import("../lib/town-strip");
      if (!document.body.contains(host)) return;
      current?.stop(); host.replaceChildren(); delete host.dataset.sky;
      current = await m.mountTownStrip(host, town, extra);
    } catch { host.remove(); return; } // no art, no drawing: the card keeps its words
    // the sky: the department's weather this hour (public/data/weather.json, read from GitHub like the polls, so no
    // weather service learns the reader's town). No town, no weather: the village of the day keeps a clear sky.
    if (!home?.code) {
      current.notes.insertAdjacentHTML("afterbegin", `<p class="town-sky-line">${L("Un village de France, en attendant le vôtre", "A village of France, until yours")}</p>`);
      return;
    }
    const w = await fetchJson<{ departments: Record<string, { town: string; code: string; sky: string; temp: number; time: string }> }>("/data/weather.json").catch(() => null);
    const d = w?.departments?.[depOf(home.code)];
    if (!d || !document.body.contains(host)) return;
    host.dataset.sky = d.sky;
    const hour = d.time?.slice(11, 16).replace(":", " h ") ?? "";
    (host.querySelector(".town-notes") ?? host).insertAdjacentHTML("afterbegin", `<p class="town-sky-line"><span>${L("Le ciel", "The sky")} ${esc(L(`à ${d.town}`, `in ${d.town}`))}${d.code === home.code ? "" : L(", près de chez vous", ", near you")}${colon()}${esc(L(SKY[d.sky]?.[0] ?? d.sky, SKY[d.sky]?.[1] ?? d.sky))}, ${d.temp} °C</span><span class="sky-sep"> · </span><span class="sky-when">${esc(hour)} · <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a></span></p>`);
  };
  await paint();
  const off = onHome(() => { if (!document.body.contains(host)) { current?.stop(); return off(); } void paint(); });
}

const SKY: Record<string, [string, string]> = {
  clair: ["dégagé", "clear"], nuages: ["nuageux", "cloudy"], pluie: ["pluie", "rain"], neige: ["neige", "snow"], brouillard: ["brouillard", "fog"], orage: ["orage", "thunderstorm"],
};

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
  track("home_view");
  const top = app.querySelector<HTMLElement>(".hday-top");
  top?.addEventListener("click", (e) => { if ((e.target as Element).closest("a, button")) firstTap(); });
  const marks: [string, "hero" | "half" | "end"][] = [[".hday-next", "hero"], [".ed-wrap", "half"], ["#hw-row", "end"]];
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
