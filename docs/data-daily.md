# Data: the daily brief ("Le point du jour")

`scripts/daily-brief.ts` (`npm run sync:daily`), run once a day by `.github/workflows/sync-daily.yml` (06:05 UTC).
Shown at the top of `#/sondages` (`#/sondages#point`) and, in short form, on the homepage (`src/views/daily.ts`).

## What it says

Three readings of the 2027 race, kept apart because they do not measure the same thing:

| Reading | Figure | Source |
|---------|--------|--------|
| Polls | first-round polling average, in % (`average()` in `src/lib/polls.ts`, the site-wide one) | `public/data/polls/2027.json` |
| Kalshi | probability of winning the election, in % | market `KXFRENCHPRES` |
| Polymarket | probability of winning the election, in % | event `next-french-presidential-election` |

For each candidate (the ten highest on any reading, at least 2): today's value, the change over 24 hours and over
seven days, in points.

## Files

- `public/data/daily/latest.json`: today's brief (`Brief` in the script).
- `public/data/daily/history.json`: one snapshot a day (`polls`, `kalshi`, `poly`, and the polls known that day).
  Changes are measured against these snapshots. A day with no snapshot in the last eight is filled from each
  platform's daily closing prices (`scripts/lib/market-history.ts`); for polls, the average is replayed with the
  polls whose fieldwork had ended, since publication dates are not recorded.

Both are read live from GitHub by the site (`LIVE` in `src/data.ts`) and do not trigger a deployment
(`scripts/vercel-ignore.sh`). Polls and markets themselves are refreshed every hour by `sync-live.yml`; the brief's
poll list is read from that hourly file, so a poll appears on the page within the hour, before the next brief.

## Rules

- **A move is notable** on the polling average from 0.5 point in 24 hours or 1 point in seven days. On the markets both
  must agree (`scripts/lib/noise.mjs`, tested): Kalshi and Polymarket moved the same way, by at least 1.5 and 1 point, and
  their mean by more than twice that candidate's usual swing over the last 30 days (never under 2 points in a day, 4 in a
  week). Measured on the first 48 days, the old rule of 1 point called 123 moves on 45 days, nearly all of it noise; this
  one calls 9 on 8 days. Below the bar the brief says nothing moved beyond the usual noise. `scripts/build-editions.mjs`
  applies the same rule from the edition of 23 December 2026 on; earlier editions keep the bar they were published with.
- **A poll's score is given to the model as published**: one figure, or the range over the line-ups tested. The mean of a
  poll's line-ups is only our own figure and is never presented as the pollster's.
- **The day is the day in Paris**, whatever the server's clock says.
- **"What could have played a part"** lists up to three headlines per candidate from the red/blue feed
  (`public/data/feed/latest.json`): one per story, from an article whose title names the candidate, over the period
  of the move (2 days, or 7 for a weekly move), most-covered stories first. They are linked and attributed.
  They are context, never a stated cause: a thinly traded market can move on one large order, and the polling
  average also moves when an old poll leaves the window. The page says so next to the list.
- **The numbers are computed by the script.** The default summary is a template that restates them.
- **Research (2026-12).** The web research is not done through the API (Opus with web search cost about $7 in a
  day of tests, 2026-12-09). A scheduled Claude Code task ("third-estate-daily-research", 06:30 Paris, on the
  owner's computer) searches the day's important political news and the X posts that mattered, and commits
  `public/data/daily/research/<date>.json` to main (a data-only commit: no Vercel build). The brief checks it: a
  news item needs an https link and a reason in both languages; an X post is kept only if X's free oEmbed endpoint
  returns it (text and author are X's) and it is under two days old. The checked file is written back with
  `"checked": true`; the note and the verdict read it, and the edition's post of the day comes from it when the
  press quoted none (one outlet quoting a post is enough).
- **Claude (Haiku 5.5 only, shared monthly budget of $15, at most $0.50 per run, `scripts/lib/claude.mjs`)** may reword the summary when at least one
  candidate moved. It receives only the figures and headlines of the brief. Its answer is kept only if it is
  valid JSON, of plausible length, and every number in it is one it was given; otherwise the template stays.
  The page states which of the two wrote the summary. `--no-ai` never calls it.
- Same tone as the rest of the site: descriptive, no adjective about a candidate, no prediction.
- **Our take and our notes (2026-11) may be longer and take a stand.** The day’s take ("Notre analyse") runs to two
  to four sentences (≤ 520 characters asked, 800 accepted; on a Sunday up to two paragraphs, separated by a blank
  line); the poll notes ≤ 300 (340 accepted), Sunday's figures note ≤ 400 (440) and CAC 40 note ≤ 420 (460); the
  note of the day up to six lines (800 characters); the summary 90 to 170 words. The other checks are unchanged:
  only numbers it was given, only candidates on the list, no link, judged on standing and strategy, never on the
  merits of anyone's ideas. On the homepage the weekly note's right column opens with the CAC 40 note, then the
  figures' note, then the table, mirroring the polls column; the hand-written Sunday brief shows up to five lines.
