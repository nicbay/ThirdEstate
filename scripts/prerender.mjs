// After `vite build`: one HTML file per page, so search engines and link previews (LinkedIn, X, WhatsApp…) see
// each page's own title, description and a readable summary before any script runs. The app then takes over and
// draws the full page in place of the summary.
//
// Writes, into dist/:
//   <path>.html         for every section, MP, district, senator, MEP, candidate, programme, election, town…
//   app.html            the bare app, served (vercel.json) for any other address (a simulator link, a comparison)
//   sitemap.xml + sitemap-*.xml, robots.txt
//
// Polls and the election calendar (src/lib/election-clock.ts, docs/election-clock.md): these pages are plain text and
// cannot switch by themselves. A page that talks of polls is marked (data-polls) and carries the moment it goes out of
// date (data-until): the browser hides it from then on (public/theme-boot.js). A build made from the Friday noon before
// a round leaves out everything about polls, for the readers and robots that run no script; a build after 20:00 on the
// Sunday says the round is over. ELECTION_AT=silence npm run build shows such a build before its time.
//
// Everything comes from the data already in public/data. Pages are in French, the site's default language.
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { buildSync } from "esbuild";
import { pngOf } from "./pixel/png.mjs";
import { CLOCK, DECREE, NOW, OTHER_CLOCK, election } from "./lib/election.mjs";

const ORIGIN = "https://www.thirdestate.fr";
const DIST = "dist";
const DATA = "public/data";
// The 34,920 town pages (/ville/…) are no longer written or listed: crawlers walking them used up the hosting
// quota (Vercel paused the site, December 2026). Readers still get every town from the app (app.html, noindex),
// and robots.txt keeps crawlers off them. Set to true to bring them back.
const TOWN_PAGES = false;
const json = (p) => JSON.parse(readFileSync(join(DATA, p), "utf8"));
const tryJson = (p) => { try { return json(p); } catch { return null; } };
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const clip = (s, n) => (s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…");
const nf = (n) => Math.round(n).toLocaleString("fr-FR").replace(/\u202f/g, " ");
const ord = (n) => (n === 1 ? "1re" : `${n}e`);
/** "Emmanuel GRÉGOIRE" → "Emmanuel Grégoire" (the registers write surnames in capitals) */
const titleCase = (s) => String(s ?? "").replace(/(^|[\s\-’'])([A-ZÀ-Ý])([A-ZÀ-Ý]+)/gu, (_, p, a, b) => p + a + b.toLowerCase()).trim();
/** "de" with French elision: "d’Emmanuel", "de Marine" */
const de = (w) => (/^[aeiouyhàâéèêîôûAEIOUYHÀÂÉÈÊÎÔÛ]/.test(w) ? `d’${w}` : `de ${w}`);
const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const frDate = (iso) => { const [y, m, d] = String(iso).split("-").map(Number); return y && m && d ? `${d === 1 ? "1er" : d} ${MONTHS[m - 1]} ${y}` : String(iso); };

// the built shell, kept aside so the script can run again on the same dist/ (index.html becomes the homepage)
const SHELL = ".cache/shell.html";
let template = readFileSync(join(DIST, "index.html"), "utf8");
if (template.includes('<main id="app" tabindex="-1"></main>')) { mkdirSync(".cache", { recursive: true }); writeFileSync(SHELL, template); }
else if (existsSync(SHELL)) template = readFileSync(SHELL, "utf8");
if (!template.includes('<main id="app" tabindex="-1"></main>')) throw new Error("prerender: dist/index.html has no empty <main id=\"app\">");

// ---------------------------------------------------------------- where the election stands
buildSync({ entryPoints: ["src/lib/poll-talk.ts"], bundle: true, platform: "node", format: "esm", outfile: ".cache/poll-talk.mjs", logLevel: "warning" });
buildSync({ entryPoints: ["src/lib/quiet-text.ts"], bundle: true, platform: "node", format: "esm", outfile: ".cache/quiet-text.mjs", logLevel: "warning" });
const { talksPolls, withoutPolls } = await import(pathToFileURL(".cache/poll-talk.mjs").href + `?t=${Date.now()}`);
const Q = await import(pathToFileURL(".cache/quiet-text.mjs").href + `?t=${Date.now()}`);
const AT = election.buildMoment(NOW);
const STATE = election.stateAt(AT);
const until = election.nextChange(AT);
/** the campaign: polls, average and forecast are on */
const OPEN = STATE.phase === "campaign";
/** the eve and day of a round: no poll, and no mention of one */
const SILENT = STATE.phase === "silence";
const hush = (...v) => SILENT && talksPolls(...v);
// said as on the Saturday: true for the whole silence, whichever day the page is read
const quiet = OPEN ? null : Q.quietText(STATE, STATE.round === 1 ? CLOCK.eve1 : CLOCK.eve2);
const quietHtml = () => `<p>${esc(quiet.text.fr)}${quiet.results ? ` <a href="${Q.OFFICIAL_RESULTS}">Les résultats officiels, ministère de l’Intérieur</a>` : ""}</p>`;
const day = (iso, year = false) => election.dayMonth(iso, "fr", year);
// the moment from which the browser hides the marked pages, read before the first paint by public/theme-boot.js
if (!template.includes('<html lang="fr">')) throw new Error('prerender: dist/index.html has no <html lang="fr">');
if (until) template = template.replace('<html lang="fr">', `<html lang="fr" data-until="${new Date(until).toISOString()}">`);
/** Does this page quote polls or odds? The names of our own pages, in links, do not count. */
const quotesPolls = (html) => talksPolls(html.replace(sectionLinks, " ").replace(/<a [^>]*href="\/(sondages|simulateur|2027|resultats|programmes|articles)[^"]*"[^>]*>[^<]*<\/a>/g, (a, dir) => (dir === "articles" ? a : " ")).replace(/<[^>]+>/g, " "));
const marked = [];

/** @type {{ loc: string, group: string, priority: number, lastmod?: string }[]} */
const urls = [];

function htmlFor({ path, title, desc, body, ld, image, head = "", ogType }) {
  const url = ORIGIN + (path === "/" ? "/" : path);
  // the site's name only where it fits: past about 60 characters a result cuts the title, and Google shows the name anyway
  const fullTitle = path === "/" || title.length > 47 ? title : `${title} — Third Estate`;
  const d = clip(desc, 158); // what Google shows of a description
  // every replacement is a function: in a replacement string, a "$1" or "$&" in the text itself ("15 $", "$15 billion") is read as a pattern
  let h = template
    .replace(/<title>[^<]*<\/title>/, () => `<title>${esc(fullTitle)}</title>`)
    .replace(/(<meta name="description" content=")[^"]*"/, (_, a) => `${a}${esc(d)}"`)
    .replace(/(<meta property="og:title" content=")[^"]*"/, (_, a) => `${a}${esc(fullTitle)}"`)
    .replace(/(<meta property="og:description" content=")[^"]*"/, (_, a) => `${a}${esc(d)}"`)
    .replace(/(<meta property="og:url" content=")[^"]*"/, (_, a) => `${a}${esc(url)}"`)
    .replace(/(<link rel="canonical" href=")[^"]*"/, (_, a) => `${a}${esc(url)}"`);
  if (image) h = h.replace(/(<meta property="og:image" content=")[^"]*"/, (_, a) => `${a}${esc(image)}"`).replace(/\s*<meta property="og:image:(width|height)"[^>]*>/g, "");
  if (ogType) h = h.replace(/(<meta property="og:type" content=")[^"]*"/, (_, a) => `${a}${ogType}"`);
  const lds = (ld ?? []).map((o) => `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", ...o }).replace(/</g, "\\u003c")}</script>`).join("");
  h = h.replace("</head>", () => `    ${head}${lds}\n  </head>`);
  const polls = quotesPolls(`${title} ${desc} ${body}`);
  if (polls) marked.push(path);
  return h.replace('<main id="app" tabindex="-1"></main>', () => `<main id="app" tabindex="-1"><div class="page pad prerendered" data-path="${esc(path)}"${polls ? " data-polls" : ""}>${body}</div></main>`);
}

function crumbsHtml(trail) {
  return `<p class="crumbs">${trail.map(([name, href]) => `<a href="${esc(href)}">${esc(name)}</a>`).join(" › ")}</p>`;
}
function crumbsLd(trail, last) {
  const items = [...trail, last].map(([name, href], i) => ({ "@type": "ListItem", position: i + 1, name, item: ORIGIN + href }));
  return { "@type": "BreadcrumbList", itemListElement: items };
}
/** Names without links: the towns (their pages are app-only, and every link to them is a door for crawlers) */
const textList = (items) => `<ul>${items.map(([name, note]) => `<li>${esc(name)}${note ? ` — ${esc(note)}` : ""}</li>`).join("")}</ul>`;
const linkList = (items) => `<ul>${items.map(([name, href, note]) => `<li><a href="${esc(href)}">${esc(name)}</a>${note ? ` — ${esc(note)}` : ""}</li>`).join("")}</ul>`;

/**
 * One page. `trail` is the breadcrumb above it ([name, href] pairs, home first); `sections` are [heading, html]
 * blocks under the summary.
 */
function page({ path, title, h1, desc, trail = [["Accueil", "/"]], sections = [], ld = [], image, group = "pages", priority = 0.5, lastmod, lead = "", head, ogType, hero }) {
  const body = (hero ?? `${crumbsHtml(trail)}<header class="page-head"><h1>${esc(h1 ?? title)}</h1><p>${esc(desc)}</p></header>`) + lead
    + sections.map(([head, html]) => `<section><h2>${esc(head)}</h2>${html}</section>`).join("");
  const ldAll = path === "/" ? ld : [...ld, crumbsLd(trail, [h1 ?? title, path])];
  // /depute/PA123 → dist/depute/PA123.html, served at /depute/PA123 (vercel.json: cleanUrls)
  const out = path === "/" ? join(DIST, "index.html") : join(DIST, `${path.slice(1)}.html`);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, htmlFor({ path, title, desc, body, ld: ldAll, image, head, ogType }));
  urls.push({ loc: ORIGIN + path, group, priority, ...(lastmod ? { lastmod } : {}) });
}

// ---------------------------------------------------------------- data
const deputes = json("an/deputes.json");
const senateurs = json("senat/senateurs.json");
const meps = json("pe/meps.json").filter((m) => m.current !== false);
const candidates = json("candidates/index.json").candidates;
const programmes = json("programmes/index.json").programmes;
const elections = json("history/presidential/index.json").elections;
// articles (public/data/articles, docs/data-articles.md), newest first; during a silence, those about the polls are not
// listed, and their page says why it is empty
const allArticles = tryJson("articles/index.json")?.articles ?? [];
const aboutPolls = (a) => hush(a.title, a.dek, a.tags);
const articleIndex = allArticles.filter((a) => !aboutPolls(a));
const articleDate = (iso) => frDate(String(iso).slice(0, 10));
const articleLinks = (list) => linkList(list.map((x) => [x.title.fr, `/articles/${x.slug}`, articleDate(x.date)]));
// Sitemap <lastmod>: only where the data says when the page's content last changed. The latest first-round poll
// dates the pages built on the polls; the candidates' index is rewritten only when a candidate's entry changes.
// Everything else has no trustworthy date (its files are re-stamped on every sync), so it gets none: a build date
// on every address would tell crawlers that unchanged pages changed.
const isoDay = (v) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : undefined);
const POLLS_DATE = isoDay((tryJson("polls/2027.json")?.firstRound ?? []).map((p) => p.end).filter(Boolean).sort().at(-1));
const CANDIDATES_DATE = isoDay(json("candidates/index.json").generatedAt);
const ARTICLES_DATE = articleIndex[0] ? String(articleIndex[0].updated ?? articleIndex[0].date).slice(0, 10) : undefined;
const HOME_DATE = [POLLS_DATE, ARTICLES_DATE].filter(Boolean).sort().at(-1);
const LASTMOD = { "/": HOME_DATE, "/2027": POLLS_DATE, "/sondages": POLLS_DATE, "/simulateur": POLLS_DATE };

// The polling average, written into the pages as text (search engines and AI answers quote figures, not charts). It is
// the app's own average (src/lib/polls.ts, bundled here), so the static page and the drawn page say the same number.
buildSync({ entryPoints: ["src/lib/polls.ts"], bundle: true, platform: "node", format: "esm", outfile: ".cache/polls.mjs", logLevel: "warning" });
const P = await import(pathToFileURL(".cache/polls.mjs").href + `?t=${Date.now()}`);
const pollFile = tryJson("polls/2027.json");
buildSync({ entryPoints: ["src/lib/programme-analysis.ts"], bundle: true, platform: "node", format: "esm", outfile: ".cache/programme-analysis.mjs", logLevel: "warning" });
buildSync({ entryPoints: ["src/lib/debates.ts"], bundle: true, platform: "node", format: "esm", outfile: ".cache/debates.mjs", logLevel: "warning" });
const { broadcasts, secs } = await import(pathToFileURL(".cache/debates.mjs").href + `?t=${Date.now()}`);
const PA = await import(pathToFileURL(".cache/programme-analysis.mjs").href + `?t=${Date.now()}`);
const POLL = (() => {
  if (!OPEN || !pollFile?.firstRound?.length) return null; // the average is about a first round to come
  const latest = P.latestPollDate(pollFile.firstRound);
  const rows = P.average(pollFile.firstRound, latest).filter((r) => r.avg >= 0.5);
  const n = P.pollsInWindow(pollFile.firstRound, latest).length;
  return rows.length ? { latest, rows, n, window: P.WINDOW } : null;
})();
const pct1 = (v) => `${(Math.round(v * 10) / 10).toFixed(1).replace(".", ",")} %`;
const slugOfName = (name) => candidates.find((c) => c.name === name)?.slug;
/** "Au 9 décembre 2026, Marine Le Pen est en tête… devant X (…) et Y (…)." */
const pollSentence = () => {
  if (!POLL) return "";
  const [a, b, c] = POLL.rows;
  return `Au ${frDate(POLL.latest)}, d’après la moyenne des sondages de Third Estate, ${a.name} est en tête du premier tour de la présidentielle 2027 avec ${pct1(a.avg)}${b ? `, devant ${b.name} (${pct1(b.avg)})` : ""}${c ? ` et ${c.name} (${pct1(c.avg)})` : ""}.`;
};
const pollSummaryHtml = () => POLL ? `<p>${esc(pollSentence())}</p><ol>${POLL.rows.map((r) => { const s = slugOfName(r.name); return `<li>${s ? `<a href="/candidat/${s}">${esc(r.name)}</a>` : esc(r.name)} : ${pct1(r.avg)}</li>`; }).join("")}</ol><p>Moyenne pondérée des ${POLL.n} sondages du premier tour publiés sur les ${POLL.window} jours précédant le ${frDate(POLL.latest)}, chaque institut pesant selon sa note et corrigé de ses penchants (<a href="/sondages/instituts">les instituts notés</a>, <a href="/sources">la méthode</a>).</p>` : "";
const pollDatasetLd = () => POLL ? [{
  "@type": "Dataset", name: "Moyenne des sondages de la présidentielle 2027, premier tour",
  description: "Moyenne des intentions de vote au premier tour de l’élection présidentielle française de 2027, calculée par Third Estate à partir de chaque sondage publié, pondérée par la note de chaque institut et corrigée de ses penchants.",
  url: `${ORIGIN}/sondages`, inLanguage: "fr", isAccessibleForFree: true, dateModified: POLL.latest,
  temporalCoverage: `${pollFile.firstRound.map((p) => p.end).filter(Boolean).sort()[0]}/${POLL.latest}`,
  spatialCoverage: { "@type": "Place", name: "France" },
  variableMeasured: "Intentions de vote au premier tour (%)",
  creator: { "@type": "Organization", name: "Third Estate", url: ORIGIN + "/" },
}] : [];
const depFiles = readdirSync(join(DATA, "communes-dep")).filter((f) => /^\w{2,3}\.json$/.test(f)).sort();
const departments = depFiles.map((f) => json(`communes-dep/${f}`));
const districtCodes = readdirSync(join(DATA, "districts")).filter((f) => /^[0-9][0-9AB]\w{2,3}\.json$/.test(f)).map((f) => f.replace(".json", "")).sort();
const mpByCirco = new Map(deputes.map((d) => [d.circo, d]));
const RANK_N = tryJson("rankings/meta.json")?.n ?? {};
const townsOfDistrict = new Map();
for (const f of readdirSync(join(DATA, "communes-dep")).filter((x) => /^\w{2,3}\.json$/.test(x))) {
  for (const c of Object.values(json(`communes-dep/${f}`).communes ?? {})) {
    if (c.type !== "commune") continue;
    for (const d of c.districts ?? []) townsOfDistrict.set(d.code, [...(townsOfDistrict.get(d.code) ?? []), [c, (c.population?.value ?? 0) * d.share]]);
  }
}
const leg24 = tryJson("results/legislatives-2024-t1.json")?.circos ?? {};
const NUANCE = { RN: "Rassemblement national", UG: "Union de la gauche (NFP)", ENS: "Ensemble", LR: "Les Républicains", UXD: "Union de l’extrême droite (LR-RN)", DVG: "Divers gauche", DVD: "Divers droite", DVC: "Divers centre", DIV: "Divers", DSV: "Droite souverainiste", ECO: "Écologistes", REC: "Reconquête", HOR: "Horizons", UDI: "UDI", EXG: "Extrême gauche", REG: "Régionalistes", EXD: "Extrême droite", RDG: "Radicaux de gauche", FI: "La France insoumise", SOC: "Parti socialiste", COM: "Parti communiste", VEC: "Les Écologistes" };
const fem = (p) => p.civ === "Mme" || p.feminin === true;
const factList = (rows) => `<dl class="facts">${rows.filter(Boolean).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>`;
const ageOf = (iso) => { const b = new Date(iso); if (isNaN(+b)) return null; const n = new Date(); return n.getFullYear() - b.getFullYear() - (n < new Date(n.getFullYear(), b.getMonth(), b.getDate()) ? 1 : 0); };
const pct = (x) => `${String(Math.round(x * 1000) / 10).replace(".", ",")} %`;
const leg24Html = (code) => {
  const r = leg24[code];
  if (!r?.c?.length) return null;
  return `<p>Premier tour, 30 juin 2024 (${nf(r.e)} suffrages exprimés) :</p><ul>${r.c.slice(0, 6).map(([n, p, e]) => `<li>${esc(NUANCE[n] ?? n)} : ${String(p).replace(".", ",")} %${e === "E" ? " (élu·e dès le premier tour)" : ""}</li>`).join("")}</ul>`;
};
const AN_PHOTO = (id) => `https://www2.assemblee-nationale.fr/static/tribun/17/photos/carre/${String(id).slice(2).replace(/D/g, "")}.jpg`;

// ---------------------------------------------------------------- sections
const SECTIONS = [
  ["/2027", "Présidentielle 2027 : sondages, candidats et prévision", "Où en est la présidentielle 2027 : la prévision, les sondages, les marchés prédictifs, les candidats et leurs fiches.", 0.9],
  ["/sondages", "Sondages de la présidentielle 2027 : la moyenne et chaque sondage", "Chaque sondage de la présidentielle 2027, la moyenne, et ce que parient les marchés prédictifs (Polymarket, Kalshi).", 0.9],
  ["/sondages/instituts", "Les instituts de sondage notés", "Les instituts de sondage français notés de A+ à F, sur leurs sondages passés face aux résultats.", 0.6],
  ["/simulateur", "Simulateur de second tour 2027", "Composez votre second tour de la présidentielle 2027, report de voix par report de voix.", 0.8],
  ["/programmes", "Les programmes des candidats à la présidentielle 2027", "Les programmes de tous les candidats à la présidentielle 2027, de la gauche à la droite : mesures, coûts chiffrés, faisabilité juridique.", 0.9],
  ["/programmes/melenchon/simulateur", "Votre budget selon un programme", "L’effet d’un programme présidentiel sur le budget de votre foyer : impôts, prestations, salaires.", 0.6],
  ["/quiz", "Le quiz : quel candidat vous ressemble ?", "Répondez à quelques questions : le député et le candidat à la présidentielle 2027 les plus proches de vos positions.", 0.9],
  ["/verifications", "Ce que disent les candidats, vérifié", "Matinales, entretiens et débats de la présidentielle 2027 : chaque affirmation factuelle des candidats vérifiée avec sa source, et comparée à leur programme.", 0.7],
  ["/debats", "Les débats de la présidentielle 2027, vérifiés phrase par phrase", "Débats et grandes émissions de la présidentielle 2027 : ce que chaque candidat a dit, dans l’ordre, avec le verdict et la source de chaque affirmation.", 0.7],
  ["/quiz/citations", "Le quiz des citations", "Qui a dit quoi ? Des citations de responsables politiques français, à attribuer.", 0.5],
  ["/2027/voter", "Comment voter en 2027", "S’inscrire sur les listes électorales, voter par procuration, trouver son bureau de vote pour la présidentielle 2027.", 0.7],
  ["/2027/comment-ca-marche", "Comment marche l’élection présidentielle", "L’élection présidentielle française expliquée, étape par étape : parrainages, campagne, premier et second tours.", 0.6],
  ["/2027/calendrier", "Calendrier de la présidentielle 2027", "Les dates clés de la campagne présidentielle 2027, jusqu’au second tour.", 0.7],
  ["/2027/parrainages", "Les parrainages de la présidentielle", "Les 500 signatures d’élus nécessaires pour être candidat à la présidentielle : qui a parrainé qui.", 0.6],
  ["/elus", "Vos élus : députés, sénateurs et eurodéputés", "Députés, sénateurs, eurodéputés : qui ils sont, comment ils votent, ce qu’ils disent.", 0.7],
  ["/assemblee", "Les députés de l’Assemblée nationale", "Les 577 députés : la carte des circonscriptions, qui ils sont, comment ils votent, ce qu’ils disent en séance.", 0.8],
  ["/assemblee/deputes", "Trouver un député", "Tous les députés de l’Assemblée nationale, par nom, groupe ou département.", 0.8],
  ["/assemblee/composition", "Composition de l’Assemblée nationale", "Les groupes politiques de l’Assemblée nationale, leur poids, l’âge, le sexe et la profession des députés.", 0.6],
  ["/assemblee/loyaute", "Discipline de vote des députés", "Quels députés votent avec leur groupe, lesquels s’en écartent.", 0.6],
  ["/assemblee/themes", "Ce que disent les députés en séance", "Les mots et les thèmes des interventions des députés dans l’hémicycle.", 0.5],
  ["/senat", "Les sénateurs", "Les 348 sénateurs : leurs groupes, leurs votes, ce qu’ils disent.", 0.7],
  ["/europe", "Les eurodéputés français", "Les élus français au Parlement européen : leurs votes et leurs discours.", 0.6],
  ["/explorer", "Toutes les communes de France", "Maire, conseil municipal, député, écoles, sécurité, finances : chacune des 34 920 communes de France.", 0.8],
  ["/comparer", "Comparer deux communes", "Votre commune face à une autre : revenus, sécurité, impôts, finances, services.", 0.6],
  ["/classements", "Classements des communes", "Qualité de vie, revenus, sécurité, prix de l’immobilier, finances : chaque commune de France classée.", 0.7],
  ["/resultats", "Toutes les élections présidentielles depuis 1848", "Les résultats de chaque élection présidentielle française depuis 1848 : cartes, chiffres, annonces filmées.", 0.7],
  ["/resultats/presidentielle-2022", "Présidentielle 2022 : sondages et résultat", "La présidentielle 2022 : les sondages face au résultat, candidat par candidat.", 0.6],
  ["/resultats/legislatives-2024", "Législatives 2024 : les résultats", "Les résultats des élections législatives 2024, circonscription par circonscription.", 0.7],
  ["/resultats/bascules", "Cartes des bascules gauche-droite", "Où la France a glissé à gauche, où elle a glissé à droite, élection après élection.", 0.6],
  ["/chiffres", "La France en chiffres", "La dette publique en direct, l’emploi, les prix, le déficit : la France en chiffres, président par président.", 0.7],
  ["/sources", "Sources et méthode", "D’où viennent les données de Third Estate, et comment elles sont traitées.", 0.3],
  ["/mentions-legales", "Mentions légales et contact", "Mentions légales, données personnelles, et comment écrire à Third Estate (contact@thirdestate.fr) : signaler une erreur, demander une rectification, presse et recherche.", 0.3],
  ["/contributeurs", "Les contributeurs", "Les personnes qui ont contribué à Third Estate : données, corrections, relectures et code du site.", 0.2],
];
// outside the campaign these pages have no poll left to show: another name, and no link to the ones that are off
const RENAMED = OPEN ? {} : {
  "/2027": ["Présidentielle 2027 : les candidats et le vote", "Les candidats à la présidentielle 2027, leurs fiches, leurs programmes, et comment voter."],
  "/sondages": [null, quiet.text.fr], "/simulateur": [null, quiet.text.fr], ...(SILENT ? { "/sondages/instituts": [null, quiet.text.fr] } : {}),
};
for (const s of SECTIONS) if (RENAMED[s[0]]) { const [name, desc] = RENAMED[s[0]]; s[1] = name ?? s[1]; s[2] = desc; }
const isOff = (p) => !!RENAMED[p] && !RENAMED[p][0];
const LISTED = SECTIONS.filter(([p]) => !isOff(p));
// /2027/voter as questions and answers, the same facts as the page (src/views/vote.ts), for the FAQ rich result
const VOTE_FAQ = [
  ["Quelles sont les dates de la présidentielle 2027 ?", DECREE ? `Le premier tour a lieu le dimanche ${day(CLOCK.firstRound, true)} et le second tour le dimanche ${day(CLOCK.secondRound, true)}, dates fixées par le décret de convocation des électeurs publié le ${day(DECREE, true)}.` : `Le premier tour est prévu le dimanche ${day(CLOCK.firstRound, true)} et le second tour le dimanche ${day(CLOCK.secondRound, true)}, dates annoncées par le gouvernement. Elles deviennent officielles avec le décret de convocation des électeurs, attendu au plus tard le ${day(CLOCK.decree, true)}.${OTHER_CLOCK ? ` Elles peuvent encore changer : le 20 décembre 2026, le ministre de l’Intérieur a annoncé une décision prochaine sur un vote avancé d’une semaine, les ${election.twoDays(OTHER_CLOCK.firstRound, OTHER_CLOCK.secondRound, "fr")}.` : ""}`],
  ["Jusqu’à quand peut-on s’inscrire sur les listes électorales pour la présidentielle 2027 ?", `Jusqu’au vendredi ${day(CLOCK.registration, true)}, le sixième vendredi avant le premier tour, en ligne, en mairie ou par courrier (le courrier doit être arrivé). Exceptions jusqu’au 10e jour avant le scrutin, en mairie ou par courrier : avoir 18 ans après la date limite, déménager pour raison professionnelle, être naturalisé ou retrouver le droit de vote.`],
  ["Comment s’inscrire sur les listes électorales ?", "En ligne sur service-public.gouv.fr avec une pièce d’identité et un justificatif de domicile de moins de 3 mois, en mairie avec les mêmes pièces et le formulaire cerfa n° 12669, ou par courrier à sa mairie. Après un déménagement, il faut se réinscrire dans sa nouvelle commune. À 18 ans, l’inscription est automatique après le recensement citoyen."],
  ["Comment voter par procuration ?", `On choisit un électeur de confiance, qui vote à sa place dans son bureau de vote. La demande se fait sur Maprocuration puis se valide en personne au commissariat ou à la gendarmerie, ou entièrement en ligne avec France Identité, ou avec le formulaire papier. La date limite est le vendredi avant chaque tour, à minuit : le ${day(CLOCK.proxy1, true)} pour le premier tour et le ${day(CLOCK.proxy2)} pour le second, aux dates prévues (décret du 9 décembre 2026). Mieux vaut la faire bien avant.`],
  ["Quels sont les horaires des bureaux de vote ?", "Les bureaux de vote ouvrent à 8 h et ferment à 19 h, jusqu’à 20 h au plus tard dans certaines villes selon l’arrêté du préfet. Le bureau de chacun figure sur sa carte électorale et sur le service de vérification de l’inscription."],
  ["Quelle pièce d’identité faut-il pour voter ?", "Elle est obligatoire dans les communes de 1 000 habitants et plus, en original : carte d’identité ou passeport valide ou périmé depuis moins de 5 ans, permis de conduire valide, carte Vitale avec photo, ou une autre carte officielle avec photo. La carte électorale n’est pas obligatoire et ne remplace pas une pièce d’identité."],
  ["Comment voter à la présidentielle quand on vit à l’étranger ?", `En s’inscrivant sur la liste électorale consulaire, en ligne ou au consulat, puis en votant en personne au bureau ouvert par l’ambassade ou le consulat, ou par procuration. Le vote par internet ne s’applique pas à la présidentielle. Sur le continent américain, on vote le samedi : ${election.twoDays(CLOCK.eve1, CLOCK.eve2, "fr", true)}.`],
];
const sectionLinks = linkList(SECTIONS.slice(0, 30).filter(([p]) => !isOff(p)).map(([p, t]) => [t, p]));

// ---------------------------------------------------------------- home
// the two parts of the first screen that every state shows
const QUIZ_CARD = `<a class="hp-quiz" href="/quiz"><span><b>De qui êtes-vous proche ?</b><small>Leurs votes et leurs programmes face à vos réponses, 3 min</small></span><span class="hp-go">Faire le quiz</span></a>`;
const MAP_FRAME = `<div class="hp-map"><p class="hp-hint">Un point par commune. Choisissez la vôtre : son dessin, son rang, sa sécurité, ses collèges.</p><div class="hp-stage"><div class="dmap"></div><div class="hp-find"><p class="hp-key"><span aria-hidden="true"></span>Législatives 2024, de la gauche à la droite</p><form class="town-search" role="search"><input type="search" placeholder="Votre commune" aria-label="Votre commune" disabled/><button type="submit" class="town-go" disabled>Voir chez moi</button></form></div></div></div>`;
/** The homepage's first screen when the polls are off (src/views/hero-day.ts heroHead). */
function quietHero() {
  const round = STATE.round === 1 ? CLOCK.firstRound : CLOCK.secondRound;
  return `<section class="hero-x hday is-plain" aria-labelledby="hday-title"><div class="hp"><div class="hp-title"><p class="hday-count"><b style="visibility:hidden">J-00</b><span><time datetime="${round}">${election.dayMonth(round, "fr")}</time></span></p><h1 id="hday-title">${esc(Q.voteTitle(STATE, STATE.round === 1 ? CLOCK.eve1 : CLOCK.eve2).fr)}</h1></div><div class="hp-side"><section class="quiet is-home"><h2>${esc(quiet.title.fr)}</h2>${quietHtml()}<ul class="quiet-links">${[["Comment voter", "/2027/voter"], ["Les programmes, sujet par sujet", "/programmes"], ["Le calendrier", "/2027/calendrier"]].map(([t, h]) => `<li><a href="${h}">${esc(t)}<span aria-hidden="true">→</span></a></li>`).join("")}</ul></section>${QUIZ_CARD}</div>${MAP_FRAME}<p class="hp-trust"><a href="/sources">Sources publiques et méthode</a></p></div><div class="hp-line" aria-hidden="true"></div></section>`;
}
page({
  path: "/",
  title: "Third Estate — Élections et vie publique en France",
  h1: "La politique française, chiffres à l’appui",
  desc: (OPEN ? "Sondages, prévisions, programmes" : "Programmes") + ", votes des élus et données de votre commune, de la présidentielle 2027 à chaque élection depuis 1848. Chaque chiffre sourcé, chaque méthode expliquée.",
  // the hero as the app draws it (src/views/hero-day.ts heroHead, the board frame from views/hero-board.ts boardHtml):
  // painted with the first CSS at its final size, so nothing moves when the app takes over; the countdown is filled by
  // the app (a build-time figure would be stale by the next morning), its room kept
  hero: !OPEN ? quietHero() : `<section class="hero-x hday is-plain" aria-labelledby="hday-title"><div class="hp"><div class="hp-title"><p class="hday-count"><b style="visibility:hidden">J-000</b><span>avant le premier tour, le <time datetime="${CLOCK.firstRound}">${election.dayMonth(CLOCK.firstRound, "fr")}</time></span></p><h1 id="hday-title">La course 2027, aujourd’hui</h1></div><div class="hp-side"><section class="sb" aria-labelledby="sb-k"><div class="sb-head"><h2 class="sb-k" id="sb-k">Qui va gagner ?</h2><div class="sb-tabs" role="tablist" aria-label="Source"><button type="button" role="tab" aria-selected="true">Marchés</button><button type="button" role="tab" aria-selected="false" tabindex="-1">Sondages</button></div></div><p class="sb-cap">Chances de victoire selon les marchés de paris Kalshi et Polymarket</p><ol class="sb-list">${`<li class="sb-wait"><i></i></li>`.repeat(5)}</ol><p class="sb-foot"><span></span><a href="/2027">Tous les candidats</a></p></section>${QUIZ_CARD}</div>${MAP_FRAME}<p class="hp-trust"><a href="/sources">Sources publiques et méthode</a></p></div><div class="hp-line" aria-hidden="true"></div></section>`,
  sections: [
    ...(POLL ? [["Les sondages de la présidentielle 2027", pollSummaryHtml()]] : []),
    ...(articleIndex.length ? [["Derniers articles", articleLinks(articleIndex.slice(0, 10))]] : []),
    ["Candidats à la présidentielle 2027", linkList(candidates.map((c) => [c.name, `/candidat/${c.slug}`, c.party?.fr]))],
    ["Rubriques", sectionLinks],
  ],
  ld: [
    { "@type": "WebSite", name: "Third Estate", url: ORIGIN + "/", inLanguage: "fr", description: `Élections et vie publique en France : ${OPEN ? "sondages, prévisions, " : ""}résultats, élus, communes.` },
    { "@type": "Organization", name: "Third Estate", url: ORIGIN + "/", logo: ORIGIN + "/favicon.svg", email: "contact@thirdestate.fr", publishingPrinciples: ORIGIN + "/sources", sameAs: ["https://github.com/nicbay/ThirdEstate"], contactPoint: { "@type": "ContactPoint", email: "contact@thirdestate.fr", contactType: "customer support", availableLanguage: ["fr", "en"] } },
    ...pollDatasetLd(),
  ],
  priority: 1,
  lastmod: HOME_DATE,
});

// ---------------------------------------------------------------- the sections' own text
// Each section page gets the figures the app draws, as text: without them its HTML is the title, one sentence and the
// shared link list, which search engines read as a thin copy of every other section page.
const frNum = (v, n = 1) => (Math.round(v * 10 ** n) / 10 ** n).toFixed(n).replace(".", ",");
const candNameOf = (slug) => candidates.find((c) => c.slug === slug)?.name ?? slug;

// fact-checks (public/data/verifications, src/views/verifications.ts)
const VERDICT_FR = { vrai: "Vrai", "plutot-vrai": "Plutôt vrai", trompeur: "Trompeur", faux: "Faux", inverifiable: "Invérifiable", proposition: "Proposition" };
const VERDICT_SCORE = { vrai: 4, "plutot-vrai": 3, trompeur: 2, faux: 1 };
const PROG_FR = { conforme: "Conforme à son programme", contredit: "Contredit son programme", nouveau: "Absent de son programme" };
const checkIndex = tryJson("verifications/index.json")?.checks ?? [];
const checks = checkIndex.map((s) => tryJson(`verifications/${s.id}.json`)).filter(Boolean)
  .map((c) => ({ ...c, claims: (c.claims ?? []).filter((k) => !hush(k.quote, k.explain, k.programme?.note, k.sources?.map((s) => s.title))) })).filter((c) => c.claims.length);
const checkCands = [...new Set(checks.map((c) => c.candidate))].filter((s) => candidates.some((c) => c.slug === s));
const tallyText = (claims) => Object.keys(VERDICT_FR).map((v) => [v, claims.filter((c) => c.verdict === v).length]).filter(([, n]) => n).map(([v, n]) => `${VERDICT_FR[v].toLowerCase()} : ${n}`).join(", ");
const showOf = (c) => `${c.appearance?.show ?? ""}${c.appearance?.outlet ? ` (${c.appearance.outlet})` : ""}`;
const claimHtml = (k) => `<li><p><b>« ${esc(k.quote)} »</b> : ${esc(VERDICT_FR[k.verdict] ?? k.verdict)}.</p>${k.explain?.fr ? `<p>${esc(k.explain.fr)}</p>` : ""}${k.programme?.status && PROG_FR[k.programme.status] ? `<p>${esc(PROG_FR[k.programme.status])}${k.programme.note?.fr ? ` : ${esc(k.programme.note.fr.replace(/^[^:]*:\s*/, ""))}` : ""}</p>` : ""}${k.sources?.length ? `<p>Sources : ${k.sources.map((s) => `<a href="${esc(s.url)}">${esc(s.outlet ?? s.title)}</a>`).join(", ")}</p>` : ""}</li>`;
function checksIntro() {
  return `<p>Nous retenons les affirmations vérifiables des candidats (chiffres, dates, votes, ce que dit une loi ou un programme), citées mot pour mot d’après la rediffusion de l’émission ou un article qui la cite. Chacune reçoit un verdict (vrai, plutôt vrai, trompeur, faux, invérifiable) avec ses sources ; une proposition est comparée au programme du candidat.</p>`;
}

/** /verifications: every candidate's tally, and the latest checks as text */
function verificationsText() {
  if (!checks.length) return [];
  const all = checks.flatMap((c) => c.claims);
  const byCand = checkCands.map((s) => [s, checks.filter((c) => c.candidate === s)]).sort((a, b) => b[1].length - a[1].length);
  return [
    ["La méthode", `${checksIntro()}<p>${nf(all.length)} affirmations vérifiées dans ${checks.length} émissions, du ${frDate(checks.at(-1).date)} au ${frDate(checks[0].date)}.</p>`],
    ["Par candidat", linkList(byCand.map(([s, list]) => { const cl = list.flatMap((c) => c.claims); return [`${candNameOf(s)} : ${cl.length} affirmations vérifiées`, `/verifications/${s}`, tallyText(cl)]; }))],
    ["Les dernières vérifications", checks.slice(0, 8).map((c) => `<h3>${esc(candNameOf(c.candidate))}, ${esc(showOf(c))}, ${frDate(c.date)}${c.reviewed ? "" : " (provisoire)"}</h3><ul>${c.claims.filter((k) => k.verdict !== "proposition").slice(0, 3).map(claimHtml).join("")}</ul><p><a href="/verifications/${esc(c.candidate)}">Toutes les vérifications ${esc(de(candNameOf(c.candidate)))}</a></p>`).join("")],
  ];
}

/** /verifications/<candidate>: each appearance and every claim, with ClaimReview markup for the rated ones */
function checksPages() {
  for (const s of checkCands) {
    const list = checks.filter((c) => c.candidate === s);
    const name = candNameOf(s);
    const claims = list.flatMap((c) => c.claims);
    const url = `${ORIGIN}/verifications/${s}`;
    // only checks the editor has reviewed carry a verdict in the markup; the others are on the page, marked provisional
    const reviews = list.filter((c) => c.reviewed).flatMap((c) => c.claims.filter((k) => VERDICT_SCORE[k.verdict]).map((k) => ({
      "@type": "ClaimReview", url, claimReviewed: k.quote, datePublished: c.checkedAt ?? c.date, inLanguage: "fr",
      author: { "@type": "Organization", name: "Third Estate", url: ORIGIN + "/" },
      reviewRating: { "@type": "Rating", ratingValue: VERDICT_SCORE[k.verdict], bestRating: 4, worstRating: 1, alternateName: VERDICT_FR[k.verdict] },
      itemReviewed: { "@type": "Claim", datePublished: c.date, author: { "@type": "Person", name, url: `${ORIGIN}/candidat/${s}` }, ...(c.appearance?.url ? { appearance: { "@type": "CreativeWork", url: c.appearance.url, name: showOf(c) } } : {}) },
    })));
    page({
      path: `/verifications/${s}`, title: `${name} : ses déclarations vérifiées`, h1: `Ce que dit ${name}, vérifié`,
      desc: `${claims.length} affirmations ${de(name)} en matinale, en entretien et en débat, vérifiées une à une avec leurs sources (${tallyText(claims)}) et comparées à son programme pour 2027.`,
      trail: [["Accueil", "/"], ["Ce que disent les candidats, vérifié", "/verifications"]],
      lead: checksIntro(),
      sections: [
        ...list.map((c) => [`${frDate(c.date)} : ${showOf(c)}`, `${c.reviewed ? "" : `<p>Provisoire : pas encore relue par la rédaction.</p>`}${c.appearance?.url ? `<p><a href="${esc(c.appearance.url)}">Voir l’émission</a></p>` : ""}<ul>${c.claims.map(claimHtml).join("")}</ul>`]),
        [name, linkList([[`La fiche ${de(name)}`, `/candidat/${s}`], ...(programmes.some((x) => x.slug === s) ? [[`Le programme ${de(name)}`, `/programmes/${s}`]] : []), ["Toutes les vérifications", "/verifications"]])],
      ],
      ld: reviews, group: "pages", priority: 0.6, lastmod: list[0].checkedAt ?? list[0].date,
    });
  }
}

// /debats and /debats/<id>: a broadcast's lines, all candidates together, in the order they were said (src/views/debates.ts).
// No ClaimReview here: each claim is already marked up once, on its candidate's page.
const debates = broadcasts(checks.map((c) => ({ id: c.id, date: c.date, candidate: c.candidate, show: c.appearance?.show ?? "", outlet: c.appearance?.outlet ?? "", kind: c.appearance?.kind, youtube: c.appearance?.youtube, reviewed: c.reviewed, n: c.claims.length })));
const debateName = (b) => (b.debate ? `Débat ${b.outlet}` : b.show);
const andList = (names) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} et ${names.at(-1)}` : names[0] ?? "");
function debatesPages() {
  for (const b of debates) {
    const lines = b.checks.flatMap((c) => checks.find((x) => x.id === c.id).claims.map((k) => ({ ...k, who: candNameOf(c.candidate) }))).sort((x, y) => (x.t ? secs(x.t) : 1e9) - (y.t ? secs(y.t) : 1e9));
    const names = [...new Set(b.checks.map((c) => c.candidate))].map(candNameOf);
    page({
      path: `/debats/${b.id}`, title: `${debateName(b)} du ${frDate(b.date)} : les phrases vérifiées`, h1: `${debateName(b)} du ${frDate(b.date)} : ce qui a été dit, vérifié`,
      desc: `${lines.length} phrases de ${andList(names)}, dans l’ordre où elles ont été dites, chacune vérifiée avec ses sources.`,
      trail: [["Accueil", "/"], ["Les débats", "/debats"]],
      lead: checksIntro(),
      sections: [
        [b.show, `${b.checks.every((c) => c.reviewed) ? "" : "<p>Provisoire : une partie de ces vérifications n’a pas encore été relue par la rédaction.</p>"}<ul>${lines.map((k) => claimHtml(k).replace("<li><p>", `<li><p>${esc(k.who)}${k.t ? `, à ${esc(k.t)}` : ""} : `)).join("")}</ul>`],
        ["À lire", linkList([...b.checks.map((c) => [`${candNameOf(c.candidate)}, toutes ses déclarations vérifiées`, `/verifications/${c.candidate}`]), ["Tous les débats", "/debats"]])],
      ],
      group: "pages", priority: 0.7, lastmod: b.date,
    });
  }
}

/** /programmes/theme/<id>: what every candidate proposes on one subject (src/views/programmes-hub.ts) */
const compare = tryJson("programmes/compare.json");
const themeList = () => (compare?.themes ?? []).filter((t) => compare.candidates.some((c) => c.measures.some((m) => m.theme === t.id && m.status !== "dropped")));
/** the measure's label, or its text when the label was cut short: whole words, at most two sentences */
const measureText = (m) => {
  const label = m.label?.fr ?? "", text = String(m.text ?? label).replace(/\s+/g, " ").trim();
  if (label && !text.startsWith(label.slice(0, 40)) ) return label;
  if (label && label.length < 100 && text.length <= label.length + 1) return label;
  const two = text.match(/^(.+?[.!?»])(\s|$)(.+?[.!?»])?/);
  const t = two ? (two[1] + (two[3] && (two[1] + two[3]).length < 240 ? " " + two[3] : "")) : text;
  return clip(t, 240);
};
function themePages() {
  const others = themeList();
  for (const t of others) {
    const rows = programmes.map((p) => [p, (compare.candidates.find((c) => c.slug === p.slug)?.measures ?? []).filter((m) => m.theme === t.id && m.status !== "dropped")]);
    const withM = rows.filter(([, ms]) => ms.length);
    const none = rows.filter(([, ms]) => !ms.length).map(([p]) => p.candidate);
    const theme = t.fr.toLowerCase();
    page({
      path: `/programmes/theme/${t.id}`, title: `${t.fr} : les propositions des candidats à la présidentielle 2027`, h1: `${t.fr} : qui propose quoi`,
      desc: `${t.fr} : les mesures de ${withM.length} candidats à la présidentielle 2027 côte à côte, d’après leurs programmes, avec leur coût quand il est chiffré.`,
      trail: [["Accueil", "/"], ["Les programmes", "/programmes"]],
      sections: [
        ...withM.map(([p, ms]) => [`${p.candidate}${p.party ? ` (${p.party})` : ""}`, `<ul>${ms.map((m) => `<li>${esc(measureText(m))}${m.cost != null && m.cost !== 0 ? ` (effet sur le budget : ${m.cost > 0 ? "+" : "−"}${frNum(Math.abs(m.cost))} Md€ par an)` : ""}</li>`).join("")}</ul><p><a href="/programmes/${esc(p.slug)}">Le programme complet ${esc(de(p.candidate))}</a></p>`]),
        ...(none.length ? [["Rien de relevé", `<p>Sur ce thème (${esc(theme)}), rien n’est relevé dans le programme de : ${esc(none.join(", "))}.</p>`]] : []),
        ["Les autres thèmes", linkList(others.filter((o) => o.id !== t.id).map((o) => [o.fr, `/programmes/theme/${o.id}`]))],
      ],
      group: "pages", priority: 0.7,
    });
  }
}

const SECTION_TEXT = {
  "/verifications": verificationsText,
  "/debats": () => [["Débats et grandes émissions", linkList(debates.map((b) => [`${debateName(b)}, ${frDate(b.date)}`, `/debats/${b.id}`, `${b.n} phrases vérifiées : ${b.checks.map((c) => candNameOf(c.candidate)).join(", ")}`]))], ["La méthode", checksIntro()]],
  "/programmes": () => (themeList().length ? [["Comparer par thème", linkList(themeList().map((t) => [t.fr, `/programmes/theme/${t.id}`]))]] : []),
  "/simulateur": () => (!OPEN ? [[quiet.title.fr, quietHtml()]] : POLL ? [["Les intentions de vote du premier tour", pollSummaryHtml()]] : []),
  "/2027/calendrier": () => {
    const raw = tryJson("2027/calendar.json");
    if (!raw?.items?.length) return [];
    const c = election.fillCalendar(raw); // its dates come from the clock
    return [["Les dates clés", `${c.decree?.fr && !DECREE ? `<p>${esc([c.decree.fr, OTHER_CLOCK && c.decree.change?.fr].filter(Boolean).join(" "))}</p>` : ""}<ul>${c.items.map((i) => `<li><time datetime="${esc(i.date)}">${frDate(i.date)}</time> : ${esc(i.fr)}${i.status && i.status !== "confirmed" ? " (prévu)" : ""}${i.source?.url ? ` (<a href="${esc(i.source.url)}">${esc(i.source.publisher ?? "source")}</a>)` : ""}</li>`).join("")}</ul>`]];
  },
  "/sondages/instituts": () => {
    if (SILENT) return [[quiet.title.fr, quietHtml()]];
    const f = tryJson("polls/pollsters.json");
    const list = (f?.pollsters ?? []).filter((p) => p.grade).sort((a, b) => (a.score ?? 0) - (b.score ?? 0));
    if (!list.length) return [];
    return [["Les notes", `<ol>${list.map((p) => `<li>${esc(p.name)} : ${esc(p.grade)}${p.mae != null ? `, erreur moyenne ${frNum(p.mae, 2)} point${p.mae >= 2 ? "s" : ""}` : ""}${p.elections ? ` sur ${p.elections} élection${p.elections > 1 ? "s" : ""}` : ""}${p.polls ? ` (${p.polls} sondages)` : ""}</li>`).join("")}</ol>${f.method?.fr ? `<p>${esc(f.method.fr)}</p>` : ""}`]];
  },
  "/assemblee/composition": () => {
    const g = new Map();
    for (const d of deputes) { const k = d.groupe?.abrev ?? "?"; g.set(k, { lib: d.groupe?.libelle ?? k, n: (g.get(k)?.n ?? 0) + 1, f: (g.get(k)?.f ?? 0) + (fem(d) ? 1 : 0) }); }
    const women = deputes.filter(fem).length;
    const ages = deputes.map((d) => ageOf(d.naissance)).filter((a) => a != null);
    return [["Les groupes", `<p>${deputes.length} députés en fonction, dont ${women} femmes (${frNum(women / deputes.length * 100)} %)${ages.length ? `, âgés en moyenne de ${Math.round(ages.reduce((s, a) => s + a, 0) / ages.length)} ans` : ""}.</p><ol>${[...g].sort((a, b) => b[1].n - a[1].n).map(([k, v]) => `<li>${esc(v.lib)} (${esc(k)}) : ${v.n} député${v.n > 1 ? "s" : ""}, dont ${v.f} femme${v.f > 1 ? "s" : ""}</li>`).join("")}</ol>`]];
  },
  "/chiffres": () => {
    const e = tryJson("economy.json");
    if (!e?.kpis?.length) return [];
    const LABEL = { debt_eur: ["Dette publique", (v) => `${frNum(v / 1e9, 0)} milliards d’euros`], debt_pct: ["Dette publique", (v) => `${frNum(v)} % du PIB`], deficit: ["Déficit public", (v) => `${frNum(Math.abs(v))} % du PIB`], growth_y: ["Croissance annuelle", (v) => `${frNum(v)} %`], growth_q: ["Croissance trimestrielle", (v) => `${frNum(v)} %`], inflation: ["Inflation sur un an", (v) => `${frNum(v)} %`], unemployment: ["Taux de chômage", (v) => `${frNum(v)} %`], employment: ["Taux d’emploi des 15-64 ans", (v) => `${frNum(v)} %`], spending: ["Dépenses publiques", (v) => `${frNum(v)} % du PIB`], tax: ["Prélèvements obligatoires", (v) => `${frNum(v)} % du PIB`] };
    const rows = e.kpis.filter((k) => LABEL[k.id] && Number.isFinite(k.value)).map((k) => [LABEL[k.id][0], `${LABEL[k.id][1](k.value)} (${k.period})`]);
    return rows.length ? [["Les derniers chiffres", `${factList(rows)}<p>Sources : Insee, Eurostat, Banque de France.</p>`]] : [];
  },
};

for (const [p, t, d, pr] of SECTIONS) {
  let sections = [["Ailleurs sur Third Estate", sectionLinks]];
  if (p === "/assemblee" || p === "/assemblee/deputes") sections = [["Les députés", linkList([...deputes].sort((a, b) => a.alpha.localeCompare(b.alpha, "fr")).map((m) => [`${m.prenom} ${m.nom}`, `/depute/${m.id}`, `${m.groupe?.abrev ?? ""}, ${m.departement ?? ""}`]))], ...sections];
  if (p === "/senat") sections = [["Les sénateurs", linkList([...senateurs].sort((a, b) => a.alpha.localeCompare(b.alpha, "fr")).map((s) => [`${s.prenom} ${s.nom}`, `/senateur/${s.id}`, `${s.groupe?.abrev ?? ""}, ${s.circonscription ?? ""}`]))], ...sections];
  if (p === "/europe") sections = [["Les eurodéputés", linkList(meps.map((m) => [`${m.prenom} ${m.nom}`, `/eurodepute/${m.id}`, m.groupe?.libelle]))], ...sections];
  if (p === "/explorer") sections = [["Les départements", linkList(departments.map((d) => [`${d.communes[Object.keys(d.communes)[0]]?.department?.name ?? d.department} (${d.department})`, `/explorer/${d.department}`]))], ...sections];
  if (p === "/programmes") sections = [["Programme par candidat", linkList(programmes.map((x) => [`${x.candidate} — ${x.programme ?? "programme"}`, `/programmes/${x.slug}`, x.party]))], ...sections];
  if (p === "/2027") sections = [["Les candidats", linkList(candidates.map((c) => [c.name, `/candidat/${c.slug}`, c.party?.fr]))], ...sections];
  if (p === "/resultats") sections = [["Chaque élection présidentielle", linkList(elections.map((e) => [e.title.fr, `/histoire/${e.id}`, e.winner?.name ? `élu : ${e.winner.name}` : ""]))], ...sections];
  if (p === "/classements") sections = [["Les classements", linkList(RANKINGS().map(([slug, t]) => [t, `/classements/${slug}`]))], ...sections];
  let ld = [];
  if ((p === "/sondages" || p === "/2027") && POLL) { sections = [["La moyenne des sondages du premier tour", pollSummaryHtml()], ...sections]; ld = pollDatasetLd(); }
  if ((p === "/sondages" || p === "/2027") && !OPEN) sections = [[quiet.title.fr, quietHtml()], ...sections];
  const extra = SECTION_TEXT[p]?.();
  if (extra?.length) sections = [...extra, ...sections];
  if (p === "/verifications") ld = [{ "@type": "CollectionPage", name: t, url: `${ORIGIN}${p}` }];
  if (p === "/2027/voter") { sections =[["Questions fréquentes", VOTE_FAQ.map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join("")], ...sections]; ld = [{ "@type": "FAQPage", mainEntity: VOTE_FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) }]; }
  page({ path: p, title: t, desc: d, sections, ld, priority: pr, lastmod: LASTMOD[p] });
}

// ---------------------------------------------------------------- rankings (slugs and titles from src/lib/rankings.ts)
/** [slug, title, { data, dir, unit, show }] for each ranking */
function RANKINGS() {
  const src = readFileSync("src/lib/rankings.ts", "utf8");
  const out = [...src.matchAll(/\{ slug: "([\w-]+)", data: "([\w-]+)", dir: "(asc|desc)"[^\n]*?title: \["([^"]+)"[^\n]*?unit: "([^"]+)"([^\n]*)/g)].map((m) => [m[1], m[4], { data: m[2], dir: m[3], unit: m[5], show: /show:/.test(m[6]) }]);
  const crime = src.match(/const CRIME[^=]*=\s*\[([\s\S]*?)\n\];/);
  if (crime) for (const m of crime[1].matchAll(/\["(\w+)", "([^"]+)"/g)) out.push([`delinquance-${m[1]}`, `Les communes les plus sûres : ${m[2].toLowerCase()}`, { data: `crime-${m[1]}`, dir: "asc", unit: "‰", show: false }]);
  return out;
}
// The top of each ranking among towns of 20,000 inhabitants or more, as text: in a small town a handful of sales or
// offences makes a figure jump, and the page lists names only (the town pages are app-only, see TOWN_PAGES).
const RANK_MIN_POP = 20000;
const townIdx = tryJson("rankings/towns.json");
const depNameOf = new Map(departments.map((d) => [d.department, Object.values(d.communes ?? {})[0]?.department?.name ?? d.department]));
const dec = (v, n = 1) => (Math.round(v * 10 ** n) / 10 ** n).toFixed(n).replace(".", ",");
const rankValue = (v, unit) => ({ score: `${Math.round(v)}/100`, pop: `${nf(v)} habitants`, "€": `${nf(v)} €`, "€/m²": `${nf(v)} €/m²`, "%": `${dec(v)} %`, "‰": dec(v, v < 10 ? 2 : 1), apl: dec(v) })[unit] ?? dec(v);
function rankingTop(meta) {
  if (!townIdx || meta.show) return null;
  const vals = tryJson(`rankings/k-${meta.data}.json`);
  if (!Array.isArray(vals)) return null;
  const rows = vals.map((v, i) => [v, i]).filter(([v, i]) => v != null && Number.isFinite(v) && (townIdx.pops[i] ?? 0) >= RANK_MIN_POP);
  rows.sort((a, b) => (meta.dir === "desc" ? b[0] - a[0] : a[0] - b[0]));
  return rows.length ? `<p>Les 20 premières parmi les ${nf(rows.length)} communes de ${nf(RANK_MIN_POP)} habitants ou plus. Toutes les communes, et la vôtre, sont classées dans la page.</p><ol>${rows.slice(0, 20).map(([v, i]) => `<li>${esc(townIdx.names[i])} (${esc(depNameOf.get(townIdx.deps[i]) ?? townIdx.deps[i])}) : ${esc(rankValue(v, meta.unit))}</li>`).join("")}</ol>` : null;
}
for (const [slug, t, meta] of RANKINGS()) {
  const top = rankingTop(meta);
  page({ path: `/classements/${slug}`, title: t, desc: `${t}. Le classement de toutes les communes de France, avec la position de la vôtre. Données publiques (INSEE, ministère de l’Intérieur, DGFiP).`, trail: [["Accueil", "/"], ["Classements des communes", "/classements"]], sections: top ? [["Le haut du classement", top]] : [], priority: 0.5 });
}

// ---------------------------------------------------------------- MPs and districts
for (const m of deputes) {
  const name = `${m.prenom} ${m.nom}`;
  const role = fem(m) ? "Députée" : "Député";
  const where = m.numCirco ? `de la ${ord(m.numCirco)} circonscription ${m.departement ? `(${m.departement})` : ""}`.trim() : "";
  const part = m.stats?.participation != null ? ` Participation aux votes : ${Math.round(100 * m.stats.participation)} %.` : "";
  // the figure first: descriptions are cut at 158 characters
  const desc = `${name}, ${role.toLowerCase()} ${m.groupe?.abrev ?? ""} ${where}.${part} Ses votes à l’Assemblée nationale, sa présence, ses interventions en séance, sa fidélité à son groupe.`.replace(/\s+/g, " ");
  page({
    path: `/depute/${m.id}`, title: `${name}, ${role.toLowerCase()}${m.departement ? ` (${m.departement}${m.numCirco ? `, ${ord(m.numCirco)} circonscription` : ""})` : ""}`, h1: name, desc,
    trail: [["Accueil", "/"], ["Les députés", "/assemblee"]],
    sections: [
      ["En bref", factList([
        ["Groupe", m.groupe?.libelle ?? "—"],
        m.circo && ["Circonscription", `${m.departement ?? ""}, ${ord(m.numCirco)} circonscription`],
        m.profession && ["Profession", m.profession],
        m.naissance && ageOf(m.naissance) && ["Âge", `${ageOf(m.naissance)} ans`],
        m.debutMandat && [`${role} depuis le`, frDate(m.debutMandat)],
        m.stats?.scrutins && ["Votes", `${nf(m.stats.pour ?? 0)} pour, ${nf(m.stats.contre ?? 0)} contre, ${nf(m.stats.abstention ?? 0)} abstentions, sur ${nf(m.stats.scrutins)} scrutins publics`],
        m.stats?.participation != null && ["Participation aux scrutins", pct(m.stats.participation)],
      ])],
      ...(m.circo && leg24Html(m.circo) ? [["Législatives 2024 dans sa circonscription", leg24Html(m.circo)]] : []),
      ["Ailleurs", linkList([
        ...(m.circo ? [[`La ${ord(m.numCirco)} circonscription ${m.departement ? `(${m.departement})` : ""} : communes et résultats`, `/circo/${m.circo}`]] : []),
        ...(m.numDepartement && m.numDepartement !== "99" ? [[`Les communes du département`, `/explorer/${m.numDepartement}`], [`Les sénateurs du département`, `/senat/${m.numDepartement}`]] : []),
        ...deputes.filter((o) => o.numDepartement === m.numDepartement && o.id !== m.id).slice(0, 8).map((o) => [`${o.prenom} ${o.nom}, ${fem(o) ? "députée" : "député"} ${o.groupe?.abrev ?? ""}`, `/depute/${o.id}`]),
        ...(m.hatvp ? [["Sa déclaration d’intérêts (HATVP)", m.hatvp]] : []),
      ])],
    ],
    image: AN_PHOTO(m.id),
    ld: [{ "@type": "Person", name, givenName: m.prenom, familyName: m.nom, jobTitle: role, ...(m.profession ? { hasOccupation: { "@type": "Occupation", name: m.profession } } : {}), ...(m.groupe?.libelle ? { memberOf: { "@type": "Organization", name: m.groupe.libelle } } : {}), url: ORIGIN + `/depute/${m.id}`, image: AN_PHOTO(m.id), ...(m.naissance ? { birthDate: m.naissance } : {}) }],
    group: "elus", priority: 0.7,
  });
}
for (const code of districtCodes) {
  const dj = tryJson(`districts/${code}.json`);
  if (!dj) continue;
  const mp = mpByCirco.get(code);
  dj.label = dj.label?.replace(/^(\d+)ème\b/, "$1e"); // French ordinals: 5e, not 5ème
  const label = `${dj.department?.name ?? ""} : ${dj.label ?? code}`;
  page({
    path: `/circo/${code}`, title: `${dj.department?.name ? `${dj.department.name} : ` : ""}${dj.label ?? "circonscription"}, résultats et député`, h1: label,
    desc: `La ${dj.label ?? "circonscription"} ${dj.department?.name ? `(${dj.department.name})` : ""} : ${mp ? `son ${fem(mp) ? "députée" : "député"}, ${mp.prenom} ${mp.nom} (${mp.groupe?.abrev ?? ""}), ` : ""}les résultats des législatives 2024, ses communes, son profil.`.replace(/\s+/g, " "),
    trail: [["Accueil", "/"], ["Les députés", "/assemblee"]],
    sections: [
      ...(mp ? [[fem(mp) ? "La députée" : "Le député", linkList([[`${mp.prenom} ${mp.nom}`, `/depute/${mp.id}`, mp.groupe?.libelle]])]] : []),
      ...(leg24Html(code) ? [["Législatives 2024", leg24Html(code)]] : []),
      ...(townsOfDistrict.get(code)?.length ? [["Ses communes", textList(townsOfDistrict.get(code).sort((a, b) => b[1] - a[1]).slice(0, 60).map(([c]) => [c.name]))]] : []),
    ],
    ...(mp ? { image: AN_PHOTO(mp.id) } : {}),
    group: "elus", priority: 0.5,
  });
}

// ---------------------------------------------------------------- senators, MEPs
for (const s of senateurs) {
  const name = `${s.prenom} ${s.nom}`;
  const role = fem(s) ? "Sénatrice" : "Sénateur";
  page({
    path: `/senateur/${s.id}`, title: `${name}, ${role.toLowerCase()} ${s.circonscription ? `(${s.circonscription})` : ""}`.trim(), h1: name,
    desc: `${name}, ${role.toLowerCase()} ${s.groupe?.abrev ?? ""} ${s.circonscription ? `(${s.circonscription})` : ""}. Ses votes au Sénat, ses interventions, sa commission.`.replace(/\s+/g, " "),
    trail: [["Accueil", "/"], ["Les sénateurs", "/senat"]],
    sections: [
      ["En bref", factList([
        s.groupe?.libelle && ["Groupe", s.groupe.libelle],
        s.circonscription && ["Département", s.circonscription],
        s.commission?.libelle && ["Commission", `${s.commission.libelle}${s.commission.fonction && s.commission.fonction !== "Membre" ? ` (${s.commission.fonction.toLowerCase()})` : ""}`],
        s.profession && ["Profession", s.profession],
        s.naissance && ageOf(s.naissance) && ["Âge", `${ageOf(s.naissance)} ans`],
        s.serie && ["Série", `${s.serie} (renouvellement par moitié tous les trois ans)`],
        s.stats?.scrutins && ["Votes", `${nf(s.stats.pour ?? 0)} pour, ${nf(s.stats.contre ?? 0)} contre, ${nf(s.stats.abstention ?? 0)} abstentions, sur ${nf(s.stats.scrutins)} scrutins publics`],
        s.stats?.participation != null && ["Participation aux scrutins", pct(s.stats.participation)],
      ])],
      ...(s.numDepartement ? [["Ailleurs", linkList([
        [`Les sénateurs du département (${s.circonscription ?? ""})`, `/senat/${s.numDepartement}`],
        [`Les communes du département`, `/explorer/${s.numDepartement}`],
        ...deputes.filter((o) => o.numDepartement === s.numDepartement).slice(0, 8).map((o) => [`${o.prenom} ${o.nom}, ${fem(o) ? "députée" : "député"} ${o.groupe?.abrev ?? ""}`, `/depute/${o.id}`]),
      ])]] : []),
    ],
    ld: [{ "@type": "Person", name, givenName: s.prenom, familyName: s.nom, jobTitle: role, ...(s.groupe?.libelle ? { memberOf: { "@type": "Organization", name: s.groupe.libelle } } : {}), url: ORIGIN + `/senateur/${s.id}` }],
    group: "elus", priority: 0.6,
  });
}
const senDeps = new Map();
for (const s of senateurs) if (s.numDepartement) senDeps.set(s.numDepartement, [...(senDeps.get(s.numDepartement) ?? []), s]);
for (const [dep, list] of senDeps) {
  const name = list[0].circonscription ?? dep;
  page({
    path: `/senat/${dep}`, title: `Sénateurs : ${name} (${dep})`, desc: `${name} (${dep}), ${list.length} sénateur${list.length > 1 ? "s" : ""} : ${list.map((s) => `${s.prenom} ${s.nom}`).join(", ")}. Leurs votes et leurs interventions au Sénat.`,
    trail: [["Accueil", "/"], ["Les sénateurs", "/senat"]],
    sections: [["Les sénateurs", linkList(list.map((s) => [`${s.prenom} ${s.nom}`, `/senateur/${s.id}`, s.groupe?.abrev]))]],
    group: "elus", priority: 0.4,
  });
}
for (const m of meps) {
  const name = `${m.prenom} ${m.nom}`;
  page({
    path: `/eurodepute/${m.id}`, title: `${name}, ${fem(m) ? "eurodéputée" : "eurodéputé"}`, h1: name,
    desc: `${name}, ${fem(m) ? "eurodéputée" : "eurodéputé"} ${m.parti?.libelle ? `(${m.parti.libelle})` : ""}, groupe ${m.groupe?.libelle ?? ""} au Parlement européen : ses votes et ses discours.`.replace(/\s+/g, " "),
    trail: [["Accueil", "/"], ["Les eurodéputés", "/europe"]],
    sections: [
      ["En bref", factList([
        m.groupe?.libelle && ["Groupe au Parlement européen", m.groupe.libelle],
        m.parti?.libelle && ["Parti", m.parti.libelle],
        m.naissance && ageOf(m.naissance) && ["Âge", `${ageOf(m.naissance)} ans`],
        m.mandats?.[0]?.[0] && ["Eurodéputé·e depuis le", frDate(m.mandats[0][0])],
        m.stats?.cast && ["Votes", `${nf(m.stats.pour ?? 0)} pour, ${nf(m.stats.contre ?? 0)} contre, ${nf(m.stats.abstention ?? 0)} abstentions, sur ${nf(m.stats.eligible ?? m.stats.cast)} votes`],
        m.stats?.participation != null && ["Participation", pct(m.stats.participation)],
        m.stats?.group?.rate != null && ["Vote avec son groupe", pct(m.stats.group.rate)],
        m.stats?.france?.rate != null && ["Vote avec la majorité des élus français", pct(m.stats.france.rate)],
      ])],
      ["Les autres eurodéputés de son groupe", linkList(meps.filter((o) => o.groupe?.abrev === m.groupe?.abrev && o.id !== m.id).map((o) => [`${o.prenom} ${o.nom}`, `/eurodepute/${o.id}`, o.parti?.libelle]))],
    ],
    ...(/^https:\/\/www\.europarl\.europa\.eu\//.test(m.photo ?? "") ? { image: m.photo } : {}),
    ld: [{ "@type": "Person", name, jobTitle: "Membre du Parlement européen", ...(m.groupe?.libelle ? { memberOf: { "@type": "Organization", name: m.groupe.libelle } } : {}), url: ORIGIN + `/eurodepute/${m.id}` }],
    group: "elus", priority: 0.5,
  });
}

// ---------------------------------------------------------------- candidates, programmes
for (const c of candidates) {
  const full = tryJson(`candidates/${c.slug}.json`);
  const prog = programmes.find((p) => p.slug === c.slug);
  page({
    path: `/candidat/${c.slug}`, title: `${c.name} 2027 : ${OPEN ? "sondages, " : ""}programme, parcours`, h1: c.name,
    desc: `${c.name} (${c.party?.fr ?? ""}) : ${c.role?.fr ?? "candidat à la présidentielle 2027"}. ${OPEN ? "Sondages, programme" : "Programme"}, parcours, patrimoine déclaré, mandats.`,
    trail: [["Accueil", "/"], ["Présidentielle 2027", "/2027"]],
    sections: [
      ["En bref", factList([
        c.party?.fr && ["Parti", c.party.fr],
        c.role?.fr && ["Fonction", c.role.fr],
        full?.born?.date && ["Naissance", `${frDate(full.born.date)}${full.born.place ? `, ${full.born.place}` : ""}${ageOf(full.born.date) ? ` (${ageOf(full.born.date)} ans)` : ""}`],
      ])],
      ...(full?.mandates?.length ? [["Mandats", `<ul>${full.mandates.slice(0, 12).map((x) => `<li>${esc(x.label?.fr ?? x.office ?? "")}${x.from ? ` (${x.from.slice(0, 4)}–${x.to ? x.to.slice(0, 4) : "en cours"})` : ""}</li>`).join("")}</ul>`]] : []),
      ...(full?.candidacies?.length ? [["Candidatures passées", `<ul>${full.candidacies.slice(0, 12).map((x) => `<li>${esc(`${x.date?.slice(0, 4) ?? ""} · ${x.office?.fr ?? x.type ?? ""}${x.place ? `, ${x.place}` : ""}${x.pct != null ? ` : ${String(x.pct).replace(".", ",")} %` : ""}${x.elected ? " (élu·e)" : ""}`)}</li>`).join("")}</ul>`]] : []),
      ...((arts) => (arts.length ? [[`Les articles sur ${c.name}`, articleLinks(arts)]] : []))(articleIndex.filter((x) => x.candidates?.includes(c.slug)).slice(0, 10)),
      ["À lire", linkList([...(prog ? [[`Le programme ${de(c.name)}`, `/programmes/${c.slug}`]] : []), ...(OPEN ? [["Les sondages de la présidentielle", "/sondages"]] : []), ["Le quiz : quel candidat vous ressemble ?", "/quiz"], ...candidates.filter((o) => o.slug !== c.slug).map((o) => [o.name, `/candidat/${o.slug}`, o.party?.fr])])],
    ],
    ...(/^https:\/\/(commons|upload)\.wikimedia\.org\//.test(c.photo ?? "") ? { image: c.photo } : {}),
    ld: [{ "@type": "Person", name: c.name, ...(c.photo ? { image: c.photo } : {}), ...(c.party?.fr ? { affiliation: { "@type": "Organization", name: c.party.fr } } : {}), ...(full?.born?.date ? { birthDate: full.born.date } : {}), ...(full?.wikidata ? { sameAs: [`https://www.wikidata.org/wiki/${full.wikidata}`] } : {}), url: ORIGIN + `/candidat/${c.slug}` }],
    group: "pages", priority: 0.8, lastmod: CANDIDATES_DATE,
  });
}
/** A platform's summary and its main measures in its latest version, as text (public/data/programmes/<slug>.json) */
function programmeText(slug) {
  const f = tryJson(`programmes/${slug}.json`);
  if (!f) return [];
  const out = [];
  if (typeof f.summary?.fr === "string") out.push(["En bref", `<p>${esc(f.summary.fr)}</p>`]);
  const latest = f.versions?.at(-1);
  const measures = (f.measures ?? []).map((m) => m.texts?.[latest?.id]).filter((t) => typeof t === "string" && t.trim());
  const highlights = (f.highlights ?? []).map((h) => h.fr).filter(Boolean);
  const items = measures.length ? measures : highlights;
  if (items.length) out.push([measures.length ? `Les mesures${latest?.label?.fr ? ` (${latest.label.fr})` : ""}` : "Ce qui a changé, en chiffres", `<ul>${items.slice(0, 12).map((t) => `<li>${esc(t)}</li>`).join("")}</ul>${latest?.url ? `<p>Source : <a href="${esc(latest.url)}" rel="nofollow">${esc(latest.title ?? latest.label?.fr ?? "le programme")}</a></p>` : ""}`]);
  return out;
}
/** The candidate's own documents to download, and what they have said since (documents.json, declarations.json) */
function programmeDocs(slug) {
  const c = tryJson("programmes/documents.json")?.candidates?.[slug], docs = c?.docs ?? [];
  const said = (tryJson("programmes/declarations.json")?.items ?? []).filter((d) => d.slug === slug);
  const out = [];
  if (c) out.push(["Télécharger les documents originaux (PDF)", `${c.note ? `<p>${esc(c.note.fr)}${c.link ? ` <a href="${esc(c.link.url)}" rel="nofollow">${esc(c.link.fr)}</a>` : ""}</p>` : ""}<ul>${docs.map((d) => `<li><a href="${esc(d.file ?? d.source)}"${d.file ? "" : ' rel="nofollow"'}>${esc(d.title.fr)}</a> (PDF, ${d.pages} pages, ${esc(d.date.slice(0, 4))})</li>`).join("")}</ul>`]);
  if (said.length) out.push(["Depuis, ce qui a changé dans ses déclarations", `<ul>${said.map((d) => `<li>${esc(d.fr)} <a href="${esc(d.sources[0].url)}" rel="nofollow">${esc(d.sources[0].title)}</a></li>`).join("")}</ul>`]);
  return out;
}
for (const p of programmes) {
  const pf = tryJson(`programmes/${p.slug}.json`);
  if (pf) {
    const a = PA.analyse(pf);
    page({
      path: `/programmes/${p.slug}/analyse`, title: `${p.candidate} : analyse du programme, ce qui a changé et ce que ses élus ont voté`, h1: `${p.candidate} : le programme analysé`,
      desc: `Le programme ${de(p.candidate)} analysé : ${a.counts.modified} mesures modifiées, ${a.counts.dropped} ${a.dropWord}, ${a.counts.new} nouvelles${a.counts.votes ? `, ${a.counts.votesAgainst} votes de ses élus contre la promesse sur ${a.counts.votes}` : ""}. PDF à télécharger.`,
      trail: [["Accueil", "/"], ["Les programmes", "/programmes"], [p.candidate, `/programmes/${p.slug}`]],
      lead: `<p><a href="/programmes/pdf/${p.slug}.pdf">Télécharger l’analyse en PDF</a></p>${PA.analysisHtml(a, String(pf.generatedAt ?? "").slice(0, 10) || new Date().toISOString().slice(0, 10)).replace(/<h1>[\s\S]*?<\/h1>/, "")}`, // the page has its own h1
      group: "pages", priority: 0.6,
    });
  }
  page({
    path: `/programmes/${p.slug}`, title: `Le programme ${de(p.candidate)} pour 2027${p.programme ? ` : ${p.programme}` : ""}`, h1: `${p.candidate} : ${p.programme ?? "le programme"}`,
    desc: `Le programme ${de(p.candidate)} (${p.party ?? ""}) mesure par mesure : ce qu’il propose, ce que ça coûte selon le parti et selon les instituts, ce que dit le droit, et comment ses élus votent.`,
    trail: [["Accueil", "/"], ["Les programmes", "/programmes"]],
    sections: [...programmeDocs(p.slug), ...programmeText(p.slug), ["À lire", linkList([...(pf ? [["L’analyse : ce qui a changé, ce que ses élus ont voté", `/programmes/${p.slug}/analyse`]] : []), [`${p.candidate}, la fiche`, `/candidat/${p.slug}`], ["Comparer les programmes par thème", "/programmes"]])]],
    group: "pages", priority: 0.8,
  });
}

// ---------------------------------------------------------------- articles (public/data/articles, docs/data-articles.md)
// The app reads new articles live from GitHub as soon as they are pushed; their static pages, with the full text
// for search engines, are written here at the next build.
const pixelSvg = (img, label) => {
  const byColour = new Map();
  (img?.rows ?? []).forEach((row, y) => {
    for (let x = 0; x < row.length;) {
      let end = x + 1;
      while (end < row.length && row[end] === row[x]) end++;
      const c = img.palette?.[row[x]];
      if (c && /^#[0-9a-fA-F]{3,8}$/.test(c)) byColour.set(c, [...(byColour.get(c) ?? []), `M${x} ${y}h${end - x}v1h-${end - x}z`]);
      x = end;
    }
  });
  const w = Math.max(0, ...(img?.rows ?? []).map((r) => r.length)), h = img?.rows?.length ?? 0;
  return `<svg class="px-art" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges" role="img" aria-label="${esc(label)}">${[...byColour].map(([c, d]) => `<path fill="${c}" d="${d.join("")}"/>`).join("")}</svg>`;
};
const inlineMd = (t) => esc(t).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/\[([^\]]+)\]\(((?:#\/|https:\/\/)[^)\s]+)\)/g, (_, l, href) => `<a href="${href.startsWith("#/") ? href.slice(1) : href}">${l}</a>`);
const RSS_LINK = `<link rel="alternate" type="application/rss+xml" title="Third Estate : articles" href="${ORIGIN}/articles/feed.xml" />`;
mkdirSync(join(DIST, "articles", "img"), { recursive: true });
const candName = new Map(candidates.map((c) => [c.slug, c.name]));
const words = (blocks) => blocks.map((b) => b.p ?? b.h2 ?? b.quote ?? (b.list ?? []).join(" ")).join(" ").split(/\s+/).filter(Boolean).length;
for (const s of allArticles) {
  const a = tryJson(`articles/${s.slug}.json`);
  if (!a?.body?.fr) continue;
  if (aboutPolls(s)) { // its address keeps answering, without its text
    page({ path: `/articles/${a.slug}`, title: "Un article sur les sondages, masqué pour l’instant", desc: quiet.text.fr, trail: [["Accueil", "/"], ["Articles", "/articles"]], sections: [[quiet.title.fr, quietHtml()], ["Les autres articles", articleLinks(articleIndex.slice(0, 5))]], group: "articles", priority: 0.7 });
    continue;
  }
  let cut = 0;
  if (SILENT) {
    ({ blocks: a.body.fr, cut } = withoutPolls(a.body.fr));
    if (a.keyPoints) a.keyPoints.fr = a.keyPoints.fr.filter((x) => !talksPolls(x));
    a.sources = a.sources.filter((x) => !talksPolls(x.title));
    a.related = a.related?.filter((r) => !talksPolls(r.fr));
  }
  const html = a.body.fr.map((b) => b.h2 ? `<h2>${inlineMd(b.h2)}</h2>` : b.p ? `<p>${inlineMd(b.p)}</p>` : b.list ? `<ul>${b.list.map((x) => `<li>${inlineMd(x)}</li>`).join("")}</ul>` : b.quote ? `<blockquote><p>${inlineMd(b.quote)}</p><footer>${inlineMd(b.who ?? "")}</footer></blockquote>` : "").join("");
  // the share image: the pixel picture as a 1280×720 PNG (link previews, Google Discover, the article's structured data)
  const img = a.image ? `${ORIGIN}/articles/img/${a.slug}.png` : null;
  if (a.image) writeFileSync(join(DIST, "articles", "img", `${a.slug}.png`), pngOf(a.image, 10));
  const points = a.keyPoints?.fr ?? [];
  const lead = `<p class="eyebrow"><time datetime="${esc(a.date)}">${esc(articleDate(a.date))}</time> · Rédaction Third Estate</p>`
    + (a.image ? `<figure>${pixelSvg(a.image, a.image.alt?.fr ?? "")}</figure>` : "")
    + (points.length ? `<aside><h2>L’essentiel</h2><ul>${points.map((x) => `<li>${inlineMd(x)}</li>`).join("")}</ul></aside>` : "")
    + (cut ? `<p class="quiet-cut">${cut > 1 ? `${cut} passages citant des sondages sont masqués` : "Un passage citant des sondages est masqué"} jusqu’à dimanche 20 h, comme la loi le demande la veille et le jour du vote.</p>` : "")
    + `<div class="ar-body">${html}</div>`;
  const score = (x) => (x.candidates ?? []).filter((c) => a.candidates?.includes(c)).length * 2 + (x.tags ?? []).filter((t) => a.tags?.includes(t)).length;
  const more = articleIndex.filter((x) => x.slug !== a.slug).map((x) => [x, score(x)]).sort((p, q) => q[1] - p[1] || q[0].date.localeCompare(p[0].date)).slice(0, 5).map((p) => p[0]);
  page({
    path: `/articles/${a.slug}`, title: a.title.fr, h1: a.title.fr, desc: a.dek.fr, lead,
    trail: [["Accueil", "/"], ["Articles", "/articles"]],
    sections: [
      ["Sources", linkList(a.sources.map((x) => [`${x.title} (${x.outlet})`, x.url]))],
      ...(more.length ? [["À lire aussi", articleLinks(more)]] : []),
      ...(a.related?.length ? [["Pour aller plus loin", linkList(a.related.map((r) => [r.fr, r.href.slice(1)]))]] : []),
      ["Third Estate", linkList([["Nos sources et notre méthode", "/sources"], ["Signaler une erreur", "/mentions-legales"]])],
    ],
    image: img, ogType: "article",
    head: `${RSS_LINK}<meta property="article:published_time" content="${esc(a.date)}" /><meta property="article:modified_time" content="${esc(a.updated ?? a.date)}" /><meta property="article:section" content="Présidentielle 2027" />${(a.tags ?? []).map((t) => `<meta property="article:tag" content="${esc(t)}" />`).join("")}<meta name="twitter:card" content="summary_large_image" />`,
    ld: [{
      "@type": "NewsArticle", headline: a.title.fr, description: a.dek.fr, inLanguage: "fr",
      datePublished: a.date, dateModified: a.updated ?? a.date, mainEntityOfPage: `${ORIGIN}/articles/${a.slug}`,
      author: { "@type": "Organization", name: "Third Estate", url: ORIGIN + "/", publishingPrinciples: ORIGIN + "/sources" },
      publisher: { "@type": "Organization", name: "Third Estate", logo: { "@type": "ImageObject", url: ORIGIN + "/favicon.svg" } },
      ...(a.tags?.length ? { keywords: a.tags.join(", ") } : {}),
      ...(img ? { image: [{ "@type": "ImageObject", url: img, width: 1280, height: 720 }] } : {}),
      articleSection: "Présidentielle 2027", wordCount: words(a.body.fr), isAccessibleForFree: true,
      ...(a.candidates?.length ? { about: a.candidates.filter((c) => candName.has(c)).map((c) => ({ "@type": "Person", name: candName.get(c), url: `${ORIGIN}/candidat/${c}` })) } : {}),
      citation: a.sources.map((x) => x.url),
    }],
    group: "articles", priority: 0.7, lastmod: String(a.updated ?? a.date).slice(0, 10),
  });
}
page({
  path: "/articles", title: "Articles : la campagne présidentielle 2027 au jour le jour",
  h1: "Articles", desc: "Ce qui s’est passé dans la course à l’Élysée et pourquoi cela compte : des synthèses courtes et neutres de l’actualité de la présidentielle 2027, chaque fait renvoyant à l’article de presse qui le rapporte.",
  trail: [["Accueil", "/"], ["Présidentielle 2027", "/2027"]],
  sections: [["Tous les articles", articleLinks(articleIndex)], ["Ailleurs sur Third Estate", sectionLinks]],
  ld: [{ "@type": "CollectionPage", name: "Articles", url: `${ORIGIN}/articles` }, { "@type": "ItemList", itemListElement: articleIndex.slice(0, 30).map((x, i) => ({ "@type": "ListItem", position: i + 1, url: `${ORIGIN}/articles/${x.slug}` })) }],
  head: RSS_LINK,
  group: "articles", priority: 0.8, lastmod: articleIndex[0] ? String(articleIndex[0].updated ?? articleIndex[0].date).slice(0, 10) : undefined,
});

// the articles' RSS feed, for readers and news aggregators
const xmlEsc = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
writeFileSync(join(DIST, "articles", "feed.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>
<title>Third Estate : articles</title><link>${ORIGIN}/articles</link><description>L’actualité de la présidentielle 2027, en articles courts et sourcés.</description><language>fr</language>
<atom:link href="${ORIGIN}/articles/feed.xml" rel="self" type="application/rss+xml" />
${articleIndex.slice(0, 30).map((x) => `<item><title>${xmlEsc(x.title.fr)}</title><link>${ORIGIN}/articles/${x.slug}</link><guid>${ORIGIN}/articles/${x.slug}</guid><pubDate>${new Date(x.date).toUTCString()}</pubDate><description>${xmlEsc(x.dek.fr)}</description>${x.image ? `<enclosure url="${ORIGIN}/articles/img/${x.slug}.png" type="image/png" length="0" />` : ""}</item>`).join("\n")}
</channel></rss>
`);

checksPages();
debatesPages();
themePages();

// ---------------------------------------------------------------- past elections
const pct2 = (v) => `${String(Math.round(v * 100) / 100).replace(".", ",")} %`;
function electionText(e) {
  const f = tryJson(`history/presidential/${e.id}.json`);
  return (f?.rounds ?? []).map((r) => [
    `${r.round === 2 ? "Second tour" : r.round === 1 ? (f.rounds.length > 1 ? "Premier tour" : "Résultat") : `${r.round}e tour`}, ${frDate(r.date)}`,
    `${r.turnoutPct != null ? `<p>Participation : ${pct2(r.turnoutPct)}${r.totals?.exprimes ? `, ${nf(r.totals.exprimes)} suffrages exprimés` : ""}.</p>` : ""}<ol>${[...r.candidates].sort((a, b) => b.pct - a.pct).slice(0, 12).map((c) => `<li>${esc(c.name)}${c.party ? ` (${esc(c.party)})` : ""} : ${pct2(c.pct)}${c.elected ? " (élu)" : c.qualified ? " → second tour" : ""}</li>`).join("")}</ol>`,
  ]);
}
for (const e of elections) {
  page({
    path: `/histoire/${e.id}`, title: `Résultats de l’élection présidentielle de ${elections.filter((x) => x.year === e.year).length > 1 ? (e.rounds?.[0]?.date ? `${MONTHS[Number(String(e.rounds[0].date).slice(5, 7)) - 1]} ` : "") : ""}${e.year}`, h1: e.title.fr, sections: electionText(e),
    desc: `${e.title.fr}${e.winner?.name ? ` : élection ${de(e.winner.name)}` : ""}. Les résultats${e.direct ? " tour par tour, la carte, la participation" : ""}, le contexte. ${e.method?.fr ?? ""}.`.replace(/\s+/g, " "),
    trail: [["Accueil", "/"], ["Toutes les élections depuis 1848", "/resultats"]],
    group: "pages", priority: 0.5,
  });
}

// ---------------------------------------------------------------- departments and towns
let towns = 0;
for (const d of departments) {
  const list = Object.values(d.communes ?? {});
  const depName = list[0]?.department?.name ?? d.department;
  const depCode = d.department;
  page({
    path: `/explorer/${depCode}`, title: `${depName} (${depCode}) : toutes les communes`,
    desc: `${depName} (${depCode}), ${nf(list.filter((c) => c.type === "commune").length)} communes : maire, député, résultats électoraux, sécurité, écoles, finances, prix de l’immobilier.`,
    trail: [["Accueil", "/"], ["Toutes les communes", "/explorer"]],
    sections: [
      ["Les plus grandes communes", textList([...list].filter((c) => c.type === "commune" && c.population?.value).sort((a, b) => b.population.value - a.population.value).slice(0, 15).map((c) => [c.name, `${nf(c.population.value)} habitants`]))],
      ["Les élus du département", linkList([
        ...deputes.filter((m) => m.numDepartement === depCode).map((m) => [`${m.prenom} ${m.nom}, ${fem(m) ? "députée" : "député"} de la ${ord(m.numCirco)} circonscription`, `/depute/${m.id}`, m.groupe?.abrev]),
        ...(senDeps.has(depCode) ? [[`Les sénateurs du département (${depName})`, `/senat/${depCode}`]] : []),
      ])],
      ["Toutes les communes", textList([...list].sort((a, b) => a.name.localeCompare(b.name, "fr")).map((c) => [c.name, c.postcodes?.[0]]))],
    ],
    group: "departements", priority: 0.5,
  });
  if (!TOWN_PAGES) continue;
  const muni = tryJson(`municipal/${depCode}.json`)?.communes ?? {};
  const ranks = tryJson(`rankings/ranks/${depCode}.json`) ?? {};
  const located = list.filter((c) => c.centroid && c.type === "commune");
  for (const c of list) {
    const pop = c.population?.value;
    const mayor = c.elected?.mayor?.status === "ok" ? titleCase(c.elected.mayor.name) : null;
    const mps = (c.districts ?? []).map((x) => mpByCirco.get(x.code)).filter(Boolean);
    const m26 = muni[c.code]?.y2026;
    const win = m26?.winner;
    const flat = c.property?.status === "ok" ? c.property.apartment?.medianPerM2 : null;
    const house = c.property?.status === "ok" ? c.property.house?.medianPerM2 : null;
    const bits = [mayor ? `maire : ${mayor}` : "", pop ? `${nf(pop)} habitants` : ""].filter(Boolean).join(", ");

    // the town in figures: only what the data holds for this town, so every page says something of its own
    const facts = [
      ["Département", `${depName} (${depCode})`],
      c.region?.name && ["Région", c.region.name],
      pop && ["Population", `${nf(pop)} habitants${c.population.year ? ` (${c.population.year})` : ""}`],
      c.postcodes?.length && ["Code postal", c.postcodes.slice(0, 6).join(", ") + (c.postcodes.length > 6 ? "…" : "")],
      mayor && ["Maire", `${mayor}${c.elected.mayor.since ? `, depuis le ${frDate(c.elected.mayor.since)}` : ""}`],
      c.elected?.council?.count && ["Conseil municipal", `${c.elected.council.count} élus`],
      c.cantons?.length && ["Canton", c.cantons.map((x) => x.name).join(", ")],
      flat && ["Prix des appartements", `${nf(flat)} €/m² (médiane ${c.property.year})`],
      house && ["Prix des maisons", `${nf(house)} €/m² (médiane ${c.property.year})`],
      c.broadband?.ftth?.status === "ok" && ["Fibre", `${String(c.broadband.ftth.share).replace(".", ",")} % des locaux raccordables`],
      c.health?.gpAccess?.status === "ok" && ["Accès aux généralistes", `${String(c.health.gpAccess.value).replace(".", ",")} consultations par an et par habitant (France : ${String(c.health.gpAccess.national).replace(".", ",")})`],
      c.assets?.monuments?.count && ["Monuments historiques", `${nf(c.assets.monuments.count)}`],
    ].filter(Boolean);
    const sections = [["La commune en bref", `<dl class="facts">${facts.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>`]];

    if (win) {
      const r = m26.rounds?.[(m26.decidedRound ?? 1) - 1];
      sections.push(["Municipales 2026", `<p>${esc(`Liste élue${m26.decidedRound === 2 ? " au second tour" : m26.decidedRound === 1 ? " dès le premier tour" : ""} : « ${win.label} », menée par ${titleCase(win.head?.name ?? "")}${win.pctExpressed != null ? `, ${String(win.pctExpressed).replace(".", ",")} % des suffrages exprimés` : ""}${win.seats ? `, ${win.seats} sièges sur ${muni[c.code].seats}` : ""}.${r?.turnoutPct != null ? ` Participation : ${String(r.turnoutPct).replace(".", ",")} %.` : ""}`)}</p>`]);
    }
    const crime = c.local?.crime?.status === "ok" ? c.local.crime.values : null;
    if (crime) {
      const row = (k, label, unit) => crime[k] ? `<li>${esc(label)} : ${esc(String(crime[k][1]).replace(".", ","))} ${unit}</li>` : "";
      const items = row("burglary", "Cambriolages de logement", "pour 1 000 logements") + row("theftFromPersons", "Vols sans violence contre des personnes", "pour 1 000 habitants") + row("physicalViolenceOther", "Violences physiques hors famille", "pour 1 000 habitants") + row("criminalDamage", "Destructions et dégradations", "pour 1 000 habitants");
      if (items) sections.push([`Sécurité (${c.local.crime.year})`, `<ul>${items}</ul><p>Faits enregistrés par la police et la gendarmerie (SSMSI, ministère de l’Intérieur).</p>`]);
    }
    const rk = ranks[c.code] ?? {};
    const rankLine = (k, label, slug) => rk[k] && RANK_N[k] ? [`${label} : ${nf(rk[k])}e sur ${nf(RANK_N[k])} communes`, `/classements/${slug}/${c.code}`] : null;
    const rankLinks = [rankLine("quality", "Qualité de vie", "qualite-de-vie"), rankLine("income", "Niveau de vie", "niveau-de-vie"), rankLine("pop", "Population", "population"), rankLine("flat", "Prix des appartements", "prix-appartements")].filter(Boolean);
    if (rankLinks.length) sections.push(["Classements", linkList(rankLinks)]);

    // the six nearest towns of the department: readers compare with neighbours, crawlers follow the links
    const near = c.centroid ? located.filter((o) => o.code !== c.code).map((o) => [o, (o.centroid[0] - c.centroid[0]) ** 2 * 0.53 + (o.centroid[1] - c.centroid[1]) ** 2]).sort((a, b) => a[1] - b[1]).slice(0, 6).map(([o]) => o) : [];
    sections.push(["Élus et comparaisons", linkList([
      ...mps.slice(0, 4).map((m) => [`${m.prenom} ${m.nom}, ${fem(m) ? "députée" : "député"} ${m.groupe?.abrev ?? ""}`, `/depute/${m.id}`]),
      ...(c.districts ?? []).slice(0, 4).map((d) => [`Circonscription ${d.code.slice(-2)} : résultats des législatives`, `/circo/${d.code}`]),
      [`Les sénateurs du département (${depName})`, `/senat/${depCode}`],
      [`Comparer ${c.name} à une autre commune`, `/comparer/${c.code}`],
    ])]);
    if (near.length) sections.push(["Communes voisines", linkList(near.map((o) => [o.name, `/ville/${o.code}`]))]);

    const img = c.media?.image?.status === "ok" && /^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(c.media.image.thumb ?? "") ? c.media.image.thumb : null;
    page({
      path: `/ville/${c.code}`, title: `${c.name} (${depCode}) : maire, élections, sécurité, prix de l’immobilier`, h1: `${c.name} (${depCode})`,
      desc: `${c.name}${c.name === depName ? "" : `, ${depName}`}${bits ? ` — ${bits}` : ""}.${win?.head?.name ? ` Municipales 2026 : liste ${de(titleCase(win.head.name))}.` : ""}${flat ? ` Appartements : ${nf(flat)} €/m².` : ""} Élus, résultats des élections, sécurité, écoles et finances de la commune.`,
      trail: [["Accueil", "/"], ["Toutes les communes", "/explorer"], [`${depName} (${depCode})`, `/explorer/${depCode}`]],
      sections, image: img,
      ld: [{ "@type": "City", name: c.name, ...(c.centroid ? { geo: { "@type": "GeoCoordinates", longitude: c.centroid[0], latitude: c.centroid[1] } } : {}), containedInPlace: { "@type": "AdministrativeArea", name: depName }, ...(c.media?.wikidata?.url ? { sameAs: [c.media.wikidata.url] } : {}), ...(img ? { image: img } : {}), ...(c.postcodes?.[0] ? { address: { "@type": "PostalAddress", postalCode: c.postcodes[0], addressLocality: c.name, addressCountry: "FR" } } : {}) }],
      group: "communes", priority: pop > 20000 ? 0.6 : 0.4,
    });
    towns++;
  }
}

// ---------------------------------------------------------------- app shell, sitemaps, robots
// any other address (a simulator scenario, a two-town comparison) gets the bare app; it sets its own tags once drawn
writeFileSync(join(DIST, "app.html"), template
  .replace(/\s*<link rel="canonical"[^>]*>/, "")
  .replace(/\s*<meta property="og:url"[^>]*>/, "")
  // comparisons, simulator and quiz links have no page of their own: kept out of the index, their links followed
  .replace("</title>", '</title>\n    <meta name="robots" content="noindex, follow" />'));

// any address the app doesn't know (vercel.json sends only the app's own routes to app.html): a real 404, small and
// out of the index, so a crawler guessing addresses gets nothing to follow
writeFileSync(join(DIST, "404.html"), htmlFor({
  path: "/404", title: "Page introuvable",
  desc: "Cette adresse ne correspond à aucune page de Third Estate.",
  body: `<header class="page-head"><h1>Page introuvable</h1><p>Cette adresse ne correspond à aucune page de Third Estate.</p></header><p><a href="/">Revenir à l’accueil</a> · <a href="/2027">La présidentielle 2027</a> · <a href="/articles">Les articles</a></p>`,
}).replace(/\s*<link rel="canonical"[^>]*>/, "").replace(/\s*<meta property="og:url"[^>]*>/, "").replace("</title>", '</title>\n    <meta name="robots" content="noindex" />'));

const groups = [...new Set(urls.map((u) => u.group))];
const files = [];
for (const g of groups) {
  const list = urls.filter((u) => u.group === g);
  for (let i = 0; i < list.length; i += 45000) {
    const name = `sitemap-${g}${i ? `-${i / 45000 + 1}` : ""}.xml`;
    writeFileSync(join(DIST, name), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${list.slice(i, i + 45000).map((u) => `<url><loc>${esc(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ""}<priority>${u.priority.toFixed(1)}</priority></url>`).join("\n")}\n</urlset>\n`);
    files.push({ name, lastmod: list.slice(i, i + 45000).map((u) => u.lastmod).filter(Boolean).sort().at(-1) });
  }
}
// Google News sitemap: the articles of the last two days
const recent = articleIndex.filter((x) => Date.now() - Date.parse(x.date) < 2 * 86400000);
if (recent.length) {
  writeFileSync(join(DIST, "sitemap-news.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">\n${recent.map((x) => `<url><loc>${ORIGIN}/articles/${x.slug}</loc><news:news><news:publication><news:name>Third Estate</news:name><news:language>fr</news:language></news:publication><news:publication_date>${x.date}</news:publication_date><news:title>${esc(x.title.fr)}</news:title></news:news></url>`).join("\n")}\n</urlset>\n`);
  files.push({ name: "sitemap-news.xml", lastmod: String(recent[0].date).slice(0, 10) });
}
writeFileSync(join(DIST, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${files.map((f) => `<sitemap><loc>${ORIGIN}/${f.name}</loc>${f.lastmod ? `<lastmod>${f.lastmod}</lastmod>` : ""}</sitemap>`).join("\n")}\n</sitemapindex>\n`);
writeFileSync(join(DIST, "llms.txt"), `# Third Estate

> Données électorales et civiques françaises, de la commune à l’Élysée : ${OPEN ? "sondages et prévision de la présidentielle 2027, " : ""}programmes des candidats, résultats de chaque élection depuis 1848, les 577 députés, 348 sénateurs et eurodéputés français avec leurs votes, et une page par département. Dans l’application, chacune des 34 920 communes a aussi sa fiche (maire, municipales 2026, sécurité, prix de l’immobilier, services), mais ces fiches ne sont pas publiées comme pages statiques et restent hors de l’index (robots.txt). Sources publiques, citées sur chaque page. Pages publiées en français ; l’anglais est une langue d’affichage de l’application, sans adresses propres.

Citer : « Source : Third Estate (thirdestate.fr) » avec un lien vers la page.
${POLL ? `\n## En ce moment\n${pollSentence()} Le détail : ${ORIGIN}/sondages\n` : ""}
## Présidentielle 2027
- [Articles](${ORIGIN}/articles): l’actualité de la campagne présidentielle 2027, en synthèses sourcées
${LISTED.filter(([p]) => /^\/(2027|sondages|programmes|quiz|simulateur)/.test(p)).map(([p, t, d]) => `- [${t}](${ORIGIN}${p}): ${d}`).join("\n")}
${candidates.map((c) => `- [${c.name}](${ORIGIN}/candidat/${c.slug}): ${c.party?.fr ?? ""}`).join("\n")}

${articleIndex.length ? `## Derniers articles\n${articleIndex.slice(0, 10).map((x) => `- [${x.title.fr}](${ORIGIN}/articles/${x.slug}): ${x.dek.fr}`).join("\n")}\n- [Flux RSS des articles](${ORIGIN}/articles/feed.xml)\n\n` : ""}## Élus
${SECTIONS.filter(([p]) => /^\/(elus|assemblee|senat|europe)/.test(p)).map(([p, t, d]) => `- [${t}](${ORIGIN}${p}): ${d}`).join("\n")}

## Communes et données
${SECTIONS.filter(([p]) => /^\/(explorer|comparer|classements|resultats|chiffres|sources)/.test(p)).map(([p, t, d]) => `- [${t}](${ORIGIN}${p}): ${d}`).join("\n")}

## Plan complet
- [Sitemap](${ORIGIN}/sitemap.xml)
`);

// Search engines and AI *search* crawlers are welcome (they send readers); crawlers that collect pages to train
// AI models are not. Each company names its training crawler separately from its search crawler.
const AI_TRAINING = ["GPTBot", "ClaudeBot", "anthropic-ai", "CCBot", "Google-Extended", "Applebot-Extended", "Bytespider", "meta-externalagent", "FacebookBot", "cohere-training-data-crawler", "Diffbot", "Omgilibot", "Timpibot", "ImagesiftBot"];
// SEO-tool crawlers send no readers and crawl every page they find, often several times a day.
const SEO_TOOLS = ["AhrefsBot", "SemrushBot", "MJ12bot", "DotBot", "BLEXBot", "DataForSeoBot", "SeekportBot", "PetalBot", "serpstatbot", "Barkrowler"];
// Per-town addresses: the town pages, their comparisons and their place in each ranking (one URL per town each).
const TOWN_PATHS = TOWN_PAGES ? [] : ["/ville/", "/comparer/", "/classements/*/"];
writeFileSync(join(DIST, "robots.txt"), [
  ...[...AI_TRAINING, ...SEO_TOOLS].map((b) => `User-agent: ${b}\nDisallow: /\n`),
  `User-agent: *\nAllow: /\nDisallow: /kit\nDisallow: /docs/programmes/\nDisallow: /compte\n${TOWN_PATHS.map((p) => `Disallow: ${p}\n`).join("")}Crawl-delay: 5\n`,
  `Sitemap: ${ORIGIN}/sitemap.xml\n`,
].join("\n"));

// The data files with polls, odds and comments on them are served from dist too: a quiet build leaves them out. (On the
// live site the app reads them from GitHub, where the workflows stop writing them: scripts/election-guard.mjs.)
if (SILENT) for (const f of ["polls/2027.json", "polls/pollsters.json", "markets.json", "forecast", "daily/latest.json", "daily/history.json", "daily/editions", "daily/headlines"]) rmSync(join(DIST, "data", f), { recursive: true, force: true });
console.log(`prerender: election ${STATE.phase}, round ${STATE.round} · ${marked.length} pages quote polls${SILENT ? `: ${marked.join(", ") || "none"}` : ""}`);
console.log(`prerender: ${urls.length} pages (${towns} towns), ${files.length} sitemaps`);
