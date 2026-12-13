// #/programmes/<slug>/analyse: the Third Estate analysis of a candidate's programme (what changed between their
// documents, what was dropped, what is new, how their party's MPs voted on their promises), with the PDF to download
// and the links to the candidate's own documents. The text comes from src/lib/programme-analysis.ts, the same module
// the PDFs are printed from (scripts/build-programme-pdfs.mjs).
import "../styles/programme-analysis.css";
import { fetchJson } from "../data";
import { L } from "../i18n";
import { analyse, analysisHtml } from "../lib/programme-analysis";
import { esc } from "../util";

export async function renderProgrammeAnalysis(app: HTMLElement, slug: string) {
  const f = await fetchJson<Record<string, unknown>>(`/data/programmes/${slug}.json`).catch(() => null);
  if (!f) { app.innerHTML = `<section class="page"><p>${L("Programme introuvable.", "Programme not found.")}</p></section>`; return; }
  const a = analyse(f);
  const asOf = String((f as { generatedAt?: string }).generatedAt ?? new Date().toISOString()).slice(0, 10);
  app.innerHTML = `<section class="page pa-page">
    <p class="crumbs"><a href="#/programmes">${L("Les programmes", "The programmes")}</a> › <a href="#/programmes/${esc(slug)}">${esc(a.candidate)}</a></p>
    <p class="pa-actions"><a class="button" href="/programmes/pdf/${esc(slug)}.pdf" download>${L("Télécharger l’analyse (PDF)", "Download the analysis (PDF)")}</a>
      <a class="qz-btn" href="#/programmes/${esc(slug)}">${L("Le programme mesure par mesure", "The programme measure by measure")} →</a></p>
    ${L("", `<p class="muted small">This analysis is written in French, like the programmes it follows.</p>`)}
    <div class="pa-doc">${analysisHtml(a, asOf)}</div>
  </section>`;
}
