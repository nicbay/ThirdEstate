// Fact-checks (#/verifications, #/verifications/<candidate>): what the candidates said on the radio, on TV and in
// debates, claim by claim, each with a verdict on a five-step scale, its source, and whether it matches their own
// programme. Data: public/data/verifications/index.json and <id>.json, read live from GitHub (src/data.ts) so a new
// check appears without a new deployment. Format and rules: docs/data-verifications.md.
// Unreviewed checks ("reviewed": false) are shown everywhere, marked « provisoire » until the editor sets "reviewed": true.
import "../styles/verifications.css";
import { fetchJson, loadPolls } from "../data";
import { L, getLang } from "../i18n";
import { meta as metaOf, registerParties } from "../lib/candidates";
import { broadcasts, secs, type CheckRef } from "../lib/debates";
import { esc, safeUrl } from "../util";
import { cutNote, hush } from "./quiet";

type T2 = { fr: string; en: string };
export type Verdict = "vrai" | "plutot-vrai" | "trompeur" | "faux" | "inverifiable" | "proposition";
export interface Claim {
  t?: string; quote: string; topic: string; verdict: Verdict; explain: T2;
  sources: { title: string; outlet: string; url: string }[];
  programme?: { status: "conforme" | "contredit" | "nouveau"; ref?: string; note: T2 };
}
export interface Check { id: string; date: string; candidate: string; appearance: { show: string; outlet: string; kind: string; url: string; youtube?: string }; reviewed: boolean; claims: Claim[] }
interface Summary extends CheckRef { tally: Record<Verdict, number>; contradictions: number }

export const VERDICT: Record<Verdict, { fr: string; en: string; cls: string }> = {
  vrai: { fr: "Vrai", en: "True", cls: "v-true" },
  "plutot-vrai": { fr: "Plutôt vrai", en: "Mostly true", cls: "v-mostly" },
  trompeur: { fr: "Trompeur", en: "Misleading", cls: "v-mislead" },
  faux: { fr: "Faux", en: "False", cls: "v-false" },
  inverifiable: { fr: "Invérifiable", en: "Unverifiable", cls: "v-unknown" },
  proposition: { fr: "Proposition", en: "Proposal", cls: "v-prop" },
};
const PROG = { conforme: ["Conforme à son programme", "Matches their programme"], contredit: ["Contredit son programme", "Contradicts their programme"], nouveau: ["Absent de son programme", "Not in their programme"] } as const;
const KIND: Record<string, [string, string]> = { radio: ["Radio", "Radio"], tv: ["Télévision", "TV"], debat: ["Débat", "Debate"], presse: ["Presse", "Press"] };

const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString(getLang() === "fr" ? "fr-FR" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const tr = (x: T2) => L(x.fr, x.en);

/** One claim: its verdict, the moment in the video, the words, the explanation, the sources. `who` opens the line on a
 *  page where several candidates speak; `id` makes it a place one can link to. */
export function claimHtml(c: Claim, yt?: string | null, o: { id?: string; who?: string; tail?: string } = {}) {
  const v = VERDICT[c.verdict];
  return `<li class="vf-claim"${o.id ? ` id="${esc(o.id)}"` : ""}>
      <p class="vf-line">${o.who ?? ""}<span class="vf-verdict ${v.cls}">${esc(L(v.fr, v.en))}</span>${c.t ? (yt ? `<button type="button" class="vf-at" data-t="${secs(c.t)}" aria-label="${L(`Écouter à ${esc(c.t)}`, `Play at ${esc(c.t)}`)}"><span aria-hidden="true">▶</span> ${esc(c.t)}</button>` : ` <span class="vf-t">${esc(c.t)}</span>`) : ""}</p>
      <blockquote class="vf-quote" lang="fr">« ${esc(c.quote)} »</blockquote>
      <p class="vf-explain">${esc(tr(c.explain))}</p>
      ${c.programme ? `<p class="vf-prog is-${esc(c.programme.status)}"><b>${esc(L(PROG[c.programme.status][0], PROG[c.programme.status][1]))}</b> · ${esc(tr(c.programme.note))}</p>` : ""}
      <p class="vf-src">${L("Sources", "Sources")} : ${c.sources.map((s) => `<a href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener">${esc(s.outlet)} · ${esc(s.title)}</a>`).join(" · ")}${o.tail ?? ""}</p>
    </li>`;
}

/** The broadcaster's video, loaded from YouTube only when the reader starts it, at the moment they asked for. */
export function playAt(player: HTMLElement, t: number) {
  player.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(player.dataset.yt!)}?start=${t}&autoplay=1&rel=0" title="${esc(L("Vidéo de l’émission", "Video of the show"))}" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen loading="lazy"></iframe>`;
}
export const posterHtml = (yt: string) => `<div class="vf-player" data-yt="${esc(yt)}"><button type="button" class="vf-poster" data-t="0" style="background-image:url(https://i.ytimg.com/vi/${esc(yt)}/hqdefault.jpg)"><span>▶ ${L("Lire l’émission", "Play the show")}</span></button></div>`;

/** A claim that quotes polls, or whose explanation does: left out the eve and day of a round. */
export const pollClaim = (c: Claim) => hush(c.quote, c.explain, c.programme?.note, c.sources.map((s) => s.title));
export const claimsCut = (n: number) => cutNote(n, { fr: "phrase sur les sondages est masquée", en: "line about polls is hidden" }, { fr: "phrases sur les sondages sont masquées", en: "lines about polls are hidden" });

export async function renderVerifications(app: HTMLElement, who?: string) {
  const [idx, cands, polls] = await Promise.all([
    fetchJson<{ checks: Summary[] }>("/data/verifications/index.json").catch(() => ({ checks: [] as Summary[] })),
    fetchJson<{ candidates: { slug: string; name: string }[] }>("/data/candidates/index.json").catch(() => ({ candidates: [] })),
    loadPolls("2027").catch(() => null), // the parties, for the candidates' colours
  ]);
  if (polls) registerParties(polls.parties);
  const nameOf = new Map(cands.candidates.map((c) => [c.slug, c.name]));
  const meta = (slug: string) => metaOf(nameOf.get(slug) ?? slug);
  const visible = idx.checks;
  const mine = who ? visible.filter((c) => c.candidate === who) : visible;
  const files = await Promise.all(mine.slice(0, 40).map((c) => fetchJson<Check>(`/data/verifications/${c.id}.json`).catch(() => null)));
  const read = files.filter((x): x is Check => !!x);
  const checks = read.map((x) => ({ ...x, claims: x.claims.filter((c) => !pollClaim(c)) }));
  const nCut = read.reduce((s, x) => s + x.claims.length, 0) - checks.reduce((s, x) => s + x.claims.length, 0);
  const people = [...new Set(visible.map((c) => c.candidate))].sort((a, b) => meta(a).surname.localeCompare(meta(b).surname, "fr"));
  const all = checks.flatMap((c) => c.claims);
  const count = (v: Verdict) => all.filter((c) => c.verdict === v).length;
  const contra = all.filter((c) => c.programme?.status === "contredit").length;
  const drafts = checks.filter((c) => !c.reviewed).length;
  const shows = broadcasts(visible).filter((b) => !who || b.checks.some((c) => c.candidate === who));

  const checkHtml = (c: Check) => {
    const m = meta(c.candidate);
    return `<article class="vf-app" style="--c:${esc(m.color)}">
      <header class="vf-head">
        <p class="vf-kicker">${esc(L(...(KIND[c.appearance.kind] ?? ["", ""])))} · ${esc(day(c.date))}${c.reviewed ? "" : ` · <span class="vf-draft" title="${L("Pas encore relue par la rédaction", "Not yet reviewed by the editors")}">${L("provisoire", "provisional")}</span>`}</p>
        <h2><a href="#/candidat/${esc(c.candidate)}">${esc(m.name)}</a> · ${esc(c.appearance.show)} <span>(${esc(c.appearance.outlet)})</span></h2>
        <a class="vf-replay" href="${esc(safeUrl(c.appearance.url))}" target="_blank" rel="noopener">${L("Revoir l’émission", "Watch the show")} ↗</a>
      </header>
      ${c.appearance.youtube ? `${posterHtml(c.appearance.youtube)}
        <p class="muted small vf-yt-note">${L("Vidéo YouTube de la chaîne, chargée seulement quand vous la lancez. Chaque ▶ ci-dessous la lit au moment de la phrase.", "The broadcaster’s YouTube video, loaded only when you start it. Each ▶ below plays it at the moment of the line.")}</p>` : ""}
      <ol class="vf-claims">${[...c.claims].sort((a, b) => (a.t ? secs(a.t) : 1e9) - (b.t ? secs(b.t) : 1e9)).map((x) => claimHtml(x, c.appearance.youtube)).join("")}</ol>
    </article>`;
  };

  app.innerHTML = `
    <section class="page vf-page">
      <div class="page-head">
        <p class="crumbs"><a href="#/2027">${L("Présidentielle 2027", "2027 presidential election")}</a></p>
        <p class="eyebrow">${L("Vérifié", "Checked")}</p>
        <h1>${who ? L(`Ce qu’a dit ${esc(meta(who).name)}, vérifié`, `What ${esc(meta(who).name)} said, checked`) : L("Ce que disent les candidats, vérifié", "What the candidates say, checked")}</h1>
        <p class="dek">${L("Matinales, entretiens et débats : chaque affirmation factuelle des candidats, vérifiée avec sa source, et comparée à leur propre programme.", "Morning shows, interviews and debates: every factual claim by the candidates, checked with its source, and compared with their own programme.")}</p>
      </div>
      <nav class="vf-who" aria-label="${L("Candidat", "Candidate")}"><a href="#/verifications"${who ? "" : ' aria-current="page"'}>${L("Tous", "All")}</a>${people.map((p) => `<a href="#/verifications/${esc(p)}"${p === who ? ' aria-current="page"' : ""}>${esc(meta(p).surname)}</a>`).join("")}</nav>
      ${shows.length ? `<p class="vf-debates"><b>${L("Les débats, phrase par phrase", "The debates, line by line")}</b> ${shows.slice(0, 3).map((b) => `<a href="#/debats/${esc(b.id)}">${esc(b.outlet)}, ${esc(day(b.date))}</a>`).join(" · ")} · <a href="#/debats">${L("Tous les débats", "All the debates")}</a></p>` : ""}
      ${all.length ? `<p class="vf-tally">${(Object.keys(VERDICT) as Verdict[]).map((v) => `<span class="vf-verdict ${VERDICT[v].cls}">${esc(L(VERDICT[v].fr, VERDICT[v].en))} <b>${count(v)}</b></span>`).join("")}${contra ? `<span class="vf-verdict v-contra">${L("Contredit son programme", "Contradicts programme")} <b>${contra}</b></span>` : ""}</p>
        <p class="muted small">${L(`${all.length} affirmations dans ${checks.length} émissions. Un décompte compare des émissions différentes : il dit ce qui a été vérifié, pas qui dit vrai le plus souvent.`, `${all.length} claims in ${checks.length} shows. A count compares different shows: it says what was checked, not who is right most often.`)}</p>` : ""}
      ${claimsCut(nCut)}
      ${drafts ? `<p class="vf-draft-note">${L(`<b>Provisoire.</b> ${drafts === checks.length ? "Ces vérifications n’ont" : `${drafts} de ces ${checks.length} vérifications n’ont`} pas encore été relues par la rédaction. Les sources sont en lien : une erreur ? contact@thirdestate.fr.`, `<b>Provisional.</b> ${drafts === checks.length ? "These checks have" : `${drafts} of these ${checks.length} checks have`} not yet been reviewed by the editors. Sources are linked: an error? contact@thirdestate.fr.`)}</p>` : ""}
      ${checks.length ? checks.map(checkHtml).join("") : `<p class="muted">${L("Aucune vérification publiée pour l’instant.", "No check published yet.")}</p>`}
      <details class="card vf-method"><summary>${L("Méthode", "Method")}</summary><div class="prose">
        <p>${L("Nous retenons les affirmations vérifiables (chiffres, dates, votes, ce que dit une loi ou un programme), citées mot pour mot d’après la rediffusion de l’émission ou un article qui la cite, avec un lien vers l’émission. Chacune reçoit l’une de cinq mentions : <b>Vrai</b> ; <b>Plutôt vrai</b> (juste sur le fond, un détail inexact) ; <b>Trompeur</b> (le chiffre existe mais l’affirmation donne une fausse impression : mauvaise comparaison, contexte manquant, période choisie) ; <b>Faux</b> (contredit par une source fiable) ; <b>Invérifiable</b> (aucune source publique fiable dans un sens ou dans l’autre). Une promesse n’est ni vraie ni fausse : elle est marquée <b>Proposition</b> et seulement comparée au programme du candidat. Nous ne jugeons pas les intentions.", "We keep checkable claims (figures, dates, votes, what a law or a programme says), quoted word for word from the show’s replay or an article quoting it, with a link to the show. Each gets one of five verdicts: <b>True</b>; <b>Mostly true</b> (right in substance, a detail off); <b>Misleading</b> (the figure exists but the claim gives a false impression: wrong comparison, missing context, chosen period); <b>False</b> (contradicted by a reliable source); <b>Unverifiable</b> (no reliable public source either way). A promise is neither true nor false: it is marked <b>Proposal</b> and only compared with the candidate’s programme. We do not judge intent.")}</p>
        <p>${L("Les sources officielles passent en premier (Insee, Assemblée nationale, Légifrance, Eurostat, ministères), puis les données du site et la presse. Quand un candidat fait une proposition, nous la comparons à son propre programme : conforme, contraire ou absente. Toutes les émissions des candidats sont traitées de la même façon. Une erreur ? Écrivez à contact@thirdestate.fr : chaque correction est faite et datée.", "Official sources come first (INSEE, the Assembly, Légifrance, Eurostat, ministries), then the site’s data and the press. When a candidate makes a proposal, we compare it with their own programme: matching, contrary or absent. Every candidate’s shows are treated the same way. An error? Write to contact@thirdestate.fr: every correction is made and dated.")}</p>
      </div></details>
    </section>`;
  // the players: the video loads on the first ▶ (nothing from YouTube before), at the line's moment
  app.querySelectorAll<HTMLElement>(".vf-app").forEach((box) => box.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("[data-t]");
    const player = box.querySelector<HTMLElement>(".vf-player");
    if (!b || !player) return;
    playAt(player, Number(b.dataset.t) || 0);
    player.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "nearest" });
  }));
}
