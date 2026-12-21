# Site review, 21 December 2026

Checked on a fresh local build (1,934 pages) and on the live site. Findings are ranked by how much they cost you today.

## Part 1: SEO, what search engines receive before any script runs

**What is already solid:**
- Each of the 1,934 pages has its own HTML file, with:
  - its own title and description (no duplicate descriptions);
  - a canonical link and structured data;
  - breadcrumbs.
- The site also has:
  - sitemaps, including a Google News sitemap;
  - a robots.txt that blocks AI-training crawlers and SEO-tool crawlers;
  - FAQ and Dataset markup;
  - an llms.txt file.
- `app.html` (the bare app) is marked noindex, so no empty page gets indexed.

The problems are about which content gets a server-written page, and how much text each one carries.

### 1. New articles are invisible to Google until the next code deploy (high)
- The bots publish articles and fact-checks as data-only commits. `scripts/vercel-ignore.sh` skips the build for those commits, so no HTML file is written for them.
- Until the next code deploy, `/articles/<new-slug>` is served by `app.html`, which carries `noindex, follow`. The news sitemap is only rebuilt at build time too.
- So a fresh article, the content with the most news value, is hidden from search on the days it matters most. Today's deploy happened to catch up all 19 articles.
- **Fix:** let `public/data/articles` and `public/data/verifications` trigger a build. Remove them from the exclusion list in `scripts/vercel-ignore.sh`.
  - The morning cloud task commits once a day, so this means about one build a day.
  - That fits the one-commit-per-deploy rule. Polls, markets and the feed stay excluded.

### 2. The 40 fact-checks have no indexable text at all (high)
- The `/verifications` page is served with 179 words. Its own content is the title plus one line; the rest is the shared "Ailleurs sur Third Estate" link list.
- `/verifications/le-pen` and the other candidate filters fall back to `app.html`, which is noindex. I checked one live; it returns `noindex, follow`.
- Each check (claim, verdict, source, programme comparison) is original reporting. People search for these directly ("Le Pen a-t-elle dit vrai sur…").
- **Fix:** in `scripts/prerender.mjs`:
  - write the checks into `/verifications`;
  - add one page per candidate (`/verifications/<candidate>`) with their checks as text;
  - add `ClaimReview` markup. Google no longer shows fact-check snippets, but Bing and AI answer engines still read the markup.

### 3. About 20 section pages are mostly boilerplate (medium)
- On these pages, the only page-specific text is the title plus one sentence. The other ~150 words are the same link list on every page.
- Google treats that as thin, near-duplicate content:
  - `/simulateur`, `/quiz`, `/quiz/citations`, `/chiffres`, `/comparer`, `/elus`, `/sources`;
  - `/sondages/instituts`, `/2027/calendrier`, `/2027/comment-ca-marche`, `/2027/parrainages`;
  - `/resultats/presidentielle-2022`, `/resultats/legislatives-2024`, `/resultats/bascules`;
  - `/assemblee/composition`, `/assemblee/loyaute`, `/assemblee/themes`;
  - `/programmes/melenchon/simulateur`.
- Most of the text already exists in the data, so the prerender can write it the same way it writes the polling average today:
  - **calendrier:** every key date as a list.
  - **instituts:** the grade table (pollster, grade, polls counted).
  - **législatives 2024:** national results and seats by group.
  - **composition:** seats per group, women share, average age.
  - **chiffres:** the debt, deficit, unemployment and inflation figures with their dates.
  - **comment ça marche:** the explainer steps as text.
  - **parrainages:** sponsorship counts per candidate.
  - **simulateur:** the current runoff match-ups from the polls.

### 4. The daily note has no address of its own (medium)
- 50 editions of the daily note sit in `public/data/daily/editions/`. This is original writing.
- They only appear inside the homepage app, so none of them can be found by search.
- **Fix, either:**
  - give each edition a page (`/notes/2026-12-21`) plus an archive page; or
  - publish the note as a daily article, so it reuses the articles pipeline once fix 1 is in.

### 5. Theme comparisons are noindex (medium)
- `/programmes/theme/<theme>` (for example pensions or immigration across all candidates) answers some of the highest-intent searches in the campaign ("programme retraites candidats 2027").
- These pages fall back to `app.html`, so they are noindex.
- **Fix:** prerender one page per theme, with each candidate's measure as text.

### 6. Smaller items (low)
- **Thin senator pages:** `/senat/<department>` pages have 28–50 words. Add each senator's group, term and a line on how they vote.
- **Near-empty page:** `/circo/index` has 18 words. Either fill it or leave it out of the sitemap.
- **Duplicate title:** the two 1920 presidential elections share one title. Add the month: "janvier 1920" / "septembre 1920".
- **Long titles:** 577 titles are over 70 characters (mostly MP and article titles), and Google cuts them. Dropping the "— Third Estate" suffix on articles is enough.
- **Town pages:** these are off on purpose (the Vercel quota). A middle ground for later: prerender only the ~1,000 towns over 10,000 inhabitants, keep the crawl delay, and watch usage for a week. I don't recommend it until the quota risk is settled.

## Part 2: Navigation, and why claim a town?

### What claiming does today
Claiming a town changes eight things. The reader is told about none of them:
1. The homepage band redraws as the reader's town, with its own sky and weather. The title becomes "vue de X".
2. The "Ma commune" tab goes straight to the reader's town.
3. The menu gains "Mon député" and "Mes sénateurs".
4. The `/elus` page shows "Mes sénateurs" for the reader's department.
5. The comparison page starts from the reader's town.
6. Every ranking shows where the reader's town stands.
7. The shift maps highlight the reader's district.
8. "Ailleurs sur Third Estate" links point to the reader's town.

The button only says "Revendiquer ma commune". The line above it reads "Votre député, vos élus, votre commune sous son ciel"; the line below reads "Votre choix reste dans ce navigateur."

### Problems seen in the walk-through (claimed Colmar from the homepage, then removed it)
- **A. The promise is cosmetic.** The title becomes "La course 2027, vue de Colmar", but everything below it is identical to the national view. The only local item is the MP's name in the band. The reader sees a new drawing, not a new reason to come back.
- **B. Claiming takes the reader away from the homepage.** Picking the town jumps to `/ville/68066`, so the reader never sees the homepage change. The only confirmation is a small "Enregistrée comme votre commune · Annuler" line.
- **C. "Revendiquer" is an odd verb.** It reads as claiming ownership or making a demand. "Choisir ma commune" or "C'est ma commune" says what happens.
- **D. "Ma commune" with no town chosen opens Paris.** The tab lands on the explorer preset to department 75 and doesn't ask the reader to choose a town.
- **E. Three names for the daily content.** The homepage box is headed "La note de la semaine" but its link says "Lire la note du jour". The menu also has "Le point du jour" (on /sondages).
- **F. The 2027 menu is long.** It has 15 links in four groups, beside a separate Quiz button in the header and "Mon profil citoyen" in the menu. Readers can't tell how "Mon profil citoyen" relates to claiming a town.
- **G. The drawing's caption gets cut off.** At about 870 px wide, "Un village de France, en attendant le vôtre" sits on the house fronts and its end is cut.

### Recommendations, in order
1. **Make claiming unlock local content on the homepage** (fixes A). Add a "Chez vous" block under the band, filled from data the town page already has:
   - how the town voted in the 2022 first round against the national result;
   - the 2024 legislative result in the reader's district;
   - the MP's last three recorded votes;
   - one town figure (debt per inhabitant or the quality-of-life rank).

   That turns "vue de Colmar" into something true. It also gives the unclaimed state a concrete pitch: show the same block blurred with "Choisissez votre commune pour voir comment elle a voté".
2. **Say what the reader gets, in three short points, under the button** (fixes C):
   - "Comment votre commune a voté";
   - "Votre député et ses votes";
   - "Votre commune dans chaque classement".

   Keep the privacy line.
3. **Stay on the homepage after claiming** (fixes B). Redraw the band, then show a confirmation: "Votre député : Brigitte Klinkert. Retrouvez-le dans le menu, sous Ma commune."
4. **Ask before opening the explorer** (fixes D). With no town chosen, the "Ma commune" tab should open the town search first, with the same three points.
5. **One name for the daily content** (fixes E): "La note du jour", with a weekly edition on Sundays called "La note de la semaine" in both the heading and the link. Rename "Le point du jour" or fold it in.
6. **Shorten the 2027 menu** (fixes F). Move parrainages, comment ça marche and the three programme anchors to the second-level row only. Either merge "Mon profil citoyen" with the town choice ("Mon profil : ma commune, mon quiz, mon candidat") or explain it on its first line.
7. **Fix the caption** (fixes G). On mid widths, place it above the drawing as on phones, or shorten it.

Following the house rule, 1, 2 and 3 should be mocked up as options before anything is built. 4–7 are small fixes.
