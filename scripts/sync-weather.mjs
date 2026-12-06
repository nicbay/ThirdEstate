// The sky over each department, for the town strips' weather: one request to Open-Meteo (free, no key; data
// CC BY 4.0, credited where it is shown) for the current conditions at each department's largest town.
//   npm run sync:weather
// Writes public/data/weather.json. Readers' browsers never ask a weather service: the site reads this file (live
// from GitHub, like the polls), so no third party learns which town a reader chose.
// On any failure the previous file is kept and the script exits non-zero.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const DATA = "public/data";
const OUT = join(DATA, "weather.json");

// each department's largest town: its name and its centre
const towns = [];
for (const f of readdirSync(join(DATA, "communes-dep")).filter((x) => /^\w{2,3}\.json$/.test(x)).sort()) {
  const dep = f.replace(".json", "");
  const communes = Object.values(JSON.parse(readFileSync(join(DATA, "communes-dep", f), "utf8")).communes ?? {});
  const best = communes.filter((c) => c.type === "commune" && Array.isArray(c.centroid) && c.population?.value)
    .sort((a, b) => b.population.value - a.population.value)[0];
  if (best) towns.push({ dep, code: best.code, name: best.name, lon: best.centroid[0], lat: best.centroid[1] });
}
if (towns.length < 90) throw new Error(`only ${towns.length} departments with a town centre`);

/** WMO weather code → what the strip draws. */
function sky(code) {
  if (code <= 1) return "clair";
  if (code <= 3) return "nuages";
  if (code === 45 || code === 48) return "brouillard";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "neige";
  if (code >= 95) return "orage";
  return "pluie"; // drizzle, rain, freezing rain, showers
}

const url = "https://api.open-meteo.com/v1/forecast?" + new URLSearchParams({
  latitude: towns.map((t) => t.lat.toFixed(3)).join(","),
  longitude: towns.map((t) => t.lon.toFixed(3)).join(","),
  current: "weather_code,temperature_2m,is_day",
  timezone: "auto",
});
const res = await fetch(url, { headers: { "user-agent": "third-estate-weather-sync" } });
if (!res.ok) throw new Error(`Open-Meteo ${res.status}`);
const body = await res.json();
const list = Array.isArray(body) ? body : [body];
if (list.length !== towns.length) throw new Error(`Open-Meteo answered ${list.length} places for ${towns.length}`);

const departments = {};
towns.forEach((t, i) => {
  const c = list[i]?.current;
  if (!c || typeof c.weather_code !== "number") return;
  departments[t.dep] = { town: t.name, code: t.code, sky: sky(c.weather_code), wmo: c.weather_code, temp: Math.round(c.temperature_2m), day: c.is_day === 1, time: c.time };
});
if (Object.keys(departments).length < towns.length * 0.9) throw new Error("too many departments without weather");

writeFileSync(OUT, JSON.stringify({ fetchedAt: new Date().toISOString(), source: "Open-Meteo.com (CC BY 4.0)", departments }, null, 0) + "\n");
const tally = Object.values(departments).reduce((m, d) => ((m[d.sky] = (m[d.sky] ?? 0) + 1), m), {});
console.log(`weather: ${Object.keys(departments).length} departments`, tally);
