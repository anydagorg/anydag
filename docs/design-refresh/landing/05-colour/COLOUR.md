# Landing page, depth L5: colour, type, pictures and motion

The agreed page in Paper and Paper Dark. [`colour.html`](colour.html) draws the first screen and the
whole page in both themes, and the three things left to choose.
`python3 docs/design-refresh/landing/05-colour/build.py` writes it from the sections of
`../04-sections/build.py`; [`colour.css`](colour.css) only maps the grey drawing's tokens onto the
themes' roles. The pictures are still sketches of what the script will draw.

## Settled with no fork

**The page reads the themes' roles.** Values are those of `themes/paper/theme.json` and
`themes/paper-dark/theme.json`, with Paper's accent at the value agreed in decision 7.2.

| On the page | Role | Paper | Paper Dark |
|---|---|---|---|
| The page's ground | `paper` | `#FBF8F3` | `#202226` |
| The quiet band: *Yours*, the footer | `paper100` | `#F4F0E9` | `#1A1C20` |
| A picture's frame, a button's face | `card`, with an `outline` line | `#FFFFFF` | `#2A2D33` |
| Headings and text | `ink` | `#1E2430` | `#E9E7E2` |
| The sentence under a heading, small print | `slate` | `#5C6472` | `#A8ADB8` |
| The download button, links, the focus ring | `accent` | `#235EDF` | `#6B9BFF` |

- **The accent means act** (decision 7.1): the download buttons, links and the focus ring. No
  coloured headline, label, icon tile or band. The colour a visitor sees is the app's own, inside
  the pictures: a diagram's hues, the Graph's kinds, a quiz's right answer.
- **The palette is read, not copied.** A script writes the page's colour variables from the two
  theme files and a check holds them, so the page cannot drift from the app again (finding 8 of the
  audit: today's accent is `#2f6bf0`, which is no theme's).
- **Inter and Fira Code, as shipped.** Headline 64 px, a section's heading 44 or 40, the sentence
  under it 18 to 20, small print 14, all Inter; file text in Fira Code. Both are already in
  `site/assets/fonts`, self-hosted.
- **Pictures follow the visitor's theme.** Every picture exists in light and dark. The last one,
  under the download, is the app in the theme the visitor is not in, which is how the page says
  there is more than one.
- **Almost nothing moves.** No reveal on scroll, no parallax. A button answers in 120 ms as in the
  app (depth 6). The theme switches at once. Pictures are readable where they stand, so they are not
  links and the lightbox goes.
- **What the script draws.** Nine pictures, each in two themes and two crops (desktop and phone):
  the board, the note, the Graph, the ERD, the quiz, the tasks, the week, the sequence diagram and
  the window again.

## Decision 1: the ground under the Graph

| | What it is | What it buys | What it costs |
|---|---|---|---|
| **A. The dark theme's ground, always** (recommended) | In Paper the Graph sits on a Paper Dark band and is drawn by the app in that theme; in Paper Dark the band is one step deeper (`paper200`) | A graph reads best as light on dark; the page gets one large moment; the second theme is shown without a word | One section in Paper does not follow the visitor's theme |
| B. The page's ground | The Graph follows the theme like every other picture | Quiet and consistent | In Paper it is the palest picture on the page, where the page wants its strongest |
| C. An accent field | The Graph in white on the accent | The loudest | It spends the accent on a ground, against decision 7.1, and the Graph loses its kinds |

Obsidian's and Linear's pages show their pictures on dark, as recalled; neither was re-fetched for
this depth.

## Decision 2: whether the Graph moves

| | What it is | What it buys | What it costs |
|---|---|---|---|
| **A. It settles once** (recommended) | When the section comes into view the Graph plays a few seconds of itself coming to rest, recorded from the app by the script, then stops for good. Reduced motion or no script: the still | The one thing a graph has that a picture of one does not, and it is what the app does: at rest nothing runs | A short video in each theme to make, carry and keep fresh |
| B. A still | One picture, like the others | Nothing to load or to go wrong | The Graph is a pattern of dots |
| C. Live | The app's own Graph on the page: drag it, hover a note | The most persuasive | A built piece of the app and its data on a page with no build; WebGL on phones |

## Decision 3: the headline's face

| | What it is | What it buys | What it costs |
|---|---|---|---|
| **A. Inter, the app's face** (recommended) | Inter 700 for headings as for everything else | The page looks like the app it shows; the brush-pen mark stays the only flourish; no font to add | The least voice of the three |
| B. A grotesque with more character | Bricolage Grotesque for headings only | More voice | A second identity beside the app's, and a font file |
| C. A reading serif | Literata for headings only | Bookish, which suits the learner | It does not suit the builder, and it is the look a notes app is expected to have |

## What was agreed

On 4 December 2026: **1 C**, the Graph on an accent field; **2 A**, it settles once; **3 A**, Inter.
Decision 1 went against the recommendation, and it is the page's one exception to decision 7.1. What
follows from it is in `DECISIONS.md` (L5.1): the field is Paper's accent in both themes, the Graph
on it is white and does not show its kinds, and the script draws that picture with a palette no
theme has.

## After this depth

The design is whole. Issue #259 is rewritten to it, and split where the work divides, before any
code is written; the README follows the page.
