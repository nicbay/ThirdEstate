// Voting in 2027 (#/2027/voter): am I registered, the deadline, how to register, proxy votes, polling
// station, ID, voting from abroad. Every fact links to its official page (service-public.gouv.fr, Légifrance).
// Checked 13 Nov 2026 (proxy deadline: 22 Dec 2026, decree 2026-1137 of 9 December 2026). Every date comes from
// src/lib/election-clock.ts; the decree calling voters is not out yet, so the dates are "expected".
import "../styles/civic.css";
import { L, colon } from "../i18n";
import { CLOCK, DECREE, OTHER_CLOCK, dayMonth, twoDays } from "../lib/election-clock";

const SP = "https://www.service-public.gouv.fr/particuliers/vosdroits/";
const S = {
  check: `${SP}R51788`,
  registerOnline: `${SP}R16396`,
  register: `${SP}F1367`,
  sameYear: `${SP}F34240`,
  proxy: `${SP}F1604`,
  proxyDeadline: "https://www.service-public.gouv.fr/particuliers/actualites/A19184",
  maproc: "https://www.maprocuration.gouv.fr/",
  franceId: "https://france-identite.gouv.fr/actualite/procuration-de-vote-dematerialisee.html",
  id: `${SP}F1361`,
  abroad: `${SP}F16904`,
  consular: `${SP}R43248`,
  dates: "https://www.service-public.gouv.fr/particuliers/actualites/A15053",
  law: "https://www.legifrance.gouv.fr/loda/id/JORFTEXT000000684037",
};

const ext = (url: string, label: string) => `<a href="${url}" target="_blank" rel="noopener">${label}</a>`;
const src = (url: string, label: string) => `<p class="cv-src">Source${colon()}${ext(url, label)}</p>`;

/** The other dates being discussed (src/lib/election-clock.ts, ALTERNATIVE), while they are. */
const mayChange = (o: NonNullable<typeof OTHER_CLOCK>) => `<b>${L("Elles peuvent encore changer : ", "They may still change: ")}</b>${L(
  `le 20 décembre, le ministre de l’Intérieur a annoncé une décision « dans les jours qui viennent » sur un vote avancé d’une semaine, les ${twoDays(o.firstRound, o.secondRound, "fr")}. L’inscription se terminerait alors le ${dayMonth(o.registration, "fr")}. `,
  `on 20 December the interior minister said a decision would come within days on voting a week earlier, on ${twoDays(o.firstRound, o.secondRound, "en")}. Registration would then close on ${dayMonth(o.registration, "en")}. `,
)}<a href="https://www.franceinfo.fr/elections/la-decision-de-changer-les-dates-de-la-presidentielle-sera-prise-dans-les-jours-qui-viennent-selon-laurent-nunez_8337624.html" target="_blank" rel="noopener">franceinfo</a> · `;
/** A date of the clock in words: d("registration") → "12 mars", with the year: "12 mars 2027" */
const inWords = (iso: string, year = false) => L(dayMonth(iso, "fr", year), dayMonth(iso, "en", year));
/** A sentence that names dates, in both languages: ${d("firstRound")} inside the text of each */
const said = (fr: (d: (iso: string, year?: boolean) => string) => string, en: (d: (iso: string, year?: boolean) => string) => string) =>
  L(fr((iso, year) => dayMonth(iso, "fr", year)), en((iso, year) => dayMonth(iso, "en", year)));

export function renderVote(app: HTMLElement) {
  app.innerHTML = `
    <section class="page narrow cv-page">
      <div class="page-head">
        <p class="crumbs"><a href="#/2027">${L("Présidentielle 2027", "2027 presidential election")}</a></p>
        <p class="eyebrow">${L("Mode d’emploi", "How to")}</p>
        <h1>${L("Voter en 2027", "Voting in 2027")}</h1>
        <p class="dek">${L("Êtes-vous inscrit, jusqu’à quand pouvez-vous le faire, comment voter si vous êtes absent. L’essentiel en six points, chacun relié à la page officielle.", "Are you registered, how long you have to do it, how to vote if you’re away. The essentials in six points, each linked to the official page.")}</p>
      </div>

      <div class="cv-key" role="note">
        <div><span>${L("Inscription", "Registration")}</span><b>${inWords(CLOCK.registration, true)}</b></div>
        <div><span>${L("1er tour", "1st round")}</span><b>${inWords(CLOCK.firstRound, true)}</b></div>
        <div><span>${L("2d tour", "Runoff")}</span><b>${inWords(CLOCK.secondRound, true)}</b></div>
      </div>
      <p class="muted small cv-under">${DECREE ? said((d) => `Dates officielles, fixées par le décret de convocation des électeurs publié le ${d(DECREE!, true)}. `, (d) => `Official dates, set by the decree calling voters published on ${d(DECREE!, true)}. `) : said((d) => `Dates annoncées par le gouvernement ; elles seront officielles à la parution du décret de convocation, attendu au plus tard le ${d(CLOCK.decree, true)}. `, (d) => `Dates announced by the government; they become official when the decree calling voters is published, due by ${d(CLOCK.decree, true)} at the latest. `)}${OTHER_CLOCK ? mayChange(OTHER_CLOCK) : ""}<a href="#/2027/calendrier">${L("Tout le calendrier", "Full calendar")}</a></p>

      <div class="cv-grid">
        <article class="cv-card" id="inscrit">
          <p class="cv-num">1</p>
          <h2>${L("Suis-je inscrit ?", "Am I registered?")}</h2>
          <p>${L("Le service officiel vous le dit en une minute, avec votre commune et votre bureau de vote. Vérifiez même si vous avez déjà voté : un déménagement ou une radiation peut vous avoir fait sortir de la liste.", "The official service tells you in a minute, with your town and polling station. Check even if you’ve voted before: a move or a removal can take you off the list.")}</p>
          <a class="cv-cta" href="${S.check}" target="_blank" rel="noopener">${L("Vérifier mon inscription", "Check my registration")}</a>
          <p>${L("À 18 ans, vous êtes inscrit d’office si vous avez fait votre recensement citoyen à 16 ans.", "At 18 you are registered automatically if you did your citizen census (recensement) at 16.")}</p>
          ${src(S.check, L("Vérifier son inscription et son bureau de vote, service-public.gouv.fr", "Check your registration and polling station, service-public.gouv.fr"))}
        </article>

        <article class="cv-card" id="date-limite">
          <p class="cv-num">2</p>
          <h2>${said((d) => `Date limite : vendredi ${d(CLOCK.registration, true)}`, (d) => `Deadline: Friday ${d(CLOCK.registration, true)}`)}</h2>
          <p>${said((d) => `La règle : s’inscrire au plus tard le sixième vendredi avant le premier tour. Pour un premier tour le ${d(CLOCK.firstRound)}, c’est le ${d(CLOCK.registration)}. Elle vaut en ligne, en mairie et par courrier (le courrier doit être arrivé).`, (d) => `The rule: register by the sixth Friday before the first round. With a first round on ${d(CLOCK.firstRound)}, that’s ${d(CLOCK.registration)}. It applies online, at the town hall and by post (the letter must have arrived).`)}</p>
          <p>${L("Exceptions jusqu’au 10e jour avant le scrutin, en mairie ou par courrier : vous avez 18 ans après la date limite, vous déménagez pour raison professionnelle, vous êtes naturalisé ou retrouvez le droit de vote.", "Exceptions until the 10th day before the vote, at the town hall or by post: you turn 18 after the deadline, you move for work, you are naturalised or get your voting rights back.")}</p>
          ${src(S.sameYear, L("S’inscrire et voter la même année, service-public.gouv.fr", "Registering and voting in the same year, service-public.gouv.fr"))}
        </article>

        <article class="cv-card" id="inscription">
          <p class="cv-num">3</p>
          <h2>${L("S’inscrire", "How to register")}</h2>
          <ul class="cv-check">
            <li>${L("<b>En ligne</b> : ", "<b>Online</b>: ")}${ext(S.registerOnline, L("demande d’inscription", "registration request"))}${L(", avec une pièce d’identité et un justificatif de domicile de moins de 3 mois, numérisés.", ", with a scanned ID and proof of address less than 3 months old.")}</li>
            <li>${L("<b>En mairie</b> : avec les mêmes pièces et le formulaire cerfa n° 12669 (disponible sur place).", "<b>At the town hall</b>: with the same documents and form cerfa no. 12669 (available there).")}</li>
            <li>${L("<b>Par courrier</b> : le formulaire et les copies, envoyés à votre mairie.", "<b>By post</b>: the form and copies, sent to your town hall.")}</li>
          </ul>
          <p>${L("Vous avez déménagé ? Il faut vous réinscrire dans votre nouvelle commune.", "Moved house? You need to register again in your new town.")}</p>
          ${src(S.register, L("Listes électorales : première inscription, service-public.gouv.fr", "Electoral rolls: first registration, service-public.gouv.fr"))}
        </article>

        <article class="cv-card" id="procuration">
          <p class="cv-num">4</p>
          <h2>${L("Absent ? Votez par procuration", "Away? Vote by proxy")}</h2>
          <p>${L("Vous choisissez un électeur de confiance, qui vote à votre place dans <b>votre</b> bureau de vote. Il peut être inscrit dans une autre commune que vous.", "You choose a voter you trust, who votes for you at <b>your</b> polling station. They can be registered in a different town from you.")}</p>
          <ul class="cv-check">
            <li>${L("Faites la demande sur ", "Apply on ")}${ext(S.maproc, "Maprocuration")}${L(", puis validez-la en personne dans un commissariat ou une gendarmerie avec une pièce d’identité.", ", then confirm it in person at a police or gendarmerie station with ID.")}</li>
            <li>${L("Ou entièrement en ligne si vous avez une identité numérique certifiée ", "Or fully online if you have a certified digital identity with ")}${ext(S.franceId, "France Identité")}.</li>
            <li>${L("Ou avec le formulaire papier, déposé au commissariat, à la gendarmerie ou au tribunal.", "Or with the paper form, handed in at a police station, gendarmerie or court.")}</li>
          </ul>
          <p>${said((d) => `Date limite : <b>le vendredi avant chaque tour, à minuit</b>, soit le ${d(CLOCK.proxy1, true)} pour le premier tour et le ${d(CLOCK.proxy2)} pour le second, aux dates prévues. Mieux vaut la faire bien avant. Une procuration peut couvrir un tour, les deux tours, ou une durée jusqu’à un an. Une personne ne peut détenir qu’une seule procuration établie en France.`, (d) => `Deadline: <b>midnight on the Friday before each round</b>, so ${d(CLOCK.proxy1, true)} for the first round and ${d(CLOCK.proxy2)} for the runoff, on the expected dates. It is safer to do it well before. A proxy can cover one round, both rounds, or a period of up to a year. One person can hold only one proxy made in France.`)}</p>
          ${src(S.proxy, L("Vote par procuration, service-public.gouv.fr", "Voting by proxy, service-public.gouv.fr"))}
          ${src(S.proxyDeadline, L("Date limite des procurations (décret du 9 décembre 2026), service-public.gouv.fr", "Proxy deadline (decree of 9 December 2026), service-public.gouv.fr"))}
        </article>

        <article class="cv-card" id="bureau">
          <p class="cv-num">5</p>
          <h2>${L("Où et quand voter", "Where and when to vote")}</h2>
          <p>${L("Votre bureau de vote figure sur votre carte électorale et sur le service de vérification de l’inscription. Les bureaux ouvrent à 8 h et ferment à 19 h, jusqu’à 20 h au plus tard dans certaines villes selon l’arrêté du préfet.", "Your polling station is on your voter card and on the registration-check service. Polling stations open at 8 am and close at 7 pm, at 8 pm at the latest in some towns by prefectoral order.")}</p>
          <a class="cv-cta" href="${S.check}" target="_blank" rel="noopener">${L("Trouver mon bureau de vote", "Find my polling station")}</a>
          ${src(S.law, L("Loi n° 62-1292 du 6 novembre 1962, art. 3, II bis, Légifrance", "Law no. 62-1292 of 6 November 1962, art. 3, II bis, Légifrance"))}
        </article>

        <article class="cv-card" id="identite">
          <p class="cv-num">6</p>
          <h2>${L("La pièce d’identité à apporter", "What ID to bring")}</h2>
          <p>${L("Obligatoire dans les communes de 1 000 habitants et plus. L’original, pas une photo ni une copie.", "Required in towns of 1,000 inhabitants or more. The original, not a photo or a copy.")}</p>
          <ul class="cv-check">
            <li>${L("Carte d’identité ou passeport, valide ou périmé depuis moins de 5 ans", "ID card or passport, valid or expired less than 5 years ago")}</li>
            <li>${L("Permis de conduire en cours de validité", "Valid driving licence")}</li>
            <li>${L("Carte Vitale avec photo, carte d’invalidité ou mobilité inclusion avec photo, et quelques autres cartes officielles avec photo", "Carte Vitale with photo, disability or mobility card with photo, and a few other official photo cards")}</li>
          </ul>
          <p>${L("La carte électorale n’est pas obligatoire et ne remplace pas une pièce d’identité.", "The voter card is not required and does not replace an ID.")}</p>
          ${src(S.id, L("Papiers d’identité à présenter pour voter, service-public.gouv.fr", "ID documents to show when voting, service-public.gouv.fr"))}
        </article>

        <article class="cv-card" id="etranger">
          <p class="cv-num">+</p>
          <h2>${L("Vous vivez à l’étranger", "You live abroad")}</h2>
          <p>${L("Inscrivez-vous sur la liste électorale consulaire, en ligne (", "Register on the consular electoral roll, online (")}${ext(S.consular, L("registre des Français de l’étranger", "register of French nationals abroad"))}${L(") ou au consulat. Ensuite, deux façons de voter à la présidentielle : en personne, au bureau ouvert par votre ambassade ou consulat, ou par procuration. Le vote par internet ne s’applique pas à la présidentielle.", ") or at the consulate. Then two ways to vote in the presidential election: in person at the polling station set up by your embassy or consulate, or by proxy. Internet voting does not apply to the presidential election.")}</p>
          <p>${L(`Sur le continent américain, on vote le samedi : ${twoDays(CLOCK.eve1, CLOCK.eve2, "fr")}.`, `In the Americas, voting is on the Saturday: ${twoDays(CLOCK.eve1, CLOCK.eve2, "en")}.`)}</p>
          ${src(S.abroad, L("Vote d’un Français installé à l’étranger, service-public.gouv.fr", "Voting as a French national living abroad, service-public.gouv.fr"))}
        </article>
      </div>

      <section class="cv-sources card">
        <header class="card-head"><h2>${L("Sources", "Sources")}</h2></header>
        <ol>
          <li>${ext(S.dates, L("Les dates de l’élection présidentielle de 2027 sont annoncées", "The dates of the 2027 presidential election are announced"))} — Service-Public.gouv.fr, ${L("2 juillet 2026", "2 July 2026")}</li>
          <li>${ext(S.check, L("Vérifier son inscription électorale et son bureau de vote", "Check your registration and polling station"))} — Service-Public.gouv.fr</li>
          <li>${ext(S.register, L("Listes électorales : première inscription", "Electoral rolls: first registration"))} · ${ext(S.sameYear, L("S’inscrire et voter la même année", "Registering and voting in the same year"))} — Service-Public.gouv.fr</li>
          <li>${ext(S.proxy, L("Vote par procuration", "Voting by proxy"))} — Service-Public.gouv.fr · ${ext(S.maproc, "maprocuration.gouv.fr")}</li>
          <li>${ext(S.id, L("Élections : papiers d’identité à présenter pour voter", "Elections: ID to show when voting"))} — Service-Public.gouv.fr</li>
          <li>${ext(S.abroad, L("Vote d’un Français installé à l’étranger", "Voting as a French national abroad"))} — Service-Public.gouv.fr</li>
          <li>${ext(S.law, L("Loi n° 62-1292 du 6 novembre 1962 relative à l’élection du Président de la République", "Law no. 62-1292 of 6 November 1962 on the presidential election"))} — Légifrance</li>
        </ol>
        <p class="muted small">${L("Vérifié le 13 novembre 2026. En cas de doute, la page officielle fait foi.", "Checked 13 November 2026. If in doubt, the official page prevails.")}</p>
      </section>
    </section>`;
}
