// Checks on what the build published (run after `npm run build`) and on what analytics may send.
//   node scripts/test-site.mjs
// Sitemaps: every listed address has its prerendered page, with a self canonical, one <h1> and a description;
// <lastmod> is a real date, never the build day stamped on everything. robots.txt and llms.txt agree with what is
// published (no town pages). Events: only the allowed properties and values leave the browser.
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";

const DIST = "dist";
const ORIGIN = "https://www.thirdestate.fr";
const read = (p) => readFileSync(join(DIST, p), "utf8");

test("sitemap: every address is a published page with its own canonical, h1 and description", () => {
  const files = readdirSync(DIST).filter((f) => /^sitemap-.+\.xml$/.test(f));
  assert.ok(files.length > 0, "no sitemap files");
  const index = read("sitemap.xml");
  for (const f of files) assert.ok(index.includes(`${ORIGIN}/${f}`), `${f} missing from sitemap.xml`);
  let n = 0;
  for (const f of files) {
    for (const [, loc] of read(f).matchAll(/<loc>([^<]+)<\/loc>/g)) {
      n++;
      const path = loc.slice(ORIGIN.length);
      assert.ok(!path.startsWith("/ville/"), `town page listed: ${loc}`);
      const file = path === "/" ? "index.html" : `${path.slice(1)}.html`;
      assert.ok(existsSync(join(DIST, file)), `no page for ${loc}`);
      const html = read(file);
      assert.ok(html.includes(`<link rel="canonical" href="${loc}"`), `canonical of ${loc} is not itself`);
      assert.equal((html.match(/<h1[\s>]/g) ?? []).length, 1, `${loc}: not exactly one h1`);
      assert.match(html, /<meta name="description" content="[^"]{50,}"/, `${loc}: description missing or too short`);
      assert.doesNotMatch(html, /name="robots" content="noindex/, `${loc}: listed but noindex`);
    }
  }
  assert.ok(n > 100, `only ${n} addresses`);
});

test("sitemap: lastmod is a data date, not the build day on every address", () => {
  const today = new Date().toISOString().slice(0, 10);
  const all = readdirSync(DIST).filter((f) => /^sitemap.*\.xml$/.test(f)).flatMap((f) => [...read(f).matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map((m) => m[1]));
  for (const d of all) assert.match(d, /^\d{4}-\d{2}-\d{2}$/);
  const urls = readdirSync(DIST).filter((f) => /^sitemap-.+\.xml$/.test(f)).reduce((n, f) => n + (read(f).match(/<url>/g) ?? []).length, 0);
  assert.ok(all.filter((d) => d === today).length < urls / 2, "most addresses carry today's date");
});

test("robots.txt and llms.txt agree with what is published", () => {
  const robots = read("robots.txt");
  assert.match(robots, /Disallow: \/ville\//);
  assert.match(robots, /Sitemap: https:\/\/www\.thirdestate\.fr\/sitemap\.xml/);
  const llms = read("llms.txt");
  assert.doesNotMatch(llms, /une page pour chacune des 34 920 communes/);
  assert.ok(!existsSync(join(DIST, "ville")), "town pages were written");
});

// Runs on a build made for any moment of the election: npm run build, or ELECTION_AT=silence npm run build
test("polls: a page that quotes them carries its end date, and a build made for a silence quotes none", async () => {
  const { talksPolls } = await import(`data:text/javascript;base64,${Buffer.from((await build({ entryPoints: ["src/lib/poll-talk.ts"], bundle: true, write: false, format: "esm" })).outputFiles[0].text).toString("base64")}`);
  const FIGURES = /moyenne des sondages de Third Estate|intentions? de vote|\bIfop\b|\bElabe\b|\bIpsos\b|Kalshi|Polymarket/i;
  const home = read("index.html");
  const until = /<html lang="fr" data-until="([^"]+)">/.exec(home)?.[1];
  const silent = !existsSync(join(DIST, "data/polls/2027.json"));
  const pages = [...readdirSync(DIST).filter((f) => /^sitemap-(pages|articles)/.test(f)).flatMap((f) => [...read(f).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].slice(ORIGIN.length)))];
  assert.ok(pages.length > 60);
  const text = (html) => html.replace(/<script(?! type="application\/ld)[^>]*>[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ");
  const quoting = pages.filter((p) => FIGURES.test(text(read(p === "/" ? "index.html" : `${p.slice(1)}.html`))));
  if (silent) {
    // the tables of past elections and the page on our sources may name an institute; nothing else may
    assert.deepEqual(quoting.filter((p) => !/^\/(resultats|histoire|sources)/.test(p)), []);
    for (const f of ["llms.txt", "articles/feed.xml"]) assert.doesNotMatch(read(f), FIGURES, f);
    for (const [, t] of read("articles/feed.xml").matchAll(/<(?:title|description)>([^<]+)</g)) assert.ok(!talksPolls(t), t);
    for (const f of ["markets.json", "forecast", "daily/editions", "daily/latest.json"]) assert.ok(!existsSync(join(DIST, "data", f)), f);
  } else if (until) {
    assert.ok(Date.parse(until) > 0);
    for (const p of quoting.filter((p) => !/^\/(resultats|histoire|sources)/.test(p))) assert.match(read(p === "/" ? "index.html" : `${p.slice(1)}.html`), /class="page pad prerendered" data-path="[^"]+" data-polls>/, `${p} quotes polls and is not marked`);
  }
});

test("app shell: kept out of the index", () => {
  assert.match(read("app.html"), /<meta name="robots" content="noindex, follow"/);
  assert.doesNotMatch(read("app.html"), /rel="canonical"/);
});

test("analytics: only allowed properties and values are sent", async () => {
  const out = await build({ entryPoints: ["src/lib/track.ts"], bundle: true, format: "esm", platform: "neutral", write: false, logLevel: "silent" });
  const mod = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);
  const p = mod.eventPayload;
  assert.deepEqual(p("quiz_completed", { score: 87, answers: "1,0,1", candidate: "x" }), { name: "quiz_completed" });
  assert.deepEqual(p("primary_cta_click", { action: "race", town: "75056" }), { name: "primary_cta_click", data: { action: "race" } });
  assert.deepEqual(p("primary_cta_click", { action: "<script>" }), { name: "primary_cta_click" });
  assert.deepEqual(p("town_selected", { where: "home", code: "75056" }), { name: "town_selected", data: { where: "home" } });
  assert.deepEqual(p("scenario_saved", { scenario: { a: 1 } }), { name: "scenario_saved" });
  assert.equal(p("not_an_event", {}), null);
  const u = mod.scrubUrl;
  assert.equal(u("https://www.thirdestate.fr/quiz/l-1gaj-x9?s=1"), "https://www.thirdestate.fr/quiz/resultat");
  assert.equal(u("https://www.thirdestate.fr/quiz/citations"), "https://www.thirdestate.fr/quiz/citations");
  assert.equal(u("https://www.thirdestate.fr/ville/59035"), "https://www.thirdestate.fr/ville");
  assert.equal(u("https://www.thirdestate.fr/#/comparer/59035/75056"), "https://www.thirdestate.fr/#/comparer");
  assert.equal(u("https://www.thirdestate.fr/candidat/lisnard#votes"), "https://www.thirdestate.fr/candidat/lisnard");
});

test("quiz: every question is a proposal to be for or against, with a line on how things stand today, in both languages", () => {
  const d = JSON.parse(readFileSync("public/data/an/quiz.json", "utf8"));
  const all = [...d.questions.flatMap((q) => [[q.id, q.fr.q, q.fr.c], [q.id, q.en.q, q.en.c]]), ...d.measures.flatMap((m) => [[m.id, m.fr, m.c[0]], [m.id, m.en, m.c[1]]])];
  for (const [id, q, c] of all) {
    assert.ok(q && !/[?.]$/.test(q) && !/^(Faut-il|Should) /.test(q), `${id}: "${q}" reads as a question`);
    assert.ok(q.length <= 125 && c?.length >= 20 && c.length <= 220, `${id}: too long, or no line under it`);
  }
  // the figures abroad are coded question by question, by place: they only count for this very set
  assert.equal(JSON.parse(readFileSync("public/data/quiz-abroad.json", "utf8")).rev, d.rev);
});

test("town strips: every department, landmark and landscape the mapping can pick exists in the atlas", async () => {
  const atlas = JSON.parse(readFileSync("src/art/towns-atlas.json", "utf8"));
  const out = await build({ entryPoints: ["src/lib/town-style.ts"], bundle: true, format: "esm", platform: "neutral", write: false, logLevel: "silent" });
  const { townLook, rangeFor } = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);
  const styles = Object.keys(atlas.styles);
  const deps = readdirSync("public/data/communes-dep").filter((f) => /^\w{2,3}\.json$/.test(f)).map((f) => f.replace(".json", ""));
  assert.ok(deps.length > 95);
  for (const dep of deps) {
    for (const pop of [100, 5000, 300000]) {
      const look = townLook({ code: `${dep}001`, dep, pop, centroid: [2, 46] }, styles);
      assert.ok(atlas.styles[look.style], `${dep}: no style ${look.style}`);
      assert.ok(atlas.ranges[look.range], `${dep}: no landscape ${look.range}`);
      assert.ok(look.landmark === null || atlas.landmarks[look.landmark], `${dep}: no landmark ${look.landmark}`);
      assert.ok(look.size >= 0 && look.size <= 4, `${dep}: size ${look.size}`);
    }
    for (const c of [[-4.5, 48.5], [7.2, 43.6], [1.4, 50.9]]) assert.ok(atlas.ranges[rangeFor(dep, c)], `${dep}: no landscape at ${c}`);
  }
  for (const code of ["75056", "75111", "13055", "13207", "69123", "69383", "31555", "06088", "44109", "34172", "67482", "33063", "59350", "51454", "50353", "30189"]) {
    const dep = code.slice(0, 2);
    const look = townLook({ code, dep, pop: 100000 }, styles);
    assert.ok(look.landmark, `${code} should have its own landmark`);
    assert.ok(atlas.landmarks[look.landmark], `${code}: no sprite for ${look.landmark}`);
  }
  for (const s of styles) for (const role of ["mairie", "church", "signature"]) assert.ok(atlas.sprites[atlas.styles[s][role]], `${s}: no ${role}`);
  assert.equal(townLook({}, styles).landmark, null, "no town: no stand-in landmark");
  assert.equal(townLook({ code: "48095", dep: "48", pop: 8000 }, styles).landmark, null, "a town without its own drawing gets no stand-in");
});
