// Prepares the fact-check of a debate from the notes taken while watching it: one draft file per candidate, each line
// with the checks already published that look like it and the measures of the candidate's programme that may apply.
// No network, no API, nothing published: a draft has no verdict, so scripts/check-verifications.mjs refuses it as is.
//
//   node scripts/debate-prep.mjs data/debates/2027-01-07-bfmtv.txt
//
// The notes are a text file in data/debates/ (git ignores that folder: only short quotes are ever published).
// A few lines of heading, a blank line, then one line per claim: who, when in the video, the subject, the exact words.
//
//   date: 2027-01-07
//   show: Le débat
//   outlet: BFMTV
//   url: https://www.youtube.com/watch?v=xxxxxxxxxxx
//
//   attal 12:05 economie La dette a augmenté de 1 000 milliards en sept ans
//   le-pen 1:02:40 immigration …
//
// Who: the candidate's slug (public/data/candidates/index.json). Lines starting with # are ignored. Notes are typed by a
// person from the broadcaster's own replay: no download, no transcript, no voice recognition (docs/data-verifications.md).
//
// Written next to the notes, in a folder of the same name: <date>-<candidate>-<show>.json (the draft, ready to be
// completed and moved to public/data/verifications/) and a-verifier.md (what to read before giving a verdict).
import { mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

const TOPICS = ["securite", "immigration", "sante", "social", "education", "travail", "economie", "budget", "ecologie", "agriculture", "logement", "international", "justice", "europe", "institutions", "outremer", "culture", "autre"];
const STOP = new Set("avec dans pour plus moins sans sous mais donc cette cela elle elles nous vous leur leurs tout tous toute toutes etre avoir fait faire sont etait ete aux des les une par sur qui que quoi dont chez entre depuis apres avant comme aussi tres bien deja encore jamais toujours notre votre meme francais france faut veut veux peut peux dire alors quand parce".split(" "));
const plain = (s) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
/** the words that carry the meaning, cut to their stem so that "retraites" meets "retraite"; and the figures */
export const keys = (s) => new Set(plain(s).replace(/(\d)[\s  .](?=\d{3})/g, "$1").split(/[^a-z0-9,%]+/).map((w) => w.replace(/^[,%]+|[,%]+$/g, "")).filter((w) => (/^\d/.test(w) ? w.length > 1 : w.length > 3 && !STOP.has(w))).map((w) => (/^\d/.test(w) ? w : w.slice(0, 6))));
/** how alike two texts are, 0 to 1: shared words over the shorter text, a shared figure counting double */
export function alike(a, b) {
  const x = keys(a), y = keys(b);
  if (x.size < 2 || y.size < 2) return 0;
  const w = (k) => (/^\d/.test(k) ? 2 : 1);
  const sum = (s) => [...s].reduce((t, k) => t + w(k), 0);
  const both = [...x].filter((k) => y.has(k));
  return both.length < 2 ? 0 : both.reduce((t, k) => t + w(k), 0) / Math.min(sum(x), sum(y));
}
export const youtubeId = (url) => url?.match(/(?:v=|youtu\.be\/|\/live\/|\/embed\/)([\w-]{11})(?![\w-])/)?.[1] ?? null;

/** The notes, read. Every mistake is reported with its line number; nothing is guessed. */
export function parseNotes(text, slugs) {
  const head = {}, lines = [], errors = [];
  let inHead = true;
  text.replace(/^﻿/, "").split(/\r?\n/).forEach((raw, i) => {
    const l = raw.trim(), bad = (m) => errors.push(`line ${i + 1}: ${m}`);
    if (l.startsWith("#")) return;
    if (!l) { if (Object.keys(head).length) inHead = false; return; }
    if (inHead) {
      const m = l.match(/^(date|show|outlet|url|kind)\s*:\s*(.+)$/i);
      if (m) head[m[1].toLowerCase()] = m[2].trim(); else bad("heading: date, show, outlet, url or kind, then a blank line");
      return;
    }
    const m = l.match(/^(\S+)\s+(\d{1,2}:\d{2}(?::\d{2})?)\s+(\S+)\s+(.+)$/);
    if (!m) return bad("expected: candidate time subject words, e.g. attal 12:05 economie La dette…");
    const [, who, t, topic, words] = m;
    const quote = words.replace(/^[«"“]\s*|\s*[»"”]$/g, "").trim();
    if (!slugs.has(who)) bad(`unknown candidate "${who}"`);
    if (!TOPICS.includes(topic)) bad(`unknown subject "${topic}" (${TOPICS.join(", ")})`);
    if (quote.split(/\s+/).length > 30) bad("more than 30 words: keep the claim itself");
    lines.push({ who, t, topic, quote });
  });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(head.date ?? "")) errors.push("heading: date: YYYY-MM-DD");
  for (const k of ["show", "outlet"]) if (!head[k]) errors.push(`heading: ${k} is missing`);
  if (!/^https:\/\/\S+$/.test(head.url ?? "")) errors.push("heading: url: the replay, https");
  if (!lines.length) errors.push("no claim noted");
  return { head, lines, errors };
}

/** The drafts and the reading list. `past`: published checks; `programmes`: slug → measures [{ id, theme, text }]. */
export function prepare({ head, lines }, past, programmes) {
  const slug = (s) => plain(s).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const secs = (t) => t.split(":").map(Number).reduce((s, x) => s * 60 + x, 0);
  const appearance = { show: head.show, outlet: head.outlet, kind: head.kind ?? "debat", url: head.url, ...(youtubeId(head.url) ? { youtube: youtubeId(head.url) } : {}) };
  const who = [...new Set(lines.map((l) => l.who))].sort();
  const drafts = who.map((c) => ({
    id: `${head.date}-${c}-${slug(head.outlet)}-${appearance.kind}`, date: head.date, candidate: c, appearance, reviewed: false, checkedAt: "",
    claims: lines.filter((l) => l.who === c).sort((a, b) => secs(a.t) - secs(b.t)).map(({ t, quote, topic }) => ({ t, quote, topic, verdict: "", explain: { fr: "", en: "" }, sources: [] })),
  }));
  const best = (list, quote, text, min) => list.map((x) => ({ x, s: alike(quote, text(x)) })).filter((r) => r.s >= min).sort((a, b) => b.s - a.s).slice(0, 3).map((r) => r.x);
  const report = drafts.flatMap((d) => [`## ${d.candidate} (${d.claims.length})`, "", ...d.claims.flatMap((c) => {
    const seen = best(past, c.quote, (p) => p.quote, 0.4);
    const prog = best((programmes[d.candidate] ?? []).filter((m) => m.theme === c.topic || c.topic === "autre"), c.quote, (m) => m.text, 0.25);
    return [`### ${c.t} · ${c.topic}`, "", `« ${c.quote} »`, "",
      ...(seen.length ? ["Already checked, to read first:", ...seen.map((p) => `- ${p.who}, ${p.date}, ${p.verdict}: « ${p.quote} » (${p.file}, claim ${p.i})`), ""] : []),
      ...(prog.length ? ["In the candidate's programme:", ...prog.map((m) => `- ${m.id}: ${m.text.slice(0, 220)}`), ""] : [])];
  })]);
  const counts = who.map((c) => `${c} ${lines.filter((l) => l.who === c).length}`).join(", ");
  return { drafts, report: [`# ${head.show}, ${head.outlet}, ${head.date}`, "", `Claims noted: ${counts}. The same rule for everyone: every figure, date, vote or statement about a law. Not the same number.`, "", "The suggestions below come from shared words only. Read them, then check the line itself.", "", ...report].join("\n") + "\n" };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.argv[2];
  if (!file || !existsSync(file)) { console.error("usage: node scripts/debate-prep.mjs data/debates/<date>-<channel>.txt"); process.exit(1); }
  const json = (p) => JSON.parse(readFileSync(p, "utf8"));
  const slugs = new Set(json("public/data/candidates/index.json").candidates.map((c) => c.slug));
  const notes = parseNotes(readFileSync(file, "utf8"), slugs);
  if (notes.errors.length) { console.error(`debate-prep: ${notes.errors.length} problem(s)\n${notes.errors.join("\n")}`); process.exit(1); }
  const V = "public/data/verifications";
  const past = readdirSync(V).filter((f) => f.endsWith(".json") && f !== "index.json").flatMap((f) => { const v = json(`${V}/${f}`); return v.claims.map((c, i) => ({ file: f, i, who: v.candidate, date: v.date, verdict: c.verdict, quote: c.quote })); });
  const programmes = Object.fromEntries([...new Set(notes.lines.map((l) => l.who))].map((s) => {
    const p = `public/data/programmes/${s}.json`;
    return [s, existsSync(p) ? (json(p).measures ?? []).filter((m) => m.status !== "dropped").map((m) => ({ id: m.id, theme: m.theme, text: Object.values(m.texts ?? {}).filter(Boolean).at(-1) ?? "" })) : []];
  }));
  const { drafts, report } = prepare(notes, past, programmes);
  const dir = join(dirname(file), basename(file).replace(/\.\w+$/, ""));
  mkdirSync(dir, { recursive: true });
  // work already done on a draft is never overwritten
  const kept = [];
  for (const d of drafts) {
    const p = join(dir, `${d.id}.json`);
    if (existsSync(p) && json(p).claims?.some((c) => c.verdict)) { kept.push(d.id); continue; }
    writeFileSync(p, JSON.stringify(d, null, 1) + "\n");
  }
  writeFileSync(join(dir, "a-verifier.md"), report);
  console.log(`debate-prep: ${notes.lines.length} claim(s), ${drafts.length} candidate(s) → ${dir}${kept.length ? `; kept as they were, verdicts already given: ${kept.join(", ")}` : ""}`);
}
