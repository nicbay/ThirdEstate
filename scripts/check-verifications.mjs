// Checks every fact-check file in public/data/verifications/<id>.json and rewrites the list, verifications/index.json.
// No network, no API. Run after writing or changing a file:   node scripts/check-verifications.mjs
// Exit 1, with the reasons, when a file breaks a rule of docs/data-verifications.md; the index is then left as it was.
import { readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";

const DIR = "public/data/verifications";
if (!existsSync(DIR)) { console.log("check-verifications: no folder yet"); process.exit(0); }
const candidates = new Set(JSON.parse(readFileSync("public/data/candidates/index.json", "utf8")).candidates.map((c) => c.slug));
const VERDICTS = ["vrai", "plutot-vrai", "trompeur", "faux", "inverifiable", "proposition"];
const KINDS = ["radio", "tv", "debat", "presse"];
const TOPICS = ["securite", "immigration", "sante", "social", "education", "travail", "economie", "budget", "ecologie", "agriculture", "logement", "international", "justice", "europe", "institutions", "outremer", "culture", "autre"];
const PROG = ["conforme", "contredit", "nouveau"];
const BANNED = /\b(mensonges?|ment(ent)?|menteu(r|se|rs|ses)|lies?|liar|lying)\b/i;
const files = readdirSync(DIR).filter((f) => f.endsWith(".json") && f !== "index.json");
const errors = [], out = [];

for (const f of files) {
  const bad = (m) => errors.push(`${f}: ${m}`);
  let v;
  try { v = JSON.parse(readFileSync(`${DIR}/${f}`, "utf8")); } catch (e) { bad(`not JSON (${e.message})`); continue; }
  if (v.id !== f.replace(/\.json$/, "")) bad("id differs from the file name");
  if (!/^\d{4}-\d{2}-\d{2}-[a-z0-9]+(-[a-z0-9]+)*$/.test(v.id ?? "")) bad("id: date-candidate-show, lowercase and hyphens");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.date ?? "")) bad("date: YYYY-MM-DD");
  if (!candidates.has(v.candidate)) bad(`candidate: unknown slug "${v.candidate}"`);
  const ap = v.appearance ?? {};
  if (!ap.show || !ap.outlet) bad("appearance: show and outlet");
  if (!KINDS.includes(ap.kind)) bad(`appearance.kind: one of ${KINDS.join(", ")}`);
  if (!/^https:\/\/\S+$/.test(ap.url ?? "")) bad("appearance.url: the replay, https");
  if (ap.youtube != null && !/^[\w-]{11}$/.test(ap.youtube)) bad("appearance.youtube: the 11-character video id");
  if (typeof v.reviewed !== "boolean") bad("reviewed: true or false");
  if (!Array.isArray(v.claims) || !v.claims.length) { bad("claims: at least one"); continue; }
  v.claims.forEach((c, i) => {
    const at = `claims[${i}]`;
    if (!c.quote || c.quote.split(/\s+/).length > 30) bad(`${at}.quote: the candidate's words, at most 30 words`);
    if (c.t && !/^\d{1,2}:\d{2}(:\d{2})?$/.test(c.t)) bad(`${at}.t: a timestamp like 08:12 or 1:02:40`);
    if (!VERDICTS.includes(c.verdict)) bad(`${at}.verdict: one of ${VERDICTS.join(", ")}`);
    if (!TOPICS.includes(c.topic)) bad(`${at}.topic: unknown "${c.topic}"`);
    for (const l of ["fr", "en"]) {
      const t = c.explain?.[l] ?? "";
      if (t.length < 20 || t.length > 400) bad(`${at}.explain.${l}: 20 to 400 characters (has ${t.length})`);
      if (BANNED.test(t)) bad(`${at}.explain.${l}: no word claiming intent (mensonge, ment…)`);
    }
    if (!Array.isArray(c.sources) || !c.sources.length || !c.sources.every((s) => s.title && s.outlet && /^https:\/\/\S+$/.test(s.url ?? ""))) bad(`${at}.sources: at least one {title, outlet, url}`);
    if (c.programme) {
      if (!PROG.includes(c.programme.status)) bad(`${at}.programme.status: one of ${PROG.join(", ")}`);
      for (const l of ["fr", "en"]) if (!(c.programme.note?.[l]?.length >= 10)) bad(`${at}.programme.note.${l}: say what was compared`);
    }
  });
  const n = (k) => v.claims.filter((c) => c.verdict === k).length;
  out.push({ id: v.id, date: v.date, candidate: v.candidate, show: ap.show, outlet: ap.outlet, kind: ap.kind, youtube: ap.youtube ?? null, reviewed: v.reviewed, n: v.claims.length,
    tally: Object.fromEntries(VERDICTS.map((k) => [k, n(k)])), contradictions: v.claims.filter((c) => c.programme?.status === "contredit").length });
}
if (errors.length) { console.error(`check-verifications: ${errors.length} problem(s)\n` + errors.join("\n")); process.exit(1); }
out.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
writeFileSync(`${DIR}/index.json`, JSON.stringify({ generatedAt: new Date().toISOString(), checks: out }, null, 1) + "\n");
console.log(`check-verifications: ${out.length} appearance(s), ${out.reduce((s, x) => s + x.n, 0)} claim(s) OK`);
