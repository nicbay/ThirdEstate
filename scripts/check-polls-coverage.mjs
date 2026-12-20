// Watchdog: did a presidential poll come out that our polls file (read from Wikipedia) doesn't have yet?
// Reads the press feed (public/data/feed: French outlets, refreshed every 2 hours) for the last 4 days, keeps the
// headlines and summaries about a 2027 presidential poll that name an institute, and checks that this institute has
// a poll in public/data/polls/2027.json whose fieldwork ended no more than 6 days before the story.
//
//   node scripts/check-polls-coverage.mjs
//
// A named poll that is missing is reported as a GitHub ::warning:: annotation (visible on the run's summary page)
// and the script exits 0: Wikipedia often lists a poll a day or two late, and failing the hourly data sync for
// that turned it red for days, mostly on false alarms. `--strict` restores the old behaviour (exit 1).
// Poll headlines that name no institute are printed as plain warnings (often popularity polls, not voting intention).
// Opinion and attitude polls ("une majorité de Français ne veut pas d'un duel…", "60 % jugent…", popularity,
// approval) are not voting intention and are skipped: see OPINION and VOTE_EXPLICIT below.
// Reviewed false alarms (a popularity barometer, say): add the story id to public/data/polls/coverage-ignore.json
// ({ "ignore": [{ "id": "s-…", "why": "…" }] }) and it is no longer reported.
import { readFile, readdir } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const ROOT = new URL("../public/data/", import.meta.url);
const read = async (p) => JSON.parse(await readFile(new URL(p, ROOT), "utf8"));
const DAY = 86400000;
const norm = (s) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

// institute → how the polls file spells it (Wikipedia's names)
const INSTITUTES = [
  [/\bifop\b/, "Ifop"], [/\belabe\b/, "Elabe"], [/\bipsos\b/, "Ipsos"], [/\bopinion ?way\b/, "OpinionWay"],
  [/\bodoxa\b/, "Odoxa"], [/\bharris\b/, "Harris Interactive"], [/\btoluna\b/, "Harris Interactive"],
  [/\bcluster ?17\b/, "Cluster17"], [/\bverian\b|\bkantar\b/, "Verian"], [/\bviavoice\b/, "Viavoice"],
  [/\bcsa\b/, "CSA"], [/\bbva\b/, "Ipsos"], [/\bhexagone\b/, "Ifop/Hexagone"], [/\bportland\b/, "Portland"],
];
const PRESIDENTIAL = /presidentielle|2027|intentions? de vote|premier tour|second tour|podium/;
const POLL = /sondage|barometre|enquete/;
// Opinion / attitude wording in a headline: the poll asks what people think or want, not how they would vote.
const OPINION = new RegExp([
  "popularite", "cote de (confiance|popularite)", "personnalites", "approuv", "favorables? a", "satisf",
  "\\bjug(e|ent)\\b", "\\bpens(e|ent)\\b", "\\bestim(e|ent)\\b", "\\bcroi(t|ent)\\b", "souhait", "prefer",
  "\\bveu(t|lent)\\b", "\\bvoudrai(t|ent)\\b", "ne (veu|voudrai|souhait|croi)", "\\bmajorite (de|des) francais",
  "(\\d+ ?%|la moitie|un tiers|deux tiers|trois quarts|un francais sur) (des )?(francais|electeurs|sondes)",
  "des francais (pensent|jugent|estiment|souhaitent|veulent|preferent|croient)", "\\bduel\\b.*\\b(souhait|veu|redout|rejet)",
].join("|"));
// ...unless the headline says outright that it is about voting intention.
const VOTE_EXPLICIT = /intentions? de vote|\bvoterai(t|ent)\b|creditee? de|\bbattrai(t|ent)\b|\bl.emporterai(t|ent)\b|\bdevancerai(t|ent)\b/;

/** Is this feed story about a presidential voting-intention poll (as opposed to an opinion poll or no poll)? */
export function isVotingIntentionStory(s) {
  const all = norm([s.title, ...(s.items ?? []).flatMap((i) => [i.title, i.summary ?? ""])].join(" "));
  if (!POLL.test(all) || !PRESIDENTIAL.test(all)) return false;
  const title = norm(s.title ?? "");
  return VOTE_EXPLICIT.test(title) || !OPINION.test(title);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main();

async function main() {
const strict = process.argv.includes("--strict");
const file = await read("polls/2027.json");
const latestEnd = file.firstRound.reduce((m, p) => (p.end > m ? p.end : m), "");
const polls = [...file.firstRound, ...(file.secondRound ?? [])]; // a runoff-only poll ("X battrait Y") counts too
const since = Date.now() - 4 * DAY;

const files = (await readdir(new URL("feed/archive/", ROOT))).filter((f) => f.endsWith(".json")).sort().slice(-5);
const stories = new Map();
for (const f of files) for (const s of (await read(`feed/archive/${f}`)).stories ?? []) stories.set(s.id, s);
for (const s of (await read("feed/latest.json").catch(() => ({ stories: [] }))).stories) stories.set(s.id, s);

const ignored = new Set(((await read("polls/coverage-ignore.json").catch(() => ({ ignore: [] }))).ignore ?? []).map((x) => x.id));
const missing = [], unnamed = [];
for (const s of stories.values()) {
  const t = Date.parse(s.firstTime);
  if (!(t >= since) || ignored.has(s.id)) continue;
  if (!isVotingIntentionStory(s)) continue;
  const all = norm([s.title, ...(s.items ?? []).flatMap((i) => [i.title, i.summary ?? ""])].join(" "));
  const link = s.items?.[0]?.link ?? null;
  const named = [...new Set(INSTITUTES.filter(([re]) => re.test(all)).map(([, n]) => n))];
  if (!named.length) { unnamed.push({ date: s.firstTime.slice(0, 10), title: s.title, link }); continue; }
  for (const inst of named) {
    const has = polls.some((p) => p.pollster.toLowerCase() === inst.toLowerCase() && Date.parse(p.end) >= t - 6 * DAY);
    if (!has) missing.push({ id: s.id, institute: inst, date: s.firstTime.slice(0, 10), title: s.title, link });
  }
}

console.log(`latest poll in file: ${latestEnd}`);
for (const u of unnamed) console.log(`warning: poll headline with no institute (${u.date}): ${u.title}\n  ${u.link ?? ""}`);
if (missing.length) {
  const level = strict ? "error" : "warning";
  for (const m of missing) {
    console.log(`MISSING [${m.id}]: ${m.institute} poll reported ${m.date} not in polls/2027.json: ${m.title}\n  ${m.link ?? ""}`);
    console.log(`::${level} title=Poll missing from polls/2027.json::${m.institute} poll reported ${m.date} (story ${m.id}): ${m.title}. Add it by hand, wait for Wikipedia, or list the id in public/data/polls/coverage-ignore.json if it is not a voting-intention poll.`);
  }
  if (strict) process.exit(1);
} else console.log("ok: every poll named in the press in the last 4 days is in the file");
}
