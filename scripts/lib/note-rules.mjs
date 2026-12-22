// What the daily note's text must never contain, whatever the prompt asked. A text that fails is not published: the
// page falls back on its plain version. Used by scripts/daily-brief.ts; tested in scripts/test-lib.mjs.
const RULES = [
  ["inclusive spelling", /\p{L}·\p{L}/u], // "électeur·rices": the site writes standard French
  ["a fall written twice", /(?:recul\p{L}*|perd\p{L}*|baiss\p{L}*|chut\p{L}*|c[eè]d\p{L}*|down|los[et]\p{L}*|falls?|fell|drop\p{L}*)\s+(?:de\s+|by\s+|of\s+)?[−–-]\s?\d/iu], // "recule de −2"
  ["the note's own workings", /\bjson\b|pollAverage|topStories|newPolls|researchedNews|movedBeyondNoise|\bstory id\b|(?:ne figure(?:nt)?|n’apparai(?:t|ssent)|n'apparai(?:t|ssent)) pas dans les données|les données (?:fournies|transmises|ne donnent)|the (?:data|facts) (?:provided|given|supplied|do(?:es)? not)/i],
];
/** the first rule a text breaks, or null */
export const broken = (text) => RULES.find(([, re]) => re.test(text))?.[0] ?? null;
