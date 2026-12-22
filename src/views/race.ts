// 2027 front page: the state of the race in one headline and one strip, then the detail.
import { loadMarkets, loadPolls } from "../data";
import { infoTip } from "../lib/infotip";
import { L, fmtDate, getLang } from "../i18n";
import { candidateSlug, meta, registerParties, spectrumRank } from "../lib/candidates";
import { average, duelAverages, pollValue, pollsInWindow } from "../lib/polls";
import { combineOdds, platformShare, winShare } from "../lib/markets";
import { dec, pair100, pct, signed } from "../lib/format";
import { esc, safeUrl, safeColor } from "../util";
import { shiftDays } from "./home";
import { ELECTION_DAY, FIELD_DAYS, FIELD_MIN_POLLS, MARKET_WEIGHT, PRIMARY, REJECTION, P_RALLY, P_SHOCK, RALLY_SHARE, SETBACK_RUNOFF, SETBACK_SHARE, MOMENTUM_CAP, MOMENTUM_DAYS, MOMENTUM_TAU, type Forecast } from "../lib/forecast";
import { oddsSentence } from "../lib/scenario-odds";
import { lineChart } from "../lib/chart";
import { scenarioForecast } from "./forecast-chart";
import { fetchJson } from "../data";
import { loadCandidateIndex, type CandidateIndex } from "./candidate";

export async function renderRace(app: HTMLElement) {
  const [polls, markets, cindex] = await Promise.all([loadPolls("2027"), loadMarkets().catch(() => null), loadCandidateIndex().catch(() => null)]);
  registerParties(polls.parties);
  const latest = polls.firstRound[0]?.end ?? new Date().toISOString().slice(0, 10);
  const now = average(polls.firstRound, latest);
  // 30 days earlier, same average; minShare 0 so a candidate tested then is never missing a comparison point
  const before = new Map(average(polls.firstRound, shiftDays(latest, -30), undefined, 0).map((r) => [r.name, r.avg]));
  const top = now.slice(0, 10);
  const max = Math.max(...top.map((r) => r.avg), 1);
  // the five most tested, the most recently polled first: that is the one the campaign is about
  const duels = duelAverages(polls.secondRound).filter((d) => !d.stale).slice(0, 5).sort((a, b) => b.last.localeCompare(a.last));
  // the market card shows the same blended figure as the forecast: both platforms, volume-weighted, rescaled to 100
  const odds = combineOdds(markets?.markets ?? []).filter((o) => o.win);
  const platforms = [...new Set((markets?.markets ?? []).filter((m) => /^KXFRENCHPRES-/.test(m.id) || /^next french presidential election$/i.test(m.question.trim())).map((m) => m.platform))];
  const strip = now.filter((r) => r.avg >= 0.5).sort((a, b) => spectrumRank(a.name) - spectrumRank(b.name));
  const sum = strip.reduce((s, r) => s + r.avg, 0) || 1;
  const leader = now[0];
  const nPolls = pollsInWindow(polls.firstRound, latest).length;

  const fr = getLang() === "fr";
  const fc = scenarioForecast(polls, markets, []);
  const fav = fc.rows[0];
  const fem = (n: string) => /^(Marine|Christine|Ségolène|Marion|Nathalie|Valérie|Clémentine|Sandrine|Yaël|Élisabeth|Marie|Anne)\b/.test(n);
  const headline = fav
    ? getLang() === "fr"
      ? `${fav.name} ${fem(fav.name) ? "favorite" : "favori"}, ${pct(fav.win, 0)} de chances d’être ${fem(fav.name) ? "élue" : "élu"}`
      : `${fav.name} is the favourite, with a ${pct(fav.win, 0)} chance of winning`
    : leader
      ? L(`${leader.name} en tête des intentions de vote`, `${leader.name} leads first-round polling`)
      : L("Où en est la course", "Where the race stands");

  app.innerHTML = `
    <section class="page">
      <header class="page-head">
        <h1><span class="eyebrow">${L("Présidentielle 2027", "2027 presidential election")}<span class="sr-only"> : </span></span>${esc(headline)}</h1>
        <p class="dek">${L(
          `Notre prévision mêle deux lectures indépendantes : ${nPolls} sondages récents, passés dans 20 000 simulations des deux tours, et ce que parient les marchés prédictifs (Kalshi, Polymarket). À ${fc.daysToGo} jours du premier tour.`,
          `Our forecast blends two independent reads: ${nPolls} recent polls, run through 20,000 simulations of both rounds, and what prediction markets are betting (Kalshi, Polymarket). ${fc.daysToGo} days to the first round.`,
        )}</p>
      </header>

      ${forecastCard(fc)}

      <h2 class="sec-k">${L("Les sondages aujourd’hui, de gauche à droite", "The polls today, left to right")}</h2>
      <figure class="spectrum" style="margin:0" aria-label="${L("Intentions de vote, de gauche à droite", "Voting intention, left to right")}">
        <div class="spectrum-bar">${strip.map((r) => `<span style="flex:${r.avg};background:${meta(r.name).color}" data-tip="${esc(`${r.name}${meta(r.name).party ? ` (${meta(r.name).party})` : ""}\n${pct(r.avg)}`)}"></span>`).join("")}</div>
        <div class="spectrum-labels">${strip.map((r) => `<span style="flex:${r.avg}">${(100 * r.avg) / sum >= 6 ? `<b>${pct(r.avg)}</b>${esc(meta(r.name).surname)}` : ""}</span>`).join("")}</div>
        <div class="spectrum-axis"><span>${L("Gauche", "Left")}</span><span>${L("Droite", "Right")}</span></div>
      </figure>


      <div class="grid-2">
        <section class="card">
          <header class="card-head"><h2>${L("Tous les candidats testés", "Every candidate polled")}</h2><a href="#/sondages">${L("Évolution", "Trend")}</a></header>
          <p class="muted small">${L("Moyenne de chaque candidat dans les sondages où il figure, et son évolution sur 30 jours. Ils ne sont pas tous testés ensemble, le total dépasse donc 100 %.", "Each candidate’s average in the polls that include them, and the 30-day change. They aren’t all tested together, so the total exceeds 100%.")}</p>
          <ol class="bars">
            ${top
              .map((r) => {
                const m = meta(r.name);
                const prev = before.get(r.name);
                // the change is always shown when there is a figure 30 days back (a stable average reads "0,0")
                const delta = prev != null ? Math.round(10 * r.avg) / 10 - Math.round(10 * prev) / 10 : null;
                return `<li>
                  <div class="bar-label"><span>${who(r.name, cindex)} <span class="muted">${esc(m.party ?? "")}</span></span>
                  <span>${delta != null ? `<span class="${Math.abs(delta) < 0.05 ? "muted" : delta > 0 ? "up" : "down"}" title="${L("sur 30 jours", "over 30 days")}">${signed(delta)}</span> ` : `<span class="muted small">${L("nouveau", "new")}</span> `}<b>${pct(r.avg)}</b></span></div>
                  <div class="bar"><div style="width:${(100 * r.avg) / max}%;background:${m.color}"></div></div>
                </li>`;
              })
              .join("")}
          </ol>
        </section>

        <section class="card">
          <header class="card-head"><h2>${L("Ce que parient les marchés", "What the betting markets say")}</h2><a href="#/sondages#marches">${L("Tous les marchés", "All markets")}</a></header>
          ${
            odds.length
              ? `<p class="muted small">${fr
                  ? `Probabilité de victoire implicite, moyenne ${platforms.length > 1 ? `de ${platforms.map(esc).join(" et ")} pondérée par les montants échangés` : `de ${platforms.map(esc).join("")}`}, ramenée à 100 % (le chiffre « Marchés » de la prévision), ${fmtDate(markets!.fetchedAt)}.`
                  : `Implied chance of winning, ${platforms.length > 1 ? `${platforms.map(esc).join(" and ")} averaged by traded volume` : platforms.map(esc).join("")}, rescaled to 100% (the forecast’s “Markets” figure), ${fmtDate(markets!.fetchedAt)}.`}</p>
                 <ol class="bars">${odds
                   .slice(0, 7)
                   .map((o) => {
                     const v = winShare(odds, o) ?? 0;
                     const detail = (["kalshi", "polymarket"] as const).map((pl) => { const x = platformShare(odds, o, pl); return x == null ? "" : `${pl === "kalshi" ? "Kalshi" : "Polymarket"} ${pct(x, 0)}`; }).filter(Boolean).join(" · ");
                     return `<li><div class="bar-label"><span>${who(o.name, cindex)}${detail ? ` <span class="muted small">${detail}</span>` : ""}</span><b>${pct(v, 0)}</b></div><div class="bar"><div style="width:${v}%;background:${meta(o.name).color}"></div></div></li>`;
                   })
                   .join("")}</ol>`
              : `<p class="muted">${L("Données de marché indisponibles.", "Market data unavailable.")}</p>`
          }
        </section>
      </div>

      ${candidatesSection(now, cindex)}

      <div class="grid-2">
        <section class="card">
          <header class="card-head"><h2>${L("Les duels du second tour", "Runoff match-ups")}</h2><a href="#/sondages#second-tour">${L("Tous les duels", "All match-ups")}</a></header>
          <table class="table">
            <thead><tr><th>${L("Duel testé", "Match-up")}</th><th class="num">${L("Écart", "Margin")}</th><th class="num">${L("Sondages", "Polls")}</th></tr></thead>
            <tbody>${duels
              .map((d) => { const [rw, rl] = pair100(d.pw, d.pl); return `<tr><td><i class="dot" style="background:${meta(d.winner).color}"></i><b>${esc(meta(d.winner).surname)} ${rw}</b> – ${rl} ${esc(meta(d.loser).surname)}</td><td class="num">+${rw - rl}</td><td class="num muted">${d.total}</td></tr>`; })
              .join("")}</tbody>
          </table>
          <a class="button" href="#/simulateur">${L("Simuler un second tour", "Simulate a runoff")}</a>
        </section>

        <section class="card">
          <header class="card-head"><h2>${L("Derniers sondages", "Latest polls")}</h2><a href="#/sondages#liste">${L("Tous les sondages", "All polls")}</a></header>
          <table class="table">
            <thead><tr><th>${L("Institut", "Pollster")}</th><th>${L("Terrain", "Fieldwork")}</th><th>${L("Les trois premiers", "Top three")}</th></tr></thead>
            <tbody>${polls.firstRound
              .slice(0, 6)
              .map((p) => {
                const names = [...new Set(p.hyps.flatMap((h) => Object.keys(h)))];
                const top3 = names.map((n) => [n, pollValue(p, n)!] as const).sort((a, b) => b[1] - a[1]).slice(0, 3);
                return `<tr><td>${esc(p.pollster)}</td><td class="muted">${fmtDate(p.end)}</td><td>${top3.map(([n, v]) => `${esc(meta(n).surname)} ${dec(v, 0)}`).join(", ")}</td></tr>`;
              })
              .join("")}</tbody>
          </table>
        </section>
      </div>

      <nav class="doors" aria-label="${L("Rubriques", "Sections")}">
        <a class="door" href="#/resultats"><b>${L("Résultats passés", "Past results")}</b><span class="muted small">${L("Présidentielle 2022, législatives 2024 et l’écart avec les derniers sondages.", "The 2022 presidential and 2024 legislative elections, and how far off the final polls were.")}</span></a>
        <a class="door" href="#/assemblee"><b>${L("L’Assemblée nationale", "The National Assembly")}</b><span class="muted small">${L("Les 577 circonscriptions, leurs députés, leurs votes et leur profil.", "All 577 districts, their MPs, how they vote and who they are.")}</span></a>
        <a class="door" href="#/sources"><b>${L("Sources et méthode", "Sources and method")}</b><span class="muted small">${L("D’où viennent les chiffres et comment ils sont calculés.", "Where the numbers come from and how they’re calculated.")}</span></a>
      </nav>
      <p class="source">${L("Sondages compilés par Wikipédia (CC BY-SA)", "Polls compiled by Wikipedia (CC BY-SA)")}, <a href="${esc(safeUrl(polls.source))}" target="_blank" rel="noopener">${L("page source", "source page")}</a>, ${L("mis à jour le", "updated")} ${fmtDate(polls.fetchedAt)}.</p>
    </section>`;
  drawForecastTrend(app, fc);
  // the "Method" link (and #/2027#methode links) open the method box
  const md = app.querySelector<HTMLDetailsElement>("#methode");
  app.querySelectorAll('a[href="#/2027#methode"]').forEach((x) => x.addEventListener("click", () => md && (md.open = true)));
  if (md && location.hash.endsWith("#methode")) md.open = true;
}



/** The forecast: one chance per candidate, with the two sources it blends shown underneath. */
function forecastCard(fc: Forecast) {
  const fr = getLang() === "fr";
  const shown = fc.rows.filter((r) => r.win >= 0.5).slice(0, 9);
  const rest = fc.rows.length - shown.length;
  const fmt = (v: number) => (v < 1 ? "<1" : v > 99 ? ">99" : Math.round(v).toString());
  const fmtP = (v: number) => `${fmt(v)}${L(" %", "%")}`;
  const fav = fc.rows[0];
  const pair = fc.pairs[0];
  const sur = (n: string) => meta(n).surname;
  // e.g. "Les 34 % de Bardella : autant de chances que de recevoir au moins un as dans une main de cinq cartes."
  const odd = fav ? esc(oddsSentence(fav.win / 100, fr)).replace(/^./, (c) => c.toLowerCase()) : "";
  const pairWinner = pair ? (pair.aWins >= 50 ? pair.a : pair.b) : "";
  const pairPct = pair ? fmt(Math.max(pair.aWins, 100 - pair.aWins)) : "";
  const added = fc.added.map(esc).join(", ");
  const pr = fc.primary ?? { day: PRIMARY.rounds.at(-1)!, pHeld: 0, held: 0, winner: null, losers: [] as string[] }; // described even when it is only a scenario
  const ceil = Object.entries(fc.ceilings).sort((a, b) => b[1] - a[1]).map(([n, v]) => `${esc(meta(n).surname)} ${dec(v)} %`).join(", ");
  const PRIMARY_LINE_FR = pr ? ` Scénario « Primaire du centre » (proposée par Retailleau, pas actée, donc hors de la prévision) : d’ici le 7 février, ${PRIMARY.participants.map((n) => esc(meta(n).surname)).join(", ")} se rangent derrière le mieux placé dans les sondages de fin décembre${pr.winner ? ` (selon la tendance actuelle : ${esc(meta(pr.winner).surname)})` : ""} ; les autres se retirent et ${Math.round(100 * RALLY_SHARE)} % de leurs électeurs suivent. ${PRIMARY.rallyFrom.map((n) => esc(meta(n).surname)).join(", ")} n’y participe pas : seuls ${Math.round(100 * PRIMARY.rallyFromShare)} % de ses électeurs rejoignent le candidat désigné. S’il annonce qu’il y participe, ce scénario sera revu.` : "";
  const PRIMARY_LINE_EN = pr ? ` “Centre primary” scenario (proposed by Retailleau, not agreed, so outside the forecast): by 7 February ${PRIMARY.participants.map((n) => esc(meta(n).surname)).join(", ")} line up behind whoever is best placed in the end-of-December polls${pr.winner ? ` (on the current trend: ${esc(meta(pr.winner).surname)})` : ""}; the others withdraw and ${Math.round(100 * RALLY_SHARE)}% of their voters follow. ${PRIMARY.rallyFrom.map((n) => esc(meta(n).surname)).join(", ")} stays out: only ${Math.round(100 * PRIMARY.rallyFromShare)}% of his voters join the chosen candidate. If he announces he’ll take part, this scenario will be redone.` : "";
  const CEIL_FR = ceil ? ` Plafonds : un candidat peut gagner au plus la moitié du chemin entre son score actuel et l’électorat qui n’exclut pas de voter pour lui (${REJECTION.poll.pollster} pour ${REJECTION.poll.sponsor}, ${fmtDate(REJECTION.poll.fieldwork[1])}) : ${ceil}. Les scores de tous les candidats font toujours 100 %.` : "";
  const CEIL_EN = ceil ? ` Ceilings: a candidate can gain at most half the way from today’s score to the electorate that doesn’t rule out voting for them (${REJECTION.poll.pollster} for ${REJECTION.poll.sponsor}, ${fmtDate(REJECTION.poll.fieldwork[1])}): ${ceil}. All candidates’ scores always add up to 100%.` : "";
  return `<section class="card forecast" id="prevision">
    <header class="card-head"><h2>${L("Qui sera élu en 2027 ?", "Who will win in 2027?")}${infoTip(L("La chance de chaque candidat d’être élu : les sondages récents passés dans 20 000 élections simulées, mêlés aux prix des marchés prédictifs (Kalshi, Polymarket). « Sondages » et « Marchés » montrent chaque source seule ; « au second tour », la chance de s’y qualifier.", "Each candidate’s chance of being elected: recent polls run through 20,000 simulated elections, blended with prediction-market prices (Kalshi, Polymarket). “Polls” and “Markets” show each source alone; “reaches runoff” is the chance of making the second round."), L("Comment lire ces chances", "How to read these chances"))}</h2><a href="#/2027#methode">${L("Méthode", "Method")}</a></header>
    <div class="fc-grid">
      <ol class="fc-rows">${shown
        .map((r) => {
          const c = meta(r.name).color;
          const party = meta(r.name).party;
          return `<li>
            <div class="fc-name"><i class="dot" style="background:${c}"></i><b>${who(r.name, null)}</b>${party ? ` <span class="muted small">${esc(party)}</span>` : ""}</div>
            <div class="fc-pct"><strong>${fmt(r.win)}</strong><span>%</span></div>
            <div class="fc-bar"><div style="width:${r.win.toFixed(1)}%;background:${c}"></div></div>
            <div class="fc-src small muted">${L("Chances selon les sondages", "Chances from polls")} <b>${r.polls ? `${fmtP(r.polls.win)}` : L("non testé", "not polled")}</b> · ${L("selon les marchés", "from markets")} <b>${r.markets?.win != null ? `${fmtP(r.markets.win)}` : "–"}</b>${r.qualify != null ? ` · ${L("au second tour", "reaches runoff")} <b>${fmtP(r.qualify)}</b>` : ""}</div>
          </li>`;
        })
        .join("")}</ol>
      <aside class="fc-side">
        ${fav && odd ? `<p class="fc-odd">${fr ? `Les ${Math.round(fav.win)} % de ${esc(sur(fav.name))} : ${odd}` : `${esc(sur(fav.name))}’s ${Math.round(fav.win)}%: ${odd}`}</p>` : ""}
        ${pair ? `<p class="mine-k">${L("Le second tour le plus probable", "The most likely runoff")}</p><p class="fc-pair"><b>${esc(sur(pair.a))} – ${esc(sur(pair.b))}</b><br><span class="muted small">${fr ? `${Math.round(pair.p)} % des simulations ; ${esc(sur(pairWinner))} l’emporte dans ${pairPct} % d’entre elles.` : `${Math.round(pair.p)}% of simulations; ${esc(sur(pairWinner))} wins ${pairPct}% of them.`}</span></p>` : ""}
        <p class="mine-k">${L("Pourquoi deux sources", "Why two sources")}</p>
        <p class="small">${L("Les sondages disent comment les Français voteraient aujourd’hui si ces candidats se présentaient. Les marchés ajoutent ce que les sondages ne voient pas : qui se présentera vraiment, les procès, les retraits. Quand les deux divergent, c’est une information.", "Polls say how people would vote today if these candidates ran. Markets add what polls can’t see: who will actually stand, trials, withdrawals. When the two disagree, that is information.")}</p>
        <a class="button" href="#/simulateur">${L("Faire votre propre scénario", "Build your own scenario")}</a>
      </aside>
    </div>
    ${rest > 0 ? `<p class="muted tiny">${L(`${rest} autres noms sous 0,5 % de chances.`, `${rest} other names below a 0.5% chance.`)}</p>` : ""}
    <div class="fc-trend" id="fc-trend" hidden>
      <div class="fc-trend-head"><h3>${L("La prévision, jour après jour", "The forecast, day by day")}</h3>
        <div class="small-tabs" role="group" aria-label="${L("Série", "Series")}"><button type="button" data-fcs="win" aria-pressed="true">${L("Prévision", "Forecast")}</button><button type="button" data-fcs="polls" aria-pressed="false">${L("Sondages seuls", "Polls only")}</button><button type="button" data-fcs="markets" aria-pressed="false">${L("Marchés seuls", "Markets only")}</button></div></div>
      <div id="fc-chart"></div>
      <p class="muted tiny" id="fc-trend-note"></p>
    </div>
    <details class="fc-method" id="methode">
      <summary>${L("Comment la prévision est calculée", "How the forecast works")}</summary>
      <ol class="small">
        <li>${fr
          ? `<b>Sondages.</b> Point de départ : dans chacun des ${fc.nLineupPolls} sondages des trois dernières semaines, la liste la plus proche des candidats déclarés, moyennée et ramenée à 100 %. Un nouveau nom entre dans le modèle dès que ${FIELD_MIN_POLLS} sondages des ${FIELD_DAYS} derniers jours l’ont testé aux côtés des principaux candidats, pas à la place de l’un d’eux (Riner et Lagarde entreront ainsi ; Hollande, testé à la place de Glucksmann, non)${added ? `, plus ${added}, que les marchés jugent crédible${fc.added.length > 1 ? "s" : ""}, à sa moyenne dans les sondages où il figure ; ses points sont pris aux candidats les plus proches politiquement` : ""}.`
          : `<b>Polls.</b> Starting point: in each of the ${fc.nLineupPolls} polls of the last three weeks, the line-up closest to the declared candidates, averaged and scaled to 100%. A new name joins the model once ${FIELD_MIN_POLLS} polls in the last ${FIELD_DAYS} days have tested them alongside the main candidates, not in place of one (Riner and Lagarde will join this way; Hollande, tested in place of Glucksmann, won’t)${added ? `, plus ${added}, whom the markets rate as credible, at their average in the polls that test them, with the points taken from the politically closest candidates` : ""}.`}</li>
        <li>${fr
          ? `<b>20 000 simulations.</b> À chaque tirage, chaque candidat reçoit une erreur de sondage aléatoire : une part commune à sa famille politique (σ = 1,5 point) et une part propre (σ = ${dec(fc.sd1)} points à ${fc.daysToGo} jours ; elle se resserre jusqu’à 2 points la veille). Les deux premiers vont au second tour.`
          : `<b>20,000 simulations.</b> In each draw every candidate gets a random polling error: a part shared with their political family (σ = 1.5 pts) and their own part (σ = ${dec(fc.sd1)} pts at ${fc.daysToGo} days out, narrowing to 2 pts on the eve). The top two go to the runoff.`}</li>
        <li>${fr
          ? `<b>Second tour.</b> Le score attendu vient des sondages de second tour pour ce duel s’ils existent, sinon du duel sondé le plus proche (même adversaire, candidat de la même famille), corrigé de l’écart que voit le modèle de reports de voix selon la proximité politique, dont les taux sont ajustés pour reproduire au mieux les duels réellement sondés (aujourd’hui : ${fc.affinity.map((a) => pct(100 * a, 0)).join(" / ")} des voix vont à un candidat de la même famille / à 1, 2, 3, 4 crans). On y ajoute une erreur (σ = ${dec(fc.sd2)} points aujourd’hui) : les duels sondés avant le premier tour se trompent souvent de beaucoup.`
          : `<b>Runoff.</b> The expected score comes from runoff polls for that pairing when they exist, otherwise from the closest polled match-up (same opponent, a candidate of the same family), corrected by the gap seen by a vote-transfer model based on political proximity, its rates fitted to reproduce the match-ups pollsters did test (today: ${fc.affinity.map((a) => pct(100 * a, 0)).join(" / ")} of voters go to a candidate of the same family / 1, 2, 3, 4 steps away). An error is added (σ = ${dec(fc.sd2)} pts today): runoff polls taken before the first round often miss by a lot.`}</li>
        <li>${L(
          "<b>Marchés.</b> Les cotes « vainqueur » de Kalshi et Polymarket, ramenées à 100 % pour retirer la marge des plateformes, puis moyennées en pondérant par les montants échangés.",
          "<b>Markets.</b> Kalshi and Polymarket “winner” prices, rescaled to 100% to remove the platforms’ margin, then averaged weighted by traded volume.",
        )}</li>
        <li>${fr
          ? `<b>Mélange.</b> ${Math.round(100 * (1 - MARKET_WEIGHT))} % sondages, ${Math.round(100 * MARKET_WEIGHT)} % marchés. Un nom que seuls les marchés couvrent (non testé par les instituts) ne garde que la moitié « marchés ». Premier tour le ${fmtDate(ELECTION_DAY)} (date retenue en Conseil des ministres le 1er juillet 2026, officialisée par le décret de convocation).`
          : `<b>Blend.</b> ${Math.round(100 * (1 - MARKET_WEIGHT))}% polls, ${Math.round(100 * MARKET_WEIGHT)}% markets. A name only the markets cover (not tested by pollsters) keeps only the markets half. First round on ${fmtDate(ELECTION_DAY)} (chosen at the Council of Ministers on 1 July 2026, made official by the convening decree).`}</li>
        <li>${fr
          ? `<b>Ce que les sondages ne voient pas.</b> Chaque campagne simulée peut aussi contenir : un élan qui s’essouffle (la pente des ${MOMENTUM_DAYS} derniers jours continue en s’amortissant : environ ${MOMENTUM_TAU} jours de cette pente d’ici le vote, surtout dans les premières semaines, ${MOMENTUM_CAP} points au plus) ; un cygne noir pour un grand candidat tiré au hasard, dans n’importe quel camp (${Math.round(100 * P_SHOCK)} % des campagnes : Balladur, Fillon et Pécresse se sont effondrés dans trois des cinq dernières présidentielles) ; un ralliement tardif d’un camp derrière son mieux placé (${Math.round(100 * P_RALLY)} % des campagnes, par camp) ; des erreurs à queue épaisse (un tirage sur dix est deux fois plus large).${CEIL_FR}${PRIMARY_LINE_FR}`
          : `<b>What polls don’t see.</b> Each simulated campaign can also include: fading momentum (the last ${MOMENTUM_DAYS} days’ slope carries on but dies away: about ${MOMENTUM_TAU} days’ worth of it by the vote, mostly in the first weeks, ${MOMENTUM_CAP} points at most); a black swan for one big candidate picked at random, from any camp (${Math.round(100 * P_SHOCK)}% of campaigns: Balladur, Fillon and Pécresse collapsed in three of the last five presidential elections); a late rally of a camp behind its best-placed candidate (${Math.round(100 * P_RALLY)}% of campaigns, per camp); fat-tailed errors (one draw in ten is twice as wide).${CEIL_EN}${PRIMARY_LINE_EN}`}</li>
        <li>${fr
          ? `<b>Scénarios.</b> Sur la page d’accueil et celle des sondages, des boutons « Et si… ? », combinables (ceux qui se contredisent sont grisés), relancent les 20 000 simulations avec un autre point de départ : le centre et la droite (ou la gauche) se rassemblent derrière leur candidat le mieux placé, qui récupère ${Math.round(100 * RALLY_SHARE)} % des voix des autres ; Le Pen remplacée par Bardella, au niveau que lui donnent les sondages qui le testent ; ou un cygne noir, de même taille pour chaque camp et calqué sur ceux de la vie politique française : ${Math.round(100 * SETBACK_SHARE)} % des voix du premier tour en moins (Fillon a perdu environ un quart de son score entre décembre 2016 et le vote, Balladur près de 40 % en 1995, Pécresse plus des deux tiers en 2022), réparties entre les candidats les plus proches, et ${SETBACK_RUNOFF} points en moins dans chaque duel. Un chiffre de scénario vient du seul modèle des sondages : les marchés ne peuvent pas être recalculés pour un monde imaginé. La zone colorée du graphique montre où le score du premier tour a 8 chances sur 10 de tomber.`
          : `<b>Scenarios.</b> On the homepage and the polls page, “What if…?” buttons, which combine (clashing ones are greyed out), re-run the 20,000 simulations from a different starting point: the centre and right (or the left) rally behind their best-placed candidate, who takes ${Math.round(100 * RALLY_SHARE)}% of the others’ votes; Le Pen replaced by Bardella, at the level the polls that test him give him; or a black swan, the same size for every camp and based on past ones in French political life: ${Math.round(100 * SETBACK_SHARE)}% of the first-round vote lost (Fillon lost about a quarter of his score between December 2016 and the vote, Balladur nearly 40% in 1995, Pécresse over two thirds in 2022), shared among the closest candidates, and ${SETBACK_RUNOFF} points lost in every runoff. A scenario figure comes from the polls model alone: markets can’t be re-priced for an imagined world. The chart’s shaded area shows where the first-round score has an 8-in-10 chance of landing.`}</li>
      </ol>
      <p class="small muted">${L("Les tailles d’erreur sont un jugement, pas une estimation tirée des présidentielles passées (trop peu nombreuses pour être ajustées). Ce n’est pas une prédiction certaine : un candidat à 70 % perd trois fois sur dix. Information, pas incitation à parier.", "Error sizes are a judgement, not estimated from past presidential elections (too few to fit). This isn’t a certainty: a candidate at 70% loses three times in ten. Information, not an invitation to bet.")}</p>
    </details>
  </section>`;
}

interface FcDay { date: string; live: boolean; sources: string[]; rows: { name: string; win: number; polls: number | null; markets: number | null }[] }
/** The forecast over time (public/data/forecast/history.json, written daily by scripts/forecast-history.ts). */
async function drawForecastTrend(app: HTMLElement, fc: Forecast) {
  const h = await fetchJson<{ days: FcDay[] }>("/data/forecast/history.json").catch(() => null);
  const box = app.querySelector<HTMLElement>("#fc-trend");
  if (!h || !box || h.days.length < 2) return;
  // the chart ends on today's forecast, the very figures in the headline and the card above: the history file is
  // written once a day, with that day's market prices, so its last point can lag the live page by a few points
  const today = new Date().toISOString().slice(0, 10);
  const live: FcDay = { date: today, live: true, sources: [], rows: fc.rows.map((r) => ({ name: r.name, win: r.win, polls: r.polls?.win ?? null, markets: r.markets?.win ?? null })) };
  const recorded = h.days.at(-1)!;
  h.days = [...h.days.filter((d) => d.date < today), live];
  box.hidden = false;
  const last = h.days.at(-1)!;
  const names = last.rows.slice(0, 6).map((r) => r.name);
  const draw = (key: "win" | "polls" | "markets") => {
    app.querySelector("#fc-chart")!.innerHTML = lineChart(
      names.map((n) => ({
        name: n, label: meta(n).surname, color: meta(n).color,
        // missing from a day's top rows = under 0.5 % (0); no poll or market figure = a gap
        line: h.days.flatMap((d) => { const r = d.rows.find((x) => x.name === n); const v = r ? r[key] : key === "win" ? 0 : null; return v == null ? [] : [{ date: d.date, value: v }]; }),
      })),
      { height: 300, yMax: 100 },
    );
    box.querySelectorAll<HTMLButtonElement>("[data-fcs]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.fcs === key)));
  };
  box.querySelectorAll<HTMLButtonElement>("[data-fcs]").forEach((b) => b.addEventListener("click", () => draw(b.dataset.fcs as "win" | "polls" | "markets")));
  draw("win");
  const firstLive = h.days.find((d) => d.live)?.date;
  const back = h.days.filter((d) => !d.live);
  const kalshiOnly = back.filter((d) => !d.sources.includes("Polymarket")).length;
  app.querySelector("#fc-trend-note")!.textContent = [
    L(`Chance de victoire, en %, chaque jour depuis le ${fmtDate(h.days[0].date)} ; le dernier point est la prévision d’aujourd’hui (${fmtDate(today)}), celle affichée plus haut.`, `Chance of winning, %, every day since ${fmtDate(h.days[0].date)}; the last point is today’s forecast (${fmtDate(today)}), the one shown above.`),
    recorded.date < today ? L(`Dernier relevé enregistré : ${fmtDate(recorded.date)}.`, `Last recorded day: ${fmtDate(recorded.date)}.`) : "",
    back.length && firstLive ? L(`Avant le ${fmtDate(firstLive)}, la prévision est reconstituée : le même modèle rejoué jour par jour avec les sondages connus ce jour-là et le cours de clôture des marchés${kalshiOnly ? ` (Kalshi seul ${kalshiOnly > 1 ? `${kalshiOnly} jours` : "un jour"}, faute de cours Polymarket)` : ""}.`, `Before ${fmtDate(firstLive)} the forecast is reconstructed: the same model replayed day by day with the polls known that day and each market's closing price${kalshiOnly ? ` (Kalshi only on ${kalshiOnly > 1 ? `${kalshiOnly} days` : "one day"} with no Polymarket price)` : ""}.`) : "",
    L("Ensuite, enregistrée chaque jour.", "From then on, recorded daily."),
  ].filter(Boolean).join(" ");
}

/** A name, linked to the candidate's page (#/candidat/<slug>) when there is a candidate file for it. */
function who(name: string, idx: CandidateIndex | null) {
  const slug = idx?.candidates.find((c) => c.pollName === name)?.slug ?? candidateSlug(name);
  return slug ? `<a href="#/candidat/${esc(slug)}">${esc(name)}</a>` : esc(name);
}

/** "Les candidats": one card per name in the polling average (the same set as every number above), linking to its
 *  page; then anyone with a candidate file who is missing from the average (not polled lately), so every file is reachable. */
function candidatesSection(rows: { name: string; avg: number }[], idx: CandidateIndex | null) {
  const by = new Map((idx?.candidates ?? []).map((c) => [c.pollName, c]));
  const inAvg = new Set(rows.map((r) => r.name));
  const extra = (idx?.candidates ?? []).filter((c) => !inAvg.has(c.pollName)).sort((a, b) => spectrumRank(a.pollName) - spectrumRank(b.pollName));
  const card = (name: string, v: string, note = "") => {
    const m = meta(name);
    const c = by.get(name);
    const inner = `${c?.photo ? `<img src="${esc(safeUrl(c.photo))}" alt="" width="64" height="64" loading="lazy" referrerpolicy="no-referrer">` : `<span class="cand-noimg" aria-hidden="true"></span>`}
      <span class="cand-card-t"><b>${esc(c?.name ?? name)}</b><span class="muted small">${esc(c ? L(c.party.fr, c.party.en) : m.party ?? "")}</span></span>
      <span class="cand-card-v">${v}</span>${note}`;
    return `<li style="--c:${safeColor(m.color)}">${c ? `<a class="cand-card" href="#/candidat/${esc(c.slug)}">${inner}</a>` : `<div class="cand-card">${inner}<span class="muted tiny">${L("Fiche à venir", "Page coming")}</span></div>`}</li>`;
  };
  return `<section class="card" id="candidats">
    <header class="card-head"><h2>${L("Les candidats", "The candidates")}</h2><a href="#/sondages">${L("Sondages", "Polls")}</a></header>
    <p class="muted small">${L("Chaque personne testée dans les sondages récents (celles qui comptent dans la moyenne). Sa page réunit sondages et prévision, programme, votes au Parlement, actualité, patrimoine déclaré, condamnations, candidatures, argent public perçu et parcours, chaque ligne sourcée.", "Everyone tested in recent polls (those in the average). Each page gathers polls and forecast, manifesto, votes in Parliament, news, declared assets, convictions, elections contested, public money received and career, every line sourced.")}</p>
    <ul class="cand-cards">${rows.map((r) => card(r.name, pct(r.avg))).join("")}</ul>
    ${extra.length ? `<h3 class="cand-h3">${L("Pas dans la moyenne récente", "Not in the recent average")}</h3>
    <ul class="cand-cards">${extra.map((c) => card(c.pollName, "–", `<span class="muted tiny">${L("pas testé ces trois dernières semaines", "not polled in the last three weeks")}</span>`)).join("")}</ul>` : ""}
  </section>`;
}
