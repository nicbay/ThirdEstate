# The election clock and the silence

One file holds the dates of the 2027 presidential election: [`src/lib/election-clock.ts`](../src/lib/election-clock.ts).
The pages, the forecast, the calendar, the prerendered text, the data scripts and the GitHub workflows all read it.

## When something changes

| What happens | Edit in `src/lib/election-clock.ts` |
|---|---|
| The dates move (for example to 11 and 25 April) | `FIRST_ROUND = "2027-04-11"`, `ALTERNATIVE = null` |
| The dates are confirmed, the decree is not out | `ALTERNATIVE = null` |
| The decree calling the voters is published | `DECREE = "2027-02-03"` (its day in the Journal officiel) |

Everything else follows from the first round: the second round, the last day to register and to send a sponsorship, the
list of candidates, the official campaign, the proxy deadlines, the campaign accounts, the hours of silence. A test
(`election dates are written in one place`) fails if one of the two dates is written anywhere else in the code.

`public/data/2027/calendar.json` names the dates that depend on the election instead of writing them: `"date":
"{registration}"`, or `{eve1}` inside a sentence. The names are the fields of `makeClock()`. What the news says about the dates (articles,
fact-checks, the entry of 1 July 2026) is an archive and does not move: review the fact-checks that quote a date by hand.

## The states

| State | From | To | What the site shows |
|---|---|---|---|
| `campaign` | | the Saturday before round 1, 00:00 | everything |
| `silence` (round 1) | Saturday 00:00 | Sunday 20:00 | no poll, average, forecast, simulator, market odds or comment on them |
| `between` | round 1, 20:00 | the Saturday before round 2, 00:00 | articles, headlines and pollster grades are back; the average, the forecast and the simulator stay off, since they describe a first round already voted |
| `silence` (round 2) | Saturday 00:00 | Sunday 20:00 | as for round 1 |
| `over` | round 2, 20:00 | | as `between`, without the countdown |

Hours are Paris time, computed without the device's time zone. The browser reads the clock (`src/lib/election-state.ts`)
and switches by itself, in a page already open too: no build is needed. Three layers:

1. `src/data.ts` refuses the files with polls, odds and comments on them during a silence (`SilenceError`), so a page that
   was forgotten has nothing to show.
2. The pages show the notice (`src/views/quiet.ts`, words in `src/lib/quiet-text.ts`) and what remains.
3. Articles, fact-checks and headlines are filtered by `src/lib/poll-talk.ts`: an article about the polls is hidden, the
   others lose only the paragraphs that quote one, and say so. The filter is broad on purpose.

## Looking at a state before its time

- In the browser, on localhost only: `?at=silence` (`campaign`, `between`, `silence2`, `over`), or an exact time,
  `?at=2027-04-18T19:59:40%2B02:00`, to watch the switch. It holds for the tab; `?at=off` goes back to the real time.
- For a script or a build: `ELECTION_AT=silence npm run build`, `ELECTION_AT=silence node scripts/election-guard.mjs`.

## The static pages: two builds per round

The prerendered text cannot switch by itself. Each page that talks of polls carries the moment it goes out of date
(`<html data-until>`, `data-polls`), and `public/theme-boot.js` hides that text before the first paint from then on. So
readers are covered even without a build. Search engines, link previews and readers without JavaScript are not: for them,

1. **Friday, from noon to midnight: one build.** From twelve hours before the silence, a build leaves out every poll text
   (pages, descriptions, article text, `llms.txt`, the RSS feed) and the poll data files.
2. **Sunday, after 20:00: one build.** It says the round is over.

Nothing triggers these builds yet. They must be started by hand, or by a scheduled deploy hook. A build that starts on the
Saturday for another reason is silent too. The beta site is a separate deployment and needs the same.

## The workflows

`scripts/election-guard.mjs` answers two questions for the workflows, which publish to a public repository.

| Workflow | Silence | Between the rounds and after |
|---|---|---|
| `sync-live.yml`: polls, markets | skipped | run |
| `sync-live.yml`: forecast history | skipped | skipped |
| `sync-live.yml`: weather | runs | runs |
| `sync-daily.yml`: the daily brief | skipped | skipped |

Press headlines are still collected (`sync-feed.yml`, `sync-local-news.yml`): the site filters them when it shows them.

## The law

Law no. 77-808 of 19 July 1977, articles 1, 11 and 12, as read on the website of the Commission des sondages: no election
poll may be published, distributed or commented on, by any means, on the eve and day of each round; vote simulations made
from polls count as polls; the fine is 75,000 euros. Article 11 allows polls published before the eve to stay available
under conditions, but the Commission read the ban strictly in 2022. The site applies the strict reading, and takes the
betting markets down too. **This is our reading, not legal advice: have it confirmed by a lawyer or by the Commission des
sondages before March 2027.**
