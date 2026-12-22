// Unit tests of the site's own logic (src/lib), no build and no browser needed.
//   node --test scripts/test-lib.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { build, transformSync } from "esbuild";
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";

async function bundleText(entry) {
  const r = await build({ entryPoints: [entry], bundle: true, write: false, format: "esm", platform: "neutral", logLevel: "silent", define: { "import.meta.env.PROD": "false" }, loader: { ".css": "empty" } });
  return r.outputFiles[0].text;
}
const load = async (entry) => import(`data:text/javascript;base64,${Buffer.from(await bundleText(entry)).toString("base64")}`);
const H = 3600_000, D = 24 * H, T0 = Date.parse("2026-12-12T18:00:00Z");
const memory = (init) => { const m = new Map(init ? [["te-last-visit", init]] : []); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), raw: () => m.get("te-last-visit") }; };
const snap = (o = {}) => ({ avg: { "Marine Le Pen": 32.6, "David Lisnard": 16.1 }, polls: ["ifop|a|2026-12-09"], programmes: [], checks: ["c1"], articles: ["a1"], ...o });

const V = await load("src/lib/last-visit.ts");

test("last visit: first visit, then a return nine days later lists exactly what is new", () => {
  const s = memory();
  assert.deepEqual(V.recordVisit(snap(), T0, s), { kind: "first" });
  const later = snap({ avg: { "Marine Le Pen": 32.7, "David Lisnard": 17.1 }, polls: ["ifop|b|2026-12-16", "elabe|a|2026-12-08", "ifop|a|2026-12-09"], articles: ["a2", "a1"] });
  const v = V.recordVisit(later, T0 + 9 * D, s);
  assert.equal(v.kind, "since");
  assert.equal(v.days, 9);
  const c = V.changesSince(v.base, later);
  // a poll whose fieldwork ended BEFORE the visit but came out after it counts as new
  assert.deepEqual(c.polls, ["ifop|b|2026-12-16", "elabe|a|2026-12-08"]);
  assert.deepEqual(c.articles, ["a2"]);
  assert.deepEqual(c.checks, []);
  assert.deepEqual(c.move, { name: "David Lisnard", from: 16.1, to: 17.1 });
});

test("last visit: a reload within six hours keeps the same comparison", () => {
  const s = memory();
  V.recordVisit(snap(), T0, s);
  const later = snap({ articles: ["a2", "a1"] });
  V.recordVisit(later, T0 + 2 * D, s);
  const again = V.recordVisit(later, T0 + 2 * D + 5 * H, s);
  assert.equal(again.kind, "since");
  assert.deepEqual(V.changesSince(again.base, later).articles, ["a2"]);
  assert.equal(V.peekVisit(T0 + 2 * D + 5 * H, s).kind, "since");
  // still the first visit after a quick reload
  const t = memory();
  V.recordVisit(snap(), T0, t);
  assert.equal(V.recordVisit(snap(), T0 + H, t).kind, "first");
});

test("last visit: moves under half a point are stable; a newcomer to the average is not a move", () => {
  const base = { ...snap(), at: new Date(T0).toISOString() };
  assert.equal(V.changesSince(base, snap({ avg: { "Marine Le Pen": 33.0, "David Lisnard": 16.5, "Teddy Riner": 4 } })).move, null);
  assert.equal(V.changesSince(base, snap({ avg: { "Marine Le Pen": 32.1 } })).move.name, "Marine Le Pen");
});

test("last visit: a file that failed to load is left out, and does not erase what was known", () => {
  const s = memory();
  V.recordVisit(snap(), T0, s);
  const broken = snap({ polls: null, avg: {} });
  const v = V.recordVisit(broken, T0 + 2 * D, s);
  assert.equal(V.changesSince(v.base, broken).polls, null);
  const ok = V.recordVisit(snap(), T0 + 4 * D, s);
  assert.deepEqual(ok.base.polls, ["ifop|a|2026-12-09"]);
  assert.equal(ok.base.avg["Marine Le Pen"], 32.6);
});

test("last visit: forgetting erases the record and stops writing; damaged storage counts as a first visit", () => {
  const s = memory();
  V.recordVisit(snap(), T0, s);
  V.forgetVisits(s);
  assert.equal(s.raw(), JSON.stringify({ v: 1, off: true }));
  assert.equal(V.recordVisit(snap(), T0 + 3 * D, s).kind, "off");
  assert.equal(s.raw(), JSON.stringify({ v: 1, off: true }));
  V.rememberVisits(snap(), T0 + 4 * D, s);
  assert.equal(V.recordVisit(snap(), T0 + 6 * D, s).kind, "since");
  for (const bad of ["{", "[]", '{"v":1}', '{"v":1,"at":"x","seen":{}}', '{"v":2,"at":"2026-12-12"}']) assert.equal(V.recordVisit(snap(), T0, memory(bad)).kind, "first");
  assert.equal(V.recordVisit(snap(), T0, null).kind, "first");
});

// ---------- dates, loading, addresses, analytics ----------
test("dates: a plain day is the same day for every reader, a moment is given on Paris time", async () => {
  const code = await bundleText("src/i18n.ts");
  for (const TZ of ["America/Guadeloupe", "Europe/Paris", "Pacific/Noumea"]) {
    const run = spawnSync(process.execPath, ["--input-type=module", "-e", `${code}\nconsole.log(fmtDate("2027-04-18"), "|", fmtDate("2026-12-14T23:30:00Z"), "|", fmtDate("nonsense"));`], { env: { ...process.env, TZ }, encoding: "utf8" });
    assert.equal(run.stdout.trim(), "18 avr. 2027 | 15 déc. 2026 | —", `${TZ}: ${run.stderr.slice(0, 300)}`);
  }
});

test("loading: a load that failed is tried again, a good one is shared", async () => {
  const { memo } = await load("src/data.ts");
  let n = 0;
  const get = memo(async () => { n++; if (n === 1) throw new Error("down"); return n; });
  await assert.rejects(get(), /down/);
  assert.equal(await get(), 2);
  assert.equal(await get(), 2);
  assert.equal(n, 2);
});

test("addresses: route keys and paths convert both ways", async () => {
  const { prettyHref, routeKeyOf } = await load("src/lib/url.ts");
  for (const [key, path] of [["#/", "/"], ["#/depute/PA123", "/depute/PA123"], ["#/sources#methode", "/sources#methode"], ["#/2027/", "/2027"], ["#/quiz#r=s-1a-000", "/quiz#r=s-1a-000"]]) assert.equal(prettyHref(key), path);
  assert.equal(routeKeyOf("/depute/PA123/"), "#/depute/PA123");
  assert.equal(routeKeyOf("/x/%E0%A4%A"), "#/x/%E0%A4%A", "a malformed address does not throw");
});

test("analytics: no address says where a reader lives or what they answered, and every labelled click is allowed", async () => {
  const { scrubUrl, eventPayload } = await load("src/lib/track.ts");
  const o = "https://www.thirdestate.fr";
  for (const [from, to] of [["/quiz#r=s-1a-000", "/quiz"], ["/quiz/s-1a-000", "/quiz/resultat"], ["/simulateur/abc", "/simulateur"], ["/explorer/68", "/explorer"], ["/circo/6805", "/circo"], ["/assemblee/68", "/assemblee"], ["/senat/68", "/senat"],
    ["/classements/revenus/68066", "/classements/revenus"], ["/classements/revenus", "/classements/revenus"], ["/candidat/lisnard", "/candidat/lisnard"]]) assert.equal(scrubUrl(o + from), o + to);
  for (const f of readdirSync("src/views").filter((x) => x.endsWith(".ts"))) {
    for (const [, action] of readFileSync(`src/views/${f}`, "utf8").matchAll(/track\("primary_cta_click", \{ action: "(\w+)" \}/g)) {
      assert.deepEqual(eventPayload("primary_cta_click", { action }), { name: "primary_cta_click", data: { action } }, `${f}: "${action}" is not in the allowed list`);
    }
  }
});

test("debates: files of the same video become one broadcast, in the order of the day", async () => {
  const D = await load("src/lib/debates.ts");
  const c = (id, date, candidate, youtube, extra = {}) => ({ id, date, candidate, show: "Le Grand Débat (avec les Restos)", outlet: "TF1 / LCI", kind: "debat", youtube, reviewed: true, n: 3, ...extra });
  const list = D.broadcasts([c("a", "2026-11-16", "attal", "omQ6RQwV_vo"), c("b", "2026-11-16", "le-pen", "omQ6RQwV_vo", { show: "Grand débat présidentiel, tous les sujets" }), c("c", "2026-11-18", "lisnard", "xxxxxxxxxxx"), c("d", "2026-11-16", "zemmour", null),
    c("e", "2026-12-07", "zemmour", "KvWqB0xieQ0", { kind: "tv", outlet: "LCP" }), c("f", "2026-12-07", "villepin", "KvWqB0xieQ0", { kind: "tv", outlet: "LCP" })]);
  assert.deepEqual(list.map((b) => [b.id, b.debate, b.checks.length, b.n]), [["2026-12-07-lcp", false, 2, 6], ["2026-11-16-tf1-lci", true, 2, 6]]);
  assert.equal(list[1].show, "Le Grand Débat", "the note in brackets is dropped");
  assert.equal(D.secs("1:02:40"), 3760);
  assert.deepEqual(D.stack([0, 5, 8, 100], 10), [0, 1, 2, 0]);
});

test("town introductions: the pronunciation guide goes, the sentence stays", async () => {
  const src = readFileSync("src/views/explore.ts", "utf8").match(/export function cleanIntro[\s\S]*?\n\}\n/)[0];
  const { cleanIntro } = await import(`data:text/javascript,${encodeURIComponent(transformSync(src, { loader: "ts" }).code)}`);
  assert.equal(cleanIntro("do/ ) est une commune du Sud-Ouest.", "Bordeaux"), "Bordeaux est une commune du Sud-Ouest.");
  assert.equal(cleanIntro("zinə/ ou /ezinə/) est une commune.", "Eysines"), "Eysines est une commune.");
  assert.equal(cleanIntro("ɲak/ ; en occitan : Merinhac) est une commune.", "Mérignac"), "Mérignac est une commune.");
  assert.equal(cleanIntro("Biganos [biɡanɔs] (Viganòs en gascon) est une commune.", "Biganos"), "Biganos (Viganòs en gascon) est une commune.");
  assert.equal(cleanIntro("Cestas (prononcé [sɛstas] ) est une commune.", "Cestas"), "Cestas est une commune.");
  assert.equal(cleanIntro("Saint-Lys (prononcé [sɛ̃ lis] ; Sent Lis en Gascon) est une commune.", "Saint-Lys"), "Saint-Lys (Sent Lis en Gascon) est une commune.");
  assert.equal(cleanIntro("Lyon est une commune, à 1/3 du chemin (Rhône).", "Lyon"), "Lyon est une commune, à 1/3 du chemin (Rhône).");
});

test("daily note: a market move is news only when both markets agree and it is unusual", async () => {
  const { marketMove } = await import("./lib/noise.mjs");
  const day = (i) => new Date(Date.parse("2026-11-01") + i * D).toISOString().slice(0, 10);
  // twenty quiet days (one point up, one point down), then the day under test
  const base = (k, p) => [...Array.from({ length: 20 }, (_, i) => ({ date: day(i), kalshi: { X: 40 + (i % 2) }, poly: { X: 40 + (i % 2) } })), { date: day(20), kalshi: { X: k }, poly: { X: p } }];
  assert.equal(marketMove(base(42, 42), "X", day(20), 1), null, "one point on both: a normal day");
  assert.deepEqual(marketMove(base(46, 45), "X", day(20), 1), { kalshi: 5, poly: 4, bar: 2 });
  assert.equal(marketMove(base(46, 41), "X", day(20), 1), null, "one market alone");
  assert.equal(marketMove(base(46, 36), "X", day(20), 1), null, "opposite ways");
  assert.equal(marketMove([], "X", day(20), 1), null, "no record");
});

test("debate notes: read strictly, sorted by time, and matched with earlier checks", async () => {
  const { parseNotes, prepare, alike, youtubeId } = await import("./debate-prep.mjs");
  const slugs = new Set(["attal", "le-pen"]);
  const head = "date: 2027-01-07\nshow: Le débat\noutlet: BFMTV\nurl: https://www.youtube.com/watch?v=omQ6RQwV_vo\n\n";
  const ok = parseNotes(head + "le-pen 1:02:40 immigration « Il y a eu 500 000 entrées en 2025 »\n# a note\nattal 12:05 economie La dette a pris 1 000 milliards en sept ans\nattal 3:10 budget Le déficit était de 5,4 % en 2025\n", slugs);
  assert.deepEqual(ok.errors, []);
  const { drafts, report } = prepare(ok, [{ file: "x.json", i: 2, who: "attal", date: "2026-11-16", verdict: "vrai", quote: "la dette a augmenté de 1 000 milliards en sept ans" }], { attal: [], "le-pen": [{ id: "l01", theme: "immigration", text: "Diviser par deux les entrées, 500 000 par an aujourd’hui" }] });
  assert.deepEqual(drafts.map((d) => d.id), ["2027-01-07-attal-bfmtv-debat", "2027-01-07-le-pen-bfmtv-debat"]);
  assert.deepEqual(drafts[0].claims.map((c) => c.t), ["3:10", "12:05"], "in the order of the broadcast");
  assert.equal(drafts[1].claims[0].quote, "Il y a eu 500 000 entrées en 2025");
  assert.ok(drafts.every((d) => d.appearance.youtube === "omQ6RQwV_vo" && d.claims.every((c) => c.verdict === "")), "no verdict is ever suggested");
  assert.match(report, /attal, 2026-11-16, vrai/); assert.match(report, /l01/);
  const bad = parseNotes(head + "macron 12:05 economie La dette\nattal economie La dette\nattal 12:05 argent La dette\n", slugs).errors;
  assert.equal(bad.length, 3); assert.match(bad[0], /line 6: unknown candidate/);
  assert.equal(alike("La retraite à 60 ans pour tous", "Le nucléaire doit rester public"), 0);
  assert.equal(youtubeId("https://www.tf1info.fr/replay"), null);
});

test("daily note: texts that must not be published", async () => {
  const { broken } = await import("./lib/note-rules.mjs");
  assert.equal(broken("Les électeur·rices de gauche hésitent."), "inclusive spelling");
  assert.equal(broken("Lisnard recule de −2 points."), "a fall written twice");
  assert.equal(broken("Lisnard is down -2 points on Kalshi."), "a fall written twice");
  assert.equal(broken("Les données ne donnent cependant pas le contenu de ces articles."), "the note's own workings");
  for (const fine of ["Lisnard recule de 2 points · Le Pen gagne 1 point.", "The story of the day: a new Ifop poll, 17-19 December.", "Baisse du chômage : 7,4 % au 3e trimestre."]) assert.equal(broken(fine), null, fine);
});

test("town card: the four facts say what is there, what is missing, and whose figure it is", async () => {
  const S = await load("src/lib/town-stats.ts");
  const d = { facts: { pop: 2025, shops: 2025, orders: "2026-01-23", tax: 2025, median: 40.33 } };
  const say = (code, t) => S.townFacts(code, { n: "X", ...t }, d).map((f) => f.value.replace(/[\u00a0\u202f]/g, " "));
  assert.deepEqual(say("68351", { p: 623, h: 155, v: [0, 0, 0, 0, 1, 2], d: [4, 2007, "flood"], t: 25.69 }), [
    "623 en 2025, 155 en 1968",
    "1 école, 2 restaurants ; ni boulangerie, ni épicerie, ni généraliste",
    "4 arrêtés depuis 1982, le dernier pour une inondation en 2007",
    "25,7 % en 2025 ; la moitié des communes dépassent 40,3 %",
  ]);
  // one thing missing, a single order, no order at all, nothing in the village
  assert.deepEqual(say("01001", { v: [1, 2, 0, 1, 1, 0], d: [1, 1999, "storm"] }), ["1 boulangerie, 2 épiceries et supermarchés, 1 pharmacie, 1 école ; pas de généraliste", "1 arrêté depuis 1982, pour une tempête en 1999"]);
  assert.deepEqual(say("01001", { v: [0, 0, 0, 0, 0, 0], d: 0 }), ["Ni boulangerie, ni épicerie, ni généraliste, ni école", "Aucun arrêté depuis 1982"]);
  // a district of Paris has the city's orders and tax rate, and says so
  assert.deepEqual(say("75119", { d: [16, 2018, "flood"], t: 21.21 }), ["16 arrêtés depuis 1982, le dernier pour une inondation en 2018 (toute la ville)", "21,2 % en 2025 (toute la ville) ; la moitié des communes dépassent 40,3 %"]);
  assert.deepEqual(S.townFacts("68351", { n: "X", t: 25 }, {}), []); // a file from before the facts
});

// ---------------------------------------------------------------- the election clock and the silence (docs/election-clock.md)
const E = await load("src/lib/election-clock.ts");
const utc = (t) => new Date(t).toISOString().slice(0, 16) + "Z";

test("election clock: every date follows from the first round, on both sets of dates", () => {
  const dates = (c) => [c.secondRound, c.registration, c.sponsorshipDeadline, c.listBy, c.fairnessEnd, c.campaignStart, c.campaignEnd, c.proxy2, c.decree, c.accounts];
  assert.deepEqual(dates(E.makeClock("2027-04-18")), ["2027-05-02", "2027-03-12", "2027-03-12T18:00:00+01:00", "2027-03-26", "2027-04-04", "2027-04-05", "2027-04-16", "2027-04-30", "2027-02-07", "2027-07-02"]);
  assert.deepEqual(dates(E.makeClock("2027-04-11")), ["2027-04-25", "2027-03-05", "2027-03-05T18:00:00+01:00", "2027-03-19", "2027-03-28", "2027-03-29", "2027-04-09", "2027-04-23", "2027-01-31", "2027-06-25"]);
  // the dates the election can really be held on: Sundays, two weeks apart
  for (const c of [E.CLOCK, E.OTHER_CLOCK].filter(Boolean)) for (const d of [c.firstRound, c.secondRound]) assert.equal(new Date(d).getUTCDay(), 0, d);
});

test("election silence: Saturday 00:00 to Sunday 20:00 in Paris, for each round, on both sets of dates", () => {
  const windows = (first) => E.makeClock(first).silence.map((w) => [w.round, utc(w.start), utc(w.end)]);
  assert.deepEqual(windows("2027-04-18"), [[1, "2027-04-16T22:00Z", "2027-04-18T18:00Z"], [2, "2027-04-30T22:00Z", "2027-05-02T18:00Z"]]);
  assert.deepEqual(windows("2027-04-11"), [[1, "2027-04-09T22:00Z", "2027-04-11T18:00Z"], [2, "2027-04-23T22:00Z", "2027-04-25T18:00Z"]]);
  // winter time is one hour from UTC, summer time two: the change of 28 March 2027, to the second
  assert.equal(utc(E.parisTime("2027-03-27", 20)), "2027-03-27T19:00Z");
  assert.equal(utc(E.parisTime("2027-03-28", 20)), "2027-03-28T18:00Z");
  assert.equal(E.parisDay(Date.parse("2027-04-16T21:59:59Z")), "2027-04-16");
  assert.equal(E.parisDay(Date.parse("2027-04-16T22:00:00Z")), "2027-04-17");
});

test("election states: each one starts and ends at the second, and the page knows when to look again", () => {
  for (const first of ["2027-04-18", "2027-04-11"]) {
    const c = E.makeClock(first);
    const at = (t) => { const s = E.stateAt(t, c); return `${s.phase} ${s.round}`; };
    const [a, b] = c.silence;
    assert.deepEqual([a.start - 1, a.start, a.end - 1, a.end, b.start - 1, b.start, b.end - 1, b.end].map(at),
      ["campaign 1", "silence 1", "silence 1", "between 2", "between 2", "silence 2", "silence 2", "over 2"], first);
    assert.deepEqual([0, a.start, a.end, b.start, b.end].map((t) => E.nextChange(t, c)), [a.start, a.end, b.start, b.end, null]);
    // a build made on the Friday from noon is already the silent one; on the Sunday after 20:00 it says the round is over
    const built = (t) => E.stateAt(E.buildMoment(t, c), c).phase;
    assert.deepEqual([a.start - 13 * H, a.start - 11 * H, a.end - H, a.end, b.start - 13 * H, b.start - 11 * H, b.end].map(built), ["campaign", "silence", "silence", "between", "between", "silence", "over"]);
  }
  for (const name of ["campaign", "silence", "between", "silence2", "over"]) assert.equal(E.stateAt(E.momentOf(name)).phase, name.replace("2", ""), name);
  assert.equal(E.momentOf("nonsense"), null);
});

test("election clock: the same windows whatever the time zone of the device", async () => {
  const code = await bundleText("src/lib/election-clock.ts");
  const runs = ["America/Guadeloupe", "Europe/Paris", "Pacific/Noumea", "Asia/Kolkata"].map((TZ) => {
    const run = spawnSync(process.execPath, ["--input-type=module", "-e", `${code}\nconsole.log(JSON.stringify([makeClock("2027-04-18"), makeClock("2027-04-11"), parisDay(1808000000000)]));`], { env: { ...process.env, TZ }, encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr.slice(0, 300));
    return run.stdout.trim();
  });
  assert.equal(new Set(runs).size, 1);
  assert.deepEqual(JSON.parse(runs[0])[0], JSON.parse(JSON.stringify(E.makeClock("2027-04-18"))));
});

test("election calendar: its dates come from the clock, in words and in order, on both sets of dates", () => {
  const raw = JSON.parse(readFileSync("public/data/2027/calendar.json", "utf8"));
  for (const [first, second, eves] of [["2027-04-18", "2027-05-02", "17 avril"], ["2027-04-11", "2027-04-25", "10 avril"]]) {
    const cal = E.fillCalendar(raw, E.makeClock(first));
    const text = JSON.stringify(cal);
    assert.doesNotMatch(text, /\{(firstRound|secondRound|registration|listBy|eve\d|decree|proxy\d|campaign\w+|fairnessEnd|accounts)\}/, "a name was left unfilled");
    const days = cal.items.map((i) => i.date);
    assert.ok(days.includes(first) && days.includes(second), first);
    assert.deepEqual(days, [...days].sort());
    assert.ok(text.includes(eves), eves);
  }
  // the decree is out: what followed from it is confirmed, a proposal stays one
  const out = E.fillCalendar(raw, E.makeClock("2027-04-18"), "2027-02-03").items;
  assert.ok(out.filter((i) => raw.items.some((r) => r.fr === i.fr && r.date.startsWith("{"))).every((i) => i.status === "confirmed"));
  assert.match(out.find((i) => i.round === 1).basis.fr, /publié le 3 février 2027/);
  assert.ok(out.some((i) => i.status === "proposed"));
  assert.throws(() => E.fillCalendar({ items: [{ date: "{nope}" }] }), /unknown date/);
  assert.equal(E.twoDays("2027-04-17", "2027-05-01", "fr", true), "17 avril et 1er mai 2027");
  assert.equal(E.twoDays("2027-04-11", "2027-04-25", "en"), "11 and 25 April");
});

test("election dates are written in one place: src/lib/election-clock.ts", () => {
  // only the two dates being discussed, in the forms the code would use; news, archives and this file may name them
  const DATES = /2027-04-(18|11)|2027-05-02|2027-04-25|\b(18|11) (avril|April)( 2027)?\b|\b2 (mai|May) 2027\b|April (18|11)\b/;
  const FINE = new Set(["src/lib/election-clock.ts", "src/lib/election-state.ts", "src/i18n.ts"]); // the clock; two examples in comments
  const files = [];
  const walk = (d) => { for (const f of readdirSync(d, { withFileTypes: true })) { const p = `${d}/${f.name}`; if (f.isDirectory()) walk(p); else if (/\.(ts|mjs|js|yml|css)$/.test(p) && !/scripts\/test-/.test(p)) files.push(p); } };
  for (const d of ["src", "scripts", ".github/workflows"]) walk(d);
  files.push("public/theme-boot.js", "index.html");
  const found = files.filter((f) => !FINE.has(f)).flatMap((f) => readFileSync(f, "utf8").split("\n").map((l, i) => [f, i + 1, DATES.exec(l)?.[0]]).filter((x) => x[2])).map((x) => x.join(":"));
  assert.deepEqual(found, []);
  // in the calendar, the days themselves; its past entries may say which dates were picked in July 2026
  const cal = JSON.parse(readFileSync("public/data/2027/calendar.json", "utf8"));
  assert.deepEqual(cal.items.filter((i) => DATES.test(i.date)), []);
});

test("silence: what talks of polls, odds or who is ahead is recognised, the rest is left alone", async () => {
  const P = await load("src/lib/poll-talk.ts");
  for (const t of ["Le Pen à 32 % dans un sondage Ifop", "crédité de 12 % des intentions de vote", "Marine Le Pen en tête", "a new Elabe poll", "Kalshi lui donne 40 %", "les marchés prédictifs", "the front-runner", "il est donné favori", "polling at 12%", "Cluster 17"]) assert.ok(P.talksPolls(t), t);
  for (const t of ["Votre bureau de vote ferme à 19 h", "your polling station closes at 7 pm", "La réforme des retraites", "la pollution de l’air", "Il a voté contre le budget", "un marché de Noël", "metropolitan France", null, 12]) assert.ok(!P.talksPolls(t), String(t));
  assert.ok(P.talksPolls({ fr: "rien", en: ["x", { deep: "Polymarket" }] }), "looks inside objects and lists");
  const { blocks, cut } = P.withoutPolls([{ p: "Un" }, { h2: "Les sondages" }, { h2: "Dans l’opinion" }, { p: "Un sondage Elabe" }, { h2: "La suite" }, { list: ["a", "selon Ipsos", "b"] }, { h2: "Fin" }]);
  assert.deepEqual(blocks, [{ p: "Un" }, { h2: "La suite" }, { list: ["a", "b"] }]);
  assert.equal(cut, 3);
});

test("silence: the texts shown instead name no candidate and no figure of the race, and each state has its own", async () => {
  const T = await load("src/lib/quiet-text.ts");
  const names = JSON.parse(readFileSync("public/data/candidates/index.json", "utf8")).candidates.map((c) => c.name.split(" ").at(-1));
  const c = E.CLOCK;
  const cases = [["silence", 1, c.eve1], ["silence", 1, c.firstRound], ["between", 2, E.addDays(c.firstRound, 3)], ["silence", 2, c.eve2], ["silence", 2, c.secondRound], ["over", 2, E.addDays(c.secondRound, 1)]];
  for (const [phase, round, today] of cases) {
    const s = { phase, round };
    const all = JSON.stringify([T.quietText(s, today), T.countdown(s, today), T.voteTitle(s, today), T.voteBox(s, today)]);
    for (const n of names) assert.ok(!all.includes(n), `${phase}: ${n}`);
    assert.doesNotMatch(all, /\d ?%/);
    assert.equal(T.quietText(s, today).results, phase !== "silence", "no link to results before 20:00");
  }
  const tag = (phase, round, today) => T.countdown({ phase, round }, today).tag.fr;
  assert.deepEqual([tag("campaign", 1, E.addDays(c.firstRound, -30)), tag("silence", 1, c.eve1), tag("silence", 1, c.firstRound), tag("between", 2, c.firstRound), tag("silence", 2, c.secondRound), tag("over", 2, c.accounts)], ["J-30", "J-1", "Jour J", "J-14", "Jour J", "2027"]);
});

test("silence: the workflows' guard and the loader agree on when nothing may go out", async () => {
  const guard = (at) => { const r = spawnSync(process.execPath, ["scripts/election-guard.mjs"], { env: { ...process.env, ELECTION_AT: at }, encoding: "utf8" }); return r.status === 0 ? r.stdout.trim().split("\n").join(" ") : r.stderr; };
  assert.equal(guard("campaign"), "silent=false campaign=true");
  assert.equal(guard("silence"), "silent=true campaign=false");
  assert.equal(guard("between"), "silent=false campaign=false");
  assert.equal(guard("silence2"), "silent=true campaign=false");
  assert.match(guard("not a date"), /neither a state nor a date/);
  // every step that publishes polls, odds or a comment on them asks the guard first
  const live = readFileSync(".github/workflows/sync-live.yml", "utf8");
  for (const step of ["Polls", "Markets"]) assert.match(live, new RegExp(`- name: ${step}\\n        if: steps.election.outputs.silent == 'false'`), step);
  assert.match(live, /- name: Forecast history\n        if: steps.election.outputs.campaign == 'true'/);
  assert.match(readFileSync(".github/workflows/sync-daily.yml", "utf8"), /if: needs\.check\.outputs\.done != 'true' && needs\.check\.outputs\.campaign == 'true'/);
  const X = await load("src/lib/election-state.ts");
  const real = Date.now;
  try {
    Date.now = () => E.momentOf("silence");
    for (const u of ["polls/2027.json", "markets.json", "forecast/history.json", "daily/latest.json", "daily/editions/2027-04-16.json"]) assert.ok(X.refusedNow(`/data/${u}`), u);
    for (const u of ["polls/2022.json", "programmes/index.json", "weather.json", "candidates/index.json"]) assert.ok(!X.refusedNow(`/data/${u}`), u);
    Date.now = () => E.momentOf("between");
    assert.ok(!X.refusedNow("/data/polls/2027.json"));
  } finally { Date.now = real; }
});
