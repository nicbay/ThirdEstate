// The homepage scoreboard, at the top of the night band: the top five of the race, the betting markets first
// (Kalshi and Polymarket combined), the polls average on the second tab, with the five lines over three months under
// the rows (the homepage's only poll chart; the full one is on #/sondages). Each row opens in place: each platform's
// own figure, the line since the history began, and the doors to the candidate's page and programme.
// First paint: the board's frame and five empty rows (no layout shift). Then markets.json (11 KB, hourly), then
// the daily history (one snapshot a day of the polls and both markets) for the week's move and the lines.
import { fetchJson, loadMarkets, loadPolls, type Market } from "../data";
import { L, fmtDate } from "../i18n";
import { candidateSlug, meta, registerParties } from "../lib/candidates";
import { combineOdds, platformShare, winShare } from "../lib/markets";
import { esc } from "../util";
import { track } from "../lib/track";

type Snap = { date: string; polls?: Record<string, number>; kalshi?: Record<string, number>; poly?: Record<string, number> };
type Tab = "markets" | "polls";
type Row = { name: string; v: number; sub?: string };

const TOP = 5;
const WEEK = 7;

/** The board's frame, drawn with the hero at once: the two tabs, the caption, five rows waiting. */
export function boardHtml() {
  const wait = Array.from({ length: TOP }, () => `<li class="sb-wait"><i></i></li>`).join("");
  return `<section class="sb" aria-labelledby="sb-k">
    <div class="sb-head">
      <h2 class="sb-k" id="sb-k">${L("Qui va gagner ?", "Who will win?")}</h2>
      <div class="sb-tabs" role="tablist" aria-label="${L("Source", "Source")}">
        <button type="button" role="tab" id="sb-t-markets" aria-controls="sb-list" aria-selected="true" data-tab="markets">${L("Marchés", "Markets")}</button><button type="button" role="tab" id="sb-t-polls" aria-controls="sb-list" aria-selected="false" tabindex="-1" data-tab="polls">${L("Sondages", "Polls")}</button>
      </div>
    </div>
    <p class="sb-cap" id="sb-cap">${L("Chances de victoire selon les marchés de paris Kalshi et Polymarket", "Chance of winning according to the Kalshi and Polymarket betting markets")}</p>
    <ol class="sb-list" id="sb-list" role="tabpanel" aria-labelledby="sb-t-markets" aria-live="polite">${wait}</ol>
    <div class="sb-more" id="sb-more" hidden></div>
    <p class="sb-foot"><span id="sb-fc"></span><a href="#/2027" data-cta="race">${L("Tous les candidats", "Every candidate")}</a></p>
  </section>`;
}

const norm = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
const num = (v: number, d = 1) => v.toLocaleString(L("fr-FR", "en-GB"), { minimumFractionDigits: d, maximumFractionDigits: d });

/** One platform's day rescaled to 100 (the platforms' margin taken out), as everywhere on the site. */
function rescaled(day: Record<string, number> | undefined) {
  if (!day) return null;
  const total = Object.entries(day).filter(([n]) => !/^other|^autre/i.test(n)).reduce((s, [, p]) => s + p, 0) || 1;
  const out = new Map<string, number>();
  for (const [n, p] of Object.entries(day)) if (!/^other|^autre/i.test(n)) out.set(norm(n), (100 * p) / total);
  return out;
}
/** A day's market figure for a name: the two platforms averaged (the history keeps no volumes, so equal weights). */
function marketDay(s: Snap, name: string) {
  const vs = [rescaled(s.kalshi), rescaled(s.poly)].map((m) => m?.get(norm(name))).filter((v): v is number => v != null);
  return vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null;
}
function pollDay(s: Snap, name: string) {
  if (!s.polls) return null;
  const k = Object.keys(s.polls).find((n) => norm(n) === norm(name));
  return k ? s.polls[k] : null;
}
const series = (days: Snap[], tab: Tab, name: string) => days.map((s) => (tab === "markets" ? marketDay(s, name) : pollDay(s, name)));

/** The week's move from the history: the last day against the day a week before it (points). */
function weekMove(days: Snap[], tab: Tab, name: string) {
  const s = series(days, tab, name);
  const last = s.length - 1;
  const now = s[last], then = s[last - WEEK];
  return now == null || then == null ? null : now - then;
}

function spark(values: (number | null)[], color: string) {
  const pts = values.map((v, i) => [i, v] as const).filter((p): p is readonly [number, number] => p[1] != null);
  if (pts.length < 2) return "";
  const w = 300, h = 64, pad = 4;
  const lo = Math.min(...pts.map((p) => p[1])), hi = Math.max(...pts.map((p) => p[1]));
  const span = hi - lo || 1, n = values.length - 1 || 1;
  const xy = pts.map(([i, v]) => [pad + ((w - 2 * pad) * i) / n, h - pad - ((h - 2 * pad) * (v - lo)) / span]);
  const d = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");
  const [lx, ly] = xy[xy.length - 1];
  return `<svg class="sb-spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><path d="${d}" fill="none" stroke="${esc(color)}" stroke-width="2.5" vector-effect="non-scaling-stroke"/><rect x="${(lx - 3).toFixed(1)}" y="${(ly - 3).toFixed(1)}" width="6" height="6" fill="${esc(color)}"/></svg>`;
}

/** The top five's poll lines on one scale, the last 90 days of the history: the polls tab's small chart. */
function pollsChart(days: Snap[], names: string[]) {
  const span = days.slice(-90).filter((d) => d.polls);
  if (span.length < 2) return "";
  const w = 300, h = 96, pad = 5;
  const lines = names.map((n) => ({ n, v: span.map((d) => pollDay(d, n)) }));
  const all = lines.flatMap((l) => l.v).filter((v): v is number => v != null);
  if (!all.length) return "";
  const lo = Math.max(0, Math.floor(Math.min(...all) - 1)), hi = Math.ceil(Math.max(...all) + 1);
  const x = (i: number) => pad + ((w - 2 * pad) * i) / (span.length - 1);
  const y = (v: number) => h - pad - ((h - 2 * pad) * (v - lo)) / (hi - lo || 1);
  const paths = lines.map(({ n, v }) => {
    const d = v.map((p, i) => (p == null ? "" : `${i && v[i - 1] != null ? "L" : "M"}${x(i).toFixed(1)} ${y(p).toFixed(1)}`)).join("");
    return d ? `<path d="${d}" fill="none" stroke="${esc(meta(n).color)}" stroke-width="2" vector-effect="non-scaling-stroke"/>` : "";
  }).join("");
  return `<figure class="sb-chart"><svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="${L("Les cinq premiers dans la moyenne des sondages, sur trois mois", "The top five in the polling average, over three months")}">${paths}</svg>
    <figcaption class="sb-ax"><span>${fmtDate(span[0].date)}</span><span>${L("moyenne des sondages", "polling average")}</span><span>${fmtDate(span[span.length - 1].date)}</span></figcaption></figure>
    <a class="sb-all" href="#/sondages" data-cta="board_all_polls">${L("La courbe complète, la projection et les scénarios", "The full chart, the projection and the scenarios")}</a>`;
}

function moveHtml(d: number | null) {
  if (d == null) return `<span class="sb-d"></span>`;
  const r = Math.round(d * 10) / 10;
  const cls = r > 0 ? "up" : r < 0 ? "down" : "flat";
  const sign = r > 0 ? "▲" : "▼";
  const text = r === 0 ? L("stable", "flat") : `${sign} ${num(Math.abs(r))}`;
  const label = r === 0 ? L("stable sur 7 jours", "flat over 7 days") : L(`${r > 0 ? "plus" : "moins"} ${num(Math.abs(r))} point${Math.abs(r) >= 2 ? "s" : ""} en 7 jours`, `${r > 0 ? "up" : "down"} ${num(Math.abs(r))} pt over 7 days`);
  return `<span class="sb-d ${cls}" title="${label}"><span aria-hidden="true">${text}</span><span class="sr-only">${label}</span></span>`;
}

/** Wires the board: the first tab with the markets, the history when it comes, the tabs and the rows that open. */
export function mountBoard(root: HTMLElement, onTap: () => void) {
  const box = root.querySelector<HTMLElement>(".sb");
  const list = root.querySelector<HTMLElement>("#sb-list");
  const cap = root.querySelector<HTMLElement>("#sb-cap");
  const more = root.querySelector<HTMLElement>("#sb-more");
  if (!box || !list || !cap) return;
  let tab: Tab = "markets";
  let markets: Market[] | null = null, fetchedAt = "";
  let days: Snap[] = [];
  let open: string | null = null;

  const rows = (t: Tab): Row[] => {
    if (t === "markets") {
      if (!markets) return [];
      const odds = combineOdds(markets).filter((o) => o.win);
      return odds.map((o) => {
        const k = platformShare(odds, o, "kalshi"), p = platformShare(odds, o, "polymarket");
        const sub = [k != null ? `Kalshi ${num(k, 0)}` : "", p != null ? `Polymarket ${num(p, 0)}` : ""].filter(Boolean).join(", ");
        return { name: o.name, v: winShare(odds, o) ?? 0, sub };
      }).sort((a, b) => b.v - a.v).slice(0, TOP);
    }
    const last = [...days].reverse().find((s) => s.polls);
    if (!last?.polls) return [];
    return Object.entries(last.polls).map(([name, v]) => ({ name, v })).sort((a, b) => b.v - a.v).slice(0, TOP);
  };

  const caption = () => {
    if (tab === "markets") {
      const at = fetchedAt ? new Date(fetchedAt) : null, zone = { timeZone: "Europe/Paris" } as const;
      const when = at ? L(`, le ${at.toLocaleDateString("fr-FR", { day: "numeric", month: "long", ...zone })} à ${at.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", ...zone })}`, `, ${at.toLocaleDateString("en-GB", { day: "numeric", month: "long", ...zone })}, ${at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", ...zone })}`) : "";
      return `${L("Chances de victoire selon les marchés de paris Kalshi et Polymarket", "Chance of winning according to the Kalshi and Polymarket betting markets")}${when}. <a href="#/2027">${L("Méthode", "Method")}</a>`;
    }
    const last = [...days].reverse().find((s) => s.polls);
    return `${L("Moyenne des sondages du premier tour, en %", "First-round polling average, %")}${last ? `, ${L("au", "as of")} ${fmtDate(last.date)}` : ""}. <a href="#/sondages">${L("Tous les sondages", "Every poll")}</a>`;
  };

  const draw = () => {
    if (tab === "markets" && !markets) return; // the odds are still on their way: keep the rows waiting
    const rs = rows(tab);
    cap.innerHTML = caption();
    if (more) {
      more.innerHTML = tab === "polls" && rs.length ? pollsChart(days, rs.map((r) => r.name)) : "";
      more.hidden = !more.innerHTML;
    }
    if (!rs.length) {
      if (tab === "polls" && !days.length) return; // the history is still on its way: keep the rows waiting
      list.innerHTML = `<li class="sb-none">${tab === "markets" ? L("Les cotes n’ont pas pu être chargées.", "The odds could not be loaded.") : L("Les sondages n’ont pas pu être chargés.", "The polls could not be loaded.")} <a href="#/2027">${L("La course 2027", "The 2027 race")} →</a></li>`;
      return;
    }
    list.innerHTML = rs.map((r, i) => {
      const m = meta(r.name), c = m.color, slug = candidateSlug(r.name), on = open === r.name, id = `sb-x-${i}`;
      const move = days.length ? weekMove(days, tab, r.name) : null;
      const line = days.length ? spark(series(days.slice(-60), tab, r.name), c) : "";
      const first = days.length ? days[Math.max(0, days.length - 60)].date : "";
      const links = slug
        ? `<a href="#/candidat/${slug}" data-cta="board_candidate">${L("Sa fiche", "Their page")}</a><a href="#/programmes/${slug}" data-cta="board_programme">${L("Son programme", "Their programme")}</a>`
        : `<span class="sb-nolink">${L("Pas de fiche candidat sur le site", "No candidate page on the site")}</span>`;
      return `<li style="--c:${esc(c)}">
        <button type="button" class="sb-row" aria-expanded="${on}" aria-controls="${id}" data-name="${esc(r.name)}">
          <span class="sb-nm"><b>${r.name.endsWith(m.surname) ? `<span class="sb-first">${esc(r.name.slice(0, -m.surname.length))}</span>${esc(m.surname)}` : esc(r.name)}</b>${m.party ? `<small>${esc(m.party)}</small>` : ""}<span class="sb-chev" aria-hidden="true"></span></span>
          ${moveHtml(move)}
          <span class="sb-v">${num(r.v, tab === "markets" ? 0 : 1)}<small>%</small></span>
          <span class="sb-bar"><i style="width:${Math.min(100, r.v).toFixed(1)}%"></i></span>
        </button>
        <div class="sb-x" id="${id}"${on ? "" : " hidden"}>
          ${r.sub ? `<p class="sb-sub">${esc(r.sub)}</p>` : ""}
          ${line ? `${line}<p class="sb-ax"><span>${fmtDate(first)}</span><span>${tab === "markets" ? L("chances de victoire", "chance of winning") : L("intentions de vote", "voting intention")}</span><span>${fmtDate(days[days.length - 1].date)}</span></p>` : days.length ? "" : `<p class="sb-ax">${L("Chargement de la courbe…", "Loading the line…")}</p>`}
          <p class="sb-links">${links}</p>
        </div>
      </li>`;
    }).join("");
  };

  // the tabs: click, and the arrow keys between them (the tab pattern)
  const tabs = [...box.querySelectorAll<HTMLButtonElement>("[role=tab]")];
  const pick = (t: Tab, focus = false) => {
    if (t === tab) return;
    tab = t; open = null;
    for (const b of tabs) {
      const on = b.dataset.tab === t;
      b.setAttribute("aria-selected", String(on));
      b.tabIndex = on ? 0 : -1;
      if (on && focus) b.focus();
    }
    list.setAttribute("aria-labelledby", `sb-t-${t}`);
    draw();
    onTap();
    track("primary_cta_click", { action: t === "polls" ? "board_polls" : "board_markets" });
  };
  for (const b of tabs) {
    b.addEventListener("click", () => pick(b.dataset.tab as Tab));
    b.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      e.preventDefault();
      pick(tab === "markets" ? "polls" : "markets", true);
    });
  }
  // a row opens in place; one at a time
  list.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    if (t.closest("a")) return; // the links count themselves (views/hero-day.ts startHead: every [data-cta])
    const row = t.closest<HTMLButtonElement>(".sb-row");
    if (!row) return;
    const name = row.dataset.name!;
    open = open === name ? null : name;
    for (const r of list.querySelectorAll<HTMLButtonElement>(".sb-row")) {
      const on = r.dataset.name === open;
      r.setAttribute("aria-expanded", String(on));
      r.parentElement!.querySelector<HTMLElement>(".sb-x")!.hidden = !on;
    }
    onTap();
    if (open) track("primary_cta_click", { action: "board_row" });
  });

  const alive = () => document.body.contains(box);
  void loadMarkets()
    .then((d) => { markets = d.markets; fetchedAt = d.fetchedAt; })
    .catch(() => { markets = []; })
    .then(() => { if (alive()) draw(); });
  // party names and colours come with the polls (lib/candidates.ts): a board drawn before them is drawn again, or only
  // the candidates whose own file names a party would have one
  void loadPolls("2027").then((p) => { registerParties(p.parties); if (alive()) draw(); }).catch(() => {});
  // the history after the first paint: it is the heaviest file the board reads
  setTimeout(() => {
    void fetchJson<{ days: Snap[] }>("/data/daily/history.json")
      .then((h) => { days = h.days ?? []; })
      .catch(() => { days = []; })
      .then(() => { if (alive()) draw(); });
  }, 50);
}
