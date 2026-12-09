// The day's agenda for the homepage's map (src/lib/day-map.ts): where the candidates are travelling today, and the
// known political events of the day at a place. The morning research (a scheduled Claude Code task, never the API)
// writes public/data/daily/agenda/<date>.json; this script checks it and places each line on the map:
//   node scripts/check-agenda.mjs [YYYY-MM-DD]      (default: today in Paris)
// - a trip names a candidate by poll name (public/data/candidates/index.json), an event names none;
// - each line has a commune code from the communes index (its name, longitude and latitude are written in from it),
//   a short neutral line in French and English, an https source and its outlet, and an optional HH:MM time;
// - a line that fails is dropped and said so; the file is written back with "checked": true.
// docs/data-daily-agenda.md describes the file.
import { readFileSync, writeFileSync } from "node:fs";

const day = process.argv[2] ?? new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
const file = new URL(`../public/data/daily/agenda/${day}.json`, import.meta.url);
const raw = JSON.parse(readFileSync(file, "utf8"));
const idx = JSON.parse(readFileSync(new URL("../public/data/communes/index.json", import.meta.url), "utf8"));
const col = Object.fromEntries(idx.columns.map((c, i) => [c, i]));
const communes = new Map(idx.rows.map((r) => [r[col.code], r]));
const names = new Set(JSON.parse(readFileSync(new URL("../public/data/candidates/index.json", import.meta.url), "utf8")).candidates.map((c) => c.pollName));

const line = (t) => typeof t === "string" && t.trim().length >= 4 && t.length <= 90 && !/https?:|www\.|[<>]/i.test(t);
const dropped = [];
function place(x, kind) {
  const why = [];
  if (kind === "trip" && !names.has(x.name)) why.push(`unknown candidate "${x.name}"`);
  const c = communes.get(String(x.code ?? "").padStart(5, "0"));
  if (!c) why.push(`unknown commune code "${x.code}"`);
  if (!line(x.fr) || !line(x.en)) why.push("fr/en missing or longer than 90 characters");
  if (!/^https:\/\/\S+$/.test(x.url ?? "")) why.push("no https source");
  if (x.time != null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(x.time)) why.push(`bad time "${x.time}"`);
  if (why.length) { dropped.push(`${kind} ${x.name ?? x.place ?? "?"}: ${why.join(", ")}`); return null; }
  return {
    ...(kind === "trip" ? { name: x.name } : {}),
    place: c[col.name], code: c[col.code], lon: c[col.lon], lat: c[col.lat], time: x.time ?? null,
    fr: x.fr.trim(), en: x.en.trim(), url: x.url, outlet: typeof x.outlet === "string" ? x.outlet.slice(0, 60) : new URL(x.url).hostname.replace(/^www\./, ""),
  };
}
const trips = (raw.trips ?? []).map((x) => place(x, "trip")).filter(Boolean);
const events = (raw.events ?? []).map((x) => place(x, "event")).filter(Boolean);
writeFileSync(file, JSON.stringify({ date: day, by: raw.by ?? "claude-code", checked: true, trips, events }));
console.log(`agenda ${day}: ${trips.length} trips, ${events.length} events${dropped.length ? `; dropped:\n  ${dropped.join("\n  ")}` : ""}`);
