# Data: fact-checks of the candidates' media appearances (#/verifications)

`public/data/verifications/<id>.json`, one file per appearance (a morning radio show, a TV interview, a debate), and
`public/data/verifications/index.json`, the list, which `node scripts/check-verifications.mjs` writes. Like the
articles, the site reads them live from GitHub `main` (src/data.ts) and a commit that touches only this folder skips
the Vercel build (scripts/vercel-ignore.sh).

View: `src/views/verifications.ts`, `src/styles/verifications.css`.

## Who writes them

The Third Estate newsroom, from Claude Code (no paid API): for each appearance, the factual claims the candidate made,
each checked against the site's own data first (polls, programmes, Assembly votes, public figures in `public/data`)
and otherwise against public sources actually opened.

## Review before publishing

Every new file has `"reviewed": false`. The site shows unreviewed checks only on the beta site and on a local build,
marked « à relire »; production shows only files with `"reviewed": true`, set by the editor after reading them.

## Rules

- **The verdict scale, and nothing else:** `vrai` (exact), `plutot-vrai` (right in substance, a detail off),
  `trompeur` (the figure or fact is real but the claim draws a false impression: wrong comparison, missing context,
  cherry-picked period), `faux` (contradicted by a reliable source), `inverifiable` (no reliable public source either
  way); and for a promise, `proposition` (no truth verdict: only the `programme` comparison). Never « mensonge », « ment », « menteur » or any word that claims to know intent.
- **Only checkable claims:** figures, dates, votes, what a law or a programme says, what happened. Not opinions,
  promises or predictions. A promise can be checked only against the candidate's own programme (below).
- **The video:** `appearance.youtube` is the 11-character id of the broadcast on YouTube (the broadcaster's own
  channel first), checked by opening the watch page; `appearance.url` stays the broadcaster's replay or the
  article. Every claim gets `t`, the timestamp in that YouTube video ("12:05" or "1:02:40"), so the page plays the
  exact moment.
- **Many lines per broadcast:** 6 to 15 claims for a long show (matinale, debate, Sunday interview), fewer for a short
  one: every checkable statement, not only a selection. Each quote is a separate short excerpt tied to its own
  check, never consecutive passages that add up to the transcript.
- **Quote exactly, briefly:** the candidate's words, at most 30 words, from the broadcaster's own replay or article,
  or from a press article that quotes them. Never a full transcript: the shows belong to their broadcasters.
- **Sourced:** every verdict has at least one source opened (`sources`), the official one first (INSEE, Assemblée
  nationale, Légifrance, Eurostat, the ministry, the candidate's own programme). `appearance.url` is the replay
  (the broadcaster's page or its YouTube video); `t` the timecode when known ("08:12").
- **Against the programme:** when a claim is a proposal, compare it with the candidate's programme in
  `public/data/programmes/<slug>.json` and fill `programme`: `conforme` (says what the programme says), `contredit`
  (says the opposite, or a figure different from the programme's), `nouveau` (not in the programme). Quote the
  measure id or text you compared with.
- **Neutral:** check every candidate's appearances the same way, not chosen by camp. Same wording and the same
  standard of proof for all. The explanation states facts and the source, no adjective about the candidate.
- **Both languages:** `explain.fr` and `explain.en`, 1 to 3 sentences each, under 400 characters.

## The file

```json
{ "id": "2026-12-10-attal-franceinfo",
  "date": "2026-12-10",
  "candidate": "attal",
  "appearance": { "show": "Les 4 Vérités", "outlet": "France 2", "kind": "tv", "url": "https://…", "youtube": "dQw4w9WgXcQ" },
  "reviewed": false,
  "checkedAt": "2026-12-13",
  "claims": [
    { "t": "06:40",
      "quote": "…the candidate's exact words…",
      "topic": "economie",
      "verdict": "trompeur",
      "explain": { "fr": "…", "en": "…" },
      "sources": [{ "title": "Taux de chômage au 3e trimestre 2026", "outlet": "Insee", "url": "https://…" }],
      "programme": { "status": "contredit", "ref": "m04", "note": { "fr": "…", "en": "…" } } }
  ] }
```

`kind`: `radio`, `tv`, `debat`, `presse` (a newspaper interview). `topic`: one of the programme themes (securite,
immigration, sante, social, education, travail, economie, budget, ecologie, agriculture, logement, international,
justice, europe, institutions, outremer, culture) or `autre`.
`programme` is optional (only for proposals). `id` = date, candidate slug, a short show word, lowercase and hyphens.
