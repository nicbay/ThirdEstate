// The town card's three figures (views/town-card.ts), worked out from the department's file (public/data/town-cards,
// built by scripts/build-town-cards.mjs): the rank for quality of life, the recorded crime, the collèges' IPS. Only
// words and numbers here, no markup: each figure is one large number, a line that says what it is, and up to three rows.
// Under them, four facts of daily life in a line each: residents, shops, natural disasters, property tax.
// What is missing is said (a village with too few offences to publish, a commune without a collège), never guessed.
import { fetchJson } from "../data";
import { L, colon, fmtNum, getLang } from "../i18n";

type Part = "income" | "poverty" | "unemployment" | "safety" | "doctors" | "fibre";
type Summary = [n: number, mean: number, min: number, max: number];
export interface TownRow {
  n: string; p?: number; m?: string; g?: [number, number]; i?: [thumb: string, file: string, author: string, licence: string];
  q?: [score: number, rank: number, parts: Partial<Record<Part, number>>];
  c?: [key: string, count: number, rate: number][]; w?: 1;
  s?: Summary; l?: Summary; a?: [string, number][]; x?: 1; k?: [near: number, km: number];
  h?: number; v?: number[]; d?: 0 | [orders: number, year: number, risk?: string]; t?: number; e?: string[];
}
export interface TownCards {
  dep: string; name: string; year: number; crime: Record<string, number>; ips: number; ranked: number;
  facts: { pop: number; shops: number; orders: string; tax: number; median: number };
  near: [school: string, commune: string, ips: number][]; towns: Record<string, TownRow>;
}

const files = new Map<string, Promise<TownCards | null>>();
export function loadTownCards(dep: string) {
  if (!files.has(dep)) {
    const p = fetchJson<TownCards>(`/data/town-cards/${dep}.json`).catch(() => null);
    files.set(dep, p);
    void p.then((d) => { if (!d) files.delete(dep); }); // a failed read is tried again at the next click
  }
  return files.get(dep)!;
}

/** `title` spells a short label out; `ref` is France's figure beside the town's. */
export interface StatRow { label: string; value: string; ref?: string; title?: string }
export interface Stat { label: string; big: string; sup?: string; unit?: string; sub: string; rows: StatRow[]; cols?: [string, string] }

const dec = (v: number, d = 1) => v.toLocaleString(getLang() === "fr" ? "fr-FR" : "en-GB", { minimumFractionDigits: d, maximumFractionDigits: d });
const whole = (v: number) => String(Math.round(v));
const PLM = new Set(["75056", "69123", "13055"]);

/** What lifts the score and what weighs on it, in words that read right on both sides. */
const PARTS: Record<Part, { up: [string, string]; down: [string, string] }> = {
  income: { up: ["revenus", "incomes"], down: ["revenus", "incomes"] },
  poverty: { up: ["peu de pauvreté", "little poverty"], down: ["pauvreté", "poverty"] },
  unemployment: { up: ["emploi", "jobs"], down: ["emploi", "jobs"] },
  safety: { up: ["sécurité", "safety"], down: ["sécurité", "safety"] },
  doctors: { up: ["médecins", "doctors"], down: ["médecins", "doctors"] },
  fibre: { up: ["fibre", "fibre"], down: ["fibre", "fibre"] },
};

export function qualityStat(code: string, t: TownRow, d: TownCards): Stat {
  const label = L("Qualité de vie", "Quality of life");
  if (!t.q) return {
    label, big: "", rows: [],
    sub: PLM.has(code) ? L("Classée arrondissement par arrondissement, pas pour toute la ville.", "Ranked district by district, not for the whole city.")
      : L("Pas assez de chiffres publiés pour un rang.", "Not enough published figures for a rank."),
  };
  const [score, rank, parts] = t.q;
  const by = (Object.entries(parts) as [Part, number][]).sort((a, b) => b[1] - a[1]);
  const top = by[0], low = by[by.length - 1];
  return {
    label,
    big: L(fmtNum(rank), `#${fmtNum(rank)}`), sup: L(rank === 1 ? "re" : "e", ""),
    sub: L(`sur ${fmtNum(d.ranked)} communes`, `of ${fmtNum(d.ranked)} towns`),
    rows: [
      { label: L("Note", "Score"), value: `${score}/100` },
      ...(top && low && top !== low ? [
        { label: L("Au plus haut", "Highest"), value: L(...PARTS[top[0]].up), title: `${top[1]}/100` },
        { label: L("Au plus bas", "Lowest"), value: L(...PARTS[low[0]].down), title: `${low[1]}/100` },
      ] : []),
    ],
  };
}

const OFFENCES: Record<string, { short: [string, string]; full: [string, string] }> = {
  burglary: { short: ["Cambriolages", "Burglaries"], full: ["Cambriolages de logement, pour 1 000 logements", "Home burglaries, per 1,000 homes"] },
  physicalViolenceOther: { short: ["Violences", "Violence"], full: ["Violences physiques hors famille", "Physical violence outside the family"] },
  theftFromPersons: { short: ["Vols", "Thefts"], full: ["Vols sans violence contre des personnes", "Non-violent theft from persons"] },
  criminalDamage: { short: ["Dégradations", "Damage"], full: ["Destructions et dégradations", "Criminal damage"] },
  physicalViolenceFamily: { short: ["Violences en famille", "Domestic violence"], full: ["Violences intrafamiliales", "Domestic violence"] },
  vehicleTheft: { short: ["Vols de véhicules", "Vehicle thefts"], full: ["Vols de véhicules", "Vehicle thefts"] },
  fraud: { short: ["Escroqueries", "Fraud"], full: ["Escroqueries", "Fraud"] },
  drugTrafficking: { short: ["Trafic de drogue", "Drug dealing"], full: ["Trafic de stupéfiants", "Drug trafficking"] },
};
/** Under this many residents one offence more or less moves the rate a lot: the card counts offences instead. */
export const SMALL = 2000;

export function crimeStat(code: string, t: TownRow, d: TownCards): Stat {
  const label = L("Sécurité", "Safety");
  const score = t.q?.[2].safety;
  const small = (t.p ?? 0) < SMALL;
  const rows = (t.c ?? []).filter(([k]) => OFFENCES[k]).map(([k, count, rate]): StatRow => {
    const o = OFFENCES[k];
    return small
      ? { label: L(...o.short), title: L(o.full[0].split(",")[0], o.full[1].split(",")[0]), value: fmtNum(count) }
      : { label: L(...o.short), title: L(...o.full), value: dec(rate), ref: dec(d.crime[k]) };
  });
  const whose = t.w || PLM.has(code) ? L(`Chiffres de toute la ville, en ${d.year}`, `Figures for the whole city, in ${d.year}`) : "";
  if (score == null) return {
    label, big: "", rows, cols: rows.length && !small ? [L("Ici", "Here"), "France"] : undefined,
    sub: whose || (rows.length
      ? small ? L(`Faits enregistrés en ${d.year}. Trop peu sont publiés pour une note.`, `Offences recorded in ${d.year}. Too few are published for a score.`) : L("Trop peu de chiffres publiés pour une note.", "Too few published figures for a score.")
      : L("Aucun chiffre publié : les faits y sont trop peu nombreux.", "No figure published: there are too few offences.")),
  };
  return {
    label, big: String(score), unit: "/100", rows, cols: rows.length && !small ? [L("Ici", "Here"), "France"] : undefined,
    sub: rows.length && small ? L(`100 : le moins de faits. Enregistrés en ${d.year}${colon().trimEnd()}`, `100: the fewest offences. Recorded in ${d.year}:`) : L("100 : le moins de faits", "100: the fewest offences"),
  };
}

export function schoolStat(t: TownRow, d: TownCards): Stat {
  const label = L("IPS du collège", "School intake (IPS)");
  const france: StatRow = { label: L("En France", "In France"), value: whole(d.ips), title: L("Moyenne des collèges de France", "Average of France’s collèges") };
  const lycees: StatRow[] = t.l ? [{ label: t.l[0] > 1 ? L(`${t.l[0]} lycées`, `${t.l[0]} lycées`) : L("Lycée", "Lycée"), value: t.l[0] > 1 ? L(`${whole(t.l[2])} à ${whole(t.l[3])}`, `${whole(t.l[2])} to ${whole(t.l[3])}`) : whole(t.l[1]) }] : [];
  if (t.s) {
    const [n, mean, min, max] = t.s;
    if (n === 1) {
      const own = t.a?.[0];
      return { label, big: whole(mean), sub: own ? own[0] : L("Le collège de la commune", "The town’s collège"), rows: [france, ...lycees] };
    }
    return {
      label: L("IPS des collèges", "School intake (IPS)"), big: whole(mean), sub: L("en moyenne", "on average"),
      rows: [france, { label: L(`${fmtNum(n)} collèges`, `${fmtNum(n)} collèges`), value: L(`${whole(min)} à ${whole(max)}`, `${whole(min)} to ${whole(max)}`) }, ...lycees],
    };
  }
  const near = t.k ? d.near[t.k[0]] : undefined;
  if (!t.k || !near) return { label, big: "", sub: L("Pas de collège dans les environs.", "No collège nearby."), rows: lycees };
  const [school, town, ips] = near;
  return {
    label, big: whole(ips), rows: [france, ...lycees],
    sub: `${school}${school.includes(town) ? "" : ` (${town})`}, ${L(`le plus proche, à ${t.k[1]} km`, `the nearest, ${t.k[1]} km away`)}${t.x ? L(" ; celui de la commune n’a pas d’IPS publié", "; the town’s own has no published IPS") : ""}`,
  };
}

/** One, several, none (after "ni" or "no"), in the order of the file's counts. */
const SHOPS: { fr: [string, string, string]; en: [string, string, string]; missed?: 1 }[] = [
  { fr: ["boulangerie", "boulangeries", "de boulangerie"], en: ["bakery", "bakeries", "bakery"], missed: 1 },
  { fr: ["épicerie ou supermarché", "épiceries et supermarchés", "d’épicerie"], en: ["grocer or supermarket", "grocers and supermarkets", "grocer"], missed: 1 },
  { fr: ["généraliste", "généralistes", "de généraliste"], en: ["GP", "GPs", "GP"], missed: 1 },
  { fr: ["pharmacie", "pharmacies", ""], en: ["pharmacy", "pharmacies", ""] },
  { fr: ["école", "écoles", "d’école"], en: ["primary school", "primary schools", "primary school"], missed: 1 },
  { fr: ["restaurant", "restaurants", ""], en: ["restaurant", "restaurants", ""] },
];
/** "1 école, 2 restaurants ; ni boulangerie, ni épicerie, ni généraliste": what is there, then the missing essentials. */
function shopsLine(v: number[]) {
  const fr = getLang() === "fr";
  const there = SHOPS.flatMap((s, i) => (v[i] ? [`${fmtNum(v[i])}\u00a0${(fr ? s.fr : s.en)[v[i] > 1 ? 1 : 0]}`] : [])).join(", ");
  const none = SHOPS.filter((s, i) => s.missed && !v[i]);
  const missing = !none.length ? ""
    : fr ? (none.length === 1 ? `pas ${none[0].fr[2]}` : none.map((s) => `ni ${s.fr[2].replace(/^d(e |’)/, "")}`).join(", "))
      : `no ${none.map((s) => s.en[2]).join(", ").replace(/, ([^,]*)$/, " or $1")}`;
  const line = [there, missing].filter(Boolean).join(L(" ; ", "; "));
  return line[0].toUpperCase() + line.slice(1);
}

/** What the order recognised, as it reads after "pour" and "for". */
const RISKS: Record<string, [string, string]> = {
  flood: ["une inondation", "a flood"], drought: ["une sécheresse", "a drought"], storm: ["une tempête", "a storm"], ground: ["un mouvement de terrain", "ground movement"],
  waves: ["de fortes vagues", "storm waves"], snow: ["la neige", "snow"], hail: ["la grêle", "hail"], quake: ["un séisme", "an earthquake"], avalanche: ["une avalanche", "an avalanche"],
};

export interface Fact { label: string; value: string }
export function townFacts(code: string, t: TownRow, d: TownCards): Fact[] {
  const out: Fact[] = [], f = d.facts;
  if (!f) return out; // a file kept by the browser from before the facts
  const city = /^(751\d\d|6938\d|132\d\d)$/.test(code) ? L(" (toute la ville)", " (the whole city)") : "";
  if (t.h != null && t.p != null) out.push({ label: L("Habitants", "Residents"), value: L(`${fmtNum(t.p)} en ${f.pop}, ${fmtNum(t.h)} en 1968`, `${fmtNum(t.p)} in ${f.pop}, ${fmtNum(t.h)} in 1968`) });
  if (t.v) out.push({ label: L("Commerces, services", "Shops, services"), value: shopsLine(t.v) });
  if (t.d === 0) out.push({ label: L("Catastrophes naturelles", "Natural disasters"), value: L("Aucun arrêté depuis 1982", "No official order since 1982") });
  if (t.d) {
    const [n, year, risk] = t.d;
    const what = risk && RISKS[risk] ? L(` pour ${RISKS[risk][0]}`, ` for ${RISKS[risk][1]}`) : "";
    out.push({
      label: L("Catastrophes naturelles", "Natural disasters"),
      value: (n === 1 ? L(`1 arrêté depuis 1982,${what} en ${year}`, `1 official order since 1982,${what} in ${year}`) : L(`${n} arrêtés depuis 1982, le dernier${what} en ${year}`, `${n} official orders since 1982, the last${what} in ${year}`)) + city,
    });
  }
  if (t.t) out.push({ label: L("Taux de taxe foncière", "Property tax rate"), value: L(`${dec(t.t)} % en ${f.tax}${city} ; la moitié des communes dépassent ${dec(f.median)} %`, `${dec(t.t)}% in ${f.tax}${city}; half of all towns are above ${dec(f.median)}%`) });
  return out;
}

/** "Haut-Rhin, 4 383 habitants" */
export const townLine = (t: TownRow, d: TownCards) => [d.name && d.name !== t.n ? d.name : "", t.p != null ? L(`${fmtNum(t.p)} ${t.p > 1 ? "habitants" : "habitant"}`, `${fmtNum(t.p)} ${t.p === 1 ? "resident" : "residents"}`) : ""].filter(Boolean).join(", ");
