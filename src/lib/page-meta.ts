// Each page's <title>, description, canonical address and share-card text, set after it renders: the browser
// tab, a link shared from the page and search engines that run the page's scripts all see the page itself.
// The prerendered copies of the pages (scripts/prerender.mjs) carry the same tags before any script runs.
import { currentPath, prettyHref, routeKeyOf } from "./url";
import { L } from "../i18n";
import { servedTooOld } from "./election-state";
import { talksPolls } from "./poll-talk";

// The page this tab opened on was served prerendered: its tags were written for search results and share cards,
// so they stay as they are for that page; pages reached by following links get tags from what they show.
const served = document.querySelector<HTMLElement>("#app > .prerendered")?.dataset.path;
const PRERENDERED_PATH = served && routeKeyOf(served) === currentPath() ? currentPath() : null;
const metaOf = (sel: string) => document.head.querySelector<HTMLMetaElement>(sel)?.content ?? "";
const LANDING = { title: document.title, desc: metaOf('meta[name="description"]'), ogTitle: metaOf('meta[property="og:title"]'), ogDesc: metaOf('meta[property="og:description"]') };

const SITE = "Third Estate";
const HOME_TITLE = "Third Estate — Élections et vie publique en France";

function setMeta(attr: "name" | "property", key: string, value: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) { el = document.createElement("meta"); el.setAttribute(attr, key); document.head.append(el); }
  el.content = value;
}

const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
const clip = (s: string, n: number) => (s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…");
/** A headline too long for a tab: cut after a clause ("…à 32,6 % en moyenne"), else at a word. */
const clause = (s: string, n: number) => (s.length <= n ? s : s.slice(0, n + 1).match(/^(.{30,}?[^\s,;])(?:,|;)\s(?!.*[,;]\s)/)?.[1] ?? clip(s, n));

/**
 * A page with no summary paragraph of its own still gets a description of its own section: never the previous
 * page's, left behind by a client-side navigation. First match wins; the last line is the whole site.
 */
const FALLBACK: [RegExp, string, string][] = [
  [/^#\/$/, "Sondages, prévisions, programmes, votes des élus et données de votre commune. Chaque chiffre sourcé, chaque méthode expliquée.", "Polls, forecasts, party platforms, parliamentary votes and data about your town. Every figure sourced, every method explained."],
  [/^#\/articles/, "Les articles de Third Estate : ce qui s’est passé dans la campagne présidentielle 2027 et pourquoi cela compte, sources à l’appui.", "Third Estate articles: what happened in the 2027 presidential campaign and why it matters, with sources."],
  [/^#\/(verifications|debats)/, "Ce que disent les candidats à la présidentielle 2027, en débat et en entretien, vérifié phrase par phrase avec ses sources.", "What the 2027 candidates say, in debates and interviews, checked line by line with sources."],
  [/^#\/(2027|candidat)/, "La présidentielle 2027 : la prévision, les sondages, les candidats, comment voter.", "The 2027 presidential election: the forecast, the polls, the candidates, how to vote."],
  [/^#\/sondages/, "Chaque sondage de la présidentielle 2027, la moyenne pondérée et les instituts notés.", "Every poll of the 2027 presidential election, the weighted average and the graded pollsters."],
  [/^#\/simulateur/, "Composez votre second tour de la présidentielle 2027, report de voix par report.", "Build your own 2027 runoff, vote transfer by vote transfer."],
  [/^#\/programmes/, "Les programmes des candidats à la présidentielle 2027 : mesures, coûts, faisabilité.", "The 2027 candidates’ platforms: measures, costs, feasibility."],
  [/^#\/quiz/, "Répondez à quelques questions : le candidat et le député les plus proches de vos positions.", "Answer a few questions: the candidate and MP closest to your positions."],
  [/^#\/(assemblee|depute|circo)/, "Les 577 députés : qui ils sont, comment ils votent, ce qu’ils disent en séance.", "The 577 MPs: who they are, how they vote, what they say in the chamber."],
  [/^#\/(senat|senateur)/, "Les 348 sénateurs : leurs groupes, leurs votes, ce qu’ils disent.", "The 348 senators: their groups, their votes, what they say."],
  [/^#\/(europe|eurodepute)/, "Les eurodéputés français : leurs votes et leurs discours.", "France’s MEPs: their votes and speeches."],
  [/^#\/(explorer|ville|comparer|classements)/, "Votre commune : vos élus, la sécurité, les écoles, les finances, et comment elle se compare.", "Your town: your officials, safety, schools, finances, and how it compares."],
  [/^#\/(resultats|histoire)/, "Les résultats de chaque élection en France depuis 1848, cartes à l’appui.", "The results of every French election since 1848, with maps."],
  [/^#\/chiffres/, "La France en chiffres : dette, emploi, prix, déficit.", "France in numbers: debt, jobs, prices, deficit."],
  [/^#\/sources/, "D’où viennent les chiffres de Third Estate, et comment ils sont calculés.", "Where Third Estate’s figures come from, and how they are computed."],
  [/./, "Élections et vie publique en France : sondages, prévisions, élus et leurs votes, votre commune. Sources publiques, méthode ouverte.", "Elections and public life in France: polls, forecasts, officials and their votes, your town. Public sources, open method."],
];
export const fallbackDescription = (path: string) => { const f = FALLBACK.find(([re]) => re.test(path))!; return L(f[1], f[2]); };

/** Title, description, share-card text, canonical address: all set on every page, from what the page shows. */
export function applyPageMeta(app: HTMLElement, path: string) {
  // the served tags may quote the polls: once they were written for another moment of the election, the page gives its own
  if (path === PRERENDERED_PATH && !(servedTooOld() && talksPolls(LANDING))) {
    document.title = LANDING.title;
    setMeta("name", "description", LANDING.desc);
    setMeta("property", "og:title", LANDING.ogTitle);
    setMeta("property", "og:description", LANDING.ogDesc);
    setCanonical(location.origin + prettyHref(path));
    return;
  }
  const page = app.querySelector<HTMLElement>(":scope > .page") ?? app;
  const h1 = clean(page.querySelector("h1")?.textContent);
  const title = path === "#/" || !h1 ? HOME_TITLE : `${clause(h1, 70)} — ${SITE}`;
  // the page's own summary: the paragraph under its headline, else its first substantial paragraph; else its section's
  const lead = path === "#/" ? "" : [...page.querySelectorAll<HTMLElement>(".page-head p, .sec-hero p, .dek, .lede, p")]
    .map((p) => clean(p.textContent))
    .find((t) => t.length >= 60);
  const desc = clip(lead || fallbackDescription(path), 160);
  // a simulator or quiz address carries the reader's own answers: the page itself is the plain tool
  const url = location.origin + prettyHref(path.replace(/^#\/(simulateur|quiz)\/(?!citations$).+$/, "#/$1"));

  document.title = title;
  setMeta("name", "description", desc);
  setMeta("property", "og:description", desc);
  setMeta("property", "og:title", title);
  setCanonical(url);
}
function setCanonical(url: string) {
  setMeta("property", "og:url", url);
  let canon = document.head.querySelector<HTMLLinkElement>("link[rel=canonical]");
  if (!canon) { canon = document.createElement("link"); canon.rel = "canonical"; document.head.append(canon); }
  canon.href = url;
}
