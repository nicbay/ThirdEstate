import { initInfoTips } from "./lib/infotip";
import { sortableTables } from "./lib/sortable";
import { longRead } from "./lib/toc";
import { identityStrip } from "./lib/id-strip";
import "./fonts.css";
import "./styles/tokens.css";
import "./style.css";
import "./redesign.css";
import "./styles/overhaul.css";
import { L, getLang, setLang, t } from "./i18n";
import { renderHome } from "./views/home";
import { initTooltip } from "./lib/tooltip";
import { joinPresence } from "./lib/cloud";
import { depOf, loadDepartmentTowns, loadTownBundle, renderExplorer, renderTown } from "./views/explore";
import { getHome, onHome } from "./lib/cloud";
import { esc, FEED_ON } from "./util";
import { fetchJson } from "./data";
import { foxCells, foxSvg } from "./lib/fox";
import { wordmarkSvg } from "./lib/wordmark";
import { pixelIcon, type PixelIcon } from "./lib/pixel-icons";
import { initSearch, openSearch } from "./lib/search";
import { toast } from "./lib/toast";
import { foxBusy, initFox, initMotion, pageTransition, watchMotion } from "./lib/motion";
import { foxLeave, foxVisit } from "./lib/fox-pet";
import { paintDepArms } from "./lib/arms";
import { currentRoute, hrefKey, prettifyLinks, prettyHref } from "./lib/url";
import { applyPageMeta } from "./lib/page-meta";
import { myMp, resolveMyMp } from "./lib/my-mp";
import { track } from "./lib/track";
import { isSilent, onElectionChange, raceOpen, servedTooOld, SilenceError } from "./lib/election-state";
import { renderQuiet } from "./views/quiet";
import { getMyCandidate, heldAccount, initProfile, onProfile, setMyCandidate, signedInUser } from "./lib/profile";

let app = document.getElementById("app")!; // a fresh element per navigation, see freshHost()
const nav = document.getElementById("nav")!;
const langBtn = document.getElementById("lang") as HTMLButtonElement;
const UK_FLAG = `<svg viewBox="0 0 60 30" width="18" height="9"><clipPath id="ukc"><path d="M0,0v30h60V0z"/></clipPath><clipPath id="ukt"><path d="M30,15h30v15zv15H0zH0V0zV0h30z"/></clipPath><g clip-path="url(#ukc)"><path d="M0,0v30h60V0z" fill="#012169"/><path d="M0,0L60,30M60,0L0,30" stroke="#fff" stroke-width="6"/><path d="M0,0L60,30M60,0L0,30" clip-path="url(#ukt)" stroke="#C8102E" stroke-width="4"/><path d="M30,0v30M0,15h60" stroke="#fff" stroke-width="10"/><path d="M30,0v30M0,15h60" stroke="#C8102E" stroke-width="6"/></g></svg>`;
const FR_FLAG = `<svg viewBox="0 0 3 2" width="15" height="10"><path fill="#002395" d="M0 0h1v2H0z"/><path fill="#fff" d="M1 0h1v2H1z"/><path fill="#ED2939" d="M2 0h1v2H2z"/></svg>`;
const themeBtn = document.getElementById("theme") as HTMLButtonElement;
// light / dark: light by default; a reader who picks dark keeps it (localStorage, applied before paint by public/theme-boot.js)
const isDark = () => document.documentElement.dataset.theme === "dark";
function paintThemeBtn() {
  const dark = isDark();
  themeBtn.innerHTML = pixelIcon(dark ? "sun" : "moon", 12);
  themeBtn.setAttribute("aria-label", dark ? L("Passer en thème clair", "Switch to light theme") : L("Passer en thème sombre", "Switch to dark theme"));
  themeBtn.setAttribute("aria-pressed", String(dark));
}
themeBtn.addEventListener("click", () => {
  const next = isDark() ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try { if (next === "light") localStorage.removeItem("te-theme"); else localStorage.setItem("te-theme", next); } catch { /* private mode */ }
  paintThemeBtn();
});
const footer = document.getElementById("footer")!;
const acctBtn = document.createElement("a");
acctBtn.id = "acct-btn";
acctBtn.className = "search-btn acct-btn";
acctBtn.href = "/compte";
themeBtn.before(acctBtn);
const searchBtn = document.getElementById("search-btn") as HTMLButtonElement;
const quizBtn = document.getElementById("quiz-cta") as HTMLAnchorElement;
const tabbar = document.getElementById("tabbar")!;
const skip = document.getElementById("skip") as HTMLAnchorElement;
document.querySelector(".topbar .brand")!.insertAdjacentHTML("afterbegin", foxSvg(28, true) + wordmarkSvg(2));
initFox(document.querySelector<SVGSVGElement>(".topbar .brand .fox"));
initMotion(app);
// A portrait that fails to load disappears (instead of a broken-image icon). One capturing listener replaces
// per-image onerror attributes, which the Content-Security-Policy forbids.
document.addEventListener("error", (e) => {
  const t = e.target;
  if (t instanceof HTMLImageElement && t.hasAttribute("data-hide-broken")) t.style.visibility = "hidden";
}, true);

// Full-bleed bands size themselves on --vw: the viewport minus a classic (non-overlay) scrollbar, which 100vw includes.
const setVw = () => document.documentElement.style.setProperty("--vw", `${document.documentElement.clientWidth}px`);
setVw();
new ResizeObserver(setVw).observe(document.documentElement);

// URL shape: #/<section>[/<param>][#<anchor>]
const routes: [RegExp, (m: RegExpMatchArray) => Promise<void> | void][] = [
  [/^#\/$/, () => renderHome(app)],
  [/^#\/apercu$/, () => redirect("#/")], // the hero preview became the homepage
  [/^#\/sondages$/, () => import("./views/polls").then((v) => v.renderPolls(app))],
  [/^#\/sondages\/instituts$/, () => import("./views/pollsters").then((v) => v.renderPollsters(app))],
  [/^#\/simulateur(?:\/([\w-]+))?$/, (m) => import("./views/simulator").then((v) => v.renderSimulator(app, m[1]))],
  [/^#\/resultats(?:\/([\w-]+))?$/, (m) => import("./views/results").then((v) => v.renderResults(app, m[1]))],
  [/^#\/presidentielle(?:\/\d{4})?$/, () => redirect("#/resultats/presidentielle-2022")], // old links
  [/^#\/assemblee(?:\/(deputes|composition|loyaute|themes))?$/, (m) => import("./views/assemblee").then((v) => v.renderAssemblee(app, m[1] ?? "carte"))],
  [/^#\/assemblee\/(\w{2,3})$/, (m) => import("./views/assemblee").then((v) => v.renderAssemblee(app, "carte", m[1]))],
  [/^#\/deputes$/, () => redirect("#/assemblee/deputes")], // old links
  [/^#\/circo\/(\w{4,5})$/, (m) => import("./views/circo").then((v) => v.renderCirco(app, m[1]))],
  [/^#\/depute\/(PA\d+)$/, (m) => import("./views/depute").then((v) => v.renderDepute(app, m[1]))],
  [/^#\/sources$/, () => import("./views/sources").then((v) => v.renderSources(app))],
  [/^#\/mentions-legales$/, () => import("./views/legal").then((v) => v.renderLegal(app))],
  [/^#\/kit$/, () => import("./views/kit").then((v) => v.renderKit(app))], // design kit: beta and local only (the view checks the host)
  [/^#\/histoire\/([\w-]+)$/, (m) => import("./views/history").then((v) => v.renderElection(app, m[1]))],
  [/^#\/fil$/, () => import("./views/feed").then((v) => v.renderFeed(app))],
  [/^#\/articles$/, () => import("./views/articles").then((v) => v.renderArticles(app))],
  [/^#\/verifications(?:\/([a-z-]+))?$/, (m) => import("./views/verifications").then((v) => v.renderVerifications(app, m[1]))],
  [/^#\/debats(?:\/([a-z0-9-]+))?$/, (m) => import("./views/debates").then((v) => (m[1] ? v.renderDebate(app, m[1]) : v.renderDebates(app)))],
  [/^#\/articles\/([a-z0-9-]+)$/, (m) => import("./views/articles").then((v) => v.renderArticle(app, m[1]))],
  [/^#\/2027$/, () => import("./views/race").then((v) => v.renderRace(app))],
  [/^#\/2027\/voter$/, () => import("./views/vote").then((v) => v.renderVote(app))],
  [/^#\/2027\/comment-ca-marche$/, () => import("./views/explainers").then((v) => v.renderExplainers(app))],
  [/^#\/2027\/calendrier$/, () => import("./views/calendar").then((v) => v.renderCalendar(app))],
  [/^#\/2027\/parrainages$/, () => import("./views/parrainages").then((v) => v.renderParrainages(app))],
  [/^#\/senat(?:\/(\w{2,3}))?$/, (m) => import("./views/senat").then((v) => v.renderSenat(app, m[1]))],
  [/^#\/candidat\/([\w-]+)$/, (m) => import("./views/candidate").then((v) => v.renderCandidate(app, m[1]))],
  [/^#\/senateur\/([\w-]+)$/, (m) => import("./views/senat").then((v) => v.renderSenateur(app, m[1]))],
  [/^#\/elus$/, () => import("./views/elus").then((v) => v.renderElus(app))],
  [/^#\/europe$/, () => import("./views/europe").then((v) => v.renderEurope(app))],
  [/^#\/eurodepute\/(\d+)$/, (m) => import("./views/europe").then((v) => v.renderEurodepute(app, m[1]))],
  [/^#\/explorer(?:\/(\w{2,3}))?$/, (m) => renderExplorer(app, m[1])],
  [/^#\/contributeurs$/, () => import("./views/contributors").then((v) => v.renderContributors(app))],
  [/^#\/ville\/(\w{5})$/, (m) => renderTown(app, m[1])],
  [/^#\/comparer(?:\/(\w{5}))?(?:\/(\w{5}))?$/, (m) => import("./views/compare").then((v) => v.renderCompare(app, m[1], m[2]))],
  [/^#\/classements(?:\/([\w-]+))?(?:\/(\w{5}))?$/, (m) => import("./views/rankings").then((v) => v.renderRankings(app, m[1], m[2]))],
  [/^#\/chiffres$/, () => import("./views/economy").then((v) => v.renderEconomy(app))],
  [/^#\/compte$/, () => import("./views/account").then((v) => v.renderAccount(app))],
  [/^#\/quiz\/citations$/, () => import("./views/quiz-quotes").then((v) => v.renderQuotes(app))],
  // a result's address keeps the answers after the #, which browsers never send to a server (/quiz#r=<code>); the older
  // form (/quiz/<code>) still opens, and is rewritten at once so that it is not copied or sent again
  [/^#\/quiz(?:\/([\w-]+))?$/, (m) => {
    if (m[1]) { history.replaceState(history.state, "", `/quiz#r=${m[1]}`); lastPath = "#/quiz"; lastUrl = location.pathname + location.hash; }
    return import("./views/quiz").then((v) => v.renderQuiz(app, m[1] ?? /^r=([\w-]+)$/.exec(currentRoute().anchor)?.[1]));
  }],
  // section names as paths, so a typed or shared section link lands somewhere
  // (old six-section names included: "la-france" and "france" now live under Data & archives)
  [/^#\/(chez-vous|votre-ville|parlement|eurodeputes|la-france|france|archives|donnees)$/, (m) => redirect({ "chez-vous": homeHref(), "votre-ville": homeHref(), parlement: "#/elus", eurodeputes: "#/europe", "la-france": "#/chiffres", france: "#/chiffres", archives: "#/resultats", donnees: "#/resultats" }[m[1]]!)],
  [/^#\/2027\/(simulateur|programmes|sondages|quiz)$/, (m) => redirect(`#/${m[1]}`)], // guessed paths under the 2027 section
  [/^#\/(budget|simulateur-foyer)$/, () => redirect("#/programmes/melenchon/simulateur")],
  [/^#\/programmes(?:\/theme\/([\w-]+))?$/, (m) => import("./views/programmes-hub").then((v) => v.renderProgrammesHub(app, m[1]))],
  [/^#\/programmes\/melenchon\/simulateur$/, () => import("./views/household").then((v) => v.renderHousehold(app))],
  [/^#\/programmes\/([\w-]+)\/analyse$/, (m) => import("./views/programme-analysis").then((v) => v.renderProgrammeAnalysis(app, m[1]))],
  [/^#\/programmes\/([\w-]+)$/, (m) => import("./views/programme").then((v) => v.renderProgramme(app, m[1]))],
];

// ---------- the reader's own officials (remembered town → its MP, its department → its senators) ----------
const homeHref = () => { const h = getHome(); return h?.code ? `#/ville/${h.code}` : "#/explorer"; };
/** The town's MP when one district covers (nearly) all of it; otherwise none ("Mon député" stays hidden). */
async function findMyMp(code: string) {
  const mp = await resolveMyMp(code);
  if (mp?.id && getHome()?.code === code) renderChrome(split().path);
}

// Information architecture: four sections, organised by what the reader wants to know.
// 1. 2027: the presidential race — who leads, what they propose, how to take part (polls, programmes, simulators,
//    the red/blue feed, the quiz, and how voting, sponsorships and the calendar work).
// 2. Chez vous: the reader's town (remembered), their MP, every town.
// 3. Élus: the MPs (map, composition, discipline, speeches — one page with tabs), finding an MP, the senators,
//    the French members of the European Parliament; #/elus is the section's hub.
// 4. Données et archives: every election since 1848, the shift maps, France in numbers.
// Each page carries a one-line description: the masthead menus and the phone menu say what is behind every link.
// `group` splits a long menu into columns; `minor` keeps a page out of the second-level row (it stays in the menus);
// `sub` is a shorter label for that row; `hi` outlines a section's most important pages in the menus (the
// others stay quieter).
type Item = { href: string; match: RegExp; fr: string; en: string; note?: string; desc?: [string, string]; group?: [string, string]; minor?: boolean; sub?: [string, string]; hi?: boolean };
type Section = Item & { key: string; icon: PixelIcon; short: [string, string]; blurb: [string, string]; children: Item[] };
const NEVER = /$^/;
/** The 2027 pages when the polls are off (lib/election-state.ts): the simulator, the pollsters' grades and the day's brief
 *  leave the menus, the polls page stays and says why it is empty. */
function quietItems(items: Item[]): Item[] {
  if (raceOpen()) return items;
  const off = ["#/simulateur", "#/sondages#point", "#/fil", ...(isSilent() ? ["#/sondages/instituts"] : [])];
  const desc: Record<string, [string, string]> = {
    "#/2027": ["Les candidats et leurs fiches", "The candidates and their profiles"],
    "#/sondages": isSilent() ? ["En pause, comme la loi le demande", "Paused, as the law requires"] : ["Arrêtés depuis le premier tour", "Stopped since the first round"],
  };
  return items.filter((i) => !off.includes(i.href)).map((i) => (desc[i.href] ? { ...i, desc: desc[i.href] } : i));
}
function sections(): Section[] {
  const home = getHome();
  const mine = homeHref();
  const mp = home?.code ? myMp(home.code) : null;
  const RACE: [string, string] = ["Suivre la course", "Follow the race"];
  const PROG: [string, string] = ["Les programmes", "The programs"];
  const VOTE: [string, string] = ["Voter en 2027", "Voting in 2027"];
  const SIM: [string, string] = ["Simuler", "Try it yourself"];
  return [
    {
      key: "2027", icon: "ballot", short: ["2027", "2027"], href: "#/2027", match: /^#\/(2027|sondages|simulateur|fil|quiz|candidat|programmes|articles|verifications|debats)/, fr: "Présidentielle 2027", en: "2027 election",
      blurb: raceOpen() ? ["La présidentielle : qui est en tête, ce qu’ils proposent, comment voter.", "The presidential race: who leads, what they propose, how to vote."]
        : ["La présidentielle : les candidats, ce qu’ils proposent, comment voter.", "The presidential race: the candidates, what they propose, how to vote."],
      children: quietItems([
        { group: RACE, hi: true, href: "#/2027", match: /^#\/(2027$|candidat)/, fr: "La course", en: "The race", desc: ["La prévision, les candidats, leurs fiches", "The forecast, the candidates, their profiles"] },
        { group: RACE, hi: true, href: "#/articles", match: /^#\/articles/, fr: "Articles", en: "Articles", desc: ["Ce qui s’est passé dans la campagne, et pourquoi cela compte", "What happened in the campaign, and why it matters"] },
        { group: RACE, href: "#/verifications", match: /^#\/(verifications|debats)/, fr: "Vérifié", en: "Fact-checks", desc: ["Ce que disent les candidats en matinale et en débat, vérifié", "What the candidates say on air, checked"] },
        { group: RACE, href: "#/sondages", match: /^#\/sondages$/, fr: "Sondages et marchés", en: "Polls and markets", desc: ["Chaque sondage, et ce que parient les marchés", "Every poll, and what the markets are betting"] },
        { group: RACE, href: "#/sondages/instituts", match: /^#\/sondages\/instituts/, fr: "Les instituts notés", en: "Pollsters graded", sub: ["Instituts", "Pollsters"], desc: ["De A+ à F, sur leurs sondages passés face aux résultats", "A+ to F, on their past polls against the results"] },
        { group: RACE, href: "#/sondages#point", match: NEVER, minor: true, fr: "Le point du jour", en: "Today’s brief", desc: ["Ce qui a bougé en 24 heures, et pourquoi peut-être", "What moved in 24 hours, and perhaps why"] },
        ...(FEED_ON ? [{ group: RACE, href: "#/fil", match: /^#\/fil/, fr: "Fil rouge, fil bleu", en: "Red feed, blue feed", desc: ["L’actualité vue de gauche et de droite", "The news as left and right see it"] as [string, string] }] : []),
        { group: RACE, href: "#/2027/calendrier", match: /^#\/2027\/calendrier/, fr: "Calendrier de la campagne", en: "Campaign calendar", sub: ["Calendrier", "Calendar"], desc: ["Les dates clés jusqu’au second tour", "Key dates up to the runoff"] },
        { group: RACE, href: "#/2027/parrainages", match: /^#\/2027\/parrainages/, minor: true, fr: "Les parrainages", en: "Sponsorships", desc: ["Les 500 signatures d’élus pour être candidat", "The 500 officials’ signatures needed to run"] },
        { group: PROG, hi: true, href: "#/programmes", match: /^#\/programmes(\/theme\/[\w-]+)?$/, fr: "Les programmes", en: "Programs", desc: ["Tous les candidats, de la gauche à la droite", "Every candidate, from left to right"] },
        { group: PROG, href: "#/programmes#comparer", match: NEVER, minor: true, fr: "Comparer par thème", en: "Compare by theme", desc: ["Sur le même sujet, qui propose quoi", "On the same subject, who proposes what"] },
        { group: PROG, href: "#/programmes#couts", match: NEVER, minor: true, fr: "Ce que ça coûte", en: "What it costs", desc: ["Le chiffre du parti, celui des instituts", "The party’s figure and the institutes’"] },
        { group: PROG, href: "#/programmes#droit", match: NEVER, minor: true, fr: "Droit et faisabilité", en: "Law and feasibility", desc: ["Constitution, droit européen, majorités", "Constitution, EU law, majorities"] },
        { group: VOTE, hi: true, href: "#/2027/voter", match: /^#\/2027\/voter/, fr: "Comment voter", en: "How to vote", desc: ["S’inscrire, voter par procuration, trouver son bureau", "Registering, proxy votes, your polling station"] },
        { group: VOTE, href: "#/2027/comment-ca-marche", match: /^#\/2027\/comment-ca-marche/, minor: true, fr: "Comment ça marche", en: "How it works", desc: ["L’élection présidentielle expliquée, étape par étape", "The presidential election explained, step by step"] },
        { group: VOTE, hi: true, href: "#/quiz", match: /^#\/quiz/, fr: "Le quiz : qui vous ressemble ?", en: "The quiz: who is closest to you?", sub: ["Le quiz", "The quiz"], desc: ["Le député et le candidat les plus proches de vos réponses", "The MP and candidate closest to your answers"] },
        { group: SIM, hi: true, href: "#/simulateur", match: /^#\/simulateur/, fr: "Simulateur de second tour", en: "Second-round simulator", sub: ["Simulateur de second tour", "Runoff simulator"], desc: ["Composez votre second tour, report de voix par report", "Build your own runoff, vote transfer by transfer"] },
        { group: SIM, href: "#/programmes/melenchon/simulateur", match: /^#\/programmes\/[\w-]+\/simulateur/, fr: "Votre budget selon un programme", en: "Your budget under a program", sub: ["Votre budget", "Your budget"], desc: ["L’effet d’un programme sur le budget de votre foyer", "A program’s effect on your household budget"] },
      ]),
    },
    {
      key: "chez-vous", icon: "home", short: ["Ma commune", "My town"], href: mine, match: /^#\/(explorer|ville|comparer|classements)/, fr: "Ma commune", en: "My town",
      blurb: ["Votre commune, votre député, et comment elle se compare.", "Your town, your MP, and how it compares."],
      children: [
        ...(home?.code ? [{ hi: true, href: mine, match: new RegExp(`^#\\/ville\\/${home.code}$`), fr: "Ma commune", en: "My town", note: home.commune ?? home.code }] : []),
        ...(mp?.id ? [{ href: `#/depute/${mp.id}`, match: NEVER, fr: "Mon député", en: "My MP", note: mp.name }] : []),
        { href: home?.code ? `#/comparer/${home.code}` : "#/comparer", match: /^#\/comparer/, fr: "Comparer deux communes", en: "Compare two towns", desc: ["Votre commune face à une autre : revenus, sécurité, finances", "Your town against another: income, safety, finances"] },
        { href: "#/classements", match: /^#\/classements/, fr: "Classements des communes", en: "Town rankings", desc: ["Qualité de vie, revenus, sécurité, contributeurs nets : chaque commune classée", "Quality of life, income, safety, net contributors: every town ranked"] },
        { hi: !home?.code, href: "#/explorer", match: home?.code ? new RegExp(`^#\\/(explorer|ville\\/(?!${home.code}$))`) : /^#\/(explorer|ville)/, fr: "Toutes les communes", en: "Every town", desc: ["Maire, conseil, écoles, sécurité, quartiers : 34 920 communes", "Mayor, council, schools, safety, neighbourhoods: 34,920 towns"] },
      ],
    },
    {
      key: "elus", icon: "parliament", short: ["Élus", "Officials"], href: "#/elus", match: /^#\/(assemblee|elus|circo|depute|senat|senateur|europe|eurodepute)/, fr: "Les élus", en: "Elected officials",
      blurb: ["Députés, sénateurs, eurodéputés : leurs votes et leurs mots.", "MPs, senators, MEPs: how they vote and what they say."],
      children: [
        { hi: true, href: "#/assemblee", match: /^#\/(assemblee(\/(\w{2,3}|composition|loyaute|themes))?$|circo\/)/, fr: "Les députés", en: "The MPs", desc: ["La carte, qui ils sont, comment ils votent, ce qu’ils disent", "The map, who they are, how they vote, what they say"] },
        { hi: true, href: "#/assemblee/deputes", match: /^#\/(assemblee\/deputes|depute\/)/, fr: "Trouver un député", en: "Find an MP", desc: ["Chercher un député, par nom ou par groupe", "Find an MP by name or group"] },
        { href: "#/senat", match: /^#\/(senat|senateur)/, fr: "Les sénateurs", en: "Senators", desc: ["Les 348 sénateurs, leurs votes, ce qu’ils disent", "The 348 senators, their votes, what they say"] },
        ...(home?.dep ? [{ href: `#/senat/${home.dep}`, match: NEVER, minor: true, fr: "Mes sénateurs", en: "My senators", note: home.depName }] : []),
        { href: "#/europe", match: /^#\/(europe|eurodepute)/, fr: "Les eurodéputés", en: "MEPs", desc: ["Les élus français au Parlement européen : votes et discours", "France’s members of the European Parliament: votes and speeches"] },
      ],
    },
    {
      key: "archives", icon: "archive", short: ["Résultats", "Results"], href: "#/resultats", match: /^#\/(resultats|histoire|presidentielle|chiffres)/, fr: "Résultats et histoire", en: "Results & history",
      blurb: ["Chaque élection depuis 1848, et le pays en chiffres.", "Every election since 1848, and the country in numbers."],
      children: [
        { hi: true, href: "#/resultats", match: /^#\/(resultats(\/presidentielles)?$|histoire)/, fr: "Toutes les élections depuis 1848", en: "Every election since 1848", desc: ["Résultats, cartes, annonces filmées", "Results, maps, filmed announcements"] },
        { href: "#/resultats/presidentielle-2022", match: /^#\/resultats\/presidentielle-2022/, fr: "Présidentielle 2022", en: "2022 presidential", desc: ["Les sondages face au résultat", "The polls against the result"] },
        { href: "#/resultats/legislatives-2024", match: /^#\/resultats\/legislatives-2024/, fr: "Législatives 2024", en: "2024 legislative", desc: ["Circonscription par circonscription", "District by district"] },
        { href: "#/resultats/bascules", match: /^#\/resultats\/bascules/, fr: "Cartes des bascules", en: "Shift maps", desc: ["Où la France a glissé à gauche, à droite", "Where France moved left, and right"] },
        { hi: true, href: "#/chiffres", match: /^#\/chiffres/, fr: "La France en chiffres", en: "France in numbers", desc: ["Dette, emploi, prix, déficit", "Debt, jobs, prices, deficit"] },
        { href: "#/chiffres#depuis", match: NEVER, minor: true, fr: "La dette en direct", en: "The debt, live", desc: ["Le compteur, président par président", "The counter, president by president"] },
      ],
    },
  ];
}

/** Where to go next from each part of the site, so no page is a dead end. */
function nextSteps(path: string) {
  const home = getHome();
  const mine = home?.code ? { href: `#/ville/${home.code}`, fr: `Votre commune, ${home.commune ?? ""}`, en: `Your town, ${home.commune ?? ""}` } : { href: "#/explorer", fr: "Trouver votre commune", en: "Find your town" };
  const open = raceOpen(); // no way in to the polls or the simulator while they are off
  const race = open ? { href: "#/2027", fr: "Où en est la présidentielle 2027", en: "Where the 2027 race stands" } : { href: "#/2027", fr: "Les candidats à la présidentielle 2027", en: "The candidates in the 2027 presidential election" };
  const simulator = { href: "#/simulateur", fr: "Le simulateur de second tour", en: "The second-round simulator" };
  const budget = { href: "#/programmes/melenchon/simulateur", fr: "Votre budget selon un programme", en: "Your budget under a program" };
  const vote = { href: "#/2027/voter", fr: "Comment voter en 2027", en: "How to vote in 2027" };
  const how = { href: "#/2027/comment-ca-marche", fr: "Comment marche la présidentielle", en: "How the presidential election works" };
  const cal = { href: "#/2027/calendrier", fr: "Le calendrier de la campagne", en: "The campaign calendar" };
  const polls = open ? { href: "#/sondages", fr: "Tous les sondages et les marchés", en: "Every poll and market" } : vote;
  const sim = open ? simulator : cal;
  const mps = { href: "#/assemblee", fr: "Les députés et leurs votes", en: "The MPs and their votes" };
  const words = { href: "#/assemblee/themes", fr: "Ce que disent les députés en séance", en: "What MPs say in the chamber" };
  const hist = { href: "#/resultats", fr: "Toutes les élections depuis 1848", en: "Every election since 1848" };
  const feed = { href: "#/fil", fr: "Ce que disent la gauche et la droite aujourd’hui", en: "What left and right are saying today" };
  const quiz = { href: "#/quiz", fr: "Le quiz : qui vous ressemble ?", en: "The quiz: who is closest to you?" };
  const progs = { href: "#/programmes", fr: "Comparer les programmes des candidats", en: "Compare the candidates’ programs" };
  const byTheme = { href: "#/programmes#comparer", fr: "Sur le même sujet, qui propose quoi", en: "On the same subject, who proposes what" };
  const france = { href: "#/chiffres", fr: "La France en chiffres", en: "France in numbers" };
  const shifts = { href: "#/resultats/bascules", fr: "Les cartes des bascules gauche-droite", en: "The left–right shift maps" };
  const pick = /^#\/(ville|explorer|comparer|classements)/.test(path) ? [race, mps, quiz]
    : /^#\/(circo|depute|assemblee|elus|senat|senateur|europe|eurodepute)/.test(path) ? [mine, /themes/.test(path) && FEED_ON ? feed : words, race]
    : /^#\/quiz/.test(path) ? [race, progs, mps]
    : /^#\/programmes$/.test(path) ? [race, quiz, mps]
    : /^#\/programmes\/[\w-]+\/simulateur/.test(path) ? [byTheme, sim, vote]
    : /^#\/programmes\//.test(path) ? [byTheme, budget, race]
    : /^#\/candidat/.test(path) ? [progs, polls, quiz]
    : /^#\/2027\/voter/.test(path) ? [cal, how, mine]
    : /^#\/2027\/parrainages/.test(path) ? [race, cal, how]
    : /^#\/2027\//.test(path) ? [vote, race, progs]
    : /^#\/2027$/.test(path) ? [progs, vote, quiz]
    : /^#\/(2027|sondages|simulateur)/.test(path) ? [progs, /simulateur/.test(path) ? polls : sim, quiz]
    : /^#\/fil/.test(path) ? [race, mps, mine]
    : /^#\/articles/.test(path) ? [race, polls, progs]
    : /^#\/resultats\/bascules/.test(path) ? [france, hist, mine]
    : /^#\/(resultats|histoire)/.test(path) ? [race, shifts, mine]
    : /^#\/chiffres/.test(path) ? [race, shifts, mine]
    : null;
  if (!pick) return "";
  const label = L("Ailleurs sur Third Estate", "Elsewhere on Third Estate");
  return `<nav class="next-steps" aria-label="${label}"><p>${label}</p><ul>${pick.map((x) => `<li><a href="${x.href}">${esc(L(x.fr, x.en))}<span aria-hidden="true">→</span></a></li>`).join("")}</ul></nav>`;
}

const split = currentRoute;

const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const caret = `<svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true" shape-rendering="crispEdges" fill="currentColor"><rect x="1" y="3" width="8" height="1"/><rect x="2" y="4" width="6" height="1"/><rect x="3" y="5" width="4" height="1"/><rect x="4" y="6" width="2" height="1"/></svg>`;
// The 2027 menu also lists the candidates' programmes, by surname: loaded once, after first paint.
let progNames: { slug: string; candidate: string }[] | null = null;
let progAsked = false;
function loadProgNames() {
  if (progAsked) return;
  progAsked = true;
  const last = (n: string) => n.split(" ").slice(-1)[0];
  fetchJson<{ programmes: { slug: string; candidate: string }[] }>("/data/programmes/index.json")
    .then((d) => { progNames = d.programmes.map((p) => ({ slug: p.slug, candidate: p.candidate })).sort((a, b) => last(a.candidate).localeCompare(last(b.candidate), "fr")); renderChrome(split().path); })
    .catch(() => { /* the menu simply has no candidate list */ });
}
const sheet = document.createElement("dialog");
sheet.className = "menu-sheet";
sheet.id = "menu-sheet";
document.body.append(sheet);
const closeSheet = () => { if (sheet.open) sheet.close(); };

function renderChrome(path: string) {
  const SECTIONS = sections();
  const current = SECTIONS.find((s) => s.match.test(path));
  const home = getHome();
  if (home?.code && !myMp(home.code)) setTimeout(() => void findMyMp(home.code!), 1200);
  if (!progAsked) setTimeout(loadProgNames, 600);
  const candLinks = (cls: string) => (progNames?.length ? `<div class="${cls}"><p>${L("Programme par candidat", "Platform by candidate")}</p><div>${progNames.map((p) => `<a href="#/programmes/${esc(p.slug)}"${path === `#/programmes/${p.slug}` ? ` aria-current="page"` : ""}>${esc(p.candidate)}</a>`).join("")}</div></div>` : "");
  const itemLink = (c: Item) => `<a href="${c.href}"${c.hi ? ` class="is-key"` : ""}${c.match.test(path) ? ` aria-current="page"` : ""}><span>${esc(L(c.fr, c.en))}</span>${c.note ? `<small class="nm-note">${esc(c.note)}</small>` : c.desc ? `<small>${esc(L(...c.desc))}</small>` : ""}</a>`;

  // a section's pages, in columns when they carry a group (2027), each under its heading
  const groupsOf = (s: Section) => {
    const out: { head: [string, string] | null; items: Item[] }[] = [];
    for (const c of s.children) {
      const last = out[out.length - 1];
      if (last && last.head === (c.group ?? null)) last.items.push(c);
      else out.push({ head: c.group ?? null, items: [c] });
    }
    return out;
  };
  const isGrouped = (s: Section) => s.children.some((c) => c.group);
  const withCands = (s: Section) => s.key === "2027";
  const menuBody = (s: Section) => isGrouped(s)
    ? `<div class="nm-body"><div class="nm-groups">${groupsOf(s).map((g) => `<div class="nm-group">${g.head ? `<p>${esc(L(...g.head))}</p>` : ""}<ul>${g.items.map((c) => `<li>${itemLink(c)}</li>`).join("")}</ul></div>`).join("")}</div>${withCands(s) ? candLinks("nm-extra") : ""}</div>`
    : `<ul>${s.children.map((c) => `<li>${itemLink(c)}</li>`).join("")}</ul>`;

  // masthead: four sections, each a link plus a disclosure button for its menu (a panel: what the section is, then its pages)
  nav.innerHTML = `<ul class="nav-list">${SECTIONS.map((s, n) => `<li class="nav-item${s === current ? " active" : ""}">
      <a class="nav-top" href="${s.href}"${s === current ? ` aria-current="true"` : ""}>${L(s.fr, s.en)}</a>
      <button type="button" class="nav-caret" aria-expanded="false" aria-controls="nm-${s.key}"><span class="sr-only">${L(`Menu ${s.fr}`, `${s.en} menu`)}</span>${caret}</button>
      <div class="nav-menu${isGrouped(s) ? " is-grouped" : ""}" id="nm-${s.key}"><div class="nm-in">
        <div class="nm-lead">${pixelIcon(s.icon, 36)}<span class="nm-idx">0${n + 1}/0${SECTIONS.length}</span><b>${L(s.fr, s.en)}</b><p>${esc(L(...s.blurb))}</p></div>
        ${menuBody(s)}
      </div></div>
    </li>`).join("")}</ul>`;

  // phones and small tablets: the four sections and a Menu button in a bottom tab bar; the menu sheet has everything
  tabbar.innerHTML = SECTIONS.map((s) => `<a href="${s.href}"${s === current ? ` aria-current="true" class="active"` : ""}>${pixelIcon(s.icon, 24)}<span>${L(...s.short)}</span></a>`).join("")
    + `<button type="button" id="menu-btn" aria-haspopup="dialog" aria-controls="menu-sheet">${pixelIcon("menu", 24)}<span>Menu</span></button>`;
  sheet.setAttribute("aria-label", L("Menu du site", "Site menu"));
  sheet.innerHTML = `<div class="ms-box">
    <header class="ms-head"><span class="ms-brand" aria-label="Third Estate">${foxSvg(32, true)}${wordmarkSvg(3)}</span><button type="button" class="ms-close" data-ms="close" aria-label="${L("Fermer le menu", "Close the menu")}">${pixelIcon("close", 24)}</button></header>
    <div class="ms-tools">
      <button type="button" data-ms="search">${pixelIcon("search", 12)}<span>${L("Rechercher une commune, un élu, un mot", "Search a town, an official, a word")}</span></button>
      <a class="ms-quiz" href="#/compte">${L("Mon profil citoyen", "My civic profile")}</a><a class="ms-quiz" href="#/quiz">${L("Le quiz : qui vous ressemble ?", "The quiz: who is closest to you?")}</a>
    </div>
    <nav class="ms-nav" aria-label="${L("Rubriques", "Sections")}">${SECTIONS.map((s, n) => `<details${s === current || (!current && n === 0) ? " open" : ""}>
        <summary>${pixelIcon(s.icon, 24)}<span><b>${L(s.fr, s.en)}</b><small>${esc(L(...s.blurb))}</small></span>${caret}</summary>
        <div class="ms-links">${groupsOf(s).map((g) => `${g.head ? `<p class="ms-group">${esc(L(...g.head))}</p>` : ""}${g.items.map(itemLink).join("")}`).join("")}${withCands(s) ? candLinks("ms-extra") : ""}</div>
      </details>`).join("")}</nav>
    <footer class="ms-foot"><a href="#/">${L("Accueil", "Home")}</a><a href="#/sources">${L("Sources et méthode", "Sources & method")}</a><a href="#/mentions-legales">${L("Mentions légales", "Legal notice")}</a><a href="#/mentions-legales#contact">${L("Nous écrire", "Contact us")}</a><button type="button" data-ms="lang">${getLang() === "fr" ? "English" : "Français"}</button></footer>
  </div>`;

  const sub = document.getElementById("subnav")!;
  sub.hidden = !current;
  sub.setAttribute("aria-label", current ? L(`Rubrique ${current.fr}`, `${current.en} section`) : "");
  sub.innerHTML = current ? `<div><span class="sub-k">${pixelIcon(current.icon, 12)}${L(current.fr, current.en)}</span>${current.children.filter((c) => !c.minor || c.match.test(path)).map((c) => `<a href="${c.href}"${c.match.test(path) ? ` class="active" aria-current="page"` : ""}>${esc(L(...(c.sub ?? [c.fr, c.en])))}</a>`).join("")}</div>` : "";
  // phones: the row scrolls sideways; bring the current page's link into view without moving the page
  const row = sub.firstElementChild as HTMLElement | null, on = sub.querySelector<HTMLElement>("a.active");
  if (row && on && row.scrollWidth > row.clientWidth) row.scrollLeft = Math.max(0, on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2);

  searchBtn.innerHTML = `${pixelIcon("search", 12)}<span class="sb-label">${L("Rechercher", "Search")}</span>`;
  searchBtn.setAttribute("aria-label", L(`Rechercher (${isMac ? "Cmd" : "Ctrl"}+K)`, `Search (${isMac ? "Cmd" : "Ctrl"}+K)`));
  quizBtn.innerHTML = `<span class="q-long">${L("Le quiz : qui vous ressemble ?", "The quiz: who is closest to you?")}</span><span class="q-short">Quiz</span>`;
  quizBtn.toggleAttribute("aria-current", /^#\/quiz/.test(path));
  paintThemeBtn();
  const me = signedInUser();
  acctBtn.innerHTML = `${pixelIcon("star", 12)}<span class="sb-label">${me ? L("Mon espace", "My space") : L("Mon profil", "My profile")}</span>`;
  acctBtn.title = me ? L("Mon espace", "My space") : L("Mon profil", "My profile");
  acctBtn.setAttribute("aria-label", me ? L("Mon espace : profil et compte", "My space: profile and account") : L("Mon profil citoyen", "My civic profile"));
  acctBtn.toggleAttribute("aria-current", /^#\/compte/.test(path));
  langBtn.innerHTML = getLang() === "fr"
    ? `<span class="flag" aria-hidden="true">${UK_FLAG}</span><span class="l-short">EN</span>`
    : `<span class="flag" aria-hidden="true">${FR_FLAG}</span><span class="l-short">FR</span>`;
  langBtn.setAttribute("aria-label", getLang() === "fr" ? "Switch to English" : "Passer en français");
  skip.textContent = L("Aller au contenu", "Skip to content");
  toTop.setAttribute("aria-label", L("Haut de page", "Back to top"));

  footer.innerHTML = `<div class="foot-strip" aria-hidden="true"></div><div class="foot">
    <div class="foot-id"><a class="brand" href="#/" aria-label="Third Estate">${foxSvg(64, true)}${wordmarkSvg(3)}</a>
      <p>${L("Données électorales françaises, de la commune à l’Élysée. Sources publiques, méthode ouverte.", "French election data, from your town hall to the Élysée. Public sources, open method.")}</p>
      <p class="foot-quote">${L("« Qu’est-ce que le tiers état ? Tout. Qu’a-t-il été jusqu’à présent dans l’ordre politique ? Rien. Que demande-t-il ? À y devenir quelque chose. »", "“What is the Third Estate? Everything. What has it been until now in the political order? Nothing. What does it ask? To become something.”")} <span>Sieyès, 1789</span></p></div>
    <nav class="foot-map" aria-label="${L("Plan du site", "Site map")}">${SECTIONS.map((s) => `<div${isGrouped(s) ? ` class="foot-wide"` : ""}><a class="foot-h" href="${s.href}">${pixelIcon(s.icon, 12)}${L(s.fr, s.en)}</a>${isGrouped(s)
        ? `<div class="foot-cols">${groupsOf(s).map((g) => `<div>${g.head ? `<span class="foot-g">${esc(L(...g.head))}</span>` : ""}${g.items.map((c) => `<a href="${c.href}">${esc(L(c.fr, c.en))}</a>`).join("")}</div>`).join("")}</div>`
        : s.children.map((c) => `<a href="${c.href}">${esc(L(c.fr, c.en))}</a>`).join("")}</div>`).join("")}
      <div><span class="foot-h">${L("Le site", "About")}</span><a href="#/sources">${L("Sources et méthode", "Sources & method")}</a><a href="#/mentions-legales">${L("Mentions légales, vos données", "Legal notice, your data")}</a><a href="#/compte">${L("Votre profil, votre compte", "Your profile, your account")}</a><a href="#/mentions-legales#contact">${L("Nous écrire", "Contact us")}</a><a href="mailto:contact@thirdestate.fr">contact@thirdestate.fr</a></div></nav>
    <p class="foot-legal">${L("Aucun cookie, aucun suivi individuel.", "No cookies, no individual tracking.")} <a href="#/mentions-legales#cookies">${L("Pourquoi il n’y a pas de bandeau", "Why there is no banner")}</a></p>
    <p class="foot-legal">© ${new Date().getFullYear()} Third Estate. ${L("Données compilées : reprise non commerciale libre avec la mention « Source : Third Estate (thirdestate.fr) » et un lien.", "Compiled data: free non-commercial reuse with the credit “Source: Third Estate (thirdestate.fr)” and a link.")} <a href="#/mentions-legales#droits">${L("Conditions", "Terms")}</a></p>
  </div>`;
}

// ---------- phone menu sheet: opened from the tab bar, closed by a link, the close button, Esc or the backdrop ----------
tabbar.addEventListener("click", (e) => { if ((e.target as Element).closest("#menu-btn") && !sheet.open) sheet.showModal(); });
sheet.addEventListener("click", (e) => {
  const el = e.target as Element;
  const act = el.closest<HTMLElement>("[data-ms]")?.dataset.ms;
  if (el === sheet || act === "close" || el.closest("a")) return closeSheet();
  if (act === "search") { closeSheet(); openSearch(document.getElementById("menu-btn")); }
  if (act === "lang") { closeSheet(); langBtn.click(); }
});
window.addEventListener("hashchange", closeSheet);

// ---------- scroll: a pixel progress bar under the masthead, a back-to-top button, the masthead's shadow ----------
const progress = document.createElement("div");
progress.className = "scroll-px";
progress.setAttribute("aria-hidden", "true");
progress.innerHTML = "<i></i>";
document.querySelector(".topbar")!.append(progress);
const toTop = document.createElement("button");
toTop.type = "button";
toTop.className = "to-top";
toTop.innerHTML = pixelIcon("up", 24);
toTop.hidden = true;
document.body.append(toTop);
toTop.addEventListener("click", () => { window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); app.focus({ preventScroll: true }); });
let scrollQueued = false;
function onScroll() {
  scrollQueued = false;
  const max = document.documentElement.scrollHeight - innerHeight;
  const p = max > 40 ? Math.min(1, scrollY / max) : 0;
  // 40 steps: the bar advances block by block, like the mark's pixels
  (progress.firstElementChild as HTMLElement).style.width = `${(Math.round(p * 40) / 40) * 100}%`;
  document.documentElement.classList.toggle("is-scrolled", scrollY > 8);
  toTop.hidden = scrollY < innerHeight * 1.2;
}
window.addEventListener("scroll", () => { if (!scrollQueued) { scrollQueued = true; requestAnimationFrame(onScroll); } }, { passive: true });

// ---------- masthead menus: hover on desktop, the caret button for keyboard and touch ----------
const closeMenus = (except?: Element | null) =>
  nav.querySelectorAll<HTMLElement>(".nav-item.open").forEach((li) => { if (li !== except) { li.classList.remove("open"); li.querySelector(".nav-caret")!.setAttribute("aria-expanded", "false"); } });
nav.addEventListener("click", (e) => {
  const btn = (e.target as Element).closest<HTMLButtonElement>(".nav-caret");
  if (!btn) return;
  const li = btn.closest(".nav-item")!;
  const open = !li.classList.contains("open");
  closeMenus(li);
  li.classList.toggle("open", open);
  btn.setAttribute("aria-expanded", String(open));
  if (open) li.querySelector<HTMLElement>(".nav-menu a")?.focus();
});
nav.addEventListener("keydown", (e) => {
  const li = (e.target as Element).closest(".nav-item");
  if (!li) return;
  if (e.key === "Escape" && li.classList.contains("open")) { closeMenus(); li.querySelector<HTMLElement>(".nav-caret")!.focus(); }
  if ((e.key === "ArrowDown" || e.key === "ArrowUp") && (e.target as Element).closest(".nav-menu")) {
    e.preventDefault();
    const links = [...li.querySelectorAll<HTMLElement>(".nav-menu a")];
    const i = links.indexOf(e.target as HTMLElement);
    links[(i + (e.key === "ArrowDown" ? 1 : -1) + links.length) % links.length]?.focus();
  }
});
document.addEventListener("click", (e) => { if (!(e.target as Element).closest?.(".nav-item.open")) closeMenus(); });
// desktop hover, with intent: a menu opens only from its own trigger (the section link or its caret), after the
// pointer rests there a moment; it stays while the pointer is on the trigger or the panel and closes shortly after
// it leaves both. The item itself spans the masthead's height, so it is not a trigger: grazing the masthead on the
// way to the section bar opens nothing. The links fill the masthead's height (a tall click target), so for hover
// only their middle counts: the bottom 14px, next to the section bar, never opens a menu.
const canHover = matchMedia("(hover: hover) and (min-width: 761px)");
let hoverT = 0, hoverLi: Element | null = null;
const openMenu = (li: Element) => { closeMenus(li); li.classList.add("open"); li.querySelector(".nav-caret")!.setAttribute("aria-expanded", "true"); };
nav.addEventListener("pointermove", (e) => {
  if (e.pointerType !== "mouse" || !canHover.matches) return;
  const t = e.target as Element;
  const trigger = t.closest<HTMLElement>(".nav-top, .nav-caret");
  const r = trigger?.getBoundingClientRect();
  const li = trigger && r && e.clientY > r.top + 8 && e.clientY < r.bottom - 14 ? trigger.closest(".nav-item") : null;
  if (li) {
    if (li.classList.contains("open")) { if (hoverLi) { clearTimeout(hoverT); hoverLi = null; } return; } // showing this one: keep it
    if (li === hoverLi) return; // already waiting on this one
    clearTimeout(hoverT);
    hoverLi = li;
    hoverT = window.setTimeout(() => { hoverLi = null; openMenu(li); }, nav.querySelector(".nav-item.open") ? 60 : 160);
  } else if (!t.closest(".nav-item.open .nav-menu")) {
    if (hoverLi === nav) return;
    clearTimeout(hoverT);
    hoverLi = nav; // waiting to close
    hoverT = window.setTimeout(() => { hoverLi = null; closeMenus(); }, 220);
  } else if (hoverLi) { clearTimeout(hoverT); hoverLi = null; } // inside the open panel: keep it
});
nav.addEventListener("pointerleave", (e) => {
  if (e.pointerType !== "mouse" || !canHover.matches) return;
  clearTimeout(hoverT);
  hoverLi = nav;
  hoverT = window.setTimeout(() => { hoverLi = null; if (!nav.contains(document.activeElement)) closeMenus(); }, 220);
});
nav.addEventListener("focusout", (e) => { const to = e.relatedTarget as Element | null; if (!to || !to.closest(".nav-item.open")) closeMenus(to?.closest(".nav-item")); });
searchBtn.addEventListener("click", () => openSearch(searchBtn));
skip.addEventListener("click", (e) => { e.preventDefault(); app.focus(); app.scrollIntoView(); });
initSearch();

// Sections start visible: no entrance per section. What moves is the data (src/lib/motion.ts).
/** Presentation pass after each render: wide tables scroll inside their own box on small screens. */
function enhance() {
  mergeLocalTabs(); // first, so the kicker check sees the current view in the section bar
  sectionHero();
  onScroll();
  app.querySelectorAll<HTMLTableElement>("table.table").forEach((t) => {
    if (t.parentElement?.classList.contains("table-scroll")) return;
    const box = document.createElement("div");
    box.className = "table-scroll";
    t.replaceWith(box);
    box.append(t);
  });
  sortableTables(app);
  const pg = app.querySelector<HTMLElement>(":scope > .page");
  if (pg) { longRead(pg, split().path); identityStrip(pg); } // contents: rebuilt only if more headings arrive
  // the sticky header rows sit under the masthead and the section bar
  const sub = document.getElementById("subnav");
  document.documentElement.style.setProperty("--sub-h", `${sub && !sub.hidden ? sub.offsetHeight : 0}px`);
}
/**
 * Inner pages open with a paper headline strip (the dark band is the homepage's alone): crumbs, a short kicker,
 * the headline in ink as written, the dek, then the content. The strip is a plain wrapper (`.sec-hero`, kept as
 * the hook for the contents rail and the identity strip); nothing in it animates.
 */
function sectionHero() {
  const page = app.querySelector<HTMLElement>(":scope > .page");
  if (!page || page.classList.contains("home") || page.dataset.hx) return;
  const kids = [...page.children];
  let i = 0;
  const band: Element[] = [];
  if (kids[i]?.matches(".crumbs")) band.push(kids[i++]);
  if (!kids[i]?.matches(".page-head, .mp-head, .town-hero")) return;
  band.push(kids[i]);
  page.dataset.hx = "1";
  const box = document.createElement("div");
  box.className = "sec-hero";
  const inner = document.createElement("div");
  inner.className = "sec-hero-in";
  box.append(inner);
  band[0].before(box);
  inner.append(...band);
  trimKicker(inner);
}

/**
 * A kicker only says what nothing else on screen says. Parts of it that repeat the crumbs, the section bar
 * (the section's name, blurb and pages) or the headline are dropped; an empty kicker goes.
 * Only plain-text kickers are trimmed piece by piece; one holding markup (a party chip) goes only if it all repeats.
 */
function trimKicker(strip: HTMLElement) {
  const k = strip.querySelector<HTMLElement>(".eyebrow");
  if (!k || k.closest("h1")) return; // inside the headline it names the page's subject: it stays
  const words = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !STOP.has(w));
  const cur = sections().find((s) => s.match.test(split().path));
  const sub = document.getElementById("subnav");
  const ctx = words([
    strip.querySelector(".crumbs")?.textContent, strip.querySelector("h1")?.textContent,
    cur ? `${cur.fr} ${cur.en} ${L(...cur.blurb)}` : "",
    sub && !sub.hidden ? sub.textContent : "",
  ].join(" "));
  const said = (part: string) => words(part).every((w) => ctx.some((c) => c.startsWith(w.slice(0, 6))));
  if (k.children.length) { if (said(k.textContent ?? "")) k.remove(); return; }
  const parts = (k.textContent ?? "").split(/\s+·\s+|,\s+/).map((p) => p.trim()).filter(Boolean);
  const keep = parts.filter((p) => !said(p));
  if (!keep.length) k.remove();
  else if (keep.length < parts.length) k.textContent = keep.join(" · ");
}
const STOP = new Set(["les", "des", "une", "aux", "par", "pour", "sur", "dans", "the", "and", "for", "with"]);

/**
 * One local bar, not two rows: a page's own view links (`.page-tabs`, e.g. the Assemblée's map / who they are /
 * toeing the line…) move into the sticky section bar, nested right after the section page they belong to.
 * A view that is already a page of the section (Find an MP) stays where the section bar has it.
 */
let mergedTabs: Element | null = null;
function mergeLocalTabs() {
  const sub = document.getElementById("subnav");
  const row = sub?.firstElementChild as HTMLElement | null;
  // a page's own link row: the Assemblée's views (.page-tabs), or a tab row of links in the page head (Résultats)
  const tabs = app.querySelector<HTMLElement>(":scope > .page .page-tabs, :scope > .page .page-head nav.tabs:has(a[href^='#/'], a[href^='/'])");
  if (tabs && tabs === mergedTabs && sub?.querySelector(".sub-tabs")) return; // already merged for this render
  mergedTabs = tabs;
  sub?.querySelector(".sub-tabs")?.remove();
  sub?.classList.remove("has-tabs");
  if (!sub || !row || !tabs) return;
  const owner = row.querySelector<HTMLAnchorElement>("a.active");
  if (!owner) return;
  const key = (a: Element) => hrefKey(a.getAttribute("href"));
  const known = new Set([...row.querySelectorAll<HTMLAnchorElement>("a")].map(key));
  // a row that only repeats the section bar's links is dropped, not merged
  if ([...tabs.querySelectorAll<HTMLAnchorElement>("a")].every((a) => known.has(key(a)))) { tabs.hidden = true; return; }
  const views = [...tabs.querySelectorAll<HTMLAnchorElement>("a")].filter((a) => !known.has(key(a)) || key(a) === key(owner));
  if (views.length < 2) return;
  const group = document.createElement("span");
  group.className = "sub-tabs";
  group.setAttribute("role", "list");
  for (const a of views) {
    const c = a.cloneNode(true) as HTMLAnchorElement;
    c.setAttribute("role", "listitem");
    if (key(a) === key(owner) && !a.hasAttribute("aria-current")) c.removeAttribute("aria-current");
    group.append(c);
  }
  owner.after(group);
  sub.classList.add("has-tabs");
  tabs.hidden = true;
  const on = group.querySelector<HTMLElement>("[aria-current]");
  if (on && row.scrollWidth > row.clientWidth) row.scrollLeft = Math.max(0, on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2);
}

let queued = false;
const enhancer = new MutationObserver(() => {
  if (queued) return;
  queued = true;
  queueMicrotask(() => { queued = false; enhance(); });
});
enhancer.observe(app, { childList: true, subtree: true });

/** A new, empty page element for this navigation. A view writes into the element it was given, often after its own
 *  loads: a page left behind while still loading then finishes in an element that is no longer on screen, instead of
 *  painting over the page the reader has moved to. */
function freshHost() {
  const old = app;
  app = old.cloneNode(false) as HTMLElement;
  old.replaceWith(app);
  old.replaceChildren(); // loops that look for their own parts in the page they belong to find nothing, and stop
  enhancer.observe(app, { childList: true, subtree: true });
  candPainter.observe(app, { childList: true, subtree: false });
  watchMotion(app);
}

/** While a page's data loads: the fox assembles pixel by pixel (diagonal sweep), over a row of marching blocks. */
const loaderHtml = () => `<div class="pad px-loading" role="status"><svg class="fox" viewBox="0 0 16 16" width="96" height="96" shape-rendering="crispEdges" aria-hidden="true">${foxCells(false).map((c) => `<rect x="${c.x}" y="${c.y}" width="1" height="1" fill="${c.fill}" style="animation-delay:${(c.x + c.y) * 22}ms"/>`).join("")}</svg><p class="muted">${t().loading}</p><i aria-hidden="true"></i></div>`;

let lastPath = "";
async function route() {
  const { path, anchor } = split();
  // in-page anchor on the same page: just scroll
  // (a scenario anchor, #scenario-<key>, or a quiz result, #r=<code>, is page state, not a place: it re-renders)
  const place = anchor && !/^(scenario-|r=)/.test(anchor);
  if (path === lastPath && place) returnTo = null;
  if (path === lastPath && place) return document.getElementById(anchor)?.scrollIntoView({ behavior: "smooth" });
  const firstRender = !lastPath;
  lastPath = path;
  // the first page just appears (the fox is assembling); later ones cross over with the masthead held still
  return firstRender ? render(path, anchor) : pageTransition(() => render(path, anchor));
}
// A tab opened before a deploy still runs the old bundle, whose lazily loaded pages no longer exist on the
// server (404). Reload once to pick up the new version; the sessionStorage stamp stops a reload loop if the
// file is genuinely missing.
const STALE_KEY = "te-stale-reload";
function reloadForNewVersion(err: unknown) {
  if (!/dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(String((err as Error)?.message ?? err))) return false;
  try {
    const last = Number(sessionStorage.getItem(STALE_KEY) ?? 0);
    if (Date.now() - last < 30_000) return false;
    sessionStorage.setItem(STALE_KEY, String(Date.now()));
  } catch { return false; }
  location.reload();
  return true;
}
window.addEventListener("vite:preloadError", (e) => { if (reloadForNewVersion((e as Event & { payload?: unknown }).payload)) e.preventDefault(); });
/** The page served for this address (scripts/prerender.mjs), until the app has drawn its own. */
const servedPage = () => {
  const p = app.querySelector<HTMLElement>(":scope > .prerendered");
  return p && "polls" in p.dataset && servedTooOld() ? null : p; // what it says of the polls is out of date (hidden by styles/quiet.css)
};
/** The addresses whose whole content is off for now, and the title of what stands there instead (views/quiet.ts). */
function quietPage(path: string) {
  if (raceOpen()) return null;
  return path === "#/2027" ? "race" : path === "#/sondages" ? "polls" : /^#\/simulateur/.test(path) ? "simulator"
    : !isSilent() ? null : path === "#/sondages/instituts" ? "pollsters" : path === "#/fil" ? "feed" : null;
}
let renderSeq = 0;
async function render(path: string, anchor: string | undefined) {
  // A view transition runs its update on the next painted frame, so a quick second navigation (or a
  // background tab) can leave an older render queued: drop it if the address has moved on since.
  if (split().path !== path) return;
  const seq = ++renderSeq;
  renderChrome(path);
  for (const [re, fn] of routes) {
    const m = path.match(re);
    if (m) {
      foxLeave(); // the pet fox of the previous page goes with it
      // the page came with its text (search engines read the same one): it stays up while the data loads, so nothing
      // is erased and nothing jumps
      if (!servedPage()) { freshHost(); app.innerHTML = loaderHtml(); }
      foxBusy(true);
      try {
        const quiet = quietPage(path);
        // a page that asks for poll figures during a silence and has nothing else to show gets the notice too
        await (quiet ? renderQuiet(app, quiet) : Promise.resolve(fn(m)).catch((err) => { if (err instanceof SilenceError) return renderQuiet(app, "polls"); throw err; }));
        if (seq !== renderSeq) return; // a newer navigation took over while this one loaded
        foxVisit(); // now and then the fox drops by (the homepage mounts its own)
        paintDepArms(app); // a department's arms beside an MP, a district, a senator
        const page = app.querySelector(":scope > .page");
        if (page && !page.querySelector(".next-steps")) page.insertAdjacentHTML("beforeend", nextSteps(path));
        applyPageMeta(app, path);
        if (path === "#/2027" && !quiet) track("forecast_opened");
        else if (path === "#/sources") track("source_opened");
        if (returnTo != null) backTo(returnTo);
        else if (anchor && !anchor.startsWith("r=")) document.getElementById(anchor)?.scrollIntoView();
        else window.scrollTo(0, 0);
        returnTo = null;
      } catch (err) {
        console.error(err);
        if (seq !== renderSeq) return; // the reader is already on another page: its content is not this error's to replace
        if (reloadForNewVersion(err)) return;
        if (servedPage()) { toast(t().error, { uniqueID: "load-error" }); return; } // the served text is still there: keep it
        app.innerHTML = `<section class="page narrow"><h1>${L("Cette page n’a pas pu être chargée", "This page could not be loaded")}</h1>
          <p class="dek">${L("La connexion a peut-être été coupée. Réessayez ; si cela continue, revenez dans quelques minutes.", "The connection may have dropped. Try again; if it keeps failing, come back in a few minutes.")}</p>
          <p><button type="button" class="button" id="page-retry">${L("Réessayer", "Try again")}</button></p></section>`;
        app.querySelector("#page-retry")!.addEventListener("click", () => { if (split().path === path) void render(path, anchor); });
        applyPageMeta(app, path);
      } finally {
        if (seq === renderSeq) foxBusy(false);
      }
      return;
    }
  }
  if (servedPage()?.dataset.path === "/404") return; // an address the site doesn't have: the "page not found" text stays
  redirect("#/");
}
/** Moves an old or guessed address to the real one, in place: a new history entry would trap the Back button. */
function redirect(key: string) {
  history.replaceState(history.state, "", prettyHref(key));
  queueMicrotask(() => window.dispatchEvent(new HashChangeEvent("hashchange")));
}

// ---------- Back and Forward return to where the reader was on the page ----------
// The browser can't do it alone: it restores the position before the page has loaded its data. Each history entry
// keeps its own position ("y"); it is put back once the page is drawn, for as long as the page is still growing.
let returnTo: number | null = null;
let saveTimer = 0;
const keepPlace = () => { clearTimeout(saveTimer); history.replaceState({ ...history.state, y: Math.round(scrollY) }, ""); };
function backTo(y: number) {
  const until = Date.now() + 1500;
  let on = true;
  const stop = () => { on = false; };
  for (const ev of ["wheel", "touchstart", "keydown", "pointerdown"]) window.addEventListener(ev, stop, { once: true, passive: true });
  const step = () => {
    if (!on) return;
    window.scrollTo({ top: y, behavior: "instant" });
    if (Math.abs(scrollY - y) > 2 && Date.now() < until) setTimeout(step, 60);
  };
  step();
}
history.scrollRestoration = "manual";
{
  // a reload, or coming back from another site, also returns to the same place
  const nav = (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type;
  if (nav !== "navigate" && typeof history.state?.y === "number") returnTo = history.state.y;
}
window.addEventListener("scroll", () => {
  clearTimeout(saveTimer);
  if (returnTo == null) saveTimer = window.setTimeout(() => { if (returnTo == null) keepPlace(); }, 200);
}, { passive: true });

langBtn.addEventListener("click", () => {
  setLang(getLang() === "fr" ? "en" : "fr");
  track("language_changed", { to: getLang() });
  lastPath = "";
  returnTo = scrollY; // the same page in the other language: the reader keeps their place
  route();
});
// ---------- addresses: real paths (/depute/PA123), see src/lib/url.ts ----------
// Same-site links are followed without a reload; `location.hash = "#/x"` (used across the views) and old /#/x
// links become /x. Views and widgets that close on navigation listen to "hashchange", so every navigation
// raises one.
let lastUrl = "";
function onUrlChange() {
  if (location.hash.startsWith("#/")) history.replaceState(history.state, "", prettyHref(location.hash) + location.search);
  const now = location.pathname + location.hash;
  if (now === lastUrl) return;
  lastUrl = now;
  void route();
}
const FILE = /^\/(data|docs|assets|fonts|_vercel)\/|\.[a-z0-9]{2,5}$/i;
document.addEventListener("click", (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = (e.target as Element).closest?.("a");
  if (!a || a.hasAttribute("download") || (a.getAttribute("target") ?? "_self") !== "_self") return;
  const href = a.getAttribute("href") ?? "";
  if (!href.startsWith("#/") && !(href.startsWith("/") && !href.startsWith("//"))) return;
  const url = prettyHref(href);
  if (FILE.test(url.split("#")[0])) return;
  e.preventDefault();
  if (url !== location.pathname + location.hash) { keepPlace(); returnTo = null; lastUrl = ""; history.pushState(null, "", url); }
  window.dispatchEvent(new HashChangeEvent("hashchange"));
});
window.addEventListener("hashchange", onUrlChange);
window.addEventListener("popstate", () => {
  clearTimeout(saveTimer);
  returnTo = typeof history.state?.y === "number" ? history.state.y : null;
  window.dispatchEvent(new HashChangeEvent("hashchange"));
});
// every link in the page carries its real path (crawlers, "open in a new tab", copying a link)
let linksQueued = false;
new MutationObserver(() => {
  if (linksQueued) return;
  linksQueued = true;
  queueMicrotask(() => { linksQueued = false; prettifyLinks(document); });
}).observe(document.body, { childList: true, subtree: true });
prettifyLinks(document);
onHome(() => renderChrome(split().path));
initProfile();
onProfile(() => renderChrome(split().path));
// signed in to an account this browser did not ask for: say so once, wherever the reader is; the question is on /compte
let heldSaid = "";
onProfile(() => {
  const h = heldAccount();
  if (!h || h.id === heldSaid) return;
  heldSaid = h.id;
  if (split().path !== "#/compte") toast(L(`Session ouverte avec ${h.email}. Utiliser ce compte dans ce navigateur ?`, `You are signed in as ${h.email}. Use this account in this browser?`), { uniqueID: "held", duration: 15000, action: { label: L("Répondre", "Answer"), href: "/compte" } });
});
try { if (sessionStorage.getItem("te-left")) void import("./lib/leave-dialog").then((m) => m.sayLeft()); } catch { /* storage blocked */ }
const candPainter = new MutationObserver(() => paintMyCand(app));
const paintMyCand = (root: ParentNode = document) => {
  const mine = getMyCandidate()?.slug;
  root.querySelectorAll<HTMLButtonElement>("button[data-my-cand]").forEach((b) => {
    const on = b.dataset.myCand === mine;
    b.setAttribute("aria-pressed", String(on));
    b.textContent = on ? L(`Vous suivez ${b.dataset.name}`, `You’re following ${b.dataset.name}`) : L(`Suivre ${b.dataset.name}`, `Follow ${b.dataset.name}`);
  });
};
document.addEventListener("click", (e) => {
  const b = (e.target as Element).closest?.<HTMLButtonElement>("button[data-my-cand]");
  if (!b) return;
  const on = getMyCandidate()?.slug === b.dataset.myCand;
  setMyCandidate(on ? null : { slug: b.dataset.myCand!, name: b.dataset.name ?? "" });
  paintMyCand();
  if (!on) toast(L(`Vous suivez ${b.dataset.name}.`, `You’re following ${b.dataset.name}.`), { uniqueID: "my-cand", action: { label: L("Voir mon profil", "See my profile"), href: "/compte" } });
});
candPainter.observe(app, { childList: true, subtree: false });
// The eve of a round begins, or 20:00 comes, while a page is open: the menus follow, and the page is drawn again if it
// shows polls, odds, press headlines or a countdown. The others (a quiz under way, a household budget) are left alone.
const FOLLOWS_CLOCK = /^#\/($|2027|sondages|simulateur|fil$|articles|verifications|debats|candidat|ville|sources$)/;
onElectionChange(() => {
  document.documentElement.classList.toggle("is-outdated", servedTooOld());
  const { path } = split();
  if (!FOLLOWS_CLOCK.test(path)) return renderChrome(path);
  lastPath = "";
  returnTo = scrollY;
  void route();
});
setLang(getLang());
initTooltip();
initInfoTips();
joinPresence();
onUrlChange();
// the reader's own town is one tap away from every page ("Chez vous"): once the first page has settled, fetch its
// department's files in the background so that tap opens at once
{
  const warm = () => { const h = getHome(); if (h?.code) { const d = depOf(h.code); void loadDepartmentTowns(d).catch(() => {}); void loadTownBundle(d); } };
  const idle = (window as Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => void }).requestIdleCallback;
  setTimeout(() => (idle ? idle(warm, { timeout: 4000 }) : warm()), 2500);
}
