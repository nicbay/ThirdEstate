// Front page, top to bottom, on the dark band: the reader's town drawn full width under its own sky with the
// countdown and the headline in it (a village of France until they claim one), the scoreboard beside the note of the
// day's headline, three doors; then the quiz in one question, the day's updates, the whole note of the day, the
// week's articles. Under the band: the reader's own town (when known), then two widgets, the readers' live map and
// the shift map. Order of loading: the words and doors first; the markets, the note and the town's drawing next;
// the polls (forecast line), the maps and the shift data last. The parts are built in views/hero-day.ts.
import { loadMarkets, loadPolls } from "../data";
import { L, fmtNum } from "../i18n";
import { registerParties } from "../lib/candidates";
import { getHome, onHome, setHome } from "../lib/cloud";
import { latestPollDate } from "../lib/polls";
import { colon } from "../lib/format";
import { esc, safeUrl } from "../util";
import { mpChip, townBrief } from "./brief";
import { byTownHall, depOf, eventItem, loadDepartmentTowns, loadTownBundle, townExtra, upcoming } from "./explore";
import { fetchJson } from "../data";
import { armsSlot, loadCommuneArms, loadDepartmentArms, paintArms } from "../lib/arms";
import { scenarioForecast } from "./forecast-chart";
import { forecastLine, heroHead, heroWidgets, paintFreshness, startHead } from "./hero-day";
import { mountEdition, mountEditionTeaser } from "./edition";
import { pixelArtSvg } from "../lib/pixel-art";
import type { ArticleSummary } from "./articles";
import { isReturning, mountDayUpdates } from "./day-updates";
import { mountFox } from "../lib/fox-pet";
import { track } from "../lib/track";
import { mountBoard } from "./hero-board";

export async function renderHome(app: HTMLElement) {
  const home = getHome();
  app.innerHTML = `
    <section class="page home">
      <section class="hero-x hday is-plain" aria-labelledby="hday-title">
        ${heroHead()}
        <div class="hday-chart">
          <h2 class="hday-chapter">${L("Comprendre la course", "Understand the race")}</h2>
          <section class="ed ed-teaser" id="quiz-teaser" aria-labelledby="qt-k"><p class="hday-small hday-wait" id="qt-k">${L("Le quiz en une question…", "The quiz in one question…")}</p></section>
          <section id="day-updates" class="ed ed-updates" aria-label="${L("Du nouveau aujourd’hui", "What’s new today")}"></section>
          <div class="ed-wrap"><div class="ed-perch"></div>
          <section id="edition" class="ed" aria-label="${L("L’édition du jour", "The day’s edition")}"></section></div>
          <p class="ed-follow">${L("Une nouvelle note chaque matin vers 7 h", "A new note every morning around 7 a.m.")} · <a href="#/articles">${L("Les articles", "The articles")}</a> · <a href="/articles/feed.xml">${L("Flux RSS", "RSS feed")}</a></p>
          <section class="hday-week" id="hday-week" aria-labelledby="hday-week-k" hidden>
            <div class="hday-week-head"><h2 class="hday-chapter" id="hday-week-k">${L("Cette semaine", "This week")}</h2><a href="#/articles">${L("Tous les articles", "All the articles")} →</a></div>
            <div class="hday-arts"></div>
          </section>
        </div>
        <div class="px-edge" aria-hidden="true"></div>
      </section>

      <div id="mine"></div>

      <h2 class="hday-chapter is-paper">${L("L’histoire et les données", "History and data")}</h2>
      <div class="hw-row" id="hw-row"></div>
      <div id="home-debt"></div>
    </section>`;
  // a reader who comes back sees first what changed since; for a first visit the quiz opens the page
  if (isReturning()) app.querySelector("#quiz-teaser")!.before(app.querySelector("#day-updates")!);
  startHead(app);
  measureHome(app);
  mountBoard(app, firstTap);
  void mountEditionTeaser(app.querySelector<HTMLElement>("#hday-teaser")!);
  void mountDayUpdates(app.querySelector<HTMLElement>("#day-updates")!);
  void mountEdition(app.querySelector<HTMLElement>("#edition")!);
  // the fox lives on the note of the day's top edge (its own perch, so changing day doesn't redraw it)
  const perch = app.querySelector<HTMLElement>(".ed-perch");
  if (perch) mountFox(perch);
  if (home?.code) void drawMine(app.querySelector<HTMLElement>("#mine")!, home.code, home.commune ?? home.code);
  // the town's drawing at once (it is the top of the page), the polls next; the articles, the maps and the debt strip
  // only when the reader comes near them (the maps' outlines and the shift data are the page's heaviest files)
  const alive = () => document.body.contains(app.querySelector(".hday"));
  void drawMap(app); // first: on wide screens it takes the drawing's place, and drawTown then stays out
  void drawTown(app);
  void drawPolls(app);
  whenNear(app.querySelector("#quiz-teaser"), () => void drawTeaser(app.querySelector<HTMLElement>("#quiz-teaser")!));
  // the week's articles: watched from the line above them, as the row stays hidden (never seen) until it is filled
  whenNear(app.querySelector(".ed-follow"), () => { if (alive()) void drawWeek(app.querySelector<HTMLElement>("#hday-week")!); });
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

/** The polls, for two lines only (the chart is on the board's polls tab and on #/sondages): our forecast under the
 *  board, and how fresh the latest poll is on the trust line. */
async function drawPolls(app: HTMLElement) {
  const [polls, markets] = await Promise.all([loadPolls("2027"), loadMarkets().catch(() => null)]).catch(() => [null, null] as const);
  if (!polls || !document.body.contains(app.querySelector(".hday"))) return;
  registerParties(polls.parties);
  paintFreshness(app, latestPollDate(polls.firstRound));
  const sbFc = app.querySelector<HTMLElement>("#sb-fc");
  if (sbFc) sbFc.innerHTML = forecastLine(scenarioForecast(polls, markets, []));
}

/** The week's articles, the three latest with their pixel pictures (public/data/articles/index.json, read live). */
async function drawWeek(box: HTMLElement) {
  const d = await fetchJson<{ articles: ArticleSummary[] }>("/data/articles/index.json").catch(() => null);
  const list = [...(d?.articles ?? [])].sort((x, y) => y.date.localeCompare(x.date)).slice(0, 3);
  if (!list.length || !document.body.contains(box)) return;
  const day = (iso: string) => new Date(iso).toLocaleDateString(L("fr-FR", "en-GB"), { day: "numeric", month: "short", timeZone: "Europe/Paris" });
  box.querySelector(".hday-arts")!.innerHTML = list.map((a) => `<a class="box hday-art" href="#/articles/${esc(a.slug)}" data-cta="week_article">
    ${a.image ? `<span class="hday-art-pic">${pixelArtSvg(a.image)}</span>` : ""}
    <span class="hday-art-text"><span class="hday-art-day">${esc(day(a.date))}</span><b>${esc(L(a.title.fr, a.title.en))}</b></span>
  </a>`).join("");
  box.hidden = false;
  box.addEventListener("click", (e) => { if ((e.target as Element).closest(".hday-art")) track("primary_cta_click", { action: "week_article" }); });
}

/** The reader's town at night at the top of the town card (a village of France until they claim one); drawn again
 *  when they claim, change or forget their town. The renderer and its art load only now, after the page is up. */
async function drawTown(app: HTMLElement) {
  const host = app.querySelector<HTMLElement>("#town-strip");
  if (!host || app.querySelector(".hday-band.has-map")) return; // the map is up: no drawing, and no heavy town file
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

/** Wide screens: France in dots in the band (lib/dot-map.ts). A click claims the commune under the pointer; once a town
 *  is claimed the map flies to it and its figures show under the town card, with its coat of arms in pixels. Phones
 *  keep the town drawing (no wheel to zoom, and the page must scroll). */
async function drawMap(app: HTMLElement) {
  const box = app.querySelector<HTMLElement>("#hday-map"), host = app.querySelector<HTMLElement>("#dmap"), facts = app.querySelector<HTMLElement>("#hday-facts");
  if (!box || !host || !facts || !matchMedia("(min-width: 761px) and (pointer: fine)").matches) return;
  box.hidden = false;
  app.querySelector(".hday-band")?.classList.add("has-map");
  let map: import("../lib/dot-map").DotMap;
  try {
    const m = await import("../lib/dot-map");
    map = await m.mountDotMap(host, {
      label: L("Carte de France, une commune par point, colorée selon le premier tour des législatives 2024", "Map of France, one dot per town, coloured by the 2024 legislative first round"),
      onPick: async (code) => {
        const c = await fetchJson<CommuneFile>(`/data/communes/${code}.json`).catch(() => null);
        if (!c) return;
        setHome({ dep: depOf(code), depName: c.department?.name ?? depOf(code), commune: c.name, code });
        track("primary_cta_click", { action: "map_claim" });
      },
    });
  } catch { box.hidden = true; app.querySelector(".hday-band")?.classList.remove("has-map"); void drawTown(app); return; }
  const paint = (animate: boolean) => {
    const home = getHome();
    map.select(home?.code ?? null, animate);
    if (home?.code) void drawFacts(facts, home.code); else facts.innerHTML = "";
  };
  paint(false);
  const off = onHome(() => { if (!document.body.contains(host)) { map.stop(); return off(); } paint(true); });
}

type CommuneFile = {
  name: string; department?: { name: string }; population?: { value: number; year: number };
  elected?: { mayor?: { status: string; name?: string } };
  property?: { status: string; house?: { medianPerM2?: number }; apartment?: { medianPerM2?: number } };
  broadband?: { ftth?: { status: string; share?: number } };
  health?: { gpAccess?: { status: string; value?: number; national?: number } };
  assets?: { monuments?: { status: string; count?: number } };
};

/** The claimed town's figures under its card: its arms flying in pixels, then a few numbers, each a door into its page. */
async function drawFacts(box: HTMLElement, code: string) {
  box.dataset.code = code;
  const dep = depOf(code);
  const [c, arms] = await Promise.all([fetchJson<CommuneFile>(`/data/communes/${code}.json`).catch(() => null), loadCommuneArms(dep)]);
  if (!c || box.dataset.code !== code) return;
  const price = c.property?.status === "ok" ? c.property.house?.medianPerM2 ?? c.property.apartment?.medianPerM2 : undefined;
  const gp = c.health?.gpAccess?.status === "ok" ? c.health.gpAccess : undefined;
  const rows: [string, string, string][] = [
    [L("Habitants", "Residents"), c.population ? fmtNum(c.population.value) : "—", "chiffres"],
    [L("Maire", "Mayor"), c.elected?.mayor?.status === "ok" ? esc(c.elected.mayor.name ?? "—") : "—", "elus"],
    [L("Maison, prix au m²", "House, price per m²"), price ? `${fmtNum(price)} €` : "—", "chiffres"],
    [L("Fibre", "Fibre"), c.broadband?.ftth?.status === "ok" && c.broadband.ftth.share != null ? `${fmtNum(Math.round(c.broadband.ftth.share))} %` : "—", "chiffres"],
    [L("Accès aux généralistes", "Access to GPs"), gp?.value != null ? `${fmtNum(gp.value)}${gp.national != null ? ` <small>(${L("France", "France")} ${fmtNum(gp.national)})</small>` : ""}` : "—", "chiffres"],
    [L("Monuments historiques", "Listed monuments"), c.assets?.monuments?.status === "ok" ? fmtNum(c.assets.monuments.count ?? 0) : "—", "chiffres"],
  ];
  box.innerHTML = `<div class="hday-facts-id">${armsSlot(arms[code], L(`Armoiries : ${c.name}`, `Coat of arms: ${c.name}`), "l", `#/ville/${code}`)}<p>${esc(c.department?.name ?? dep)}</p></div>
    <dl class="hday-facts-list">${rows.map(([k, v, a]) => `<a href="#/ville/${code}#${a}"><dt>${k}</dt><dd>${v}</dd></a>`).join("")}</dl>`;
  paintArms(box);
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
  track("home_view", { visit: isReturning() ? "return" : "first" });
  // the first screen: the town band and the board beside the note's headline
  for (const el of app.querySelectorAll<HTMLElement>(".hday-band, .hday-top")) el.addEventListener("click", (e) => { if ((e.target as Element).closest("a, button")) firstTap(); });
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
