// One PDF per candidate: the Third Estate analysis of their programme (src/lib/programme-analysis.ts), printed by a
// local Chrome into public/programmes/pdf/<slug>.pdf. Run on a machine with Chrome after the programme data changes,
// and commit the PDFs (Vercel has no browser to print them at build):
//   node scripts/build-programme-pdfs.mjs [slug …]    (CHROME=<path to chrome> if it is not in the usual place)
import { mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";
import { buildSync } from "esbuild";

const CHROME = process.env.CHROME ?? ["C:/Program Files/Google/Chrome/Application/chrome.exe", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/chromium"].find(existsSync);
if (!CHROME) { console.error("build-programme-pdfs: no Chrome found (set CHROME)"); process.exit(1); }

buildSync({ entryPoints: ["src/lib/programme-analysis.ts"], bundle: true, platform: "node", format: "esm", outfile: ".cache/programme-analysis.mjs", logLevel: "warning" });
const { analyse, analysisHtml } = await import(pathToFileURL(resolve(".cache/programme-analysis.mjs")).href + `?t=${Date.now()}`);

const css = readFileSync("src/styles/programme-analysis.css", "utf8");
const OUT = "public/programmes/pdf", TMP = ".cache/pdf-html";
mkdirSync(OUT, { recursive: true }); mkdirSync(TMP, { recursive: true });
const { programmes } = JSON.parse(readFileSync("public/data/programmes/index.json", "utf8"));
let n = 0;
const only = process.argv.slice(2);
for (const p of programmes) {
  if (only.length && !only.includes(p.slug)) continue;
  const file = `public/data/programmes/${p.slug}.json`;
  if (!existsSync(file)) continue;
  const f = JSON.parse(readFileSync(file, "utf8"));
  const asOf = String(f.generatedAt ?? new Date().toISOString()).slice(0, 10);
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${f.candidate} : analyse du programme — Third Estate</title>
<style>
  @page { size: A4; margin: 16mm 15mm 18mm; }
  :root { --ink: #111216; --ink-3: #5b5e6b; --rule-2: #c9c9cf; --display: "Arial Narrow", Arial, sans-serif; --mono: Consolas, "Courier New", monospace; }
  body { font: 10.5pt/1.45 Georgia, "Times New Roman", serif; color: var(--ink); }
  a { color: #1f4fbf; }
  li { break-inside: avoid; }
  ${css}
</style></head><body><main class="pa-doc">${analysisHtml(analyse(f), asOf)}</main></body></html>`;
  const src = resolve(join(TMP, `${p.slug}.html`));
  writeFileSync(src, html);
  const out = resolve(join(OUT, `${p.slug}.pdf`));
  execFileSync(CHROME, ["--headless=new", "--disable-gpu", "--no-pdf-header-footer", `--print-to-pdf=${out}`, pathToFileURL(src).href], { stdio: "ignore" });
  n++;
}
rmSync(TMP, { recursive: true, force: true });
console.log(`build-programme-pdfs: ${n} PDFs in ${OUT}`);
