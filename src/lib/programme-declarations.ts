// What a candidate has said since that contradicts, changes, clarifies or adds to the programme on file:
// public/data/programmes/declarations.json. The measures on the page keep quoting the programme itself.
import "../styles/programme-docs.css";
import { fetchJson } from "../data";
import { L, fmtDate } from "../i18n";
import { esc, safeUrl } from "../util";

type Two = { fr: string; en: string };
export interface Declaration {
  slug: string; date: string;
  /** when the page carrying it has no date: "date" is the day we read it */
  seen?: boolean;
  kind: "contradiction" | "modified" | "clarified" | "new";
  measure: string | null;
  fr: string; en: string;
  /** exact words, in French */
  quote?: string;
  sources: { title: string; url: string }[];
}
const KIND: Record<Declaration["kind"], Two> = {
  contradiction: { fr: "Contredit le programme", en: "Contradicts the program" },
  modified: { fr: "Modifie le programme", en: "Changes the program" },
  clarified: { fr: "Précise le programme", en: "Clarifies the program" },
  new: { fr: "Nouvelle proposition", en: "New proposal" },
};

export const loadDeclarations = () =>
  fetchJson<{ items: Declaration[] }>("/data/programmes/declarations.json").then((d) => d.items).catch((): Declaration[] => []);

export function declarationsHtml(all: Declaration[], slug: string): string {
  const order = Object.keys(KIND);
  const xs = all.filter((d) => d.slug === slug).sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || b.date.localeCompare(a.date));
  if (!xs.length) return "";
  return `<article class="card" id="declarations">
        <header class="card-head"><h2>${L("Depuis, ce qui a changé dans ses déclarations", "What the candidate has said since")}</h2></header>
        <p class="prog-lede">${L("Des déclarations récentes comparées au programme relevé sur cette page. Les mesures plus bas citent toujours le programme.", "Recent statements compared with the program recorded on this page. The measures below still quote the program.")}</p>
        <ul class="pdecl">${xs.map((d) => `<li class="pdecl-${d.kind}">
          <p class="pdecl-k"><b>${L(KIND[d.kind].fr, KIND[d.kind].en)}</b> <span class="muted small">${d.seen ? L("lu le ", "read on ") : ""}${fmtDate(d.date)}</span></p>
          <p>${esc(L(d.fr, d.en))}</p>
          ${d.quote ? `<blockquote lang="fr">« ${esc(d.quote)} »</blockquote>` : ""}
          <p class="muted small">${d.sources.map((s) => `<a href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener">${esc(s.title)}</a>`).join(" · ")}</p>
        </li>`).join("")}</ul>
      </article>`;
}
