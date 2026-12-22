// What the site says when the polls, the forecast and the simulator are off: during a silence (the eve and day of a
// round), between the rounds, and after the second one. The pages (views/quiet.ts, the homepage) and the static
// copies written by scripts/prerender.mjs use these same words. No result and no name here, ever.
import { CLOCK, dayMonth, daysBetween, type ElectionClock, type ElectionState } from "./election-clock";

export interface T2 { fr: string; en: string }
/** The ministry's own results site: the only place we send readers for results. */
export const OFFICIAL_RESULTS = "https://www.resultats-elections.interieur.gouv.fr/";

const roundDay = (s: ElectionState, c: ElectionClock) => (s.round === 1 ? c.firstRound : c.secondRound);
const both = (f: (lang: "fr" | "en") => string): T2 => ({ fr: f("fr"), en: f("en") });

/** Why the figures are off, in a headline and a paragraph. `today` is the day it is in Paris. */
export function quietText(s: ElectionState, today: string, c: ElectionClock = CLOCK): { title: T2; text: T2; results: boolean } {
  if (s.phase === "silence") {
    const onDay = today === roundDay(s, c);
    return {
      title: onDay
        ? { fr: "Sondages et prévision en pause jusqu’à 20 h", en: "Polls and forecast paused until 8 pm, Paris time" }
        : { fr: "Sondages et prévision en pause jusqu’à dimanche 20 h", en: "Polls and forecast paused until 8 pm on Sunday, Paris time" },
      text: {
        fr: "La veille et le jour de chaque tour, la loi interdit de publier ou de commenter des sondages électoraux (loi du 19 juillet 1977, article 11). Nous retirons aussi ce qui en découle ou s’en approche : la moyenne, la prévision, le simulateur et les marchés de paris. Nous ne publions aucun résultat, même partiel, avant 20 h dimanche.",
        en: "On the eve and day of each round, French law bans publishing or commenting on election polls (law of 19 July 1977, article 11). We also take down what is drawn from them or comes close: the average, the forecast, the simulator and the betting markets. We publish no result, not even a partial one, before 8 pm on Sunday.",
      },
      results: false,
    };
  }
  if (s.phase === "between") return {
    title: { fr: "Le premier tour est passé", en: "The first round is over" },
    text: both((l) => l === "fr"
      ? `La moyenne des sondages, la prévision et le simulateur partaient de sondages faits avant le vote du ${dayMonth(c.firstRound, l)} : ils se sont arrêtés à la fermeture des bureaux. Le second tour est prévu le dimanche ${dayMonth(c.secondRound, l)}.`
      : `The polling average, the forecast and the simulator were built on polls taken before the vote of ${dayMonth(c.firstRound, l)}: they stopped when polling stations closed. The runoff is due on Sunday ${dayMonth(c.secondRound, l)}.`),
    results: true,
  };
  return {
    title: { fr: "Le second tour est passé", en: "The runoff is over" },
    text: both((l) => l === "fr"
      ? `La moyenne des sondages, la prévision et le simulateur se sont arrêtés avec la campagne. Le vote s’est terminé le ${dayMonth(c.secondRound, l, true)}.`
      : `The polling average, the forecast and the simulator stopped with the campaign. Voting ended on ${dayMonth(c.secondRound, l, true)}.`),
    results: true,
  };
}

/** The countdown over the homepage's headline: a tag, a few words, and the day they are about. */
export function countdown(s: ElectionState, today: string, c: ElectionClock = CLOCK): { tag: T2; text: T2; date: string } {
  const date = roundDay(s, c);
  if (s.phase === "over") return { tag: { fr: "2027", en: "2027" }, text: { fr: "second tour le", en: "runoff held on" }, date };
  const n = Math.max(0, daysBetween(today, date));
  const first = s.round === 1;
  if (n === 0) return { tag: { fr: "Jour J", en: "Today" }, text: first ? { fr: "premier tour ce dimanche,", en: "first round this Sunday," } : { fr: "second tour ce dimanche,", en: "runoff this Sunday," }, date };
  return { tag: { fr: `J-${n}`, en: `J-${n}` }, text: first ? { fr: "avant le premier tour, le", en: "to the first round," } : { fr: "avant le second tour, le", en: "to the runoff," }, date };
}

/** The homepage's headline outside the campaign (during it, views/hero-day.ts names the reader's town). */
export function voteTitle(s: ElectionState, today: string, c: ElectionClock = CLOCK): T2 {
  if (s.phase === "silence") return today === roundDay(s, c) ? { fr: "Aujourd’hui, on vote", en: "France votes today" } : { fr: "Dimanche, on vote", en: "France votes on Sunday" };
  if (s.phase === "between") return both((l) => (l === "fr" ? `Second tour le ${dayMonth(c.secondRound, l)}` : `Runoff on ${dayMonth(c.secondRound, l)}`));
  return { fr: "La présidentielle 2027 est passée", en: "The 2027 election is over" };
}

/** The practical box that takes the place of the note of the day: hours, papers, proxy (the facts of views/vote.ts). */
export function voteBox(s: ElectionState, today: string, c: ElectionClock = CLOCK): { title: T2; text: T2 } | null {
  if (s.phase === "silence") return {
    title: today === roundDay(s, c)
      ? { fr: "Les bureaux ferment à 19 h, 20 h dans certaines villes", en: "Polling stations close at 7 pm, 8 pm in some towns" }
      : { fr: "Dimanche, les bureaux ouvrent à 8 h", en: "Polling stations open at 8 am on Sunday" },
    text: {
      fr: "Ils ferment à 19 h, et au plus tard à 20 h dans certaines villes. Dans les communes de 1 000 habitants et plus, il faut une pièce d’identité ; la carte électorale n’est pas obligatoire et ne la remplace pas.",
      en: "They close at 7 pm, and at 8 pm at the latest in some towns. In towns of 1,000 inhabitants or more you need an ID; the voter card is not required and does not replace it.",
    },
  };
  if (s.phase === "between") return {
    title: { fr: "Absent au second tour ?", en: "Away for the runoff?" },
    text: both((l) => (l === "fr"
      ? `Une procuration se demande jusqu’au vendredi ${dayMonth(c.proxy2, l)} à minuit ; mieux vaut s’y prendre avant. Les bureaux ouvrent dimanche ${dayMonth(c.secondRound, l)} à 8 h et ferment à 19 h, 20 h dans certaines villes.`
      : `You can ask for a proxy vote until midnight on Friday ${dayMonth(c.proxy2, l)}; it is safer to do it earlier. Polling stations open at 8 am on Sunday ${dayMonth(c.secondRound, l)} and close at 7 pm, 8 pm in some towns.`)),
  };
  return null;
}
