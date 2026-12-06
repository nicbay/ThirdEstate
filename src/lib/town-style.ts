// What a commune looks like in its night strip: the architecture of its region, the landscape behind it, its
// landmark if it has one, how built-up it is. Everything is decided from the INSEE code, the department, the
// population and the town's centre (communes-dep files), so the same town always gets the same picture.
// The art itself: src/art/towns-atlas.png, packed from docs/brand/pixel-art/towns-kit.
//
// Landscapes are set by department, refined by the town's coordinates for coasts and mountain edges. The official
// lists of mountain and coastal communes (data.gouv.fr) would be more exact; they are not synced yet.

/** `landmark`: a big city's own drawing (else null: the strip uses the town's photo, or its church); `size`: from
 *  hamlet (0) to city (4). */
export interface TownLook { style: string; range: string; landmark: string | null; size: number; seed: number }
export interface TownFacts { code?: string; dep?: string; pop?: number; centroid?: [number, number] }

const DEP_STYLE: Record<string, string> = {};
const set = (style: string, deps: string) => deps.split(" ").forEach((d) => (DEP_STYLE[d] = style));
set("paris-haussmann", "75");
set("banlieue-moderne", "92 93 94");
set("nord-flandres", "59 62 80 02 60");
set("normandie", "14 27 50 61 76");
set("bretagne", "22 29 35 56 44");
set("loire-centre", "49 53 72 85 18 28 36 37 41 45 77 78 91 95");
set("alsace", "67 68");
set("lorraine-champagne", "54 55 57 88 08 10 51 52");
set("bourgogne-jura", "21 58 71 89 25 39 70 90");
set("auvergne-massif-central", "03 15 43 63 19 23 87 48");
set("rhone-dauphine", "01 07 26 38 42 69");
set("alpes-savoie", "73 74 05");
set("sud-ouest", "16 17 24 33 40 47 79 86 09 12 31 32 46 65 81 82");
set("pays-basque-bearn", "64");
set("languedoc-roussillon", "11 30 34 66");
set("provence-mediterranee", "04 06 13 83 84");
set("corse", "2A 2B");
set("outre-mer", "971 972 973 974 975 976");

/** Landmarks by INSEE code (the city and its arrondissements). Every other town gets the Assemblée nationale. */
const LANDMARK: Record<string, string> = {
  "75056": "paris", "13055": "marseille", "69123": "lyon", "31555": "toulouse", "06088": "nice", "44109": "nantes",
  "34172": "montpellier", "67482": "strasbourg", "33063": "bordeaux", "59350": "lille", "51454": "reims",
  "50353": "mont-saint-michel", "30189": "nimes",
};
for (let n = 1; n <= 20; n++) LANDMARK[`751${String(n).padStart(2, "0")}`] = "paris";
for (let n = 1; n <= 16; n++) LANDMARK[`132${String(n).padStart(2, "0")}`] = "marseille";
for (let n = 1; n <= 9; n++) LANDMARK[`6938${n}`] = "lyon";

/** The landscape behind the town: mountains where the department has them, the sea along its coast, else fields. */
export function rangeFor(dep: string, centroid?: [number, number]): string {
  const [lon, lat] = centroid ?? [NaN, NaN];
  const has = !Number.isNaN(lat);
  const coast = (test: boolean, which: string, otherwise = "campagne") => (has && test ? which : otherwise);
  switch (dep) {
    case "73": case "74": case "05": case "04": case "38": return "alpes";
    case "06": return coast(lat < 43.78, "mer-mediterranee", "alpes");
    case "65": case "09": return "pyrenees";
    case "64": return coast(lon < -1.35 && lat > 43.3, "mer-atlantique", "pyrenees");
    case "66": return coast(lon > 2.95, "mer-mediterranee", "pyrenees");
    case "31": return coast(lat < 43.2, "pyrenees");
    case "11": return has && lon > 2.95 ? "mer-mediterranee" : coast(lat < 42.95, "pyrenees");
    case "15": case "43": case "63": case "48": case "12": case "07": case "19": case "23": return "massif-central";
    case "88": case "68": case "67": case "90": return "vosges";
    case "39": case "25": case "01": return "jura";
    case "2A": case "2B": return "corse";
    case "13": return coast(lat < 43.45, "mer-mediterranee");
    case "83": return coast(lat < 43.3, "mer-mediterranee");
    case "34": return coast(lat < 43.55, "mer-mediterranee");
    case "30": return coast(lat < 43.6 && lon > 4.0, "mer-mediterranee");
    case "29": return "cote-bretagne";
    case "22": return coast(lat > 48.5, "cote-bretagne");
    case "56": return coast(lat < 47.75, "cote-bretagne");
    case "35": return coast(lat > 48.55, "cote-bretagne");
    case "44": return coast(lon < -1.9, "cote-bretagne");
    case "85": return coast(lon < -1.6, "mer-atlantique");
    case "17": return coast(lon < -0.9, "mer-atlantique");
    case "33": return coast(lon < -0.95, "mer-atlantique");
    case "40": return coast(lon < -1.1, "mer-atlantique");
    case "76": return coast(lat > 49.7, "cote-normande");
    case "14": return coast(lat > 49.25, "cote-normande");
    case "50": return coast(lon < -1.35 || lat > 49.55, "cote-normande");
    case "62": return coast(lon < 1.75, "cote-normande");
    case "59": return coast(lat > 51.0, "mer-atlantique");
    case "80": return coast(lon < 1.7, "mer-atlantique");
    case "971": case "972": case "973": case "974": case "975": case "976": return "volcan-outre-mer";
    default: return "campagne";
  }
}

/** A stable number from the INSEE code, so a town's houses are always the same. */
export function seedOf(code: string) {
  let h = 2166136261;
  for (const ch of code) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** Snow on the Alpine roofs from November to April. */
const snowSeason = (d = new Date()) => d.getMonth() >= 10 || d.getMonth() <= 3;

/** How built-up: a hamlet (0), a village, a small town, a town, a city (4) that fills the strip. */
const sizeFor = (pop?: number) => (pop == null ? 1 : pop < 500 ? 0 : pop < 2000 ? 1 : pop < 10000 ? 2 : pop < 50000 ? 3 : 4);

/** The look of a commune; with no town at all, a village of France that changes every day. */
export function townLook(t: TownFacts, styles: string[]): TownLook {
  if (!t.code || !t.dep) {
    const day = Math.floor(Date.now() / 86400000);
    const pick = styles.filter((s) => s !== "alpes-savoie-snow" && s !== "banlieue-moderne" && s !== "paris-haussmann");
    const style = pick[day % pick.length];
    return { style, range: DEFAULT_RANGE[style] ?? "campagne", landmark: null, size: 1, seed: day };
  }
  let style = DEP_STYLE[t.dep] ?? "loire-centre";
  // around Paris, the big towns are suburbs and the small ones villages
  if (["77", "78", "91", "95"].includes(t.dep) && (t.pop ?? 0) >= 15000) style = "banlieue-moderne";
  if (["69123", "69266"].includes(t.code) || t.code.startsWith("6938")) style = "rhone-dauphine";
  if (style === "alpes-savoie" && snowSeason()) style = "alpes-savoie-snow";
  return { style, range: rangeFor(t.dep, t.centroid), landmark: LANDMARK[t.code] ?? null, size: sizeFor(t.pop), seed: seedOf(t.code) };
}

const DEFAULT_RANGE: Record<string, string> = {
  bretagne: "cote-bretagne", normandie: "cote-normande", "alpes-savoie": "alpes", "provence-mediterranee": "mer-mediterranee",
  corse: "corse", "auvergne-massif-central": "massif-central", alsace: "vosges", "bourgogne-jura": "jura", "pays-basque-bearn": "pyrenees",
  "outre-mer": "volcan-outre-mer", "languedoc-roussillon": "mer-mediterranee", "sud-ouest": "campagne",
};
