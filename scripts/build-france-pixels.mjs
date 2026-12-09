// Metropolitan France and Corsica as a pixel mask for the homepage's map of the day (src/lib/day-map.ts): one
// character per art pixel ("1" land, "0" sea), and the projection that drew it, so a town's longitude and latitude
// land on the right pixel. Run once, or when the departments' outlines change:
//   node scripts/build-france-pixels.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { geoConicConformal } from "d3-geo";

const W = 96, H = 92;
const geo = JSON.parse(readFileSync(new URL("../public/data/geo/departements.geojson", import.meta.url), "utf8"));
const deps = geo.features.filter((f) => f.properties.code.length === 2); // the 96 metropolitan departments, Corsica included
// the same projection as the site's other maps (lib/map.ts), fitted to the mask
const proj = geoConicConformal().parallels([44, 49]).rotate([-3, 0]).fitExtent([[1, 1], [W - 1, H - 1]], { type: "FeatureCollection", features: deps });
const rings = [];
for (const f of deps) {
  const g = f.geometry, polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
  for (const p of polys) for (const r of p) rings.push(r.map((c) => proj(c)));
}
const inside = (x, y, r) => {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
const rows = [];
for (let y = 0; y < H; y++) {
  let s = "";
  for (let x = 0; x < W; x++) s += rings.filter((r) => inside(x + 0.5, y + 0.5, r)).length % 2 ? "1" : "0";
  rows.push(s);
}
const out = { W, H, parallels: [44, 49], rotate: [-3, 0], scale: proj.scale(), translate: proj.translate(), rows };
writeFileSync(new URL("../src/art/france-pixels.json", import.meta.url), JSON.stringify(out));
console.log(`france-pixels: ${W}×${H}, ${rows.join("").split("1").length - 1} land pixels`);
