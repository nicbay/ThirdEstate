# Data: articles (#/articles)

`public/data/articles/<slug>.json`, one file per article, and `public/data/articles/index.json`, the list, which
`node scripts/check-articles.mjs` writes. The site reads both live from GitHub `main` (src/data.ts, like `daily/`), and
a commit that only touches `public/data/articles/` skips the Vercel build (scripts/vercel-ignore.sh), so a new article
shows in the app within minutes of its push, at no build cost. Its static page for search engines (full text,
`NewsArticle` structured data, sitemap entry) is written by `scripts/prerender.mjs` at the next build.

Views: `src/views/articles.ts` (list and article), `src/lib/pixel-art.ts` (the picture), `src/styles/articles.css`.

## Who writes them

Claude Code from its own web research (never the Anthropic API): one article from the news of the last hours that
matters for the 2027 race, written from press articles it actually opened, cited at the bottom.

## Rules

- **Neutral.** The site is neutral. Report what happened, who said what (attributed), and why it matters for the race
  (the numbers, the calendar, the rules). No adjective about a candidate, no opinion, no prediction, no "should".
  Give each side's own words when there is a row. Standard French, no inclusive spelling (no "·").
- **Your own words.** Never copy a press article. Paraphrase; quotes only when the words themselves are the news, at
  most 30 words each, attributed (`{"quote": "…", "who": "Name, where, date"}`), at most two per article.
- **Sourced.** Every fact comes from a source in `sources` (at least two outlets, URLs you opened). Prefer the
  outlets' own pages to aggregators. Dates and figures exactly as the source gives them.
- **Not already covered.** Read `index.json` first: a new article is about a new event, or a clear new step of one
  already covered (then say so and link the earlier article).
- **Links into the site.** Link the candidates' pages (`#/candidat/<slug>`), their programmes (`#/programmes/<slug>`),
  the polls (`#/sondages`), the calendar (`#/2027/calendrier`), how it works (`#/2027/comment-ca-marche`), MPs
  (`#/depute/<id>`), earlier articles (`#/articles/<slug>`) where they help the reader. Slugs from
  `public/data/candidates/index.json` and `public/data/programmes/index.json`.

## SEO

- `title.fr` (20–75 characters): the words a reader would type, the main name or subject first ("Budget 2027 : …",
  "Marine Le Pen à Mayotte : …"). It is the page's `<title>` and `<h1>`.
- `dek.fr` (80–165 characters): one sentence that answers the search; it is the meta description.
- `slug`: the French title's key words, lowercase, hyphens, no stop words, at most 90 characters.
- Body 500 to 900 words per language: a first paragraph that says what happened, when and where; then two to four
  `h2` sections with the main keywords in them (what was decided, the reactions, what it changes for 2027, what comes
  next with dates); a closing paragraph on the next step.
- `tags`: 3 to 6 lowercase keywords in French.

## The file

```json
{ "slug": "budget-2027-lecornu-49-3-rn-censure",
  "date": "2026-12-12T11:00:00+01:00",
  "title": { "fr": "…", "en": "…" },
  "dek": { "fr": "…", "en": "…" },
  "tags": ["budget 2027", "49.3", "motion de censure"],
  "candidates": ["le-pen"],
  "body": { "fr": [{ "p": "…" }, { "h2": "…" }, { "p": "… [la fiche de Marine Le Pen](#/candidat/le-pen) …" }, { "list": ["…", "…"] }, { "quote": "…", "who": "…" }],
            "en": [ … the same article in English … ] },
  "sources": [{ "outlet": "franceinfo", "title": "…", "url": "https://…", "date": "2026-12-11" }],
  "related": [{ "href": "#/sondages", "fr": "Tous les sondages", "en": "Every poll" }],
  "image": { "alt": { "fr": "…", "en": "…" }, "palette": { ".": "#1b2a4a", "w": "#f4efe1", … }, "rows": [ 36 strings of 64 characters ] } }
```

Inline text: `**bold**` and `[label](#/route)` or `[label](https://…)`.

## The pixel picture

A 64×36 grid (16:9), one character per pixel, each character a colour in `palette` (`#rrggbb`), at least four colours.
A scene that says the subject at a glance, drawn as simple shapes: the Assemblée's hemicycle, a ballot box, a lectern
with a microphone, an island and the sea, a map outline, a rising or falling chart, a stage with a crowd, a gavel.
Never a real person's face or likeness, no party logo, no text. A sky or wall background, a horizon, one clear subject
in the middle, a few details. Write it as 36 rows, check every row has exactly 64 characters, then run the check.

## Publishing

```
node scripts/check-articles.mjs            # validates every article and rewrites index.json; fix what it reports
git add public/data/articles/<slug>.json public/data/articles/index.json
git commit -m "article: <slug>"
git pull --rebase origin main && git push origin HEAD:main
```
