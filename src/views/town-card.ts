// The homepage's town card: what a click on the map (or the search box) brings up, in the map's place. The town drawn in
// pixels (lib/town-strip.ts) rises under the sky its department has right now, its name and coat of arms above, and on a
// white card three figures (its rank for quality of life, its recorded crime, its collèges' IPS) and four facts of daily
// life: residents, shops, natural disasters, property tax (lib/town-stats.ts).
// "Retour à la carte" brings the map back to pick another; "Comparer" opens the comparison page with this town in it.
// Looking at a town changes nothing for the reader; "C’est ma commune" makes it theirs (kept in their browser, or in
// their account).
import { fetchJson, loadDeputes } from "../data";
import { L, colon } from "../i18n";
import { armsSlot, loadCommuneArms, paintArms } from "../lib/arms";
import { getHome, onHome, setHome } from "../lib/cloud";
import { pixelIcon } from "../lib/pixel-icons";
import { loadTownCards, crimeStat, qualityStat, schoolStat, townFacts, townLine, type Stat, type TownCards, type TownRow } from "../lib/town-stats";
import { track } from "../lib/track";
import { esc, safeColor } from "../util";
import { photoUrl } from "./deputes";
import { depOf, titleCase } from "./explore";

export interface TownCard {
  /** The town whose card is open. */
  readonly code: string | null;
  open(code: string, o?: { focus?: boolean }): Promise<boolean>;
}

const SKY: Record<string, [string, string]> = {
  clair: ["ciel dégagé", "clear sky"], nuages: ["ciel nuageux", "cloudy"], pluie: ["pluie", "rain"], neige: ["neige", "snow"], brouillard: ["brouillard", "fog"], orage: ["orage", "thunderstorm"],
};

function statHtml(s: Stat, href: string) {
  const rows = s.rows.map((r) => `<tr><th scope="row"${r.title ? ` title="${esc(r.title)}"` : ""}>${esc(r.label)}</th><td>${esc(r.value)}</td>${s.cols ? `<td class="tw-ref">${esc(r.ref ?? "")}</td>` : ""}</tr>`).join("");
  return `<section class="tw-stat">
    <h3><a href="${href}">${esc(s.label)}</a></h3>
    ${s.big ? `<p class="tw-big">${esc(s.big)}${s.sup ? `<sup>${esc(s.sup)}</sup>` : ""}${s.unit ? `<small>${esc(s.unit)}</small>` : ""}</p>` : ""}
    <p class="tw-sub">${esc(s.sub)}</p>
    ${rows ? `<table class="tw-rows">${s.cols ? `<thead><tr><td></td><th scope="col">${esc(s.cols[0])}</th><th scope="col">${esc(s.cols[1])}</th></tr></thead>` : ""}<tbody>${rows}</tbody></table>` : ""}
  </section>`;
}

/** The three figures, each headed by a link to where the site says more, how to read them, then the facts. */
export function statsHtml(code: string, t: TownRow, d: TownCards) {
  const town = `#/ville/${code}`;
  const crime = crimeStat(code, t, d), facts = townFacts(code, t, d);
  const how = [
    crime.cols ? L(`Faits enregistrés en ${d.year} pour 1 000 habitants (cambriolages : pour 1 000 logements).`, `Offences recorded in ${d.year} per 1,000 residents (burglaries: per 1,000 homes).`) : "",
    t.s || t.k ? L("L’IPS décrit le milieu social des élèves, pas le niveau du collège.", "The IPS describes the pupils’ social background, not how good the school is.") : "",
  ].filter(Boolean).join(" ");
  return `<div class="tw-stats">${statHtml(qualityStat(code, t, d), t.q ? `#/classements/qualite-de-vie/${code}` : town)}${statHtml(crime, `${town}#securite`)}${statHtml(schoolStat(t, d), t.s || t.l ? `${town}#ecoles` : town)}</div>
    ${how ? `<p class="tw-how">${how}</p>` : ""}
    ${facts.length ? `<dl class="tw-facts">${facts.map((f) => `<div><dt>${esc(f.label)}</dt><dd>${esc(f.value)}</dd></div>`).join("")}</dl>
    <p class="tw-src">${L("Insee, Géorisques, DGFiP", "INSEE, Géorisques, DGFiP")}${colon()}<a href="#/sources">${L("sources et dates", "sources and dates")}</a></p>` : ""}`;
}

/** Its foot: claim it, compare it (with the reader's own town when it is another), open its page; once claimed, the way
 *  to forget it. */
function footHtml(code: string) {
  const home = getHome(), mine = home?.code === code;
  const compare = home?.code && !mine
    ? `<a class="tw-compare" href="#/comparer/${code}/${home.code}" data-cta="map_compare">${L("Comparer avec", "Compare with")} ${esc(home.commune ?? L("ma commune", "my town"))}</a>`
    : `<a class="tw-compare" href="#/comparer/${code}" data-cta="map_compare">${mine ? L("Comparer à une autre", "Compare with another") : L("Comparer avec une autre commune", "Compare with another town")}</a>`;
  return `${mine ? `<b class="tw-mine">${L("Votre commune", "Your town")}</b>` : `<button type="button" class="tw-claim" data-tw="claim" title="${L("Votre choix reste dans ce navigateur.", "Your choice stays in this browser.")}">${L("C’est ma commune", "This is my town")}</button>`}
    ${compare}
    <a href="#/ville/${code}">${L("Toute la commune", "The whole town")}</a>
    ${mine ? `<button type="button" data-tw="forget">${L("Oublier", "Forget it")}</button>` : ""}`;
}

/** Up to this many MPs, the box beside the town names each; a bigger city shows all their faces, so none is picked out. */
const REPS = 3;
/** Who votes the laws for the open town: its MPs, the one with the largest part of the town first, and any seat that has
 *  no sitting MP. */
export function mountTownReps(box: HTMLElement) {
  let ticket = 0;
  return async (code: string | null) => {
    const my = ++ticket;
    const [d, deputes] = code ? await Promise.all([loadTownCards(depOf(code)), loadDeputes().catch(() => [])]) : [null, []];
    if (my !== ticket || !document.body.contains(box)) return;
    const t = code ? d?.towns[code] : undefined;
    const seats = (t?.e ?? []).map((c) => ({ n: Number(c.slice(-2)), m: deputes.find((x) => x.circo === c) }));
    const mps = seats.flatMap((s) => (s.m ? [s.m] : []));
    box.hidden = !mps.length;
    if (!t || !mps.length) { box.innerHTML = ""; return; }
    const nth = (n: number) => (n === 1 ? L("1re circonscription", "constituency 1") : L(`${n}e circonscription`, `constituency ${n}`));
    const face = (m: (typeof mps)[number], alt = "") => `<img src="${photoUrl(m.id)}" alt="${esc(alt)}" width="48" height="48" loading="lazy" referrerpolicy="no-referrer" data-hide-broken/>`;
    const link = (m: (typeof mps)[number], tip = "") => `<a href="#/depute/${esc(m.id)}" data-cta="my_mp"${tip ? ` title="${esc(tip)}"` : ""} style="--c:${safeColor(m.groupe?.couleur, "#8d949a")}">`;
    box.innerHTML = `<h2 class="hp-k" id="hp-reps-h">${L("À l’Assemblée, pour", "In the Assembly, for")} ${esc(t.n)}</h2>
      ${seats.length > REPS
        ? `<ul class="is-many">${mps.map((m) => { const who = `${m.prenom} ${m.nom}, ${m.groupe?.abrev ?? ""}`; return `<li>${link(m, who)}${face(m, who)}</a></li>`; }).join("")}</ul>
      <a class="hp-more" href="#/ville/${code}#elus" data-cta="my_mp">${L(`Ses ${mps.length} députés et leurs votes`, `Its ${mps.length} MPs and their votes`)}</a>`
        : `<ul${seats.length === 1 ? ` class="is-one"` : ""}>${seats.map(({ n, m }) => `<li>${m ? `${link(m)}${face(m)}<span><b>${esc(`${m.prenom} ${m.nom}`)}</b><small>${esc([m.groupe?.libelle, nth(n)].filter(Boolean).join(", "))}</small></span><i>${L("Ses votes", "Their votes")}</i></a>`
          : `<p>${L(`${nth(n)} : aucun député en exercice`, `${nth(n)}: no sitting MP`)}</p>`}</li>`).join("")}</ul>`}`;
  };
}

/** `onChange` runs when a town opens (its code) and when the reader goes back to the map (null); `onBack` after the latter. */
export function mountTownCard(box: HTMLElement, o: { onChange(code: string | null): void; onBack(): void }): TownCard {
  let code: string | null = null, ticket = 0;
  let strip: { stop: () => void } | null = null;

  /** The town rises from the street up, once its art is ready; the sky and the photo's author follow. */
  const draw = async (my: number, c: string, t: TownRow, dep: string, arms: string | null) => {
    const host = box.querySelector<HTMLElement>(".tw-strip")!;
    const weather = fetchJson<{ departments: Record<string, { town: string; code: string; sky: string; temp: number }> }>("/data/weather.json").catch(() => null);
    try {
      const m = await import("../lib/town-strip");
      if (my !== ticket) return;
      const next = document.createElement("div"); // drawn over the last town, which stays until this one is ready
      next.className = "town-strip tw-strip is-new";
      host.after(next);
      const [thumb, file, author, licence] = t.i ?? [];
      const s = await m.mountTownStrip(next, { code: c, dep, pop: t.p, centroid: t.g }, {
        low: true, arms, clear: () => (box.querySelector<HTMLElement>(".tw-id")?.offsetHeight ?? 0) - 28, // a spire may reach the last line above
        photo: thumb ? { thumb, file: file ?? "", author, licence, page: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent((file ?? "").replace(/ /g, "_"))}` } : null,
      });
      if (my !== ticket) { s.stop(); next.remove(); return; }
      strip = s;
      host.remove();
      box.querySelector(".tw-credit")!.replaceChildren(s.notes);
      next.classList.add("is-in");
    } catch { return; } // no art: the card keeps its figures
    const w = (await weather)?.departments?.[dep];
    if (!w || my !== ticket) return;
    box.querySelector<HTMLElement>(".tw-strip")!.dataset.sky = w.sky;
    const line = `${L(SKY[w.sky]?.[0] ?? w.sky, SKY[w.sky]?.[1] ?? w.sky)}, ${w.temp} °C${w.code === c ? "" : L(` à ${w.town}`, ` in ${w.town}`)}`;
    box.querySelector(".tw-credit")!.insertAdjacentHTML("afterbegin", `<p class="tw-sky">${L("En ce moment", "Right now")}${colon()}${esc(line)}, <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a></p>`);
  };

  const back = () => {
    if (!code) return;
    ticket++; code = null;
    strip?.stop(); strip = null;
    box.hidden = true;
    box.innerHTML = "";
    o.onChange(null);
    o.onBack();
  };

  const paintFoot = () => {
    const foot = box.querySelector<HTMLElement>(".tw-foot");
    if (!code || !foot) return;
    foot.innerHTML = footHtml(code);
  };

  const open = async (c: string, { focus = false } = {}) => {
    if (code === c) { if (focus) box.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true }); return true; }
    const my = ++ticket, dep = depOf(c);
    const [d, arms] = await Promise.all([loadTownCards(dep), loadCommuneArms(dep)]);
    const t = d?.towns[c];
    if (my !== ticket) return true; // the reader already picked another
    if (!d || !t) return false;
    strip?.stop(); strip = null;
    code = c;
    const old = [...box.querySelectorAll<HTMLElement>(".tw-strip")].find((x) => x.classList.contains("is-in"));
    const line = [townLine(t, d), t.m ? L(`maire${colon()}${titleCase(t.m)}`, `mayor${colon()}${titleCase(t.m)}`) : ""].filter(Boolean).join(", ");
    box.innerHTML = `<button type="button" class="tw-back" data-tw="back">${pixelIcon("up", 12)}${L("Retour à la carte", "Back to the map")}</button>
      <header class="tw-id">${armsSlot(arms[c], L(`Armoiries : ${t.n}`, `Coat of arms: ${t.n}`), "s", `#/ville/${c}`)}
        <div><h2 id="tw-h" tabindex="-1"><a href="#/ville/${c}">${esc(t.n)}</a></h2><p>${esc(line)}</p></div>
      </header>
      <div class="town-strip tw-strip"></div>
      <div class="tw-card">${statsHtml(c, t, d)}<div class="tw-end"><div class="tw-foot"></div><div class="tw-credit"></div></div></div>`;
    if (old) box.querySelector(".tw-strip")!.replaceWith(old);
    box.hidden = false;
    paintFoot();
    paintArms(box);
    o.onChange(c);
    if (focus) box.querySelector<HTMLElement>("h2")!.focus({ preventScroll: true });
    void draw(my, c, t, dep, arms[c] ?? null);
    return true;
  };

  box.addEventListener("click", (e) => {
    const act = (e.target as Element).closest<HTMLElement>("[data-tw]")?.dataset.tw;
    if (act === "back") back();
    if (act === "forget") { setHome(null); back(); }
    if (act === "claim" && code) {
      const c = code;
      void loadTownCards(depOf(c)).then((d) => {
        const t = d?.towns[c];
        if (!d || !t) return;
        setHome({ dep: depOf(c), depName: d.name, commune: t.n, code: c });
        track("primary_cta_click", { action: "map_claim" });
        box.querySelector<HTMLElement>(".tw-foot a")?.focus({ preventScroll: true });
      });
    }
  });
  box.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); back(); } });
  const off = onHome(() => { if (!document.body.contains(box)) { strip?.stop(); return off(); } paintFoot(); });

  return {
    get code() { return code; },
    open,
  };
}
