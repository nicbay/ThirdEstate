// The candidates' own programme documents, as PDFs to download: public/data/programmes/documents.json. They are the
// raw documents, never our analysis. Most open on the candidate's or party's own site, which forbids copies elsewhere.
// Rules: docs/data-programme-documents.md.
import "../styles/programme-docs.css";
import { fetchJson } from "../data";
import { L, fmtDate, fmtNum } from "../i18n";
import { esc, safeUrl } from "../util";

type Two = { fr: string; en: string };
export interface ProgrammeDoc {
  title: Two; date: string; pages: number; bytes: number;
  /** our copy, under /docs/programmes/; null when the link goes to the official file */
  file: string | null;
  /** the PDF on the candidate's or party's own site */
  source: string;
  /** the programme itself, a booklet on one theme, or a document from an earlier election */
  group: "programme" | "booklet" | "older";
}
/** `link`: where to read the programme when it is not a PDF anyone can download */
export interface CandidateDocs { docs: ProgrammeDoc[]; note?: Two; link?: Two & { url: string } }
export type ProgrammeDocs = Record<string, CandidateDocs>;

/** Every candidate's documents; empty when the file cannot be read, so the page still shows. */
export const loadProgrammeDocs = () =>
  fetchJson<{ candidates: ProgrammeDocs }>("/data/programmes/documents.json").then((d) => d.candidates).catch((): ProgrammeDocs => ({}));

const size = (b: number) => (b >= 1e6 ? `${fmtNum(Math.round(b / 1e5) / 10)} ${L("Mo", "MB")}` : `${fmtNum(Math.max(1, Math.round(b / 1000)))} ${L("Ko", "KB")}`);
const when = (d: string) => (d.length === 10 ? fmtDate(d) : d.length === 7 ? `${d.slice(5)}/${d.slice(0, 4)}` : d);
const link = (d: ProgrammeDoc, label: string) =>
  d.file ? `<a href="${esc(d.file)}" download>${label}</a>` : `<a href="${esc(safeUrl(d.source))}" target="_blank" rel="noopener">${label}</a>`;
const online = (c: CandidateDocs) => (c.link ? `<a href="${esc(safeUrl(c.link.url))}" target="_blank" rel="noopener">${esc(L(c.link.fr, c.link.en))}</a>` : "");
const GROUPS: [ProgrammeDoc["group"], () => string][] = [
  ["programme", () => L("Le programme", "The program")],
  ["booklet", () => L("Livrets et tracts", "Booklets and leaflets")],
  ["older", () => L("Documents antérieurs", "Earlier documents")],
];
/** How many documents of a group show before the rest fold away */
const SHOWN = 5;

/** The box on a programme page: every document of the candidate */
export function programmeDocsHtml(c: CandidateDocs | undefined, name: string): string {
  if (!c) return "";
  const item = (d: ProgrammeDoc) => `<li>${link(d, `<b>${esc(L(d.title.fr, d.title.en))}</b>`)} <span class="muted small">PDF · ${size(d.bytes)} · ${fmtNum(d.pages)} pages · ${esc(when(d.date))}</span></li>`;
  return `<section class="pdocs" id="documents">
    <h2>${L("Télécharger les documents originaux (PDF)", "Download the original documents (PDF)")}</h2>
    ${c.docs.length ? `<p class="muted small">${L(`Publiés par ${esc(name)} ou son parti. Ce ne sont pas nos analyses.`, `Published by ${esc(name)} or their party. These are not our analyses.`)}</p>` : ""}
    ${c.note ? `<p>${esc(L(c.note.fr, c.note.en))} ${online(c)}</p>` : ""}
    ${GROUPS.map(([g, label]) => {
      const xs = c.docs.filter((d) => d.group === g);
      if (!xs.length) return "";
      const rest = xs.slice(SHOWN);
      return `<h3>${label()}</h3><ul>${xs.slice(0, SHOWN).map(item).join("")}</ul>${rest.length ? `<details><summary>${L(`${rest.length} autre${rest.length > 1 ? "s" : ""}`, `${rest.length} more`)}</summary><ul>${rest.map(item).join("")}</ul></details>` : ""}`;
    }).join("")}
  </section>`;
}

/** One line per candidate on the hub */
export function docsTableHtml(all: ProgrammeDocs, rows: { slug: string; candidate: string; color: string }[]): string {
  const have = rows.filter((r) => all[r.slug]);
  if (!have.length) return "";
  return `<article class="card" id="telecharger">
    <header class="card-head"><h2>${L("Télécharger les programmes (PDF)", "Download the programs (PDF)")}</h2></header>
    <p class="prog-lede">${L("Les documents originaux, publiés par les candidats ou leur parti. Ce ne sont pas nos analyses.", "The original documents, published by the candidates or their party. These are not our analyses.")}</p>
    <ul class="pdocs-hub">${have.map((r) => {
      const c = all[r.slug], main = c.docs.find((d) => d.group === "programme");
      const n = (g: ProgrammeDoc["group"]) => c.docs.filter((d) => d.group === g).length;
      const page = (t: string) => `<a href="#/programmes/${esc(r.slug)}#documents">${t}</a>`;
      const b = n("booklet"), o = n("older");
      const parts = [
        main ? `${link(main, esc(L(main.title.fr, main.title.en)))} <span class="muted small">PDF · ${size(main.bytes)}</span>` : online(c),
        b ? page(L(`${b} livret${b > 1 ? "s" : ""}`, `${b} booklet${b > 1 ? "s" : ""}`)) : "",
        o ? page(L(`${o} document${o > 1 ? "s" : ""} antérieur${o > 1 ? "s" : ""}`, `${o} earlier document${o > 1 ? "s" : ""}`)) : "",
      ].filter(Boolean);
      return `<li style="--c:${r.color}"><b>${esc(r.candidate)}</b><span>${parts.join(" · ")}</span></li>`;
    }).join("")}</ul>
  </article>`;
}
