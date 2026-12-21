// Builds public/data/geo/commune-dots.json: one dot per commune for the homepage map.
// Columns, sorted by commune code: c = codes joined by ",", x/y = delta-encoded lon/lat in 1/100 degree,
// (names in commune-names.json, same order), p = population bucket 0-9 (one digit each), s = 2024 legislative first round, left(0) to right(8), one digit each.
import fs from "node:fs";
import path from "node:path";
const dir = "public/data";
const r = JSON.parse(fs.readFileSync(path.join(dir, "results/legislatives-2024-t1.json"), "utf8"));
const LEFT = new Set(["UG","DVG","EXG","COM","SOC","ECO","FI","VEC"]);
const RIGHT = new Set(["RN","UXD","EXD","REC","LR","DVD"]);
const score = {};
for (const [k, v] of Object.entries(r.circos)) {
  let l = 0, rr = 0, t = 0;
  for (const [n, p] of v.c) { t += p; if (LEFT.has(n)) l += p; else if (RIGHT.has(n)) rr += p; }
  score[k] = t ? (rr - l) / t : 0;
}
const rows = [];
for (const f of fs.readdirSync(path.join(dir, "communes-dep")).sort()) {
  const j = JSON.parse(fs.readFileSync(path.join(dir, "communes-dep", f), "utf8"));
  for (const c of Object.values(j.communes)) {
    if (!c.centroid) continue;
    const [lon, lat] = c.centroid;
    if (lon < -5.5 || lon > 10 || lat < 41 || lat > 51.5) continue; // metropolitan France only
    let s = 0, w = 0;
    for (const d of c.districts || []) { const v = score[d.code]; if (v !== undefined) { s += v * d.share; w += d.share; } }
    const pop = (c.population && c.population.value) || 0;
    rows.push([c.code, c.name, Math.round(lon * 100), Math.round(lat * 100),
      Math.min(9, Math.round(Math.log10(pop + 1) * 1.8)),
      w ? Math.max(0, Math.min(8, Math.round((s / w) * 6) + 4)) : 4]);
  }
}
rows.sort((a, b) => (a[0] < b[0] ? -1 : 1));
const x = [], y = []; let px = 0, py = 0;
for (const [, , lo, la] of rows) { x.push(lo - px); y.push(la - py); px = lo; py = la; }
const out = { v: 1, source: "communes-dep centroids + legislatives 2024 T1", c: rows.map(r => r[0]).join(","), x, y,
  p: rows.map(r => r[4]).join(""), s: rows.map(r => r[5]).join("") };
fs.writeFileSync(path.join(dir, "geo/commune-dots.json"), JSON.stringify(out));
// names, in the same order, in their own file: the map loads it only once the reader points at it
fs.writeFileSync(path.join(dir, "geo/commune-names.json"), JSON.stringify({ v: 1, n: rows.map(r => String(r[1]).replace(/\|/g, " ")).join("|") }));
console.log("communes", rows.length);
