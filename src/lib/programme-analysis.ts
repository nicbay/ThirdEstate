// The Third Estate analysis of a candidate's programme, as HTML: what changed between their documents, what was
// dropped, what is new, and how their party's MPs voted on their promises (against them, when they did). Pure (no
// DOM, no fetch), so the app (views/programme-analysis.ts) and the PDF script (scripts/build-programme-pdfs.mjs)
// write the same text from public/data/programmes/<slug>.json. French only: it is the document readers download.
/* eslint-disable @typescript-eslint/no-explicit-any */

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** A web address, or nowhere: never another scheme (safeUrl in util.ts needs a page, this file also runs in Node). */
const httpUrl = (u: unknown) => (/^https?:\/\//i.test(String(u ?? "")) ? String(u) : "#");
const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const frDate = (iso: string) => { const [y, m, d] = String(iso).split("-").map(Number); return y && m ? `${d ? `${d === 1 ? "1er" : d} ` : ""}${MONTHS[m - 1]} ${y}` : String(iso ?? ""); };
const nf = (n: number) => n.toLocaleString("fr-FR").replace(/ /g, " ");

export interface Section { id: string; title: string; html: string }
export interface Analysis { candidate: string; party: string; lead: string; dropWord: string; counts: { maintained: number; modified: number; dropped: number; new: number; votes: number; votesAgainst: number }; sections: Section[] }

/** How many items a list shows before "and N more" (the PDF and the page stay readable for a 1,200-measure programme). */
const CAP = 40;
const more = (n: number) => (n > CAP ? `<p class="pa-more">… et ${nf(n - CAP)} autres, dans la page du programme sur thirdestate.fr.</p>` : "");

export const THEMES: Record<string, string> = {"securite":"Sécurité","immigration":"Immigration","sante":"Santé","social":"Solidarités et famille","education":"Éducation et recherche","travail":"Travail et retraites","economie":"Économie et entreprises","budget":"Budget et fiscalité","ecologie":"Écologie, énergie, transports","agriculture":"Agriculture et alimentation","logement":"Logement","international":"International et défense","justice":"Justice","europe":"Europe","institutions":"Institutions et territoires","outremer":"Outre-mer","culture":"Culture, médias, sport"};

export function analyse(f: any, themes: Record<string, string> = THEMES): Analysis {
  const versions: any[] = f.versions ?? [];
  const latest = versions.at(-1);
  const label = (id: string) => versions.find((v) => v.id === id)?.label?.fr ?? id;
  const theme = (t: string) => themes[t] ?? t;
  type Row = { theme: string; status: string; before?: string; after?: string; change?: string; was?: string };
  const rows: Row[] = [];

  if (Array.isArray(f.measures) && f.measures.length) {
    for (const m of f.measures) {
      const ids = Object.keys(m.texts ?? {});
      const after = m.texts?.[latest?.id], before = ids.filter((k) => k !== latest?.id).map((k) => m.texts[k]).at(-1);
      rows.push({ theme: m.theme, status: m.status, after, before, change: m.change?.fr, was: ids.filter((k) => k !== latest?.id).map(label).at(-1) });
    }
  } else if (f.lineages) {
    // the record of a long programme: one lineage per measure across the documents (a, e, w: oldest to newest)
    for (const l of Object.values<any>(f.lineages)) {
      const chain = ["f", "a", "e", "w"].map((k) => l[k]?.t).filter(Boolean);
      const status = l.status === "new2025" || l.status === "new2027" ? "new" : l.status;
      rows.push({ theme: l.theme, status, after: status === "dropped" ? undefined : chain.at(-1), before: chain.length > 1 ? chain.at(-2) : status === "dropped" ? chain.at(-1) : undefined });
    }
  }
  const by = (s: string) => rows.filter((r) => r.status === s);
  const modified = by("modified"), dropped = by("dropped"), added = by("new"), kept = by("maintained");

  // votes: each promise the site follows in the Assembly, every public vote on it, and whether the party's group
  // voted the way the promise implies
  const votes: any[] = f.votes ?? [];
  const scr = votes.flatMap((v) => (v.scrutins ?? []).map((s: any) => ({ v, s })));
  const against = scr.filter((x) => x.s.agrees === false);

  const li = (r: Row) => `<li><span class="pa-th">${esc(theme(r.theme))}</span>${r.change ? `<p>${esc(r.change)}</p>` : `${r.before && r.after ? `<p class="pa-before"><b>Avant :</b> ${esc(r.before)}</p><p><b>Maintenant :</b> ${esc(r.after)}</p>` : `<p>${esc(r.after ?? r.before ?? "")}</p>`}`}</li>`;
  const list = (rs: Row[]) => (rs.length ? `<ul class="pa-list">${rs.slice(0, CAP).map(li).join("")}</ul>${more(rs.length)}` : `<p class="pa-none">Aucune.</p>`);
  const pos = (g: any) => `${nf(g?.P ?? 0)} pour, ${nf(g?.C ?? 0)} contre, ${nf(g?.A ?? 0)} abstentions`;
  const voteLi = ({ v, s }: any) => `<li class="${s.agrees === false ? "is-against" : ""}"><span class="pa-th">${esc(v.topic?.fr ?? "")}</span>
    <p>Scrutin n° ${esc(s.num)} du ${esc(frDate(s.date))} : ${esc(s.title)} (${esc(s.result ?? "")}).</p>
    <p>Son groupe : ${pos(s.group)}. ${s.agrees === false ? "<b>Le groupe a voté contre ce que promet le programme.</b>" : s.agrees === true ? "Conforme à la promesse." : ""}</p></li>`;

  // a programme still being published: a measure missing from the newest document may simply not be published yet,
  // so it is "absent so far", not "dropped"; with no 2027 programme at all, there is nothing to compare yet
  const partial = f.status === "partial", none = f.status === "none";
  const statusNote = typeof f.statusNote?.fr === "string" ? `<p class="pa-note"><b>Où en est le programme :</b> ${esc(f.statusNote.fr)}</p>` : "";
  const sections: Section[] = [];
  sections.push({ id: "documents", title: "Les documents du candidat", html: `${statusNote}<ul class="pa-docs">${versions.map((v) => `<li><b>${esc(v.label?.fr ?? v.title ?? v.id)}</b>${v.title ? ` : ${esc(v.title)}` : ""}${v.date ? ` (${esc(frDate(v.date))})` : ""}${v.url ? ` — <a href="${esc(httpUrl(v.url))}">${esc(v.url)}</a>` : ""}</li>`).join("")}</ul><p class="pa-note">Le texte officiel est celui du candidat, à ces adresses. Cette analyse en suit l’évolution ; elle ne le remplace pas.</p>` });
  sections.push({ id: "change", title: `Ce qui a changé (${nf(modified.length)})`, html: list(modified) });
  sections.push(partial || none
    ? { id: "abandon", title: `Absent des documents publiés depuis (${nf(dropped.length)})`, html: `<p class="pa-note">${none ? "Aucun programme 2027 n’est publié : ces mesures viennent des documents précédents." : "Le programme 2027 n’est pas encore publié en entier : une mesure absente du dernier document n’est pas forcément abandonnée."}</p>${list(dropped)}` }
    : { id: "abandon", title: `Ce qui a été abandonné (${nf(dropped.length)})`, html: list(dropped) });
  sections.push({ id: "nouveau", title: `Ce qui est nouveau (${nf(added.length)})`, html: list(added) });
  if (votes.length) sections.push({ id: "votes", title: `Ce que ses élus ont voté (${nf(scr.length)} scrutins, ${nf(against.length)} contre la promesse)`, html: `${against.length ? `<p>Sur ${nf(scr.length)} votes publics à l’Assemblée nationale liés à ${nf(votes.length)} promesses, le groupe du parti a voté ${nf(against.length)} fois dans le sens contraire à ce que promet le programme.</p>` : `<p>Sur ${nf(scr.length)} votes publics liés à ${nf(votes.length)} promesses, le groupe du parti a toujours voté dans le sens du programme.</p>`}<ul class="pa-list">${[...against, ...scr.filter((x) => x.s.agrees !== false)].slice(0, CAP).map(voteLi).join("")}</ul>${more(scr.length)}` });
  else sections.push({ id: "votes", title: "Ce que ses élus ont voté", html: `<p class="pa-none">Pas de vote suivi : le parti n’a pas de groupe à l’Assemblée nationale, ou aucune promesse du programme n’y a été votée.</p>` });

  const total = rows.length;
  const lead = typeof f.summary?.fr === "string" ? f.summary.fr
    : `${nf(total)} mesures suivies d’un document à l’autre : ${nf(kept.length)} maintenues, ${nf(modified.length)} modifiées, ${nf(dropped.length)} abandonnées, ${nf(added.length)} nouvelles.`;
  const dropWord = partial || none ? "absentes depuis" : "abandonnées";
  return { candidate: f.candidate, party: f.party, lead, dropWord, counts: { maintained: kept.length, modified: modified.length, dropped: dropped.length, new: added.length, votes: scr.length, votesAgainst: against.length }, sections };
}

/** The whole analysis as one HTML fragment (the page body and the PDF). */
export function analysisHtml(a: Analysis, asOf: string) {
  const c = a.counts;
  return `<header class="pa-head"><p class="pa-k">Third Estate · analyse du programme · ${esc(frDate(asOf))}</p>
    <h1>${esc(a.candidate)} : le programme, ce qui a changé et ce que ses élus ont voté</h1>
    <p class="pa-party">${esc(a.party ?? "")}</p>
    <p class="pa-lead">${esc(a.lead)}</p>
    <p class="pa-counts"><span><b>${nf(c.maintained)}</b> maintenues</span><span><b>${nf(c.modified)}</b> modifiées</span><span><b>${nf(c.dropped)}</b> ${esc(a.dropWord)}</span><span><b>${nf(c.new)}</b> nouvelles</span>${c.votes ? `<span><b>${nf(c.votesAgainst)}</b> votes contre la promesse, sur ${nf(c.votes)}</span>` : ""}</p></header>
    ${a.sections.map((s) => `<section class="pa-sec" id="pa-${s.id}"><h2>${esc(s.title)}</h2>${s.html}</section>`).join("")}
    <footer class="pa-foot"><p>Méthode : chaque mesure est relevée dans les documents publiés par le candidat ou son parti, puis suivie d’un document à l’autre. Les votes sont les scrutins publics de l’Assemblée nationale ; la position d’un groupe est celle de ses membres qui ont voté. Source : Third Estate (thirdestate.fr), données publiques. Une erreur ? contact@thirdestate.fr</p></footer>`;
}
