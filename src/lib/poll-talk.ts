// Does a text talk about election polls, prediction markets or who is ahead? During the silence of the eve and day of
// each round (src/lib/election-clock.ts) the site hides what does: articles, fact-checks, press headlines. It is kept
// broad on purpose: hiding one text too many for two days costs little, leaving one up can cost 75,000 euros.
//
// Pure, no import: the pages and scripts/prerender.mjs share it.

const WORDS = [
  // polls and those who make them (not a "polling station")
  "sondages?", "sond(?:é|ée|és|ées)", "sondeu(?:r|se)s?", "sondag(?:ier|ière)s?", "intentions? de vote", "voting intentions?", "vote intentions?",
  "poll(?:s|ed|ster|sters)?", "polling(?! (?:station|place|booth|day|card)s?)",
  "Ifop", "Elabe", "Ipsos", "Odoxa", "OpinionWay", "Harris Interactive", "Toluna", "BVA", "Cluster ?17", "Verian", "YouGov", "Sociopol", "Kantar", "Viavoice",
  // prediction markets and forecasts
  "Kalshi", "Polymarket", "marchés? (?:prédictifs?|de prédiction|de paris)", "prediction markets?", "betting (?:markets?|odds)", "bookmakers?",
  "chances? (?:de (?:victoire|gagner|l[’']emporter)|d[’']être élue?s?|of winning)", "simulations? (?:de vote|du second tour)",
  // comments on who is ahead
  "en tête", "favori(?:te|s|tes)?", "favou?rites?", "front-?runners?", "coude[- ]à[- ]coude", "neck and neck", "(?:is|are) (?:ahead|leading)", "in the lead",
];
const TALK = new RegExp(`(?<![\\p{L}\\p{N}])(?:${WORDS.join("|")})(?![\\p{L}\\p{N}])`, "iu");

/** True when any of the texts (or of the texts inside an object or a list) talks about polls, odds or who is ahead. */
export function talksPolls(...values: unknown[]): boolean {
  return values.some((v) =>
    typeof v === "string" ? TALK.test(v)
      : Array.isArray(v) ? v.some((x) => talksPolls(x))
        : v && typeof v === "object" ? Object.values(v).some((x) => talksPolls(x))
          : false);
}

interface Block { h2?: string; p?: string; list?: string[]; quote?: string; who?: string }
/** An article's paragraphs without those that talk about polls, and how many were left out. A heading left with nothing
 *  under it goes too, a list loses only its own lines. */
export function withoutPolls<B>(blocks: B[]): { blocks: B[]; cut: number } {
  let cut = 0;
  const kept: B[] = [];
  for (const b of blocks as (B & Block)[]) {
    if (b.list) {
      const list = b.list.filter((x) => !talksPolls(x));
      cut += b.list.length - list.length;
      if (list.length) kept.push({ ...b, list });
    } else if (talksPolls(b)) cut++;
    else kept.push(b);
  }
  const isHead = (b: B | undefined) => !!(b as Block | undefined)?.h2;
  return { blocks: kept.filter((b, i) => !isHead(b) || (i + 1 < kept.length && !isHead(kept[i + 1]))), cut };
}
