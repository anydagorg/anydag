# The landing page: the split into issues

Issues [#652](https://github.com/mouhcineToumi/anydag/issues/652) and
[#259](https://github.com/mouhcineToumi/anydag/issues/259). Numbers in the *Builds* column are
entries under *The landing page* in [`../DECISIONS.md`](../DECISIONS.md).

**Status: agreed and filed on 4 December 2026.** #259 was rewritten to the agreed design and #705,
#706, #707 and #709 were filed beside it, each at `status: triage` for the maintainer to mark ready.

## What changes in #259

#259 was filed before the depths, with the visual direction as its open question. The agreed design
answers it and changes three things the issue asks for:

- **Four or more persona showcases become two vaults** (L1.1): a study vault and an engineering
  vault, each section taking the one that shows it best (L2.2).
- **A vault to download as a template is not on the agreed page.** It can be its own issue later.
  The issue's body as it was before the rewrite is in its edit history on GitHub.
- **The README is a separate, later step** (L1.4), so the page does not wait for it.

What it keeps: plain HTML, CSS and JS with no build; no analytics; pictures drawn by a script from
committed vaults, in light and dark; believable content with no real company's branding; phone
width, and a Lighthouse accessibility score of 95 or more.

## The issues

| # | Issue | Builds | Size | Needs |
|---|---|---|---|---|
| #705 | **Two showcase vaults.** A study vault of several hundred notes linked with `[[wikilinks]]`, dense enough that the Graph is worth showing, holding the note *How memory works*, the board *Map of learning* and the quiz *Memory basics*; and an engineering vault holding the ERD, the sequence diagram, a project's tasks and a week of events. Written, not generated filler, and committed. | L1.1, L1.2, L1.5, L2.2 | L | |
| #706 | **The picture script.** Draws the nine pictures by running the app on the two vaults: each in Paper and Paper Dark, in a desktop and a phone crop with text near 11 px. The Graph is drawn in the field's own palette (white on the accent), with a few seconds of it settling as a recording and a still. Run by hand; its output is committed. | L1.2, L4.0, L5.0, L5.1, L5.2 | L | #705 |
| #259, rewritten | **The page.** The first screen and eight sections with the agreed 281 words; each picture the width it needs and the Graph edge to edge on the accent field; Paper and Paper Dark, their colours written from the theme files by a script and held by a check; Inter and Fira Code as shipped; one quiet band; the phone layout; no lightbox; nothing moves on scroll. | L2.0 to L5.3 | L | #706 |
| #707 | **The button downloads the file.** The first button names the visitor's system and fetches that release file; the other two sit beside it; a phone gets *Download for your computer*; with scripting off the three are plain links to the files. Needs a stable address per system, which is a choice for the release workflow. | L2.0, L3.0 | M | |
| #709 | **The README follows the page.** The same words and pictures, light or dark by `prefers-color-scheme` as today. | L1.4 | M | #259 |

#707 does not depend on the redesign and can land on today's page. #709 also waits for #708 if the
count of themes is to be right.

## Not an issue yet

`anydag.com` does not resolve, and nothing in the repository publishes `site/`. Where the page is
hosted is the maintainer's choice; an issue follows it.

## What every issue carries

- The decisions it builds, by number, and the drawing that shows them under `landing/`.
- `site/` stays plain HTML, CSS and JS with no build, no analytics and no cookies.
- Checked at 1440, 1024 and 390 px, in Paper and Paper Dark, with scripting off and with reduced
  motion.
- Labels: `type: docs` or `type: feature`, a `size:` and a suggested `agent:`, filed at
  `status: triage` for the maintainer to mark ready.
