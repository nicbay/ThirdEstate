// Homepage parts. heroHead(): what the site is and where to start, drawn at once with no data to wait for (the
// headline, three doors, the reader's town and MP). heroWidgets(): the parts that need maps and lists, loaded
// after the first screen is up: the hero's art (577 districts flying into the Assembly's seats), the readers'
// live map and a small shift map (how each district moved between the last two legislative elections, with the
// national change at every election since 1848).
import "../styles/hero-day.css";
import { geoConicConformal, geoPath } from "d3-geo";
import { getHome, onHome, onPresence, setHome, weeklyReaders, type Home } from "../lib/cloud";
import { loadDepartements, loadDeputes, loadShifts, loadShiftsLatest, type ShiftPair } from "../data";
import { L, fmtDate, getLang } from "../i18n";
import { ELECTION_DAY } from "../lib/forecast";
import { colon, pct, signed } from "../lib/format";
import { rewind } from "../lib/map";
import { esc } from "../util";
import { heroViz } from "./hero";
import { bindSearch, searchBox } from "./explore";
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
const today = () => new Date().toISOString().slice(0, 10);

/** The reader's town and MP under the town search: who represents them, or a word on what the search leads to. */
function mineHtml(home: Home | null, mp: MyMp | null) {
  if (!home?.code) return `<p>${L("Tapez votre commune : votre député et ses votes, vos élus locaux, les chiffres de chez vous. Votre choix reste dans ce navigateur.", "Type your town: your MP and how they vote, your local officials, your town in figures. Your choice stays in this browser.")}</p>`;
  const town = `<a href="#/ville/${home.code}">${esc(home.commune ?? home.code)}</a>`;
  const who = mp?.id
    ? `${L("Votre député", "Your MP")}${colon()}<a href="#/depute/${mp.id}" data-cta="my_mp">${esc(mp.name ?? "")} →</a>`
    : mp && (mp.n ?? 0) > 1
      ? `${L(`Commune partagée entre ${mp.n} circonscriptions`, `Town split between ${mp.n} districts`)}${colon()}<a href="#/ville/${home.code}" data-cta="my_mp">${L("vos députés", "your MPs")} →</a>`
      : `<a href="#/ville/${home.code}" data-cta="my_mp">${L("Vos députés", "Your MPs")} →</a>`;
  return `<p>${L("Votre commune", "Your town")}${colon()}${town} · ${who}</p>
    <p class="hday-me-tools"><button type="button" class="linkish" data-me="change">${L("Changer de commune", "Change town")}</button> · <button type="button" class="linkish" data-me="forget">${L("Oublier ma commune", "Forget my town")}</button></p>`;
}

/** What the site is, where to start, and the reader's own town: no data needed, so it is on screen at once. */
export function heroHead() {
  const daysToGo = Math.max(0, Math.round((Date.parse(ELECTION_DAY) - Date.parse(today())) / DAY));
  const home = getHome();
  return `<div class="hday-intro">
      <div class="hday-titlerow">
        <h1 id="hday-title">${L("La politique française, chiffres à l’appui.", "French politics, backed by evidence.")}</h1>
        <p class="hday-count"><b>${daysToGo}</b><span>${L(daysToGo > 1 ? "jours avant le premier tour" : "jour avant le premier tour", daysToGo === 1 ? "day to the first round" : "days to the first round")}</span><time datetime="${ELECTION_DAY}">${fmtDate(ELECTION_DAY)}</time></p>
      </div>
      <p class="hday-dek">${L("Sondages, prévisions, programmes, votes des élus et données de votre commune. Chaque chiffre sourcé, chaque méthode expliquée.", "Polls, forecasts, party platforms, parliamentary votes and data about your town. Every figure sourced, every method explained.")}</p>
      <nav class="hday-doors" aria-label="${L("Par où commencer", "Where to start")}">
        <a href="#/2027" data-cta="race">${L("Suivre la présidentielle 2027", "Follow the 2027 election")}</a><a class="hday-quiz" href="#/quiz" data-cta="quiz">${L("Faire le quiz · 3 min", "Take the quiz · 3 min")}</a>
      </nav>
      <p class="hday-trust"><a href="#/sources">${L("Sources publiques et méthode", "Public sources and method")}</a><span id="hday-fresh"></span></p>
      <section class="box hday-town" aria-labelledby="hday-town-title">
        <p class="hday-town-k">${L("Votre commune, votre député", "Your town, your MP")}</p>
        <h2 id="hday-town-title">${L("Qui vous représente, et comment il vote", "Who represents you, and how they vote")}</h2>
        ${searchBox(L("Votre commune ou votre code postal", "Your town or postcode"))}
        <div class="hday-town-me" id="hday-me" aria-live="polite">${mineHtml(home, home?.code ? myMp(home.code) : null)}</div>
      </section>
    </div>`;
}

/** Wires the head: the town search, the reader's MP (worked out once, then remembered), change / forget, the doors. */
export function startHead(root: HTMLElement) {
  const townBox = root.querySelector<HTMLElement>(".hday-town");
  const me = root.querySelector<HTMLElement>("#hday-me");
  if (!townBox || !me) return;
  bindSearch(townBox, undefined, "home");
  const paint = () => {
    const home = getHome();
    me.innerHTML = mineHtml(home, home?.code ? myMp(home.code) : null);
    if (home?.code && !myMp(home.code)) void resolveMyMp(home.code).then((mp) => { if (mp && document.body.contains(me) && getHome()?.code === home.code) me.innerHTML = mineHtml(home, mp); });
  };
  paint();
  const off = onHome(() => { if (!document.body.contains(me)) return off(); paint(); });
  me.addEventListener("click", (e) => {
    const act = (e.target as Element).closest<HTMLElement>("[data-me]")?.dataset.me;
    if (act === "change") townBox.querySelector<HTMLInputElement>("input")?.focus();
    if (act === "forget") { setHome(null); townBox.querySelector<HTMLInputElement>("input")?.focus(); }
  });
  root.querySelector(".hday-intro")?.addEventListener("click", (e) => {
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
  const [geo, deputes, shifts] = await Promise.all([loadDepartements(), loadDeputes(), loadShiftsLatest().catch(() => null)]);
  const fr = getLang() === "fr";

  // ---- widget 1: the Assembly, 577 dots that fly from the map into the seats
  const pair = shifts?.pairs.filter((p) => p.level === "district").at(-1);
  const viz = heroViz(geo, deputes, pair, true); // drawn on the night band, whatever the theme
  // widget 1: who is reading right now, department by department, and the towns readers marked as theirs
  const parliamentHtml = `<section class="hw hw-live" aria-labelledby="hw-live">
    <div class="hw-head"><span class="hero-kicker">${L("Cette semaine", "This week")}</span><b id="hw-live"><span class="hw-count" id="wk-n">…</span> <span id="wk-what">${L("lecteurs de Third Estate", "Third Estate readers")}</span></b><span id="live-sum"><i class="live-dot" aria-hidden="true"></i>${L("Connexion…", "Connecting…")}</span></div>
    <figure class="hw-fig"><svg id="live-map" viewBox="0 0 600 580" role="img" aria-label="${L("Lecteurs par département", "Readers by department")}"></svg>
      <figcaption><p class="live-k">${L("Communes revendiquées par les lecteurs en ligne", "Towns claimed by readers online")}</p><ul class="live-towns" id="live-towns"></ul>
      <p class="small">${getHome()?.code ? L(`Vous : <a href="#/ville/${getHome()!.code}">${esc(getHome()!.commune ?? "")}</a>`, `You: <a href="#/ville/${getHome()!.code}">${esc(getHome()!.commune ?? "")}</a>`) : `<a href="#/explorer">${L("Revendiquez votre commune", "Claim your town")} →</a>`}</p>
      <p class="tiny muted">${L("Anonyme : seuls le département et, si vous l’avez choisie, la commune sont partagés, le temps de la visite.", "Anonymous: only the department and, if you chose it, the town are shared, for the length of the visit.")}</p></figcaption>
    </figure>
  </section>`;
  // the hero's art: the 577 districts on the map of France, flying into the 577 seats of the Assembly and back
  // only the animation (with its MP count and majority, drawn in the SVG): no view toggle, no caption under it
  const artHtml = `<figure class="hday-art hw-fig">${viz.svg}</figure>`;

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
    const art = root.querySelector<HTMLElement>(".hday-art");
    if (art) viz.start(art);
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
        if (!week) { nEl.textContent = String(total); whatEl.textContent = L(total > 1 ? "lecteurs en ce moment" : "lecteur en ce moment", total > 1 ? "readers right now" : "reader right now"); }
        shade();
        // a soft ping on every department with readers
        root.querySelector("#live-pings")!.innerHTML = [...counts].map(([d]) => { const c = centre.get(d); return c ? `<circle cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" r="5" class="live-ping"/>` : ""; }).join("");
        liveTotal = total;
        paintNow();
        const list = [...towns].sort((a, b) => b[1].n - a[1].n).slice(0, 8);
        root.querySelector("#live-towns")!.innerHTML = list.length
          ? list.map(([code, t]) => `<li><a href="#/ville/${code}">${esc(t.name)}</a>${t.n > 1 ? ` <b>${t.n}</b>` : ""}</li>`).join("")
          : `<li class="muted">${L("Aucune pour l’instant.", "None yet.")}</li>`;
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
  return { artHtml, parliamentHtml, shiftsHtml, start };
}

/** The widgets sit on paper: party colours as they are, lifted only when the reader's paper is dark. */
const isDarkTheme = () => document.documentElement.dataset.theme === "dark";
const fmt1 = (v: number) => (getLang() === "fr" ? v.toFixed(1).replace(".", ",") : v.toFixed(1)).replace("-", "−");
