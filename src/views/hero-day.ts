// Homepage parts. heroHead(): what the site is and where to start, drawn at once with no data to wait for (the
// headline, two doors, and beside them the reader's town: its pixel town under its own sky, its MP, or the call to
// claim it), then four doors into the rest of the site. heroWidgets(): the parts that need maps and lists, loaded
// after the first screen is up: the readers' live map and a small shift map (how each district moved between the
// last two legislative elections, with the national change at every election since 1848).
import "../styles/hero-day.css";
import { geoConicConformal, geoPath } from "d3-geo";
import { getHome, onHome, onPresence, setHome, weeklyReaders, type Home } from "../lib/cloud";
import { loadDepartements, loadShifts, loadShiftsLatest, type ShiftPair } from "../data";
import { L, fmtDate, getLang } from "../i18n";
import { ELECTION_DAY } from "../lib/forecast";
import { colon, pct, signed } from "../lib/format";
import { rewind } from "../lib/map";
import { esc } from "../util";
import { bindSearch, searchBox } from "./explore";
import boothUrl from "../art/doors/booth.png?url";
import envelopeUrl from "../art/doors/icon-envelope.png?url";
import urneUrl from "../art/doors/icon-urne.png?url";
import { arrowPaths, legend, preselectShift, unitsPerPx } from "./shifts";
import { scenarioLabel } from "./forecast-chart";
import { myMp, resolveMyMp, type MyMp } from "../lib/my-mp";
import { track } from "../lib/track";
import type { Forecast } from "../lib/forecast";

/** Our forecast in one line; under a scenario (picked in the chart below), its figure and the like-for-like one. */
export function forecastLine(fc: Forecast, base?: Forecast) {
  const fav = fc.rows[0];
  if (!fav) return "";
  if (!fc.scenarios.length) return `<p class="hday-fc">${L("Notre prévision", "Our forecast")}${colon()}<b>${esc(fav.name)}</b> ${pct(fav.win, 0)} ${L("de chances", "chance")} · <a href="#/2027">${L("comment", "how")}</a></p>`;
  const ref = base?.rows.find((r) => r.name === fav.name)?.polls?.win;
  return `<p class="hday-fc is-scenario">${L("Scénario", "Scenario")} « ${esc(scenarioLabel(fc.scenarios))} »${colon()}<b>${esc(fav.name)}</b> ${pct(fav.win, 0)} ${L("de chances", "chance")}${ref == null ? "" : ` (${L("sans", "without")} : ${pct(ref, 0)})`}, ${L("modèle des sondages seul", "polls model alone")} · <a href="#/">${L("revenir aux sondages du jour", "back to today’s polls")}</a></p>`;
}

const DAY = 86400000;
/** The readers' map shows from this many readers (this week, or online now without the weekly figure). */
const READERS_MIN = 5;
const today = () => new Date().toISOString().slice(0, 10);

/** The reader's town in the town card, under its drawing: its name and MP, or the call to claim one. */
function mineHtml(home: Home | null, mp: MyMp | null) {
  if (!home?.code) return `<h2 id="hday-town-title">${L("Qui vous représente, et comment il vote ?", "Who represents you, and how do they vote?")}</h2>
    <button type="button" class="hday-claim" data-me="claim" data-cta="town">${L("Revendiquer ma commune", "Claim my town")}<span aria-hidden="true">→</span></button>
    <p class="hday-town-why">${L("Votre député et ses votes, vos élus locaux, et votre commune dessinée sous son ciel, heure par heure. Votre choix reste dans ce navigateur.", "Your MP and how they vote, your local officials, and your town drawn under its own sky, hour by hour. Your choice stays in this browser.")}</p>`;
  const who = mp?.id
    ? `${L("Votre député", "Your MP")}${colon()}<a href="#/depute/${mp.id}" data-cta="my_mp">${esc(mp.name ?? "")} →</a>`
    : mp && (mp.n ?? 0) > 1
      ? `${L(`Commune partagée entre ${mp.n} circonscriptions`, `Town split between ${mp.n} districts`)}${colon()}<a href="#/ville/${home.code}" data-cta="my_mp">${L("vos députés", "your MPs")} →</a>`
      : `<a href="#/ville/${home.code}" data-cta="my_mp">${L("Vos députés", "Your MPs")} →</a>`;
  return `<h2 id="hday-town-title"><a href="#/ville/${home.code}">${esc(home.commune ?? home.code)}</a></h2>
    <p class="hday-town-mp">${who}</p>
    <p class="hday-me-tools"><a href="#/ville/${home.code}">${L("Toute la commune", "The whole town")} →</a> · <button type="button" class="linkish" data-me="change">${L("Changer de commune", "Change town")}</button> · <button type="button" class="linkish" data-me="forget">${L("Oublier ma commune", "Forget my town")}</button></p>`;
}

/** Four doors into the rest of the site, under the headline and the town (the homepage mockup's four boxes). */
const NEXT: { href: string; cta: string; art: string; w: number; h: number; fr: [string, string]; en: [string, string] }[] = [
  { href: "#/2027/voter", cta: "how_to_vote", art: boothUrl, w: 79, h: 66, fr: ["Comment voter en 2027", "S’inscrire, la procuration, son bureau"], en: ["How to vote in 2027", "Registering, proxies, your polling station"] },
  { href: "#/resultats/bascules", cta: "history", art: envelopeUrl, w: 65, h: 50, fr: ["Chaque élection depuis 1848", "Résultats, cartes, où la France a basculé"], en: ["Every election since 1848", "Results, maps, where France swung"] },
  { href: "#/simulateur", cta: "second_round", art: urneUrl, w: 60, h: 64, fr: ["Votre second tour", "Le simulateur des reports de voix"], en: ["Your second round", "The vote transfer simulator"] },
];

/** What the site is and where to start: no data needed, so it is on screen at once. The
 *  right half is the map of the day (lib/day-map.ts): where the candidates are travelling today and the day's known
 *  events, drawn once the agenda is in; the reader's town has its own line lower down (townLine). */
export function heroHead() {
  const daysToGo = Math.max(0, Math.round((Date.parse(ELECTION_DAY) - Date.parse(today())) / DAY));
  return `<div class="hday-top">
    <div class="hday-intro">
      <div class="hday-titlerow">
        <h1 id="hday-title">${L("Avant de voter en 2027, vérifiez par vous-même.", "Before you vote in 2027, check for yourself.")}</h1>
        <p class="hday-count"><b>${daysToGo}</b><span>${L(daysToGo > 1 ? "jours avant le premier tour" : "jour avant le premier tour", daysToGo === 1 ? "day to the first round" : "days to the first round")}</span><time datetime="${ELECTION_DAY}">${fmtDate(ELECTION_DAY)}</time></p>
      </div>
      <p class="hday-dek">${L("Qui est en tête, ce que proposent les candidats et ce que ça coûte, comment votre député a voté. Sources publiques, méthode publiée.", "Who leads, what the candidates propose and what it costs, how your MP voted. Public sources, published method.")}</p>
      <nav class="hday-doors" aria-label="${L("Par où commencer", "Where to start")}">
        <a class="hday-quiz" href="#/quiz" data-cta="quiz">${L("Faire le quiz · 3 min", "Take the quiz · 3 min")}</a><a class="hday-race" href="#/2027" data-cta="race">${L("Voir la course 2027", "See the 2027 race")} <span aria-hidden="true">→</span></a>
      </nav>
      <p class="hday-quiz-why">${L("De quel candidat êtes-vous le plus proche ? 3 min · sans compte · vos réponses restent dans ce navigateur", "Which candidate are you closest to? 3 min · no account · your answers stay in this browser")}</p>
      <p class="hday-trust"><a href="#/sources">${L("Sources publiques et méthode", "Public sources and method")}</a><span id="hday-fresh"></span></p>
      <p class="hday-daily"><button type="button" class="linkish" data-go="edition" data-cta="daily_note">${L("Chaque matin vers 7 h : la note du jour et l’agenda des candidats", "Every morning around 7 a.m.: the note of the day and the candidates’ agenda")} <span aria-hidden="true">↓</span></button></p>
    </div>
    <figure class="hday-map" aria-labelledby="hday-map-k">
      <figcaption class="hday-map-head"><span id="hday-map-k">${L("Où sont les candidats", "Where the candidates are")}</span><span class="hday-map-views" role="group" aria-label="${L("Période", "Period")}"><button type="button" data-view="today" aria-pressed="true">${L("Aujourd’hui", "Today")} <time datetime="${today()}">${new Date().toLocaleDateString(L("fr-FR", "en-GB"), { day: "numeric", month: "short", timeZone: "Europe/Paris" })}</time></button><button type="button" data-view="next" aria-pressed="false">${L("Prochains jours", "Next days")}</button></span></figcaption>
      <div class="hday-map-stage"><canvas aria-hidden="true"></canvas></div>
      <ol class="hday-map-list" aria-label="${L("Déplacements et rendez-vous du jour", "Today’s trips and events")}"><li class="hday-map-none">${L("Chargement de l’agenda…", "Loading the agenda…")}</li></ol>
      <p class="hday-map-key"><span><i class="is-trip" aria-hidden="true"></i>${L("point : en déplacement", "dot: on a trip")}</span><span><i class="is-event" aria-hidden="true"></i>${L("carré jaune : rendez-vous connu", "yellow square: known event")}</span></p>
    </figure>
  </div>
  <nav class="hday-next" aria-label="${L("Ailleurs sur Third Estate", "Elsewhere on Third Estate")}">${NEXT.map((d) => `<a href="${d.href}" data-cta="${d.cta}"><span class="hday-next-art"><img src="${d.art}" alt="" width="${d.w}" height="${d.h}" decoding="async"/></span><span class="hday-next-text"><b>${L(d.fr[0], d.en[0])}</b><span>${L(d.fr[1], d.en[1])}</span></span></a>`).join("")}</nav>`;
}

/** The reader's town on its own line, full width above the note of the day: its pixel street under its own sky (a
 *  village of France until they claim one), and under it their town and MP, or the button that opens the search. */
export function townLine() {
  const home = getHome();
  return `<section class="box hday-town" aria-labelledby="hday-town-title">
    <div class="town-strip" id="town-strip"></div>
    <div class="hday-town-body">
      <p class="hday-town-k">${L("Votre commune, votre député", "Your town, your MP")}</p>
      <div class="hday-town-me" id="hday-me" aria-live="polite">${mineHtml(home, home?.code ? myMp(home.code) : null)}</div>
      <div class="hday-find" hidden>${searchBox(L("Votre commune ou votre code postal", "Your town or postcode"))}</div>
    </div>
  </section>`;
}

/** Wires the head: the claim button and the town search, the reader's MP (worked out once, then remembered),
 *  change / forget, and the count of clicks on the doors. */
export function startHead(root: HTMLElement) {
  const townBox = root.querySelector<HTMLElement>(".hday-town");
  const me = root.querySelector<HTMLElement>("#hday-me");
  const find = root.querySelector<HTMLElement>(".hday-find");
  if (!townBox || !me || !find) return;
  bindSearch(townBox, undefined, "home");
  const open = () => { find.hidden = false; me.querySelector<HTMLElement>(".hday-claim")?.setAttribute("hidden", ""); find.querySelector<HTMLInputElement>("input")?.focus(); };
  const paint = () => {
    const home = getHome();
    find.hidden = true;
    me.innerHTML = mineHtml(home, home?.code ? myMp(home.code) : null);
    if (home?.code && !myMp(home.code)) void resolveMyMp(home.code).then((mp) => { if (mp && document.body.contains(me) && getHome()?.code === home.code) me.innerHTML = mineHtml(home, mp); });
  };
  paint();
  const off = onHome(() => { if (!document.body.contains(me)) return off(); paint(); });
  me.addEventListener("click", (e) => {
    const act = (e.target as Element).closest<HTMLElement>("[data-me]")?.dataset.me;
    if (act === "claim" || act === "change") open();
    if (act === "forget") { setHome(null); open(); }
  });
  root.querySelector(".hday")?.addEventListener("click", (e) => {
    if ((e.target as Element).closest("[data-go='edition']")) root.querySelector<HTMLElement>(".ed-wrap")?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    const cta = (e.target as Element).closest<HTMLElement>("[data-cta]")?.dataset.cta;
    if (cta) track("primary_cta_click", { action: cta });
  });
}

/** The first-round poll date, once the polls are in: the trust line says how fresh the numbers are. */
export function paintFreshness(root: HTMLElement, latestPoll: string) {
  const el = root.querySelector<HTMLElement>("#hday-fresh");
  if (el) el.innerHTML = ` · ${L("Dernier sondage", "Latest poll")}${colon()}<time datetime="${esc(latestPoll)}">${fmtDate(latestPoll)}</time>`;
}

/** The parts that need maps and lists (department outlines, the MPs, the shift data), loaded after the first screen. */
export async function heroWidgets() {
  const [geo, shifts] = await Promise.all([loadDepartements(), loadShiftsLatest().catch(() => null)]);
  const fr = getLang() === "fr";

  const pair = shifts?.pairs.filter((p) => p.level === "district").at(-1);
  // widget 1: who is reading right now, department by department, and the towns readers marked as theirs
  // shown once there are enough readers to say something (five): "1 reader" and an empty map read as an empty room
  const parliamentHtml = `<section class="hw hw-live" aria-labelledby="hw-live" hidden>
    <div class="hw-head"><span class="hero-kicker">${L("Cette semaine", "This week")}</span><b id="hw-live"><span class="hw-count" id="wk-n">…</span> <span id="wk-what">${L("lecteurs de Third Estate", "Third Estate readers")}</span></b><span id="live-sum"><i class="live-dot" aria-hidden="true"></i>${L("Connexion…", "Connecting…")}</span></div>
    <figure class="hw-fig"><svg id="live-map" viewBox="0 0 600 580" role="img" aria-label="${L("Lecteurs par département", "Readers by department")}"></svg>
      <figcaption><p class="live-k">${L("Communes revendiquées par les lecteurs en ligne", "Towns claimed by readers online")}</p><ul class="live-towns" id="live-towns"></ul>
      <p class="small">${getHome()?.code ? L(`Vous : <a href="#/ville/${getHome()!.code}">${esc(getHome()!.commune ?? "")}</a>`, `You: <a href="#/ville/${getHome()!.code}">${esc(getHome()!.commune ?? "")}</a>`) : `<a href="#/explorer">${L("Revendiquez votre commune", "Claim your town")} →</a>`}</p>
      <p class="tiny muted">${L("Anonyme : seuls le département et, si vous l’avez choisie, la commune sont partagés, le temps de la visite.", "Anonymous: only the department and, if you chose it, the town are shared, for the length of the visit.")}</p></figcaption>
    </figure>
  </section>`;

  // ---- widget 2: the shift map, small: the latest district arrows and the national change since 1848
  // every pair of elections since 1848 (department level; the latest also district by district): the bars under the
  // map pick one, and the map, the headline and the link follow, in place
  const series = (shifts?.pairs ?? []).filter((p) => p.level === "department" && p.national.lr).sort((x, y) => x.from - y.from);
  const pairId = (p: ShiftPair) => `${p.fromId}>${p.toId}`;
  const nat = pair?.national.lr;
  const maxV = Math.max(1, ...series.map((p) => Math.abs(p.national.lr![2])));
  const found = pair ? series.findIndex((p) => pairId(p) === pairId(pair)) : -1;
  const onI = found >= 0 ? found : series.length - 1;
  const strip = series.map((p, n) => {
    const v = p.national.lr![2];
    return `<button type="button" role="option" class="${v > 0 ? "is-pos" : "is-neg"}" data-i="${n}" aria-selected="${n === onI}" tabindex="${n === onI ? 0 : -1}" aria-label="${p.from} → ${p.to}${colon()}${signed(v)} ${L("pts", "pts")}" data-tip="${p.from} → ${p.to}\n${v > 0 ? L("Vers la droite", "Moved right") : L("Vers la gauche", "Moved left")} ${signed(v)} ${L("pts", "pts")}" style="--h:${((48 * Math.abs(v)) / maxV).toFixed(1)}%"><i></i></button>`;
  }).join("");
  const shiftHead = (p: ShiftPair) => {
    const n = p.national.lr!, district = p.level === "district";
    return `<span class="hero-kicker">${L("Cartes des bascules", "Shift maps")} · ${p.from} → ${p.to}</span><b id="hw-shift">${n[2] > 0 ? L("La France a glissé à droite", "France moved right") : L("La France a glissé à gauche", "France moved left")} <span class="hw-big ${n[2] > 0 ? "is-pos" : "is-neg"}">${signed(n[2])} ${L("pts", "pts")}</span></b><span>${L(`Une flèche par ${district ? "circonscription" : "département"} : écart droite − gauche au premier tour des législatives, de ${fmt1(n[0])} à ${fmt1(n[1])} points au niveau national.`, `One arrow per ${district ? "district" : "department"}: right − left margin in the legislative first round, ${fmt1(n[0])} to ${fmt1(n[1])} points nationally.`)}</span>`;
  };
  const shiftsHtml = pair && nat ? `<section class="hw hw-shift" aria-labelledby="hw-shift">
    <a class="hw-head" id="hw-shift-head" href="#/resultats/bascules" data-pair="${esc(pairId(pair))}">${shiftHead(pair)}</a>
    <figure class="hw-fig">
      <svg id="hday-arrows" viewBox="0 0 800 780" class="home-arrows" role="img" aria-label="${L(`Bascules ${pair.from}–${pair.to}`, `Shifts ${pair.from}–${pair.to}`)}"></svg>
      <figcaption><div class="shift-legend" id="hday-legend"></div>
        ${series.length > 3 ? `<div class="hw-time">
          <button type="button" class="hw-step" data-step="-1" aria-label="${L("Élections précédentes", "Previous elections")}"><span aria-hidden="true">←</span></button>
          <select class="hw-pick" id="hw-pick" aria-label="${L("Choisir deux élections", "Pick two elections")}">${series.map((p, n) => `<option value="${n}"${n === onI ? " selected" : ""}>${p.from} → ${p.to} (${signed(p.national.lr![2])})</option>`).join("")}</select>
          <div class="hw-strip" role="listbox" aria-orientation="horizontal" aria-label="${L("Choisir deux élections : variation nationale à chaque élection, de 1848 à aujourd’hui", "Pick two elections: national change at each election, 1848 to today")}">${strip}</div>
          <button type="button" class="hw-step" data-step="1" aria-label="${L("Élections suivantes", "Next elections")}"><span aria-hidden="true">→</span></button>
        </div>
        <p class="hw-years"><span>${series[0].from}</span><span>${L("variation nationale · choisissez une barre", "national change · pick a bar")}</span><span>${series.at(-1)!.to}</span></p>` : ""}
        <a class="hw-more" id="hw-shift-more" href="#/resultats/bascules" data-pair="${esc(pairId(pair))}">${L("Ouvrir la carte des bascules, de 1848 à aujourd’hui", "Open the shift maps, 1848 to today")} →</a></figcaption>
    </figure>
  </section>` : "";

  const start = (root: HTMLElement) => {
    // the live map: departments shaded by readers online, refreshed on every presence change
    const liveSvg = root.querySelector<SVGSVGElement>("#live-map");
    if (liveSvg) {
      const deps = geo.features.map(rewind).filter((f) => f.properties!.code.length === 2);
      const lproj = geoConicConformal().parallels([44, 49]).rotate([-3, 0]).fitExtent([[8, 8], [592, 572]], { type: "FeatureCollection", features: deps } as GeoJSON.FeatureCollection);
      const lpath = geoPath(lproj);
      const centre = new Map(deps.map((f) => [f.properties!.code as string, lpath.centroid(f)]));
      liveSvg.innerHTML = deps.map((f) => `<path d="${lpath(f)}" data-dep="${f.properties!.code}" class="live-dep"/>`).join("") + `<g id="live-pings"></g>`;
      // departments shaded by readers this week; until that answers (or without the backend), by readers online now
      let week: Awaited<ReturnType<typeof weeklyReaders>> = null;
      let live = new Map<string, number>();
      let liveTotal = 0;
      // the live count sits under the weekly headline; without the weekly figure the headline already says it
      const paintNow = () => { root.querySelector("#live-sum")!.innerHTML = week && liveTotal ? `<i class="live-dot" aria-hidden="true"></i>${L(`${liveTotal} en ce moment`, `${liveTotal} reading right now`)}` : ""; };
      const shade = () => {
        const counts = week?.deps ?? live, max = Math.max(1, ...counts.values());
        liveSvg.querySelectorAll<SVGPathElement>(".live-dep").forEach((p) => {
          const n = counts.get(p.dataset.dep!) ?? 0;
          p.style.setProperty("--k", n ? (0.25 + 0.75 * (n / max)).toFixed(2) : "0");
          p.classList.toggle("is-on", n > 0);
          p.dataset.tip = `${geo.features.find((f) => f.properties!.code === p.dataset.dep)?.properties?.nom ?? p.dataset.dep}\n${n} ${week ? L(n > 1 ? "lecteurs cette semaine" : "lecteur cette semaine", n > 1 ? "readers this week" : "reader this week") : L(n > 1 ? "lecteurs en ligne" : "lecteur en ligne", n > 1 ? "readers online" : "reader online")}`;
        });
      };
      const nEl = root.querySelector<HTMLElement>("#wk-n")!, whatEl = root.querySelector<HTMLElement>("#wk-what")!;
      void weeklyReaders().catch(() => null).then((w) => {
        if (!w || !document.body.contains(liveSvg)) return;
        week = w;
        if (w.readers >= READERS_MIN) liveSvg.closest<HTMLElement>(".hw-live")?.removeAttribute("hidden");
        paintNow();
        nEl.textContent = w.readers.toLocaleString(fr ? "fr-FR" : "en-GB");
        const d = w.deps.size;
        whatEl.textContent = fr
          ? `${w.readers > 1 ? "lecteurs" : "lecteur"}${d ? `, dans ${d} département${d > 1 ? "s" : ""}` : ""}`
          : `${w.readers > 1 ? "readers" : "reader"}${d ? `, from ${d} department${d > 1 ? "s" : ""}` : ""}`;
        shade();
      });
      const off = onPresence((counts, total, towns) => {
        if (!document.body.contains(liveSvg)) return off();
        live = counts;
        // no weekly figure (no backend, or the migration not applied yet): the headline counts readers online now
        if (!week) { nEl.textContent = String(total); whatEl.textContent = L(total > 1 ? "lecteurs en ce moment" : "lecteur en ce moment", total > 1 ? "readers right now" : "reader right now"); if (total >= READERS_MIN) liveSvg.closest<HTMLElement>(".hw-live")?.removeAttribute("hidden"); }
        shade();
        // a soft ping on every department with readers
        root.querySelector("#live-pings")!.innerHTML = [...counts].map(([d]) => { const c = centre.get(d); return c ? `<circle cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" r="5" class="live-ping"/>` : ""; }).join("");
        liveTotal = total;
        paintNow();
        const list = [...towns].sort((a, b) => b[1].n - a[1].n).slice(0, 8);
        // the claimed towns, when there are some (no "none yet" line)
        const townsEl = root.querySelector<HTMLElement>("#live-towns")!;
        townsEl.innerHTML = list.map(([code, t]) => `<li><a href="#/ville/${code}">${esc(t.name)}</a>${t.n > 1 ? ` <b>${t.n}</b>` : ""}</li>`).join("");
        townsEl.hidden = !list.length;
        (townsEl.previousElementSibling as HTMLElement | null)?.toggleAttribute("hidden", !list.length);
      });
    }
    const svg = root.querySelector<SVGSVGElement>("#hday-arrows");
    if (!svg || !pair) return;
    const features = geo.features.map(rewind).filter((f) => f.properties!.code.length === 2);
    const fcGeo = { type: "FeatureCollection", features } as GeoJSON.FeatureCollection;
    const proj = geoConicConformal().parallels([44, 49]).rotate([-3, 0]).fitExtent([[10, 10], [790, 770]], fcGeo);
    const outlines = features.map((f) => `<path d="${geoPath(proj)(f)}" class="shift-base"/>`).join("");
    let shown: ShiftPair = pair, at = onI, ticket = 0;
    const draw = (p: ShiftPair) => {
      const k = unitsPerPx(svg, 800);
      svg.style.setProperty("--sw", `${(1.7 * k).toFixed(2)}px`);
      svg.innerHTML = outlines + arrowPaths(p, "lr", (q) => proj(q) as [number, number] | null, { k, dark: isDarkTheme() });
      svg.setAttribute("aria-label", L(`Bascules ${p.from}–${p.to}`, `Shifts ${p.from}–${p.to}`));
      root.querySelector("#hday-legend")!.innerHTML = legend("lr", (p.level === "district" ? 2.2 : 3) / k, true, isDarkTheme());
    };
    // the older pairs carry only their national figure here; their departments come with the full file, on demand
    const unitsFor = async (p: ShiftPair): Promise<ShiftPair> => {
      if (pairId(p) === pairId(pair)) return pair;
      const all = await loadShifts();
      return all.pairs.find((x) => x.level === "department" && pairId(x) === pairId(p)) ?? p;
    };
    const head = root.querySelector<HTMLAnchorElement>("#hw-shift-head")!, more = root.querySelector<HTMLAnchorElement>("#hw-shift-more")!;
    const stripEl = root.querySelector<HTMLElement>(".hw-strip");
    const bars = [...(stripEl?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
    const steps = [...root.querySelectorAll<HTMLButtonElement>(".hw-step")];
    const select = root.querySelector<HTMLSelectElement>("#hw-pick");
    const paintControls = () => {
      bars.forEach((b, n) => { b.setAttribute("aria-selected", String(n === at)); b.tabIndex = n === at ? 0 : -1; });
      steps.forEach((b) => { b.disabled = Number(b.dataset.step) < 0 ? at === 0 : at === series.length - 1; });
      if (select) select.value = String(at);
    };
    const pick = async (n: number, focus = false) => {
      n = Math.max(0, Math.min(series.length - 1, n));
      if (n === at && shown) { if (focus) bars[n]?.focus(); return; }
      at = n;
      const p = series[n], my = ++ticket;
      paintControls();
      if (focus) bars[n]?.focus();
      // headline and links first (instant), then the map once its arrows are in
      const latest = pairId(p) === pairId(pair) ? pair : p;
      head.innerHTML = shiftHead(latest);
      head.dataset.pair = more.dataset.pair = pairId(p);
      svg.classList.add("is-loading");
      const full = await unitsFor(p).catch(() => p);
      if (my !== ticket) return; // a later pick won
      shown = full;
      draw(full);
      svg.classList.remove("is-loading");
    };
    paintControls();
    // drawn once it comes near the screen (it sits at the foot of the page)
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); draw(shown); } }, { rootMargin: "300px" });
    io.observe(svg);
    svg.addEventListener("click", (e) => { const href = (e.target as Element).closest<SVGGElement>(".arrow")?.dataset.href; if (href) location.hash = href; });
    stripEl?.addEventListener("click", (e) => { const b = (e.target as Element).closest<HTMLButtonElement>("button[data-i]"); if (b) void pick(Number(b.dataset.i)); });
    stripEl?.addEventListener("keydown", (e) => {
      const d = e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : 0;
      const n = e.key === "Home" ? 0 : e.key === "End" ? series.length - 1 : d ? at + d : null;
      if (n == null) return;
      e.preventDefault();
      void pick(n, true);
    });
    steps.forEach((b) => b.addEventListener("click", () => void pick(at + Number(b.dataset.step))));
    select?.addEventListener("change", () => void pick(Number(select.value)));
    // the page opens on the pair picked here
    [head, more].forEach((a) => a.addEventListener("click", () => preselectShift(a.dataset.pair!)));
  };
  return { parliamentHtml, shiftsHtml, start };
}

/** The widgets sit on paper: party colours as they are, lifted only when the reader's paper is dark. */
const isDarkTheme = () => document.documentElement.dataset.theme === "dark";
const fmt1 = (v: number) => (getLang() === "fr" ? v.toFixed(1).replace(".", ",") : v.toFixed(1)).replace("-", "−");
