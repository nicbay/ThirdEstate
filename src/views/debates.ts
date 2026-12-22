// Debates (#/debats, #/debats/<id>): one page per broadcast where several candidates spoke. Every checked line of every
// candidate on one time line, in the order it was said, played at its moment in the broadcaster's own video. The lines
// come from the fact-check files (lib/debates.ts puts them back together); format and rules: docs/data-verifications.md.
import "../styles/debates.css";
import { fetchJson, loadPolls } from "../data";
import { L, colon, fmtDay } from "../i18n";
import { meta as metaOf, registerParties, spectrumRank } from "../lib/candidates";
import { broadcasts, secs, stack, type Broadcast, type CheckRef } from "../lib/debates";
import { esc } from "../util";
import { VERDICT, claimHtml, claimsCut, playAt, pollClaim, posterHtml, type Check, type Claim, type Verdict } from "./verifications";

const TOPIC: Record<string, [string, string]> = {
  securite: ["Sécurité", "Security"], immigration: ["Immigration", "Immigration"], sante: ["Santé", "Health"], social: ["Solidarités et famille", "Welfare and family"],
  education: ["Éducation", "Education"], travail: ["Travail et retraites", "Work and pensions"], economie: ["Économie", "Economy"], budget: ["Budget et impôts", "Budget and taxes"],
  ecologie: ["Écologie et énergie", "Environment and energy"], agriculture: ["Agriculture", "Farming"], logement: ["Logement", "Housing"], international: ["International", "Foreign affairs"],
  justice: ["Justice", "Justice"], europe: ["Europe", "Europe"], institutions: ["Institutions", "Institutions"], outremer: ["Outre-mer", "Overseas"], culture: ["Culture", "Culture"], autre: ["Autre", "Other"],
};
const long = (iso: string) => fmtDay(iso, { day: "numeric", month: "long", year: "numeric" });
/** "Débat TF1 / LCI" for a debate, the show's own name when the candidates came on one after the other */
const nameOf = (b: Broadcast) => (b.debate ? L(`Débat ${b.outlet}`, `${b.outlet} debate`) : b.show);

async function load() {
  const [idx, cands, polls] = await Promise.all([
    fetchJson<{ checks: CheckRef[] }>("/data/verifications/index.json"),
    fetchJson<{ candidates: { slug: string; name: string }[] }>("/data/candidates/index.json"),
    loadPolls("2027").catch(() => null), // the parties, for the colours and the left-right order
  ]);
  if (polls) registerParties(polls.parties);
  const names = new Map(cands.candidates.map((c) => [c.slug, c.name]));
  return { list: broadcasts(idx.checks), who: (slug: string) => metaOf(names.get(slug) ?? slug) };
}

export async function renderDebates(app: HTMLElement) {
  const { list, who } = await load();
  app.innerHTML = `
    <section class="page db-page">
      <div class="page-head">
        <p class="crumbs"><a href="#/2027">${L("Présidentielle 2027", "2027 presidential election")}</a> › <a href="#/verifications">${L("Vérifié", "Checked")}</a></p>
        <h1>${L("Les débats de la présidentielle 2027, vérifiés phrase par phrase", "The 2027 presidential debates, checked line by line")}</h1>
        <p class="dek">${L("Une page par débat ou grande émission à plusieurs candidats : ce que chacun a dit, dans l’ordre, avec la vidéo au bon moment, le verdict et la source.", "One page per debate or major show with several candidates: what each said, in order, with the video at the right moment, the verdict and the source.")}</p>
      </div>
      ${list.length ? `<ul class="db-list">${list.map((b) => `<li><a class="card db-card" href="#/debats/${esc(b.id)}">
        <b>${esc(nameOf(b))}</b><span>${esc(long(b.date))}</span>
        <span class="muted">${b.checks.map((c) => esc(who(c.candidate).surname)).join(", ")}</span>
        <span class="muted">${L(`${b.n} phrases vérifiées`, `${b.n} lines checked`)}</span></a></li>`).join("")}</ul>` : `<p class="muted">${L("Aucun débat vérifié pour l’instant.", "No debate checked yet.")}</p>`}
      <p><a href="#/verifications">${L("Toutes les vérifications, candidat par candidat", "All the checks, candidate by candidate")}</a></p>
    </section>`;
}

type Line = { c: Claim; slug: string; id: string; at: number | null };

export async function renderDebate(app: HTMLElement, id: string) {
  const { list, who } = await load();
  const b = list.find((x) => x.id === id);
  if (!b) {
    app.innerHTML = `<section class="page"><div class="page-head"><h1>${L("Débat introuvable", "Debate not found")}</h1><p class="dek">${L("Cette adresse ne correspond à aucun débat vérifié.", "This address matches no checked debate.")}</p></div><p><a href="#/debats">${L("Tous les débats", "All the debates")}</a></p></section>`;
    return;
  }
  const files = (await Promise.all(b.checks.map((c) => fetchJson<Check>(`/data/verifications/${c.id}.json`).catch(() => null)))).filter((x): x is Check => !!x);
  if (!files.length) throw new Error(L("les vérifications de ce débat n’ont pas pu être lues", "this debate’s checks could not be read"));
  const missing = b.checks.length - files.length;
  // one line per claim, at an address of its own: the candidate and the moment (a number when the moment is unknown)
  const used = new Set<string>();
  const lines: Line[] = files.flatMap((f) => f.claims.map((c, i) => {
    let key = `${f.candidate}-${c.t ? c.t.replace(/:/g, "") : `n${i + 1}`}`;
    while (used.has(key)) key += "b";
    used.add(key);
    return { c, slug: f.candidate, id: key, at: c.t ? secs(c.t) : null };
  })).filter((l) => !pollClaim(l.c)).sort((x, y) => (x.at ?? 1e9) - (y.at ?? 1e9)); // after the ids, which must not move
  const nCut = files.reduce((s, f) => s + f.claims.length, 0) - lines.length;
  const timed = lines.filter((l) => l.at != null), untimed = lines.filter((l) => l.at == null);
  // same order for everyone, everywhere on the page: the left-right range used across the site
  const people = [...new Set(files.map((f) => f.candidate))].sort((x, y) => spectrumRank(who(x).name) - spectrumRank(who(y).name));
  const topics = [...new Set(lines.map((l) => l.c.topic))].sort((x, y) => L(...(TOPIC[x] ?? [x, x])).localeCompare(L(...(TOPIC[y] ?? [y, y]))));
  const end = Math.ceil((Math.max(...timed.map((l) => l.at!), 60) + 60) / 600) * 600; // the last line, up to the next ten minutes
  const count = (s: string) => lines.filter((l) => l.slug === s).length;
  const drafts = files.some((f) => !f.reviewed);
  const hm = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)} h${s % 3600 ? ` ${String(Math.round((s % 3600) / 60)).padStart(2, "0")}` : ""}` : `${Math.round(s / 60)} min`);
  const step = end > 7200 ? 3600 : end > 3600 ? 1800 : 600; // at most four or five labels: they have to fit on a phone

  const chip = (slug: string) => `<a class="db-who" style="--c:${esc(who(slug).color)}" href="#/candidat/${esc(slug)}">${esc(who(slug).name)}</a>`;
  const item = (l: Line) => claimHtml(l.c, b.youtube, { id: l.id, who: chip(l.slug), tail: ` · <a class="db-link" href="#/debats/${esc(b.id)}#${esc(l.id)}">${L("Lien vers cette phrase", "Link to this line")}</a>` });

  app.innerHTML = `
    <section class="page db-page">
      <div class="page-head">
        <p class="crumbs"><a href="#/2027">${L("Présidentielle 2027", "2027 presidential election")}</a> › <a href="#/debats">${L("Les débats", "Debates")}</a></p>
        <h1>${esc(nameOf(b))}${L(" du ", ", ")}${esc(long(b.date))}${L(" : ce qui a été dit, vérifié", ": what was said, checked")}</h1>
        <p class="dek">${L(`${lines.length} phrases de ${people.length} candidats, dans l’ordre où elles ont été dites. Chacune a son verdict et ses sources ; ▶ la joue au bon moment dans la vidéo de la chaîne.`, `${lines.length} lines by ${people.length} candidates, in the order they were said. Each has its verdict and sources; ▶ plays it at the right moment in the broadcaster’s video.`)}</p>
        ${drafts ? `<p class="vf-draft-note">${L("<b>Provisoire.</b> Une partie de ces vérifications n’a pas encore été relue par la rédaction.", "<b>Provisional.</b> Some of these checks have not yet been reviewed by the editors.")}</p>` : ""}
        ${claimsCut(nCut)}
        ${missing ? `<p class="vf-draft-note">${L("Les phrases d’un ou plusieurs candidats n’ont pas pu être chargées. Rechargez la page pour les voir.", "One or more candidates’ lines could not be loaded. Reload the page to see them.")}</p>` : ""}
      </div>
      <div class="db-cols">
        <div class="db-side">
          ${b.youtube ? `${posterHtml(b.youtube)}<p class="muted small">${L("Vidéo YouTube de la chaîne, chargée seulement quand vous la lancez.", "The broadcaster’s YouTube video, loaded only when you start it.")}</p>` : ""}
          ${timed.length > 2 ? `<div class="db-time" aria-hidden="true">${people.map((s) => {
            const mine = timed.filter((l) => l.slug === s), rows = stack(mine.map((l) => l.at!), end * 0.05);
            return `<div class="db-lane" data-who="${esc(s)}"><span>${esc(who(s).surname)}</span><div>${mine.map((l, i) => `<i class="${VERDICT[l.c.verdict].cls}" data-go="${esc(l.id)}" style="left:${((100 * l.at!) / end).toFixed(2)}%;--r:${rows[i]}" title="${esc(`${l.c.t} ${L(VERDICT[l.c.verdict].fr, VERDICT[l.c.verdict].en)}`)}"></i>`).join("") || `<em>${L("moments non relevés", "moments not noted")}</em>`}</div></div>`;
          }).join("")}
            <div class="db-axis"><span></span><div>${Array.from({ length: Math.floor(end / step) + 1 }, (_, i) => i * step).map((s) => `<b style="left:${((100 * s) / end).toFixed(2)}%">${s ? hm(s) : "0"}</b>`).join("")}</div></div>
            <p class="db-key">${(Object.keys(VERDICT) as Verdict[]).filter((v) => timed.some((l) => l.c.verdict === v)).map((v) => `<span><i class="${VERDICT[v].cls}"></i>${esc(L(VERDICT[v].fr, VERDICT[v].en))}</span>`).join("")}</p>
          </div>` : ""}
        </div>
        <div class="db-main">
          <div class="db-tools">
            <div class="vf-who" role="group" aria-label="${L("Candidat", "Candidate")}"><button type="button" data-who="" aria-pressed="true">${L("Tous", "All")}</button>${people.map((s) => `<button type="button" data-who="${esc(s)}" aria-pressed="false">${esc(who(s).surname)}</button>`).join("")}</div>
            <label>${L("Thème", "Subject")}${colon()}<select id="db-topic"><option value="">${L("tous", "all")}</option>${topics.map((x) => `<option value="${esc(x)}">${esc(L(...(TOPIC[x] ?? [x, x])))} (${lines.filter((l) => l.c.topic === x).length})</option>`).join("")}</select></label>
            <p class="muted small" id="db-count" role="status"></p>
          </div>
          <ol class="vf-claims" id="db-lines">${timed.map(item).join("")}</ol>
          ${untimed.length ? `<div id="db-untimed"><h2>${L("Dites pendant l’émission, moment non relevé", "Said during the show, moment not noted")}</h2><ol class="vf-claims">${untimed.map(item).join("")}</ol></div>` : ""}
          <details class="card vf-method"><summary>${L("Ce que cette page montre, et ses limites", "What this page shows, and its limits")}</summary><div class="prose">
            <p>${L(`Nombre de phrases vérifiées : ${people.map((s) => `${esc(who(s).surname)} ${count(s)}`).join(", ")}. Ces nombres dépendent des affirmations vérifiables que nous avons relevées, pas du temps de parole. Ils ne permettent pas de classer les candidats.`, `Lines checked: ${people.map((s) => `${esc(who(s).surname)} ${count(s)}`).join(", ")}. These numbers depend on the checkable claims we noted, not on speaking time. They cannot be used to rank the candidates.`)}</p>
            <p>${L("Nous retenons les chiffres, les dates, les votes et ce que dit une loi ou un programme, cités mot pour mot. Une proposition n’est ni vraie ni fausse : elle est comparée au programme du candidat.", "We keep figures, dates, votes and what a law or a programme says, quoted word for word. A proposal is neither true nor false: it is compared with the candidate’s programme.")} <a href="#/verifications">${L("La méthode complète", "The full method")}</a></p>
          </div></details>
        </div>
      </div>
    </section>`;

  // ---- one candidate, one subject: the lines, the marks and the count follow
  let person = "", topic = "";
  const byId = new Map(lines.map((l) => [l.id, l]));
  const shown = (l: Line) => (!person || l.slug === person) && (!topic || l.c.topic === topic);
  const paint = () => {
    app.querySelectorAll<HTMLElement>(".db-main .vf-claim").forEach((el) => { el.hidden = !shown(byId.get(el.id)!); });
    app.querySelectorAll<HTMLElement>(".db-lane i").forEach((el) => el.classList.toggle("is-off", !shown(byId.get(el.dataset.go!)!)));
    app.querySelectorAll<HTMLButtonElement>(".db-tools [data-who]").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.who === person)));
    const rest = app.querySelector<HTMLElement>("#db-untimed");
    if (rest) rest.hidden = !untimed.some(shown);
    const n = lines.filter(shown).length;
    app.querySelector("#db-count")!.textContent = n
      ? L(`${n} phrase${n > 1 ? "s" : ""} sur ${lines.length}`, `${n} of ${lines.length} lines`)
      : L("Aucune phrase vérifiée de ce candidat sur ce thème dans cette émission.", "No checked line by this candidate on this subject in this show.");
  };
  app.querySelector(".db-tools")!.addEventListener("click", (e) => {
    const x = (e.target as Element).closest<HTMLButtonElement>("[data-who]");
    if (x) { person = x.dataset.who!; paint(); }
  });
  app.querySelector<HTMLSelectElement>("#db-topic")!.addEventListener("change", (e) => { topic = (e.target as HTMLSelectElement).value; paint(); });
  paint();

  const calm = () => (matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth") as ScrollBehavior;
  const show = (lineId: string) => {
    const el = document.getElementById(lineId);
    if (!el) return;
    if (el.hidden) { person = ""; topic = ""; app.querySelector<HTMLSelectElement>("#db-topic")!.value = ""; paint(); }
    app.querySelectorAll(".vf-claim.is-on").forEach((x) => x.classList.remove("is-on"));
    el.classList.add("is-on");
    el.scrollIntoView({ behavior: calm(), block: "center" });
  };
  // the time line answers a tap anywhere on a candidate's line: the nearest mark (a finger is wider than a minute)
  app.querySelector(".db-time")?.addEventListener("click", (e) => {
    const lane = (e.target as Element).closest<HTMLElement>(".db-lane");
    if (!lane) return;
    const x = (e as MouseEvent).clientX;
    const marks = [...lane.querySelectorAll<HTMLElement>("i:not(.is-off)")];
    const near = marks.sort((p, q) => Math.abs(p.getBoundingClientRect().x + 6 - x) - Math.abs(q.getBoundingClientRect().x + 6 - x))[0];
    if (near) show(near.dataset.go!);
  });
  app.querySelector(".db-page")!.addEventListener("click", (e) => {
    const x = (e.target as Element).closest<HTMLButtonElement>("button[data-t]");
    const player = app.querySelector<HTMLElement>(".vf-player");
    if (!x || !player) return;
    playAt(player, Number(x.dataset.t) || 0);
    player.scrollIntoView({ behavior: calm(), block: "nearest" });
  });
  const wanted = location.hash.slice(1);
  if (byId.has(wanted)) setTimeout(() => show(wanted), 50);
}
