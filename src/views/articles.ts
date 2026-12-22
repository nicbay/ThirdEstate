// Articles (#/articles, #/articles/<slug>): short, sourced accounts of the campaign's news, written from the
// press articles they cite, each with a pixel picture. Data: public/data/articles/index.json and <slug>.json,
// read live from GitHub (src/data.ts) so a new article appears without a new deployment; the static copies for
// search engines are written at the next build (scripts/prerender.mjs). Format and rules: docs/data-articles.md.
import "../styles/articles.css";
import { fetchJson } from "../data";
import { L, fmtDay, getLang } from "../i18n";
import { esc, safeUrl } from "../util";
import { pixelArtSvg, type PixelImage } from "../lib/pixel-art";
import { isSilent } from "../lib/election-state";
import { talksPolls, withoutPolls } from "../lib/poll-talk";
import { cutNote, hush, quietNotice } from "./quiet";

type T2 = { fr: string; en: string };
export type Block = { h2: string } | { p: string } | { list: string[] } | { quote: string; who: string };
export interface ArticleSummary { slug: string; date: string; updated?: string; title: T2; dek: T2; tags?: string[]; candidates?: string[]; image?: PixelImage }
export interface Article extends ArticleSummary {
  body: { fr: Block[]; en: Block[] };
  sources: { outlet: string; title: string; url: string; date?: string | null }[];
  related?: { href: string; fr: string; en: string }[];
  keyPoints?: { fr: string[]; en: string[] };
}

const tr = (x: T2) => L(x.fr, x.en);
const day = (iso: string) => fmtDay(iso, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const time = (iso: string) => new Date(iso).toLocaleTimeString(getLang() === "fr" ? "fr-FR" : "en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });

/** Inline text: escaped, then **bold** and [label](#/route or https://…) links. */
export function inline(s: string): string {
  return esc(s)
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    .replace(/\[([^\]]+)\]\(((?:#\/|https:\/\/)[^)\s]+)\)/g, (_, label, href) =>
      href.startsWith("#/") ? `<a href="${href}">${label}</a>` : `<a href="${href}" target="_blank" rel="noopener">${label}</a>`);
}

function block(b: Block): string {
  if ("h2" in b) return `<h2>${inline(b.h2)}</h2>`;
  if ("p" in b) return `<p>${inline(b.p)}</p>`;
  if ("list" in b) return `<ul>${b.list.map((x) => `<li>${inline(x)}</li>`).join("")}</ul>`;
  return `<blockquote><p>${inline(b.quote)}</p><footer>${inline(b.who)}</footer></blockquote>`;
}

/** An article about the polls as a whole: its title or summary talks about them (hidden the eve and day of a round). */
const aboutPolls = (a: ArticleSummary) => hush(a.title, a.dek, a.tags);

const loadIndex = () => fetchJson<{ articles: ArticleSummary[] }>("/data/articles/index.json");

export async function renderArticles(app: HTMLElement) {
  const { articles } = await loadIndex().catch(() => ({ articles: [] as ArticleSummary[] }));
  const list = articles.filter((a) => !aboutPolls(a)).sort((a, b) => b.date.localeCompare(a.date));
  const [first, ...rest] = list;
  const card = (a: ArticleSummary, big = false) => `
    <article class="ar-card${big ? " ar-card-big" : ""}">
      <a href="#/articles/${esc(a.slug)}" class="ar-card-link">
        ${a.image ? `<span class="ar-thumb">${pixelArtSvg(a.image)}</span>` : ""}
        <span class="ar-meta">${esc(day(a.date))} · ${esc(time(a.date))}</span>
        <span class="ar-card-title">${esc(tr(a.title))}</span>
        <span class="ar-card-dek">${esc(tr(a.dek))}</span>
      </a>
    </article>`;
  app.innerHTML = `
    <section class="page ar-page">
      <div class="page-head">
        <p class="crumbs"><a href="#/2027">${L("Présidentielle 2027", "2027 presidential election")}</a></p>
        <p class="eyebrow">${L("Le récit de la campagne", "The campaign, as it happens")}</p>
        <h1>${L("Articles", "Articles")}</h1>
        <p class="dek">${L("Ce qui s’est passé dans la course à l’Élysée et pourquoi cela compte : des synthèses courtes et neutres, chaque fait renvoyant à l’article de presse qui le rapporte.", "What happened in the race for the Élysée and why it matters: short, neutral summaries, each fact linked to the press report it comes from.")}</p>
      </div>
      ${cutNote(articles.length - list.length, { fr: "article sur les sondages est masqué", en: "article about the polls is hidden" }, { fr: "articles sur les sondages sont masqués", en: "articles about the polls are hidden" })}
      ${first ? `<div class="ar-grid">${card(first, true)}${rest.map((a) => card(a)).join("")}</div>` : `<p>${L("Aucun article pour l’instant.", "No articles yet.")}</p>`}
    </section>`;
}

export async function renderArticle(app: HTMLElement, slug: string) {
  let a: Article;
  const indexP = loadIndex().catch(() => ({ articles: [] as ArticleSummary[] }));
  try { a = await fetchJson<Article>(`/data/articles/${slug}.json`); }
  catch {
    app.innerHTML = `<section class="page narrow"><div class="page-head"><p class="crumbs"><a href="#/articles">${L("Articles", "Articles")}</a></p><h1>${L("Article introuvable", "Article not found")}</h1><p><a href="#/articles">${L("Tous les articles", "All articles")}</a></p></div></section>`;
    return;
  }
  if (aboutPolls(a)) {
    app.innerHTML = `<section class="page narrow ar-page quiet-page"><div class="page-head"><p class="crumbs"><a href="#/articles">${L("Articles", "Articles")}</a></p>
      <h1>${L("Un article sur les sondages, masqué pour l’instant", "An article about the polls, hidden for now")}</h1></div>${quietNotice()}</section>`;
    return;
  }
  // the eve and day of a round, the paragraphs that quote polls are left out of the others, and the reader is told
  const quiet = isSilent();
  let body = getLang() === "fr" ? a.body.fr : a.body.en;
  let cut = 0;
  if (quiet) ({ blocks: body, cut } = withoutPolls(body));
  // other articles on the same candidates or subjects, newest first
  const { articles: all } = await indexP;
  const score = (x: ArticleSummary) => (x.candidates ?? []).filter((c) => a.candidates?.includes(c)).length * 2 + (x.tags ?? []).filter((t) => a.tags?.includes(t)).length;
  const more = all.filter((x) => x.slug !== a.slug && !aboutPolls(x)).map((x) => ({ x, s: score(x) })).sort((p, q) => q.s - p.s || q.x.date.localeCompare(p.x.date)).slice(0, 4).map((p) => p.x);
  const points = (a.keyPoints ? (getLang() === "fr" ? a.keyPoints.fr : a.keyPoints.en) : []).filter((x) => !hush(x));
  const sources = a.sources.filter((s) => !quiet || !talksPolls(s.title));
  const updated = a.updated && a.updated !== a.date ? ` · ${L("mis à jour", "updated")} ${esc(time(a.updated))}` : "";
  app.innerHTML = `
    <section class="page narrow ar-page">
      <article class="ar-article">
        <div class="page-head">
          <p class="crumbs"><a href="#/articles">${L("Articles", "Articles")}</a></p>
          <p class="eyebrow"><time datetime="${esc(a.date)}">${esc(day(a.date))} · ${esc(time(a.date))}</time>${updated}</p>
          <h1>${esc(tr(a.title))}</h1>
          <p class="dek">${esc(tr(a.dek))}</p>
        </div>
        ${a.image ? `<figure class="ar-figure">${pixelArtSvg(a.image, a.image.alt ? tr(a.image.alt) : "")}</figure>` : ""}
        ${points.length ? `<aside class="ar-points" aria-label="${L("L’essentiel", "Key points")}"><h2>${L("L’essentiel", "Key points")}</h2><ul>${points.map((x) => `<li>${inline(x)}</li>`).join("")}</ul></aside>` : ""}
        ${cutNote(cut, { fr: "passage citant des sondages est masqué", en: "passage quoting polls is hidden" }, { fr: "passages citant des sondages sont masqués", en: "passages quoting polls are hidden" })}
        <div class="ar-body">${body.map(block).join("")}</div>
        ${a.tags?.length ? `<p class="ar-tags">${a.tags.map((t) => `<span>${esc(t)}</span>`).join("")}</p>` : ""}
        <section class="ar-sources">
          <h2>${L("Sources", "Sources")}</h2>
          <ol>${sources.map((s) => `<li><a href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener">${esc(s.title)}</a> — ${esc(s.outlet)}${s.date ? `, ${esc(fmtDay(s.date, { day: "numeric", month: "long" }))}` : ""}</li>`).join("")}</ol>
          <p class="ar-note">${L("Rédaction Third Estate. Une erreur ? contact@thirdestate.fr", "Third Estate newsroom. Spotted an error? contact@thirdestate.fr")}</p>
        </section>
        ${a.related?.length ? `<nav class="ar-related" aria-label="${L("Pour aller plus loin", "Further reading")}"><h2>${L("Pour aller plus loin", "Further reading")}</h2><ul>${a.related.filter((r) => r.href.startsWith("#/") && !hush(r.fr, r.en)).map((r) => `<li><a href="${esc(r.href)}">${esc(tr(r))}</a></li>`).join("")}</ul></nav>` : ""}
        ${more.length ? `<nav class="ar-more" aria-label="${L("À lire aussi", "Read next")}"><h2>${L("À lire aussi", "Read next")}</h2><ul>${more.map((x) => `<li><a href="#/articles/${esc(x.slug)}">${esc(tr(x.title))}</a> <span>${esc(day(x.date))}</span></li>`).join("")}</ul></nav>` : ""}
        <p class="ar-all"><a href="#/articles">${L("← Tous les articles", "← All articles")}</a></p>
      </article>
    </section>`;
}
