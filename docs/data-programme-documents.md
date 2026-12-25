# Programme documents and later statements

Two files in `public/data/programmes/`, checked by `scripts/check-programme-docs.mjs` (part of the build).

## documents.json: the candidates' own PDFs

- Only the candidate's or party's own document. No coalition text, press summary, think-tank file or third-party copy.
- `source` is the PDF on the official site and is what the button opens. Most sites forbid copies elsewhere, so a copy
  under `public/docs/programmes/` (`file`) needs clear permission. It would also be paid for in Vercel traffic.
- `group`: `programme` (the programme itself), `booklet` (one theme), `older` (an earlier election).
- `pages` and `bytes` are measured on the downloaded file, which must start with `%PDF-`: some old addresses now
  answer with a web page.
- No PDF: write a `note` saying so and a `link` to the official text. Never fill in a sign-up form to get one.

## declarations.json: what the candidate has said since

- `contradiction`: cannot be true together with the measure on file. `modified`: replaces an earlier version or changes
  part of it. `clarified`: adds a detail. `new`: no measure on file.
- `measure` is the id in `<slug>.json`. The quote is checked on the page cited before it is added.
- `seen: true` when the page has no date: `date` is then the day it was read.
- If the measure on file was copied wrongly, correct the measure; that is not a statement by the candidate.
