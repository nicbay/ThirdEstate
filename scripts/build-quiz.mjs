// The "Qui vous ressemble ?" quiz (#/quiz): a compact dataset so the page never downloads the 574 vote files.
//
//   npm run build:quiz                  writes public/data/an/quiz.json (runs after sync:an and sync:interventions)
//   node scripts/build-quiz.mjs --rank  lists candidate votes, most divisive first (optional regex on the title, count)
//                                       e.g. node scripts/build-quiz.mjs --rank "ensemble" 60
//
// How the questions were chosen: --rank scores every public vote by participation × divergence between the
// groups (weighted standard deviation of each group's (pour − contre) / votes cast). From the top of that list,
// one or two votes per subject were picked by hand (final votes or the key article/amendment), so that the
// winning side varies: left against the rest, the right and the RN against the rest, government against
// opposition, and votes that cut across blocs (pensions, doctors, ZFE). Each is rewritten as a short proposal
// one can be for or against, with a neutral line on what it changes; the wording describes what the text does, not
// what its sponsors or opponents call it. When the recorded vote was on deleting the text (`inv`), positions are flipped so that
// "Pour" always means for the proposal in the question.
//
// Each run of the quiz draws its own questions in the browser (src/views/quiz.ts): this file is the pool.
// Output (public/data/an/quiz.json):
//   questions[]  id, scrutin number, date, theme, fr/en question + context, official result
//   themes[]     the 17 speech themes (same order as interventions/summary.json)
//   groups{}     per group: name, colour, size, line (one char per question: P/C/A/-), cohesion %, theme ranks
//   mps[]        [id, name, group, département, positions (P/C/A/-), theme ranks (0–9 per theme or ""), top words]
// Theme ranks: where the MP (or group) stands among all MPs (groups) by share of their speeches on that theme,
// 0 = least, 9 = most. MPs with fewer than 10 classified speeches get "".
import { readFile, readdir, writeFile } from "node:fs/promises";

const AN = new URL("../public/data/an/", import.meta.url);
const readJson = async (u) => JSON.parse(await readFile(u, "utf8"));

/** The curated questions, in the order the quiz asks them. fr/en: [the proposal, one line on what it changes].
 *  A proposal is a short sentence one can be for or against, in everyday words; the line under it says how things
 *  stand today or what the text does, never who defends it. */
const QUESTIONS = [
  {
    id: "retraites", hook: true, n: 3684, theme: "travail",
    fr: ["Suspendre jusqu’en 2028 la réforme qui repousse la retraite à 64 ans", "Cette réforme de 2023 relève l’âge de départ par étapes, de 62 à 64 ans. La suspension a été votée fin 2025 : l’âge est resté à 62 ans et 9 mois."],
    en: ["Pause until 2028 the reform that pushes retirement back to 64", "This 2023 reform raises the retirement age in steps, from 62 to 64. The pause was voted at the end of 2025: the age has stayed at 62 years and 9 months."],
  },
  {
    id: "fin-de-vie", hook: true, n: 2107, theme: "sante",
    fr: ["Autoriser l’aide à mourir pour les adultes atteints d’une maladie grave et incurable", "Le malade doit en faire la demande lui-même et remplir plusieurs conditions, vérifiées par des médecins. Ce vote est le premier de l’Assemblée sur le texte, en mai 2025."],
    en: ["Allow assisted dying for adults with a serious and incurable illness", "Patients must ask for it themselves and meet several conditions, checked by doctors. This was the Assembly’s first vote on the bill, in May 2025."],
  },
  {
    id: "mayotte", n: 1308, theme: "immigration",
    fr: ["À Mayotte, durcir l’accès à la nationalité française des enfants nés de parents étrangers", "Les deux parents doivent désormais vivre légalement en France depuis plus d’un an à la naissance. Avant 2025, trois mois suffisaient, pour un seul des deux."],
    en: ["In Mayotte, make it harder for children born to foreign parents to become French", "Both parents must now have lived legally in France for over a year at the birth. Before 2025, three months was enough, for one of them."],
  },
  {
    id: "zucman", hook: true, n: 881, theme: "budget",
    fr: ["Faire payer chaque année au moins 2 % d’impôt sur les fortunes de plus de 100 millions d’euros", "C’est la « taxe Zucman ». L’Assemblée l’a votée en février 2025, le Sénat l’a rejetée en juin."],
    en: ["Make fortunes above €100 million pay at least 2% in tax every year", "This is the “Zucman tax”. The Assembly passed it in February 2025; the Senate rejected it in June."],
  },
  {
    id: "duplomb", n: 2957, theme: "agriculture",
    fr: ["Alléger les règles des agriculteurs sur les pesticides, l’eau et les grands élevages", "C’est la loi Duplomb de 2025. Elle permettait aussi le retour, par dérogation, d’un insecticide interdit ; le Conseil constitutionnel a annulé ce point."],
    en: ["Ease the rules on farmers for pesticides, water and large livestock farms", "This is the 2025 “Duplomb law”. It also let a banned insecticide back in by waiver; the Constitutional Council struck that part down."],
  },
  {
    id: "legitime-defense", n: 7987, theme: "securite",
    fr: ["Présumer que les policiers et les gendarmes en service agissent en légitime défense", "Aujourd’hui, l’enquête doit établir que l’usage de la force était nécessaire et proportionné. Avec ce texte, ce serait à l’accusation de prouver le contraire."],
    en: ["Presume that police officers and gendarmes on duty act in self-defence", "Today, the investigation must establish that the use of force was necessary and proportionate. Under this bill, the prosecution would have to prove it was not."],
  },
  {
    id: "ukraine", n: 988, theme: "international",
    fr: ["Renforcer l’aide de la France et de l’Union européenne à l’Ukraine", "L’Assemblée exprimait ici un souhait, en mars 2025 : ce vote n’oblige pas le gouvernement."],
    en: ["Step up French and European Union aid to Ukraine", "Here the Assembly was stating a wish, in March 2025: the vote does not bind the government."],
  },
  {
    id: "zfe", hook: true, n: 8613, theme: "ecologie", inv: true,
    fr: ["Supprimer les zones à faibles émissions (ZFE)", "Dans plusieurs grandes villes, elles interdisent la circulation aux véhicules les plus polluants, selon leur vignette Crit’Air."],
    en: ["Scrap low-emission zones (ZFE)", "In several large cities, they keep the most polluting vehicles off the road, based on their Crit’Air sticker."],
  },
  {
    id: "medecins", hook: true, n: 1214, theme: "sante",
    fr: ["Empêcher les médecins de s’installer là où il y en a déjà beaucoup, sauf pour remplacer un départ", "Aujourd’hui, un médecin libéral s’installe où il veut. Le but du texte : mieux les répartir, face aux déserts médicaux."],
    en: ["Stop doctors setting up where there are already many, unless they replace one who leaves", "Today, self-employed doctors set up wherever they like. The bill’s aim: to spread them out better, given the areas short of doctors."],
  },
  {
    id: "sejour-irregulier", n: 3261, theme: "immigration", inv: true,
    fr: ["Refaire du séjour sans papiers un délit, puni d’une amende", "Ce délit a été supprimé en 2012. Aujourd’hui, une personne sans papiers peut être expulsée, mais elle n’est pas condamnée pour cela seul."],
    en: ["Make living in France without papers an offence again, punished by a fine", "This offence was abolished in 2012. Today, someone without papers can be deported, but is not convicted for that alone."],
  },
  {
    id: "arcelormittal", n: 4438, theme: "economie",
    fr: ["Nationaliser ArcelorMittal France, le premier producteur d’acier du pays", "L’État rachèterait l’entreprise, qui appartient à un groupe mondial et a annoncé des suppressions de postes en 2025."],
    en: ["Nationalise ArcelorMittal France, the country’s largest steelmaker", "The state would buy the company, which belongs to a global group and announced job cuts in 2025."],
  },
  {
    id: "corse", n: 7454, theme: "institutions",
    fr: ["Donner à la Corse un statut d’autonomie, inscrit dans la Constitution", "L’île resterait dans la République et pourrait adapter certaines lois. Il faut encore l’accord du Sénat, puis celui du Congrès ou un référendum."],
    en: ["Give Corsica autonomous status, written into the Constitution", "The island would stay in the Republic and could adapt some laws. It still takes the Senate’s agreement, then the Congress’s or a referendum."],
  },
  {
    id: "energie", n: 2653, theme: "ecologie",
    fr: ["Relancer le nucléaire et geler les nouveaux projets d’éoliennes et de panneaux solaires", "Le plan énergie 2025-2035 réunissait les deux au moment du vote : les députés ne pouvaient pas choisir l’un sans l’autre."],
    en: ["Relaunch nuclear power and freeze new wind and solar projects", "The 2025–2035 energy plan contained both when it was voted on: MPs could not choose one without the other."],
  },
  {
    id: "schengen", n: 8611, theme: "europe",
    fr: ["Contrôler aussi les frontières entre pays européens, en plus des frontières extérieures de l’Union", "L’espace Schengen permet de passer d’un pays à l’autre sans contrôle, sauf contrôles temporaires. Ce vote exprimait un souhait : il n’oblige pas le gouvernement."],
    en: ["Check borders between European countries too, on top of the Union’s external borders", "The Schengen area lets people cross from one country to another without checks, except temporary ones. This vote stated a wish: it does not bind the government."],
  },
  {
    id: "passoires", n: 219, theme: "logement", inv: true,
    fr: ["Assouplir l’interdiction de louer les logements très mal isolés", "La loi écarte de la location les logements classés G depuis 2025, puis les F en 2028 et les E en 2034."],
    en: ["Relax the ban on renting out very badly insulated homes", "The law takes homes rated G off the rental market from 2025, then F in 2028 and E in 2034."],
  },
  {
    id: "censure", n: 519, theme: "institutions", censure: true,
    fr: ["Renverser le gouvernement de Michel Barnier, en décembre 2024", "Il venait d’utiliser l’article 49.3 pour faire passer le budget de la Sécurité sociale sans vote. La censure a été adoptée et il a démissionné. Un député qui ne l’a pas votée est compté contre."],
    en: ["Bring down Michel Barnier’s government, in December 2024", "He had just used article 49.3 to pass the Social Security budget without a vote. The censure motion passed and he resigned. An MP who did not vote for it counts as against."],
  },
  {
    id: "plfss-2026", n: 4758, theme: "budget",
    fr: ["Voter le budget 2026 de la Sécurité sociale, avec environ 19 milliards d’euros de déficit", "Il finance la santé, les retraites et la famille. Il suspend la réforme des retraites et crée un nouveau congé de naissance."],
    en: ["Pass the 2026 Social Security budget, with a deficit of about €19bn", "It funds health, pensions and family benefits. It pauses the pension reform and creates a new birth leave."],
  },
];

const GROUPS = ["LFI-NFP", "GDR", "ECOS", "SOC", "LIOT", "DEM", "EPR", "HOR", "DR", "UDR", "RN"];

/**
 * Four measures from each candidate's own record (public/data/programmes/compare.json): their programme
 * document or, where they have only announced positions so far, their public announcements (see `origin`).
 * Asked as a proposal without saying whose it is; the complete version draws two per candidate, the express four in all. Chosen by hand from each candidate's logged measures so that
 * every candidate has the same number, the wording is a concrete proposal (not a slogan or a budget total), and
 * the set covers different subjects. The statement restates the measure in neutral terms, one idea at a time (when
 * the measure strings several together, the question takes one of them); the quiz shows the candidate's own wording
 * (`text` in compare.json) next to it once the results are out. The build fails if a measure no longer exists or
 * has been dropped from the programme.
 * Each row: candidate, measure, the proposal (fr, en), one line on how things stand today (fr, en).
 */
const MEASURES = [
  ["arthaud", "m08", "Exproprier sans indemnité les actionnaires des grandes entreprises, à commencer par le pétrole et l’armement", "Expropriate the shareholders of large companies without compensation, starting with oil and arms",
    "Aujourd’hui, l’État peut nationaliser une entreprise, mais il doit dédommager ses propriétaires.", "Today, the state can nationalise a company, but it must compensate its owners."],
  ["arthaud", "m09", "Donner des papiers à tous les sans-papiers et laisser chacun s’installer où il veut", "Give papers to everyone who has none, and let anyone settle where they want",
    "Aujourd’hui, l’entrée en France est soumise à conditions et les régularisations se décident au cas par cas, en préfecture.", "Today, entering France is subject to conditions and papers are granted case by case, by the prefecture."],
  ["melenchon", "L919a7c", "Revenir à la retraite à 60 ans, complète après 40 ans de cotisation", "Go back to retirement at 60, on a full pension after 40 years of contributions",
    "Aujourd’hui, on part à partir de 62 ans et 9 mois, et une retraite complète demande plus de 42 ans de cotisation.", "Today, people can retire from 62 years and 9 months, and a full pension takes over 42 years of contributions."],
  ["melenchon", "L171b77", "Faire rembourser tous les soins prescrits à 100 % par la Sécurité sociale, sans mutuelle", "Have Social Security refund all prescribed care at 100%, with no top-up insurance",
    "Aujourd’hui, la Sécurité sociale paie environ 80 % des soins ; les mutuelles et les patients paient le reste.", "Today, Social Security pays about 80% of care; top-up insurers and patients pay the rest."],
  ["roussel", "m06", "Passer à la semaine de 32 heures, sans baisse de salaire", "Move to a 32-hour week, with no cut in pay",
    "La durée légale est de 35 heures ; au-delà, ce sont des heures supplémentaires, payées plus cher.", "The legal working week is 35 hours; beyond that, hours count as overtime and are paid more."],
  ["roussel", "m18", "Nationaliser les grandes banques et les grandes compagnies d’assurance", "Nationalise the big banks and the big insurance companies",
    "Les plus grandes sont aujourd’hui privées ou mutualistes. L’État possède déjà la Banque postale et la Caisse des dépôts.", "The largest are now private or mutual. The state already owns La Banque postale and the Caisse des dépôts."],
  ["tondelier", "m07", "Garantir un revenu d’au moins la moitié du Smic, dès 18 ans", "Guarantee an income of at least half the minimum wage, from the age of 18",
    "Ce serait environ 750 euros par mois, à la place du RSA : environ 650 euros pour une personne seule, le plus souvent à partir de 25 ans.", "That would be about €750 a month, replacing the RSA: about €650 for a single person, usually from the age of 25."],
  ["tondelier", "m11", "Ne servir que du bio dans les cantines d’ici 2040", "Serve only organic food in canteens by 2040",
    "Écoles, hôpitaux, entreprises. Aujourd’hui, la loi demande au moins 20 % de bio dans les cantines publiques.", "Schools, hospitals, companies. Today, the law requires at least 20% organic food in public canteens."],
  ["glucksmann", "m15", "Prélever une fois 50 milliards d’euros sur les plus grosses fortunes, pour la transition écologique", "Take €50bn once from the largest fortunes, for the green transition",
    "Aujourd’hui, l’impôt sur la fortune ne porte que sur l’immobilier, au-delà de 1,3 million d’euros.", "Today, the wealth tax only covers property, above €1.3 million."],
  ["glucksmann", "m05", "Taxer davantage l’avion : le carburant des vols intérieurs et les billets", "Tax flying more: fuel on domestic flights, and tickets",
    "Aujourd’hui, le carburant des avions de ligne n’est pas taxé. La taxe sur les billets a déjà augmenté en 2025.", "Today, airline fuel is not taxed. The tax on tickets already went up in 2025."],
  ["attal", "m01", "Supprimer l’âge légal de la retraite : seules compteraient les années cotisées", "Scrap the legal retirement age: only years of contributions would count",
    "Aujourd’hui, il faut avoir atteint un âge minimum, 62 ans et 9 mois, même si l’on a cotisé assez longtemps, sauf carrière longue.", "Today, people must reach a minimum age, 62 years and 9 months, even if they have paid in for long enough, unless they started work young."],
  ["attal", "m16", "Rétablir un examen à la fin du CM2, le certificat d’études", "Bring back an exam at the end of primary school, the certificat d’études",
    "Il a disparu en 1989. Aujourd’hui, les élèves entrent au collège sans examen.", "It ended in 1989. Today, pupils move up to lower secondary school with no exam."],
  ["philippe", "m01", "Repousser peu à peu l’âge de la retraite à 65 ans", "Gradually push the retirement age back to 65",
    "Il est aujourd’hui de 62 ans et 9 mois. La réforme de 2023, suspendue jusqu’en 2028, prévoit 64 ans.", "It is now 62 years and 9 months. The 2023 reform, paused until 2028, sets it at 64."],
  ["philippe", "m27", "Suspendre le regroupement familial pendant cinq ans", "Suspend family reunification for five years",
    "Il permet aujourd’hui à un étranger en règle de faire venir son conjoint et ses enfants mineurs, sous conditions de revenu et de logement.", "Today it lets a foreigner with papers bring over their spouse and minor children, subject to income and housing conditions."],
  ["villepin", "m04", "Rétablir l’impôt sur la fortune pour les 1 % les plus riches", "Bring back the wealth tax for the richest 1%",
    "Il toucherait les patrimoines de plus de 2,2 millions d’euros, sans compter l’entreprise du propriétaire. Depuis 2018, seul l’immobilier est taxé.", "It would cover wealth above €2.2 million, not counting the owner’s business. Since 2018, only property has been taxed."],
  ["villepin", "m12", "Remettre les autoroutes en gestion publique à la fin des contrats privés", "Put motorways back under public management when the private contracts end",
    "Les principaux contrats s’arrêtent entre 2031 et 2036. D’ici là, des sociétés privées touchent les péages et entretiennent les routes.", "The main contracts end between 2031 and 2036. Until then, private companies collect the tolls and maintain the roads."],
  ["lisnard", "m11", "Remplacer les départements et les régions par des provinces", "Replace départements and regions with provinces",
    "La France compte aujourd’hui 101 départements et 18 régions. Il n’y aurait plus qu’un échelon à la place des deux.", "France now has 101 départements and 18 regions. One level would replace the two."],
  ["lisnard", "m13", "Réserver le statut de fonctionnaire à la police, à la justice, à l’armée et aux autres missions régaliennes", "Keep civil-servant status for the police, the courts, the army and other core state functions",
    "Les autres agents publics auraient un contrat de droit privé. Aujourd’hui, la plupart des enseignants et des soignants d’hôpital public sont fonctionnaires.", "Other public employees would have private-law contracts. Today, most teachers and public hospital carers are civil servants."],
  ["retailleau", "r05", "Fondre le RSA, la prime d’activité et l’aide aux chômeurs en fin de droits en une seule aide, réduite de 30 %", "Merge the RSA, the in-work bonus and the benefit for the long-term unemployed into one payment, cut by 30%",
    "Elle demanderait 15 heures d’activité par semaine, comme le RSA depuis 2025, qui prévoit des dispenses.", "It would require 15 hours of activity a week, as the RSA has since 2025, with exemptions."],
  ["retailleau", "r10", "Pouvoir faire adopter, par référendum ou par le Congrès, une loi censurée par le Conseil constitutionnel", "Allow a law struck down by the Constitutional Council to be passed by referendum or by the Congress",
    "Aujourd’hui, une loi censurée ne s’applique pas, sauf à changer d’abord la Constitution. Le Congrès réunit députés et sénateurs.", "Today, a law that is struck down does not apply unless the Constitution is changed first. The Congress is MPs and senators together."],
  ["dupont-aignan", "d01", "Demander aux Français, par référendum, si la France doit rester dans l’Union européenne", "Ask the French, by referendum, whether France should stay in the European Union",
    "Le dernier référendum sur l’Europe date de 2005 et portait sur un projet de Constitution européenne.", "The last referendum on Europe was in 2005, on a proposed European Constitution."],
  ["dupont-aignan", "d16", "Supprimer la TVA sur 50 produits de première nécessité", "Remove VAT from 50 basic necessities",
    "Elle est aujourd’hui de 5,5 % sur la plupart des aliments et de 20 % sur la plupart des autres produits.", "It is now 5.5% on most food and 20% on most other products."],
  ["le-pen", "m03", "Réserver les prestations familiales aux familles dont au moins un parent est français", "Keep family benefits for families where at least one parent is French",
    "Aujourd’hui, les parents étrangers en situation régulière y ont droit aussi.", "Today, foreign parents with papers are entitled to them too."],
  ["le-pen", "m23", "Autoriser de nouveau la recherche de pétrole et de gaz en France", "Allow exploration for oil and gas in France again",
    "Une loi de 2017 interdit tout nouveau permis et prévoit la fin de la production en 2040.", "A 2017 law bans any new permit and ends production in 2040."],
  ["zemmour", "z03", "Expulser les étrangers après un an de chômage, même s’ils sont en règle", "Deport foreigners after a year of unemployment, even if they have papers",
    "Aujourd’hui, perdre son emploi peut empêcher de renouveler certains titres de séjour, mais pas la carte de résident de dix ans.", "Today, losing a job can prevent some residence permits from being renewed, but not the ten-year resident card."],
  ["zemmour", "z23", "Sortir la France de l’Otan", "Take France out of NATO",
    "La France a cofondé cette alliance militaire en 1949. Elle en a quitté le commandement, sans quitter l’alliance, de 1966 à 2009.", "France co-founded this military alliance in 1949. It left its command, but not the alliance, from 1966 to 2009."],
  // second pair per candidate (a run draws two of each candidate's four)
  ["arthaud", "m01", "Fixer à 2 200 euros net par mois le salaire minimum", "Set the minimum wage at €2,200 net a month",
    "Le Smic est d’environ 1 500 euros net par mois à temps plein.", "The minimum wage is about €1,500 net a month, full time."],
  ["arthaud", "m05", "Lever le secret des affaires dans les grandes entreprises et ouvrir leurs comptes à tous", "End business secrecy in large companies and open their books to everyone",
    "Elles publient aujourd’hui des comptes annuels, mais une loi de 2018 protège leurs informations commerciales confidentielles.", "Today they publish annual accounts, but a 2018 law protects their confidential business information."],
  ["melenchon", "L55602e", "Légaliser le cannabis, produit et vendu par l’État", "Legalise cannabis, produced and sold by the state",
    "Aujourd’hui, en vendre et en consommer est interdit, sauf usage médical très encadré.", "Today, selling and using it is illegal, except for closely controlled medical use."],
  ["melenchon", "Lefdefe", "Donner une sixième semaine de congés payés à tous les salariés", "Give every employee a sixth week of paid leave",
    "La loi en garantit cinq depuis 1982.", "The law has guaranteed five since 1982."],
  ["roussel", "m14", "Supprimer Parcoursup et la sélection à l’entrée de l’université", "Scrap Parcoursup and selection for university entry",
    "Depuis 2018, les lycéens passent par ce site, et les formations qui manquent de places trient les dossiers.", "Since 2018, pupils have applied through this website, and courses short of places choose between applications."],
  ["roussel", "m08", "Verser au moins 850 euros par mois à chaque étudiant", "Pay every student at least €850 a month",
    "Aujourd’hui, les bourses dépendent des revenus des parents et ne dépassent pas environ 630 euros par mois.", "Today, grants depend on parents’ income and do not exceed about €630 a month."],
  ["tondelier", "m03", "Sortir peu à peu du nucléaire et renoncer aux nouveaux réacteurs", "Phase out nuclear power and give up on new reactors",
    "Le nucléaire fournit environ les deux tiers de l’électricité du pays. Six nouveaux réacteurs sont en projet.", "Nuclear power provides about two thirds of the country’s electricity. Six new reactors are planned."],
  ["tondelier", "m06", "Taxer à 60 % la part des revenus qui dépasse 250 000 euros par an", "Tax the part of income above €250,000 a year at 60%",
    "Aujourd’hui, le taux le plus haut est de 45 %, à partir d’environ 180 000 euros pour une personne seule.", "Today, the top rate is 45%, from about €180,000 for a single person."],
  ["glucksmann", "m01", "Écrire dans la Constitution que la France est une République écologique", "Write into the Constitution that France is an ecological Republic",
    "L’article premier dit aujourd’hui « indivisible, laïque, démocratique et sociale ».", "Article 1 now says “indivisible, secular, democratic and social”."],
  ["glucksmann", "m09", "Louer un million de voitures électriques à 100 euros par mois, sans apport, grâce à l’aide de l’État", "Lease a million electric cars at €100 a month, with no deposit, with state support",
    "Une offre de ce type existe depuis 2024 pour les ménages modestes, avec environ 50 000 voitures la première année.", "A scheme like this has existed since 2024 for lower-income households, with about 50,000 cars in its first year."],
  ["attal", "m09", "Geler les prestations sociales pendant un an, sauf les petites retraites", "Freeze welfare payments for a year, except small pensions",
    "En temps normal, les retraites, les allocations familiales et le RSA augmentent chaque année avec les prix.", "Normally, pensions, family benefits and the RSA rise every year with prices."],
  ["attal", "m24", "Juger des mineurs en comparution immédiate, juste après la garde à vue", "Try minors in fast-track hearings, straight after police custody",
    "Cette procédure est aujourd’hui réservée aux adultes. Le Conseil constitutionnel a refusé de l’étendre aux mineurs en 2025.", "This procedure is now for adults only. The Constitutional Council refused to extend it to minors in 2025."],
  ["philippe", "m09", "Laisser chaque entreprise négocier sa durée du travail, sans la référence des 35 heures", "Let each company negotiate its working hours, without the 35-hour benchmark",
    "Aujourd’hui, on peut déjà travailler plus de 35 heures, mais chaque heure en plus est payée au moins 10 % de plus.", "Today, people can already work more than 35 hours, but each extra hour is paid at least 10% more."],
  ["philippe", "m12", "Appliquer trois jours de carence à tous les arrêts maladie, dans le privé et dans le public", "Apply three unpaid waiting days to all sick leave, in the private and public sectors",
    "Un jour de carence n’est pas indemnisé. C’est aujourd’hui trois jours dans le privé, souvent payés par l’employeur, et un jour dans le public.", "A waiting day is not covered. It is now three days in the private sector, often paid by the employer, and one in the public sector."],
  ["villepin", "m02", "Supprimer en cinq ans toutes les niches fiscales et sociales", "Abolish all tax and social-contribution breaks within five years",
    "Ce sont des réductions d’impôts ou de cotisations, par exemple pour l’emploi à domicile, les dons ou certains secteurs.", "These are cuts in taxes or contributions, for example for home help, donations or certain industries."],
  ["villepin", "m19", "Rétablir l’École nationale d’administration (ENA)", "Bring back the École nationale d’administration (ENA)",
    "Cette école des hauts fonctionnaires a été remplacée en 2022 par l’Institut national du service public.", "This school for senior civil servants was replaced in 2022 by the Institut national du service public."],
  ["lisnard", "m18", "Supprimer la carte scolaire, au moins en ville", "Scrap school catchment areas, at least in cities",
    "Elle inscrit chaque élève du public dans l’établissement de son secteur, sauf dérogation.", "They assign each state-school pupil to the school for their area, unless an exception is granted."],
  ["lisnard", "m05", "Ne plus augmenter avec les prix les retraites de plus de 2 000 euros par mois", "Stop raising pensions above €2,000 a month in line with prices",
    "Aujourd’hui, la loi prévoit que toutes les retraites de base suivent l’inflation, une fois par an.", "Today, the law says all basic pensions follow inflation, once a year."],
  ["retailleau", "r04", "Plafonner le total des aides sociales d’un foyer à 70 % du Smic", "Cap a household’s total welfare benefits at 70% of the minimum wage",
    "Aujourd’hui, chaque aide a ses propres règles et il n’existe pas de plafond pour l’ensemble.", "Today, each benefit has its own rules and there is no cap on the total."],
  ["retailleau", "r12", "Supprimer le droit du sol, par référendum", "End birthright citizenship, by referendum",
    "Aujourd’hui, un enfant né en France de parents étrangers devient français à 18 ans au plus tard, s’il y a vécu au moins cinq ans.", "Today, a child born in France to foreign parents becomes French at 18 at the latest, if they have lived there for at least five years."],
  ["dupont-aignan", "d04", "Arrêter l’aide de la France à l’Ukraine", "Stop French aid to Ukraine",
    "La France lui fournit des armes et de l’argent depuis l’invasion russe de 2022.", "France has provided weapons and money since the Russian invasion of 2022."],
  ["dupont-aignan", "d12", "Sortir du marché européen de l’électricité et rendre à EDF son monopole", "Leave the European electricity market and give EDF back its monopoly",
    "Depuis 2007, chaque foyer peut choisir son fournisseur. EDF appartient entièrement à l’État.", "Since 2007, every household has been able to choose its supplier. EDF is wholly owned by the state."],
  ["le-pen", "m01", "Inscrire la préférence nationale dans la Constitution", "Write national preference into the Constitution",
    "La loi pourrait alors faire passer les Français avant les étrangers, par exemple pour l’emploi, le logement social ou les aides.", "The law could then put French people ahead of foreigners, for example for jobs, social housing or benefits."],
  ["le-pen", "m22", "Faire payer 1 000 euros par an aux entreprises pour l’embauche d’un salarié non européen", "Charge companies €1,000 a year for hiring a non-European worker",
    "Aujourd’hui, l’employeur paie une taxe une seule fois, quand il recrute un salarié étranger qui obtient un premier titre de séjour.", "Today, the employer pays a tax once, when recruiting a foreign worker who gets a first residence permit."],
  ["zemmour", "z04", "Expulser tous les étrangers détenus dans les prisons françaises", "Deport all foreigners held in French prisons",
    "Environ un détenu sur quatre est étranger. Aujourd’hui, l’expulsion se décide au cas par cas.", "About one prisoner in four is a foreigner. Today, deportation is decided case by case."],
  ["zemmour", "z22", "Interdire le voile et la kippa dans la rue et les lieux publics", "Ban the veil and the kippa in the street and in public places",
    "Aujourd’hui, ils sont interdits aux élèves de l’école publique et aux agents publics en service. Ailleurs, seul est interdit ce qui cache le visage.", "Today, they are banned for state-school pupils and for public employees on duty. Elsewhere, only covering the face is banned."],
];

const deputes = await readJson(new URL("deputes.json", AN));
const scrutins = await readJson(new URL("scrutins.json", AN));
const byNum = new Map(scrutins.map((s) => [s[0], s]));
const votes = new Map();
for (const f of await readdir(new URL("votes/", AN))) votes.set(f.slice(0, -5), await readJson(new URL(`votes/${f}`, AN)));
const groupOf = (d) => d.groupe?.abrev ?? "NI";

if (process.argv[2] === "--rank") {
  const re = process.argv[3] ? new RegExp(process.argv[3], "i") : null;
  const rows = [];
  for (const s of scrutins) {
    if (re && !re.test(s[2])) continue;
    const c = {};
    for (const d of deputes) {
      const x = votes.get(d.id)?.[s[0]];
      if (x && x !== "N" && GROUPS.includes(groupOf(d))) (c[groupOf(d)] ??= { P: 0, C: 0, A: 0 })[x]++;
    }
    const gs = Object.entries(c).map(([g, k]) => ({ g, t: k.P + k.C + k.A, pos: (k.P - k.C) / (k.P + k.C + k.A), line: k.P >= k.C && k.P >= k.A ? "P" : k.C >= k.A ? "C" : "A" }));
    const tot = gs.reduce((a, x) => a + x.t, 0);
    const mean = gs.reduce((a, x) => a + x.pos * x.t, 0) / (tot || 1);
    const sd = Math.sqrt(gs.reduce((a, x) => a + x.t * (x.pos - mean) ** 2, 0) / (tot || 1));
    rows.push({ s, tot, sd, line: GROUPS.map((g) => gs.find((x) => x.g === g)?.line ?? "-").join("") });
  }
  console.log(`numero date cast divergence lines(${GROUPS.join(" ")}) result title`);
  for (const r of rows.sort((a, b) => b.tot * b.sd - a.tot * a.sd).slice(0, Number(process.argv[4] ?? 80)))
    console.log(r.s[0], r.s[1], r.tot, r.sd.toFixed(2), r.line, r.s[3], r.s[2].slice(0, 180));
  process.exit(0);
}

// ---------- positions, in the direction of each question ----------
const flip = { P: "C", C: "P", A: "A" };
function position(d, q, s) {
  const v = votes.get(d.id)?.[q.n];
  if (q.censure) {
    // only "pour" ballots exist on a censure motion: a sitting MP who did not cast one opposed it
    if (v === "P") return "P";
    return d.debutMandat <= s[1] ? "C" : "-";
  }
  if (v !== "P" && v !== "C" && v !== "A") return "-";
  return q.inv ? flip[v] : v;
}

const summary = await readJson(new URL("interventions/summary.json", AN));
const themes = summary.themes.map((t) => ({ id: t.id, fr: t.fr, en: t.en }));
for (const q of QUESTIONS) {
  if (!byNum.has(q.n)) throw new Error(`scrutin ${q.n} not found`);
  if (!themes.some((t) => t.id === q.theme)) throw new Error(`theme ${q.theme}`);
}

/** rank of each value among all values, 0–9 (ties share the average rank) */
function deciles(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return values.map((v) => {
    let lo = sorted.indexOf(v), hi = sorted.lastIndexOf(v);
    const r = sorted.length > 1 ? (lo + hi) / 2 / (sorted.length - 1) : 0.5;
    return Math.round(r * 9);
  });
}
// MP theme ranks (only MPs with enough classified speeches take part)
const eligible = deputes.filter((d) => (summary.mps[d.id]?.c ?? 0) >= 10);
const mpRank = new Map(eligible.map((d) => [d.id, ""]));
themes.forEach((_, k) => {
  const r = deciles(eligible.map((d) => summary.mps[d.id].t[k] ?? 0));
  eligible.forEach((d, i) => mpRank.set(d.id, mpRank.get(d.id) + r[i]));
});
// group theme ranks
const gThemes = GROUPS.filter((g) => summary.groups[g]);
const gRank = Object.fromEntries(gThemes.map((g) => [g, ""]));
themes.forEach((t) => {
  const r = deciles(gThemes.map((g) => summary.groups[g].themes[t.id] ?? 0));
  gThemes.forEach((g, i) => (gRank[g] += r[i]));
});

// top words of each MP's word cloud (shown for the closest match, so no request depends on the answers)
const topWords = async (id) => {
  try {
    const m = await readJson(new URL(`interventions/${id}.json`, AN));
    return (m.terms ?? []).slice(0, 6).map((t) => t[0]);
  } catch {
    return [];
  }
};

const mps = [];
const lines = {};
for (const d of deputes) {
  const pos = QUESTIONS.map((q) => position(d, q, byNum.get(q.n))).join("");
  mps.push([d.id, `${d.prenom} ${d.nom}`, groupOf(d), d.numDepartement ?? "", pos, mpRank.get(d.id) ?? "", await topWords(d.id)]);
  (lines[groupOf(d)] ??= []).push(pos);
}

const groups = {};
for (const g of [...GROUPS, "NI"]) {
  const ds = deputes.filter((d) => groupOf(d) === g);
  if (!ds.length) continue;
  const line = [], cohesion = [];
  QUESTIONS.forEach((_, k) => {
    const c = { P: 0, C: 0, A: 0 };
    for (const p of lines[g]) if (p[k] !== "-") c[p[k]]++;
    const n = c.P + c.C + c.A;
    const top = n ? (["P", "C", "A"].sort((a, b) => c[b] - c[a])[0]) : "-";
    line.push(top);
    cohesion.push(n ? Math.round((100 * c[top]) / n) : 0);
  });
  groups[g] = { libelle: ds[0].groupe?.libelle ?? "Non inscrits", couleur: ds[0].groupe?.couleur ?? "#8D949A", n: ds.length, line: line.join(""), cohesion, t: gRank[g] ?? "" };
}

// ---------- the 2027 candidates: who they are, and which group(s) stand for them on the votes ----------
const CAND = new URL("../public/data/candidates/", import.meta.url);
const candidates = [];
for (const f of (await readdir(CAND)).filter((x) => x.endsWith(".json") && !["index.json", "pay-scales.json"].includes(x))) {
  const c = await readJson(new URL(f, CAND));
  if (!c.slug || !c.quiz?.groups?.length) continue;
  for (const g of c.quiz.groups) if (!groups[g]) throw new Error(`${c.slug}: unknown group ${g}`);
  candidates.push({ slug: c.slug, name: c.name, pollName: c.pollName ?? c.name, photo: c.photo?.src ?? null, party: { fr: c.party.fr, en: c.party.en }, groups: c.quiz.groups, note: c.quiz.note ?? null });
}

// ---------- own measures (long version) ----------
const compare = await readJson(new URL("../public/data/programmes/compare.json", import.meta.url));
/** "programme" (the candidate's own document or site) or "statement" (announced publicly: speeches, interviews,
 *  campaign announcements), from the kind of the latest programme version that carries the measure; `year` is
 *  that version's. */
const PROG = new URL("../public/data/programmes/", import.meta.url);
const progFile = new Map();
async function origin(slug, id) {
  if (!progFile.has(slug)) progFile.set(slug, await readJson(new URL(`${slug}.json`, PROG)));
  const f = progFile.get(slug), last = f.versions[f.versions.length - 1];
  const m = f.measures?.find((x) => x.id === id);
  const vid = m ? Object.keys(m.texts).filter((k) => f.versions.some((v) => v.id === k)).pop() : null;
  const v = f.versions.find((x) => x.id === vid) ?? last;
  return { kind: v.kind === "announcements" ? "statement" : "programme", year: v.year };
}
const origins = [];
for (const [slug, id] of MEASURES) origins.push(await origin(slug, id));
const measures = MEASURES.map(([slug, id, fr, en, frToday, enToday], i) => {
  if (!frToday || !enToday) throw new Error(`measure ${slug}/${id}: no line on how things stand today`);
  const m = compare.candidates.find((c) => c.slug === slug)?.measures.find((x) => x.id === id);
  if (!m) throw new Error(`measure ${slug}/${id} not found in compare.json`);
  if (m.status === "dropped") throw new Error(`measure ${slug}/${id} was dropped from the programme`);
  if (!candidates.some((c) => c.slug === slug)) throw new Error(`measure ${slug}/${id}: no candidate file`);
  return { slug, id, theme: m.theme, fr, en, c: [frToday, enToday], text: m.text, src: origins[i] };
});
const perCand = new Map();
for (const m of measures) perCand.set(m.slug, (perCand.get(m.slug) ?? 0) + 1);
if (new Set(candidates.map((c) => perCand.get(c.slug) ?? 0)).size !== 1) throw new Error(`measures per candidate differ: ${JSON.stringify([...perCand])}`);

// ---------- which votes to ask: the order that tells the candidates apart fastest ----------
// A candidate's position on a vote is the mean of their groups' lines (P = 1, A = 0, C = −1). Greedy: at each
// step take the vote that adds the most separation between pairs of candidates (each pair's distance counts up
// to 3 votes' worth, so pairs already far apart stop attracting questions), minus a penalty when its subject
// has already been asked. The short version is the first SHORT votes of that order, the long one the first LONG.

const VAL = { P: 1, A: 0, C: -1, "-": null };
const cv = candidates.map((c) => QUESTIONS.map((_, k) => {
  const v = c.groups.map((g) => VAL[groups[g].line[k]]).filter((x) => x != null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}));
const order = [];
const dist = candidates.map(() => candidates.map(() => 0));
while (order.length < QUESTIONS.length) {
  let best = -1, bestGain = -Infinity;
  QUESTIONS.forEach((q, k) => {
    if (order.includes(k)) return;
    let gain = 0;
    for (let i = 0; i < candidates.length; i++) for (let j = i + 1; j < candidates.length; j++) {
      if (cv[i][k] == null || cv[j][k] == null) continue;
      const d = Math.abs(cv[i][k] - cv[j][k]) / 2;
      gain += Math.min(3, dist[i][j] + d) - Math.min(3, dist[i][j]);
    }
    gain -= 2.5 * order.filter((o) => QUESTIONS[o].theme === q.theme).length;
    if (gain > bestGain) { bestGain = gain; best = k; }
  });
  order.push(best);
  for (let i = 0; i < candidates.length; i++) for (let j = i + 1; j < candidates.length; j++) if (cv[i][best] != null && cv[j][best] != null) dist[i][j] += Math.abs(cv[i][best] - cv[j][best]) / 2;
}
// a stamp of the question set: share links made for another set are not decoded as if they were for this one
const rev = [...`${QUESTIONS.map((q) => q.id).join()}|${measures.map((m) => m.slug + m.id).join()}|${order.join()}`].reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0, 7).toString(36).slice(0, 4);

const out = {
  generatedAt: new Date().toISOString(),
  rev,
  order, // the votes, most separating first
  candidates,
  measures,
  legislature: 17,
  questions: QUESTIONS.map((q) => {
    const s = byNum.get(q.n);
    return { id: q.id, n: q.n, d: s[1], theme: q.theme, hook: !!q.hook, inv: !!q.inv, censure: !!q.censure, fr: { q: q.fr[0], c: q.fr[1] }, en: { q: q.en[0], c: q.en[1] }, sort: s[3], res: [s[5], s[6], s[7]] };
  }),
  themes,
  groups,
  mps,
};
await writeFile(new URL("quiz.json", AN), JSON.stringify(out));
console.log(`✓ quiz: ${QUESTIONS.length} votes (most separating: ${order.slice(0, 8).map((k) => QUESTIONS[k].id).join(", ")}), ${measures.length} measures (${measures.filter((m) => m.src.kind === "statement").length} public announcements), ${candidates.length} candidates, ${mps.length} MPs, rev ${rev}`);
