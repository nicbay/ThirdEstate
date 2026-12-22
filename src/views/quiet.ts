// What stands where the polls, the forecast, the markets and the simulator were, when the election clock turns them off
// (src/lib/election-state.ts): the eve and day of each round (the law), then once a round is voted (the figures were
// about a vote to come). The same notice everywhere, and what remains. Candidates are listed by surname.
import "../styles/quiet.css";
import { fetchJson } from "../data";
import { L } from "../i18n";
import { surname } from "../lib/candidates";
import { getHome } from "../lib/cloud";
import { CLOCK, parisDay } from "../lib/election-clock";
import { electionState, isSilent, now } from "../lib/election-state";
import { talksPolls } from "../lib/poll-talk";
import { OFFICIAL_RESULTS, quietText, type T2 } from "../lib/quiet-text";
import { esc } from "../util";

export const say = (t: T2) => L(t.fr, t.en);
export const parisToday = () => parisDay(now());

/** During a silence only, true for a text that quotes or comments polls: the caller leaves it out. */
export const hush = (...values: unknown[]) => isSilent() && talksPolls(...values);

type Link = [string, string];
/** What remains, in the order a voter needs it. */
function links(): Link[] {
  const home = getHome();
  const town: Link = home?.code ? [`#/ville/${home.code}`, L(`Votre commune, ${home.commune ?? ""}`, `Your town, ${home.commune ?? ""}`)] : ["#/explorer", L("Votre commune et ses élus", "Your town and its officials")];
  const over = electionState().phase === "over";
  return [
    ...(over ? [] : [["#/2027/voter", L("Comment voter", "How to vote")] as Link]),
    ["#/programmes", L("Les programmes, sujet par sujet", "The programmes, subject by subject")],
    ["#/quiz", L("Le quiz : qui vous ressemble ?", "The quiz: who is closest to you?")],
    town,
    over ? ["#/resultats", L("Chaque élection depuis 1848", "Every election since 1848")] : ["#/2027/calendrier", L("Le calendrier", "The calendar")],
  ];
}

/** The notice: why the figures are off, and (unless `bare`) what remains. */
export function quietNotice({ bare = false, cls = "", skip = "" } = {}) {
  const t = quietText(electionState(), parisToday());
  return `<section class="quiet ${cls}" aria-labelledby="quiet-h"><h2 id="quiet-h">${esc(say(t.title))}</h2>
    <p>${esc(say(t.text))}${t.results ? ` <a href="${OFFICIAL_RESULTS}" target="_blank" rel="noopener">${L("Les résultats officiels, ministère de l’Intérieur", "Official results, Ministry of the Interior")}</a>` : ""}</p>
    ${bare ? "" : `<ul class="quiet-links">${links().filter(([h]) => h !== skip).map(([h, l]) => `<li><a href="${h}">${esc(l)}<span aria-hidden="true">→</span></a></li>`).join("")}</ul>`}</section>`;
}

/** "3 passages citant des sondages sont masqués jusqu'à dimanche 20 h": said wherever something was left out. */
export function cutNote(n: number, one: T2, many: T2) {
  if (!n) return "";
  const s = electionState();
  const onDay = parisToday() === (s.round === 1 ? CLOCK.firstRound : CLOCK.secondRound);
  return `<p class="quiet-cut">${n} ${esc(say(n > 1 ? many : one))} ${onDay ? L("jusqu’à 20 h", "until 8 pm, Paris time") : L("jusqu’à dimanche 20 h", "until 8 pm on Sunday, Paris time")}, ${L("comme la loi le demande la veille et le jour du vote.", "as the law requires on the eve and day of the vote.")}</p>`;
}

const HEADS: Record<string, T2> = {
  race: { fr: "Les candidats à la présidentielle 2027", en: "The candidates in the 2027 presidential election" },
  polls: { fr: "Les sondages de la présidentielle 2027", en: "The polls of the 2027 presidential election" },
  pollsters: { fr: "Les instituts de sondage", en: "The pollsters" },
  simulator: { fr: "Le simulateur de second tour", en: "The runoff simulator" },
  feed: { fr: "L’actualité vue de gauche et de droite", en: "The news as left and right see it" },
};
type Cand = { slug: string; name: string; party: T2 };

/** The whole page, for an address whose content is off. The race page keeps the candidates and their pages. */
export async function renderQuiet(app: HTMLElement, what: keyof typeof HEADS) {
  const list = what === "race" ? await fetchJson<{ candidates: Cand[] }>("/data/candidates/index.json").then((d) => d.candidates).catch(() => []) : [];
  const cands = [...list].sort((a, b) => surname(a.name).localeCompare(surname(b.name), "fr"));
  app.innerHTML = `<section class="page narrow quiet-page">
    <div class="page-head">
      ${what === "race" ? "" : `<p class="crumbs"><a href="#/2027">${L("Présidentielle 2027", "2027 presidential election")}</a></p>`}
      <h1>${esc(say(HEADS[what]))}</h1>
    </div>
    ${quietNotice()}
    ${cands.length ? `<section class="card"><header class="card-head"><h2>${L("Leurs fiches, par ordre alphabétique", "Their pages, in alphabetical order")}</h2></header>
      <ul class="quiet-cands">${cands.map((c) => `<li><a href="#/candidat/${esc(c.slug)}"><b>${esc(c.name)}</b><span>${esc(say(c.party))}</span></a></li>`).join("")}</ul></section>` : ""}
  </section>`;
}
