# Data: articles (#/articles)

`public/data/articles/<slug>.json`, one file per article, and `public/data/articles/index.json`, the list, which
`node scripts/check-articles.mjs` writes. The site reads both live from GitHub `main` (src/data.ts, like `daily/`), so a
new article shows in the app within minutes of its push. The push also triggers a Vercel build (scripts/vercel-ignore.sh
does not skip this folder): that build writes the article's static page for search engines (full text, `NewsArticle`
structured data, sitemap entry; `scripts/prerender.mjs`). Builds are paid: push a day's articles together.

Views: `src/views/articles.ts` (list and article), `src/lib/pixel-art.ts` (the picture), `src/styles/articles.css`.

## Who writes them

The Third Estate newsroom, from its own research: one article about the news of the last hours that matters for the
2027 race, written from press articles actually opened and cited at the bottom. No paid API is called to write them.
The pages sign as "Rédaction Third Estate".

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
- `keyPoints` (required): 3 to 5 short sentences per language that answer the search on their own (figures,
  names, dates); they appear in a box at the top of the page ("L’essentiel") and in the search-engine page.
- Phrase the `h2` headings as the questions readers type ("Quel est le résultat du vote ?", "Que contient
  l’accord ?", "Quelle est la prochaine étape ?"): they match searches and can be picked up as answers.
- At least three links into the site (candidates, programmes, polls, calendar, earlier articles) and the image `alt`
  describing the scene in plain words.
- `tags`: 3 to 6 lowercase keywords in French.

## The file

```json
{ "slug": "budget-2027-lecornu-49-3-rn-censure",
  "date": "2026-12-12T11:00:00+01:00",
  "title": { "fr": "…", "en": "…" },
  "dek": { "fr": "…", "en": "…" },
  "keyPoints": { "fr": ["…", "…", "…"], "en": ["…", "…", "…"] },
  "tags": ["budget 2027", "49.3", "motion de censure"],
  "candidates": ["le-pen"],
  "body": { "fr": [{ "p": "…" }, { "h2": "…" }, { "p": "… [la fiche de Marine Le Pen](#/candidat/le-pen) …" }, { "list": ["…", "…"] }, { "quote": "…", "who": "…" }],
            "en": [ … the same article in English … ] },
  "sources": [{ "outlet": "franceinfo", "title": "…", "url": "https://…", "date": "2026-12-11" }],
  "related": [{ "href": "#/sondages", "fr": "Tous les sondages", "en": "Every poll" }],
  "image": { "alt": { "fr": "…", "en": "…" }, "palette": { "a": "#1b2a4a", "b": "#f4efe1", … }, "rows": [ 72 strings of 128 characters ] } }
```

Inline text: `**bold**` and `[label](#/route)` or `[label](https://…)`.

## The pixel picture

A 128×72 picture (16:9) drawn with `scripts/pixel/pixel.mjs`, which prints the `image` object (palette of single
characters → `#rrggbb`, 72 rows of 128 characters, at most 64 colours, reduced automatically). It is the first thing a
reader sees: spend real time on it. The bar is a finished pixel-art illustration, not a diagram.

- **A scene, in layers.** A background with depth (a dithered sky or a lit wall: `gradient`), a middle ground (city
  silhouette, window view, furniture), one clear subject in the middle that says the story at a glance, and a foreground
  that frames it (steps, a table, trees, lamps). Fill every pixel: no empty or black bands.
- **Light and volume.** Pick one light source and keep to it. Every material gets at least three tones (light, base,
  shadow) and a highlight edge on the lit side; columns, boxes and furniture are shaded left to right; cast shadows on
  the floor or table; `glow` for lamps, windows, the sun; a slight vignette or a warm spill of light for mood.
- **Detail that reads at small size.** Windows lit, fluting on columns, reflections on glass, leaves with a light and a
  dark side, a flag that folds. Avoid stripes and moiré: lines thinner than a pixel and regular patterns that alias.
- **Subjects that work:** the Assemblée's hemicycle, the Sénat, a courthouse, the Élysée's gate, a ballot box, a
  polling station, a rally stage with a crowd seen from behind, a lectern with microphones, a TV studio, an island and
  the sea at sunset, a map, a chart on a screen, a calendar on a wall. Never a real person's face or likeness, no party
  logo, no text or numbers (they do not read at this size).
- **Look at it.** Write the scene script in /tmp (never in the repository), then
  `node scripts/pixel/preview.mjs /tmp/image.json /tmp/image.png` and open the PNG in an image viewer.
  Fix what looks wrong (gaps, black bands, unreadable subject, flat colours) and look again before publishing.

## Publishing

```
node scripts/check-articles.mjs            # validates every article and rewrites index.json; fix what it reports
git add public/data/articles/<slug>.json public/data/articles/index.json
git commit -m "article: <slug>"
git pull --rebase origin main && git push origin HEAD:main
```
