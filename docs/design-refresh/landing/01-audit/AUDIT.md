# Landing page, depth L1: the brief and the audit

What `site/` is today, what its redesign has to settle first, and the depths that follow. This is
the landing page's own ladder, beside the app's seven depths; its earlier start is
[#259](https://github.com/mouhcineToumi/anydag/issues/259), still in triage with its visual
direction open. Nothing here is a design yet, and nothing in `site/` has changed.

The page was served from `site/` on 4 December 2026 and captured at 1440 × 900 and 390 × 844 in both
themes. [`audit.html`](audit.html) is the same account with the pictures; they are in
[`screens/`](screens/).

## The brief

**The visitor** followed a link from GitHub, a post or a friend. They already keep notes somewhere
(Obsidian, Notion, a folder of files) and give the page under a minute before they decide.

**What they must come to believe:**

- One app does the whole loop: write, map, test, plan.
- The files stay theirs: a folder of Markdown, no account.
- It is real and finished, which only the product itself can show.

**The one action** is to download it for their system. The second is to read the source.

**Held** from `site/README.md` and #259: plain HTML, CSS and JavaScript with no build; no analytics
and no cookies; light and dark; phone width; working with scripting off; the app's own identity from
`DESIGN.md`.

## The page, measured

At 1440 px wide the page is 7,755 px tall (8.6 screens of 900 px). At 390 px it is 10,259 px (12
screens). It holds 964 words between the header and the footer.

| Section | Height at 1440 | Words | What it holds |
|---|---|---|---|
| Hero | 1.8 screens | 92 | A label, a headline, a paragraph, two buttons, small print, then one picture of the app |
| Features | 1.1 | 223 | Six cards: an icon, a title, a paragraph |
| Screenshots | 2.1 | 118 | Six pictures of the app, two to a row |
| Why it is free | 0.9 | 149 | A list, and a table of promises |
| AI | 0.8 | 153 | A list, and a drawn terminal |
| Download | 1.1 | 204 | A button, four platform cards, install notes |
| Closing band | 0.6 | 25 | A third download button |
| Footer | 0.3 | | Three columns of links |

## The findings

1. **The first screen is all words.** At 1440 × 900 the app's picture starts 805 px down, so 95 px
   of it show; on a phone it starts at about 740 of 844. The headline, *Your notes. Your files. Your
   AI.*, does not say what the thing is; the 46-word paragraph under it does.
2. **The product is shown as thumbnails.** Each gallery picture is a whole 1600 × 1000 window drawn
   about 578 px wide (370 on a phone), so the app's 13 px text lands at under 5 px. Nothing in a
   picture can be read without opening it.
3. **The features are told, then shown somewhere else.** Six cards describe the app in 223 words;
   the pictures come a screen later with captions that say it again. A claim is never beside its
   picture.
4. **Only the learner is pictured.** Every picture is the study vault. The builder, equal since
   decision 1.1, gets a drawn terminal and three lines of a list. None of the twelve grammars for a
   kind of system (ERD, sequence, C4 and the rest) is drawn anywhere on the page, nor is the Graph,
   Search or the Assistant.
5. **The pictures cannot be redrawn, and are about to be wrong.** They were captured by hand from a
   temporary vault that is not in the repository (`site/README.md`). Every one shows the chrome
   that #663 to #684 replace. A dark picture exists only for the board, so in the dark theme five
   of the six gallery pictures are light rectangles on a dark page.
6. **The same claims are made three to five times.** Seven links to one release page, *MIT* five
   times, *No account* and *No cloud* three times each, three primary download buttons, and the
   person's own AI in three wordings.
7. **Download does not download.** The page detects the system and names it on the button; then
   every button and card opens the release page, where the visitor picks one file out of sixteen
   (release 0.9.0), among `.blockmap` and `.yml` files.
8. **The look is a template's, and it has drifted from the app.** Seven labels in tracked capitals
   above the headings and three more in the footer; six icon tiles; a glow behind the hero and a
   gradient band at the foot; a terminal drawn with three coloured dots. The accent does six jobs
   where decision 7.1 gives it one. Its value is `#2f6bf0`, which is neither Paper's `#2A63E0` nor
   the agreed `#235EDF`: the palette is copied by hand into `site/styles.css` and no check holds
   it. Neutral appears nowhere.

**Not design, but it changes what shipping means:** `anydag.com` does not resolve today, and
`site/README.md` says nothing in the repository publishes the page. The repository's README already
links to it.

## What works, and stays

- **The facts, and the table that states them.** MIT, no account, no cloud, files in a folder, the
  person's own AI. The table of promises says in five rows what three sections say in paragraphs,
  and it is the one object on the page a visitor would not find on another product's.
- **How the page is built.** No build, no framework, no analytics, no cookies. It works with
  scripting off, picks its theme before the first paint, ships its own fonts, gives every picture
  alt text, and names the visitor's system on the button.

## How five other products open

From memory of their pages, not fetched again for this audit: a sketch of habits, not a record.

| Product | The first screen | How the product is shown below it |
|---|---|---|
| Obsidian | What it is for, a download button, and the app | One claim beside one picture, section by section; a stance on ownership stated once |
| Linear | One sentence saying what it is, and one large picture of the app | Parts of the interface cut out and enlarged until they can be read |
| Things | The name, what it is, and the app | A long walk through the app in large pictures, a feature at a time |
| Craft | A short claim and the app | Documents shown as the things people make with it |
| Notion | A claim, a sign-up, and the app | Uses for each kind of team, each on a page of its own |

All five put the product on the first screen. None leads with a grid of icon cards.

## The four decisions

Each is drawn with its directions in `audit.html`. The recommendation is first.

1. **Who the page speaks to.** *Two readers, one page* (the learner and the builder, each shown by a
   vault like theirs); or *five personas*, as #259 proposes; or *the learner*, as today.
2. **What the page shows as proof.** *Pictures drawn by a script from committed vaults*, light and
   dark, redrawn by one command; or *the diagrams alone*, which the refresh does not touch; or *hand
   captures*, as today.
3. **How far the redesign goes.** *Restructure* (a new story, first screen and sections; the facts,
   the identity and the no-build page stay); or *restyle* (the seven sections stay in order); or
   *polish* (only what can be measured).
4. **The README.** *The page first, the README after*, taking the page's pictures and words; or
   *both together*; or *the page only*.

## The depths that follow

Shorter than the app's seven, and still structure before colour: every drawing through L4 is grey.

| Depth | Subject |
|---|---|
| L1 | Brief and audit (this file) |
| L2 | The story: what the page says, in what order, and what each section shows |
| L3 | The first screen, at 1440, 1280 and 390 px |
| L4 | The sections in grey, at desktop and phone width, with the real words |
| L5 | Colour, type, pictures and motion, onto Paper and Paper Dark in the roles agreed at depth 7 |

After L5, #259 is rewritten to the agreed design before any code is written.

## How this was made

- `python3 -m http.server --directory site`, then a Playwright capture of the whole page and of the
  first screen. The pictures are cut and saved as WebP with `magick`.
- Words and repeats are counted from `site/index.html` with the markup stripped.
- Hallmark's and Impeccable's rules for a page that persuades were the audit's lens. Hallmark's
  linter was not run on the page.
