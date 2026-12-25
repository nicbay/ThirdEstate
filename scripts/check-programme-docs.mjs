// Checks the candidates' documents to download (documents.json: every file exists, is a PDF, has the size given) and
// the statements compared with their programmes (declarations.json). Rules: docs/data-programme-documents.md.
// Run: node scripts/check-programme-docs.mjs (part of `npm run build`).
import { existsSync, readdirSync, readFileSync } from "node:fs";

const DIR = "public/data/programmes", FILES = "public/docs/programmes";
const read = (f) => JSON.parse(readFileSync(`${DIR}/${f}`, "utf8"));
const errors = [], bad = (at, m) => errors.push(`${at}: ${m}`);
const two = (at, t) => { if (!t?.fr?.trim() || !t?.en?.trim()) bad(at, "needs fr and en"); };
const url = (at, u) => { if (!/^https:\/\//.test(u ?? "")) bad(at, `not an https address: ${u}`); };

const { candidates } = read("documents.json");
const slugs = read("index.json").programmes.map((p) => p.slug);
const used = new Set();
let n = 0;
for (const s of slugs) if (!candidates[s]) bad(s, "no entry (use a note when there is no document)");
for (const [slug, c] of Object.entries(candidates)) {
  if (!slugs.includes(slug)) bad(slug, "no such programme");
  if (!c.docs.length && !c.note) bad(slug, "no document and no note");
  if (c.note) two(`${slug} note`, c.note);
  if (c.link) { two(`${slug} link`, c.link); url(`${slug} link`, c.link.url); }
  for (const d of c.docs) {
    const at = `${slug} « ${d.title?.fr} »`;
    n++; two(at, d.title); url(at, d.source);
    if (!/^\d{4}(-\d{2}){0,2}$/.test(d.date)) bad(at, `date ${d.date}`);
    if (!["programme", "booklet", "older"].includes(d.group)) bad(at, `group ${d.group}`);
    if (!(d.pages > 0) || !(d.bytes > 0)) bad(at, "pages or bytes missing");
    if (!d.file) continue;
    used.add(d.file.split("/").pop());
    if (!d.file.startsWith("/docs/programmes/") || !existsSync(`public${d.file}`)) { bad(at, `missing file ${d.file}`); continue; }
    const b = readFileSync(`public${d.file}`);
    if (b.subarray(0, 5).toString() !== "%PDF-") bad(at, "not a PDF");
    if (b.length !== d.bytes) bad(at, `size ${b.length}, file says ${d.bytes}`);
  }
}
for (const f of readdirSync(FILES)) if (!used.has(f)) bad(f, "in the folder but not in documents.json");
const { items } = read("declarations.json");
for (const d of items) {
  const at = `${d.slug} ${d.date}`;
  if (!["contradiction", "modified", "clarified", "new"].includes(d.kind)) bad(at, `kind ${d.kind}`);
  two(at, d);
  if (!d.sources?.length) bad(at, "no source");
  for (const s of d.sources ?? []) url(at, s.url);
  if (d.measure && !read(`${d.slug}.json`).measures?.some((m) => m.id === d.measure)) bad(at, `no measure ${d.measure}`);
}
if (errors.length) { console.error(errors.map((e) => `✗ ${e}`).join("\n")); process.exit(1); }
console.log(`✓ ${n} programme documents, ${items.length} statements`);
