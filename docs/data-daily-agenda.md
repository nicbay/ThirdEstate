# Data: the day's agenda (the homepage's map of the day)

`public/data/daily/agenda/<YYYY-MM-DD>.json` (the day in Europe/Paris) says where the 2027 candidates are travelling
that day and which political events take place at a known place. The homepage hero draws it as a pixel map of
France (`src/lib/day-map.ts`): a blinking dot in the party's colour for a trip, a solid yellow square for an event, and
a list under the map with what, when and the source. The site reads it live from GitHub `main` (like the other
`daily/` files), so a morning commit shows without a deploy.

## Who writes it

The morning research, a scheduled Claude Code task (`third-estate-daily-research`, 06:30 Paris), never the API. It
searches the press and the official agendas, writes the raw file, then runs `node scripts/check-agenda.mjs` (no API, no
network) and commits the checked file to `main` with the day's research.

## The raw file (what the research writes)

```json
{ "date": "2026-12-09", "by": "claude-code",
  "trips":  [{ "name": "Marine Le Pen", "code": "62427", "time": "10:30", "fr": "visite d’un marché", "en": "visit to a market", "url": "https://…", "outlet": "La Voix du Nord" }],
  "events": [{ "code": "75056", "time": "15:00", "fr": "Assemblée : vote sur le budget de l’État", "en": "Assembly: vote on the state budget", "url": "https://…", "outlet": "Assemblée nationale" }],
  "upcoming": [{ "name": "Marine Le Pen", "date": "2026-12-12", "code": "97611", "time": null, "fr": "déplacement à Mayotte, les 12 et 13 décembre", "en": "trip to Mayotte, 12 and 13 December", "url": "https://…", "outlet": "Le Journal de Mayotte" },
               { "name": "Édouard Philippe", "date": "2026-12-10", "code": null, "place": "Berlin", "time": null, "fr": "…", "en": "…", "url": "https://…", "outlet": "…" }] }
```

- `upcoming`: the candidates' trips announced for the next seven days (the map's "Prochains jours" view), one line
  per day and place when the source gives them, else one line on the first day naming the span. `date` is required.
  A trip abroad has `code: null` and its `place`: it is listed under the map, not drawn. Overseas times are local and
  go in `fr`/`en`, with `time: null`.

- `name`: the candidate's poll name, exactly as in `public/data/candidates/index.json` (trips only).
- `code`: the INSEE code of the commune (Paris 75056, Lyon 69123, Marseille 13055; an arrondissement code also works).
- `time`: `HH:MM` in Paris time, or `null` when the source gives none.
- `fr`, `en`: what happens, neutral, at most 90 characters, no link, no adjective about a candidate.
- `url`, `outlet`: a page the research actually opened that says it happens that day.

A trip is listed only when a source says the candidate is there that day. Sitting in the Assembly is not a trip. When
nothing is announced, the lists are empty and the map says so; the map never shows another day's trips as today's.

## What the check does

`scripts/check-agenda.mjs [date]` drops a line with an unknown candidate or commune, a missing or long `fr`/`en`, no
https source or a malformed time, and says why. It writes in each line's commune name, longitude and latitude from
`public/data/communes/index.json`, and marks the file `"checked": true`. The map shows only a checked file.

## The map itself

`src/art/france-pixels.json` is France as a 96 × 92 pixel mask and the projection that drew it
(`node scripts/build-france-pixels.mjs` rebuilds it from the departments' outlines). The five overseas departments
(Guadeloupe, Martinique, Guyane, La Réunion, Mayotte) are small boxes down the left edge: a line whose commune code
starts with 971, 972, 973, 974 or 976 is drawn in its box. Two views: "Aujourd'hui" (trips blink, events are solid
yellow squares) and "Prochains jours" (hollow squares); with nothing today but trips coming, the map opens on the
second.
