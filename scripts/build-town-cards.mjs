// The homepage's town card (src/views/town-card.ts): for each commune, what the card shows when a reader clicks it on
// the map: who runs it and how many live there, its rank for quality of life, its recorded crime, the IPS (social
// position index) of its collèges and lycées, the photo its pixel landmark is drawn from, and four facts on daily life
// there (scripts/village-facts.mjs: residents since 1968, shops, natural disasters, property tax). One small file per
// department, so a click costs some thirty kilobytes and not the two to four megabytes of the department's full town
// bundle. (The per-commune files under public/data/communes are git-ignored: they never reach the site.)
//
//   node scripts/build-town-cards.mjs      (after sync:communes, the district profiles and build-quality.mjs)
//
// Schools: the town bundles list fifteen at most, too few for Paris, Lyon or Marseille; the district profiles list them
// all, with their coordinates, so this reads those. A commune with no collège of its own gets the nearest one from its
// centre, as the crow flies: not necessarily the one its pupils go to, which the department decides.
//
// Output: public/data/town-cards/<dep>.json
//   { dep, name,                                   the department
//     year, crime: { key: national rate },         the crime figures' year and the national rates to compare with
//     ips, ranked,                                 France's average collège IPS; how many communes have a quality rank
//     facts: { pop, shops, tax: years; orders: date of the last disaster order; median: the middle property tax rate },
//     near: [[school, commune, ips], …],           the collèges that communes without one point to
//     towns: { "<code>": { n: name, p: population, m: mayor, g: [lon, lat], i: [thumb, file, author, licence],
//       q: [score 0–100, rank, { part: 0–100 }],   public/data/quality
//       c: [[key, count, rate], …],                three published offences at most, the most telling first
//       w: 1,                                      the crime figures are the whole city's (Paris, Lyon, Marseille districts)
//       s: [n, mean, min, max], l: [n, mean, min, max],      collèges, lycées with a published IPS
//       a: [[school, ips], …],                     their names, when there are three at most
//       x: 1,                                      a collège here, but no IPS published for it
//       k: [index in near, km],                    no collège with an IPS here: the nearest one
//       h: residents in 1968,                      with it, p is the count of facts.pop (else the bundle's, older)
//       v: [bakeries, grocers and supermarkets, GPs, pharmacies, schools, restaurants],
//       d: [orders, year of the last event, risk], natural-disaster orders since 1982 (0: none)
//       t: rate,                                   property tax on buildings, %; a district of Paris, Lyon or Marseille
//                                                  has its city's d and t
//       e: [constituency, …] } }                   the ones it votes in, the largest part of the town first
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { villageFacts } from "./village-facts.mjs";

const ROOT = new URL("../public/data/", import.meta.url);
const read = async (p) => JSON.parse(await readFile(new URL(p, ROOT), "utf8"));
// Paris, Lyon and Marseille: the schools carry their arrondissement's code; the city is all of them
const cityOf = (c) => (/^751\d\d$/.test(c) ? "75056" : /^6938\d$/.test(c) ? "69123" : /^132\d\d$/.test(c) ? "13055" : null);
const r1 = (v) => Math.round(v * 10) / 10;

// ---------------------------------------------------------------- schools
const schools = new Map(); // uai → school
for (const f of (await readdir(new URL("districts/", ROOT))).filter((x) => /^\w{4,5}\.json$/.test(x) && x !== "index.json"))
  for (const s of (await read(`districts/${f}`)).indicators?.schools?.list ?? []) schools.set(s.uai, s);
// SEGPA sections are listed as schools of their own, inside a collège: not counted
const list = [...schools.values()].filter((s) => (s.type === "college" || s.type === "lycee") && !/^section d.enseignement/i.test(s.name));
const by = new Map(); // commune → { college: [[name, ips]], lycee: [[name, ips]], any: number of collèges }
const at = (c) => { if (!by.has(c)) by.set(c, { college: [], lycee: [], any: 0 }); return by.get(c); };
for (const s of list) for (const code of [s.commune, cityOf(s.commune)]) {
  if (!code) continue;
  if (s.type === "college") at(code).any++;
  if (s.ips?.value != null) at(code)[s.type].push([s.name, s.ips.value]);
}
const sum = (rows) => { const v = rows.map((r) => r[1]); return [v.length, r1(v.reduce((a, b) => a + b, 0) / v.length), Math.min(...v), Math.max(...v)]; };

// the collèges with an IPS on a half-degree grid, to look for the nearest without trying all seven thousand
const grid = new Map();
const colleges = list.filter((s) => s.type === "college" && s.ips?.value != null && s.lat != null && s.lon != null);
for (const s of colleges) { const k = `${Math.floor(s.lon * 2)}|${Math.floor(s.lat * 2)}`; (grid.get(k) ?? grid.set(k, []).get(k)).push(s); }
const km = (lon, lat, s) => {
  const r = Math.PI / 180, dy = (s.lat - lat) * r, dx = (s.lon - lon) * r;
  const h = Math.sin(dy / 2) ** 2 + Math.cos(lat * r) * Math.cos(s.lat * r) * Math.sin(dx / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};
/** The nearest collège: rings of cells around the point, one more than the first ring that holds any. */
function nearest([lon, lat]) {
  let best = null, bd = Infinity, stop = 6;
  const cx = Math.floor(lon * 2), cy = Math.floor(lat * 2);
  for (let ring = 0; ring <= stop; ring++) {
    for (let x = -ring; x <= ring; x++) for (let y = -ring; y <= ring; y++) {
      if (Math.max(Math.abs(x), Math.abs(y)) !== ring) continue;
      for (const s of grid.get(`${cx + x}|${cy + y}`) ?? []) { const d = km(lon, lat, s); if (d < bd) { bd = d; best = s; } }
    }
    if (best) stop = Math.min(stop, ring + 1);
  }
  return best && bd < 150 ? { s: best, d: bd } : null;
}

// ---------------------------------------------------------------- crime
// the four offences the quality score counts, then others; the ministry leaves out a figure when there are too few
// offences, so a village may have none of the four
const OFFENCES = ["burglary", "physicalViolenceOther", "theftFromPersons", "criminalDamage", "physicalViolenceFamily", "vehicleTheft", "fraud", "drugTrafficking"];
const nat = (await read("districts/index.json")).national;
const crime = Object.fromEntries(OFFENCES.map((k) => [k, nat.crime.rates[k]]));

// ---------------------------------------------------------------- one file per department
const text = (s) => String(s ?? "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
const meta = await read("quality/meta.json");
const facts = await villageFacts();
await mkdir(new URL("town-cards/", ROOT), { recursive: true });
const n = { towns: 0, photo: 0, ranked: 0, crime: 0, pop: 0, shops: 0, orders: 0, tax: 0, own: 0, away: 0, circos: 0, bytes: 0, far: 0 };
for (const f of (await readdir(new URL("communes-dep/", ROOT))).filter((x) => /^\w{2,3}\.json$/.test(x))) {
  const bundle = await read(`communes-dep/${f}`), quality = await read(`quality/${f}`).catch(() => ({}));
  const near = [], index = new Map(), towns = {};
  let name = "", year = 0;
  for (const [code, t] of Object.entries(bundle.communes)) {
    name ||= t.department?.name ?? "";
    const img = t.media?.image, cr = t.local?.crime, own = by.get(code), q = quality[code];
    const row = { n: t.name };
    if (t.population?.value != null) row.p = t.population.value;
    if (t.elected?.mayor?.status === "ok") row.m = t.elected.mayor.name;
    if (Array.isArray(t.centroid)) row.g = t.centroid;
    if (img?.status === "ok" && img.thumb) { row.i = [img.thumb, img.file ?? "", text(img.author).slice(0, 60), text(img.licence)]; n.photo++; }
    if (q) { row.q = q; n.ranked++; }
    if (cr?.status === "ok") {
      year ||= cr.year;
      const rows = OFFENCES.filter((k) => cr.values?.[k]).slice(0, 3).map((k) => [k, ...cr.values[k]]);
      if (rows.length) { row.c = rows; n.crime++; if (cityOf(code)) row.w = 1; }
    }
    if (own?.college.length) { row.s = sum(own.college); n.own++; }
    if (own?.lycee.length) row.l = sum(own.lycee);
    const names = own ? [...own.college, ...own.lycee] : [];
    if (names.length && names.length <= 3) row.a = names;
    if (!row.s) {
      if (own?.any) row.x = 1;
      const b = row.g ? nearest(row.g) : null;
      if (b) {
        if (!index.has(b.s.uai)) { index.set(b.s.uai, near.length); near.push([b.s.name, b.s.communeName, b.s.ips.value]); }
        row.k = [index.get(b.s.uai), Math.max(1, Math.round(b.d))]; n.away++; n.far = Math.max(n.far, b.d);
      }
    }
    const pop = facts.pop.get(code), shops = facts.shops.get(code), whole = cityOf(code) ?? code, tax = facts.tax.get(whole);
    if (pop?.[1] != null) { [row.p, row.h] = pop; n.pop++; }
    if (shops) { row.v = shops; n.shops++; }
    row.d = facts.disasters.get(whole) ?? 0; if (row.d) n.orders++;
    if (tax) { row.t = tax; n.tax++; }
    const circos = [...(t.districts ?? [])].sort((a, b) => b.share - a.share).map((x) => x.code);
    if (circos.length) { row.e = circos; n.circos++; }
    towns[code] = row; n.towns++;
  }
  const body = JSON.stringify({ dep: f.slice(0, -5), name, year, crime, ips: nat.schools.ipsCollege, ranked: meta.n, facts: facts.head, near, towns });
  n.bytes += body.length;
  await writeFile(new URL(`town-cards/${f}`, ROOT), body);
}
console.log(`town cards: ${n.towns} communes (${n.photo} with a photo, ${n.ranked} ranked, ${n.crime} with crime figures), ${n.own} with a collège's IPS, ${n.away} sent to the nearest (farthest ${Math.round(n.far)} km); ${n.pop} with their 1968 population, ${n.shops} with shops, ${n.orders} with a disaster order, ${n.tax} with a tax rate; ${(n.bytes / 1e6).toFixed(1)} MB`);
