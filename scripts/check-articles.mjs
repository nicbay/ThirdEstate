// Checks every article in public/data/articles/<slug>.json and rewrites the list, articles/index.json.
// No network, no API. Run after writing or changing an article:   node scripts/check-articles.mjs
// Exit 1, with the reasons, when an article breaks a rule of docs/data-articles.md; the index is then left as it was.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";

const DIR = "public/data/articles";
const candidates = new Set(JSON.parse(readFileSync("public/data/candidates/index.json", "utf8")).candidates.map((c) => c.slug));
const files = readdirSync(DIR).filter((f) => f.endsWith(".json") && f !== "index.json");
const errors = [];
const out = [];
const words = (blocks) => blocks.map((b) => b.p ?? b.h2 ?? b.quote ?? (b.list ?? []).join(" ")).join(" ").split(/\s+/).filter(Boolean).length;
const LINK = /\[([^\]]+)\]\(([^)]*)\)/g;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?([+-]\d{2}:\d{2}|Z)$/;

for (const f of files) {
  const bad = (m) => errors.push(`${f}: ${m}`);
  let a;
  try { a = JSON.parse(readFileSync(`${DIR}/${f}`, "utf8")); } catch (e) { bad(`not JSON (${e.message})`); continue; }
  if (a.slug !== f.replace(/\.json$/, "")) bad("slug differs from the file name");
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(a.slug ?? "") || a.slug.length > 90) bad("slug: lowercase words and hyphens, at most 90 characters");
  if (!ISO.test(a.date ?? "")) bad("date: ISO time with offset, e.g. 2026-12-12T11:00:00+01:00");
  if (a.updated && !ISO.test(a.updated)) bad("updated: ISO time with offset");
  for (const l of ["fr", "en"]) {
    const t = a.title?.[l] ?? "", d = a.dek?.[l] ?? "";
    if (t.length < 20 || t.length > 75) bad(`title.${l}: 20 to 75 characters (has ${t.length})`);
    if (d.length < 80 || d.length > 165) bad(`dek.${l}: 80 to 165 characters (has ${d.length})`);
    const body = a.body?.[l];
    if (!Array.isArray(body) || !body.length) { bad(`body.${l}: missing`); continue; }
    const n = words(body);
    if (n < 400 || n > 1400) bad(`body.${l}: 400 to 1400 words (has ${n})`);
    if (body.filter((b) => b.h2).length < 2) bad(`body.${l}: at least two h2 headings`);
    for (const b of body) {
      const keys = Object.keys(b).sort().join(",");
      if (!["h2", "p", "list", "quote,who"].includes(keys)) bad(`body.${l}: unknown block {${keys}}`);
      const text = b.p ?? b.h2 ?? b.quote ?? (b.list ?? []).join(" ");
      for (const m of text.matchAll(LINK)) if (!/^(#\/[\w\-/#]*|https:\/\/\S+)$/.test(m[2])) bad(`body.${l}: link "${m[2]}" must be #/route or https://`);
      if (/\p{L}·\p{L}/u.test(text)) bad(`body.${l}: no inclusive spelling (·)`);
      if (b.quote && b.quote.split(/\s+/).length > 30) bad(`body.${l}: quotes of at most 30 words`);
    }
  }
  if (a.keyPoints) for (const l of ["fr", "en"]) {
    const k = a.keyPoints[l];
    if (!Array.isArray(k) || k.length < 3 || k.length > 5) bad(`keyPoints.${l}: 3 to 5 sentences`);
    else for (const x of k) if (typeof x !== "string" || x.length < 20 || x.length > 180) bad(`keyPoints.${l}: each 20 to 180 characters`);
  }
  if (!Array.isArray(a.sources) || a.sources.length < 2) bad("sources: at least two");
  for (const s of a.sources ?? []) if (!/^https:\/\//.test(s.url ?? "") || !s.outlet || !s.title) bad(`source needs outlet, title and an https url: ${JSON.stringify(s).slice(0, 80)}`);
  for (const c of a.candidates ?? []) if (!candidates.has(c)) bad(`candidates: unknown slug "${c}"`);
  for (const r of a.related ?? []) if (!/^#\//.test(r.href ?? "") || !r.fr || !r.en) bad(`related: {href:"#/…", fr, en}`);
  const img = a.image;
  if (!img) bad("image: missing");
  else {
    const rows = img.rows ?? [];
    if (rows.length !== 72) bad(`image: 72 rows (has ${rows.length})`);
    rows.forEach((r, i) => { if (r.length !== 128) bad(`image row ${i}: 128 characters (has ${r.length})`); });
    const used = new Set(rows.join(""));
    for (const ch of used) if (!img.palette?.[ch]) bad(`image: character "${ch}" has no palette colour`);
    for (const [k, v] of Object.entries(img.palette ?? {})) if (k.length !== 1 || !/^#[0-9a-fA-F]{6}$/.test(v)) bad(`image palette: "${k}": "${v}" (one character → #rrggbb)`);
    if (used.size < 16) bad("image: at least 16 colours (shading, light, detail: see docs/data-articles.md)");
    if (!img.alt?.fr || !img.alt?.en) bad("image.alt: fr and en");
  }
  out.push({ slug: a.slug, date: a.date, ...(a.updated ? { updated: a.updated } : {}), title: a.title, dek: a.dek, tags: a.tags ?? [], candidates: a.candidates ?? [], image: a.image });
}

if (errors.length) { console.error(errors.join("\n")); console.error(`check-articles: ${errors.length} problem(s), index not written`); process.exit(1); }
out.sort((a, b) => b.date.localeCompare(a.date));
writeFileSync(`${DIR}/index.json`, JSON.stringify({ generatedAt: new Date().toISOString(), articles: out }));
console.log(`check-articles: ${out.length} article(s) OK, index written`);
