// Four facts for the homepage's town card, commune by commune: residents in 1968 and now, everyday shops and services,
// natural-disaster orders, property tax rate. Read by build-town-cards.mjs, which writes them into the card's files.
//
// Sources, all under the Licence Ouverte 2.0 (listed for readers in src/views/sources.ts):
//   INSEE, populations 1876-2025 (communes as of 1 January 2026; no Mayotte; Paris by arrondissement, Lyon and Marseille whole)
//   INSEE, base permanente des équipements 2025 (a type a commune does not have has no row: that is a zero)
//   Géorisques, GASPAR: orders recognising a natural disaster, since 1982
//   DGFiP, fiscalité locale des particuliers 2025: total rate of the property tax on buildings (commune, groupings, syndicates,
//   flood-prevention tax), without the household-waste tax
// The files are kept in .cache/village (git-ignored) and downloaded when missing: 27 MB in all. For a new year, change
// the addresses and the years below and empty that folder.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { unzipSync } from "fflate";
import { readSheet } from "./lib/xlsx.mjs";

const DIR = new URL("../.cache/village/", import.meta.url);
const FILES = {
  "pop.xlsx": "https://www.insee.fr/fr/statistiques/fichier/3698339/base-pop-historiques-1876-2025.xlsx",
  "bpe.zip": "https://api.insee.fr/melodi/file/DS_BPE/DS_BPE_2025_CSV_FR",
  "gaspar.zip": "https://files.georisques.fr/GASPAR/gaspar.zip",
  "tfb2025.csv": `https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/fiscalite-locale-des-particuliers/exports/csv?${new URLSearchParams({ where: 'exercice="2025"', select: "insee_com,taux_global_tfb", delimiter: ";" })}`,
  // communes merged into another: GASPAR keeps some orders under their old code
  "assoc.json": "https://geo.api.gouv.fr/communes_associees_deleguees?fields=code,chefLieu&limit=5000",
};
const file = async (name) => {
  const at = new URL(name, DIR);
  const kept = await readFile(at).catch(() => null);
  if (kept) return kept;
  const r = await fetch(FILES[name], { signal: AbortSignal.timeout(180_000) });
  if (!r.ok) throw new Error(`${name}: HTTP ${r.status} from ${FILES[name]}`);
  const b = Buffer.from(await r.arrayBuffer());
  await mkdir(DIR, { recursive: true });
  await writeFile(at, b);
  return b;
};
const entry = (zip, match) => Object.values(unzipSync(new Uint8Array(zip), { filter: (f) => match.test(f.name) }))[0];
/** The lines of a large file, without ever holding it as one string. */
function* lines(u8) {
  const td = new TextDecoder("utf-8");
  for (let i = 0; i < u8.length;) {
    let j = Math.min(u8.length, i + 4_000_000);
    if (j < u8.length) j = u8.lastIndexOf(10, j) + 1;
    yield* td.decode(u8.subarray(i, j)).split(/\r?\n/);
    i = j;
  }
}
const cells = (l) => l.split(";").map((x) => x.replace(/^"|"$/g, ""));

/** In the order the card lists them. */
const SHOPS = [["B207"], ["B201", "B202", "B105", "B104"], ["D265"], ["D307"], ["C107", "C108", "C109"], ["A504"]];
const RISKS = [
  ["flood", /inondation|coul[ée]e de boue/i], ["drought", /s[ée]cheresse/i], ["storm", /temp[êe]te|cyclonique/i], ["ground", /mouvement|glissement|effondrement|eboulement/i],
  ["waves", /vagues|mar[ée]e/i], ["snow", /neige/i], ["hail", /gr[êe]le/i], ["quake", /sismique/i], ["avalanche", /avalanche/i],
];

export async function villageFacts() {
  // residents
  const sheet = readSheet(await file("pop.xlsx"), /^pop_/);
  const head = sheet.find((r) => r[0] === "CODGEO");
  const col = (y) => head.findIndex((h) => new RegExp(`^P\\w+${y}$`).test(h));
  const now = col(2025), then = col(1968);
  if (now < 0 || then < 0) throw new Error("pop.xlsx: the 2025 or 1968 column is missing");
  const pop = new Map(sheet.filter((r) => /^\d[\dAB]\d{3}$/.test(r[0]) && typeof r[now] === "number").map((r) => [r[0], [r[now], typeof r[then] === "number" ? r[then] : null]]));
  const paris = [...pop].filter(([c]) => /^751\d\d$/.test(c)).map(([, v]) => v);
  if (!pop.has("75056")) pop.set("75056", [0, 1].map((i) => paris.reduce((a, v) => a + v[i], 0)));

  // shops and services
  const at = new Map(SHOPS.flatMap((codes, i) => codes.map((c) => [c, i])));
  const shops = new Map();
  for (const l of lines(entry(await file("bpe.zip"), /_data\.csv$/))) {
    if (!l.includes('"COM"') && !l.includes('"ARM"')) continue;
    const c = cells(l);
    if (!shops.has(c[0])) shops.set(c[0], SHOPS.map(() => 0)); // any row at all: the commune is covered
    const i = at.get(c[4]);
    if (i != null) shops.get(c[0])[i] += Number(c[10]);
  }

  // natural-disaster orders: one order may name several risks or dates, it counts once
  const parent = new Map(JSON.parse(await file("assoc.json")).map((x) => [x.code, x.chefLieu]));
  const orders = new Map();
  let published = "";
  const rows = lines(entry(await file("gaspar.zip"), /^catnat_/));
  const H = cells(rows.next().value.replace(/^\uFEFF/, "")), k = Object.fromEntries(["id_gaspar", "code_commune", "lib_risque_jo", "date_debut", "date_publication_jo"].map((n) => [n, H.indexOf(n)]));
  if (Object.values(k).some((i) => i < 0)) throw new Error("gaspar.zip: a column is missing");
  for (const l of rows) {
    if (!l) continue;
    const c = cells(l), risk = RISKS.findIndex(([, re]) => re.test(c[k.lib_risque_jo])), day = c[k.date_debut].slice(0, 10);
    if (c[k.date_publication_jo] > published) published = c[k.date_publication_jo];
    for (const code of new Set([c[k.code_commune], parent.get(c[k.code_commune])])) {
      if (!code) continue;
      const of = orders.get(code) ?? orders.set(code, new Map()).get(code), o = of.get(c[k.id_gaspar]);
      // the order's latest event; on the same day, the first risk of the list above
      if (!o || day > o.day || (day === o.day && risk >= 0 && (o.risk < 0 || risk < o.risk))) of.set(c[k.id_gaspar], { day, risk });
    }
  }
  const disasters = new Map([...orders].map(([code, of]) => {
    const last = [...of.values()].sort((a, b) => b.day.localeCompare(a.day) || a.risk - b.risk)[0];
    return [code, [of.size, Number(last.day.slice(0, 4)), ...(last.risk >= 0 ? [RISKS[last.risk][0]] : [])]];
  }));

  // property tax
  const tax = new Map();
  const tl = lines(await file("tfb2025.csv")), th = cells(tl.next().value.replace(/^\uFEFF/, "")), ti = th.indexOf("insee_com"), tr = th.indexOf("taux_global_tfb");
  if (ti < 0 || tr < 0) throw new Error("tfb2025.csv: a column is missing");
  for (const l of tl) { const c = cells(l), v = Number(c[tr]); if (c[ti] && v > 0) tax.set(c[ti], v); }
  const rates = [...tax.values()].sort((a, b) => a - b);

  if (pop.size < 34000 || shops.size < 34000 || disasters.size < 34000 || tax.size < 34000) throw new Error(`village facts: too few communes (${pop.size}, ${shops.size}, ${disasters.size}, ${tax.size})`);
  return { pop, shops, disasters, tax, head: { pop: 2025, shops: 2025, orders: published.slice(0, 10), tax: 2025, median: rates[rates.length >> 1] } };
}
