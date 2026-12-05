# Depth 8: a monochrome theme

Added on 4 December 2026, after depth 7 had closed. On seeing the grey drawings of depths 1 to 6 the
maintainer asked for them as a theme: *a note-taking app should sometimes get out of the way with
its colours*, near Linear's palette. It amends the standing rule that three themes ship as now.

[`mono.html`](mono.html) draws it. `python3 docs/design-refresh/08-mono/build.py` writes the page:
the Tasks frame is depth 7's, the window sketch is the landing page's, and the build measures the
proposed values the way `DESIGN.md` does and stops if a pair of the proposal is under its floor.

## What it is

The grey of the structure, shipped: black, white and the greys between, in a light and a dark
scheme, with hue left only where something needs you.

| Role | Light | Dark |
|---|---|---|
| `paper` | `#FFFFFF` | `#141416` |
| `card` | `#FFFFFF` | `#1D1D20` |
| `paper100` | `#F4F4F5` | `#0E0E10` |
| `paper200` | `#EAEAEB` | `#08080A` |
| `ink` | `#161618` | `#EDEDEE` |
| `slate` | `#5C5D61` | `#A6A7AC` |
| `muted` | `#9A9BA0` | `#6C6D73` |
| `outline` | `#D9D9DC` | `#36363B` |
| `outlineSoft` | `#E8E8EA` | `#27272B` |
| `accent` (recommended: ink) | `#161618` | `#EDEDEE` |
| `accentSoft` | `#E6E6E8` | `#2B2B30` |

The greys carry a trace of blue, about as much as Linear's. Linear's own values were recalled, not
fetched, and nothing here is copied from them. The status roles are Neutral's in light and Paper
Dark's in dark, unchanged.

## Settled with no fork

- **No role is added.** The theme is a folder with the same roles, read by the same chrome.
  Decisions 7.0 to 7.3 hold in it, the scrim's own role included.
- **Hue is kept for what needs you.** An overdue date, a failure and the button that destroys keep
  the danger colour; saved and synced keep success; a caution keeps warning. They are the only hues
  in the window.
- **Diagrams are greys**, as Neutral's ten hues are by design: a kind is told by shade, size and
  label. A chart with seven series is harder to read than in Paper, which is the theme's known
  price.
- **Every pair is measured.** The proposed values pass each pair `DESIGN.md` lists, on every ground,
  in both schemes; `muted` fails as in every theme and stays out of text. The table is in
  `mono.html`. The lowest text pair is `slate` on `accentSoft`, 5.28 in light.
- **A dark scheme comes with it**, nearer black than Paper Dark, which keeps its warmth.
- **Paper stays the default**, and the landing page stays in Paper and Paper Dark (L5.0).

## Decision 1: how it joins the themes

Neutral today is white, with greys of a blue cast, grey diagrams, the system's own typeface and the
most vivid accent of the three themes (`#3355FF`). It has no dark scheme.

| | What it is | What it buys | What it costs |
|---|---|---|---|
| **A. Neutral becomes it, and gains a dark twin** (recommended) | Neutral's colours move to these values, `neutral-dark` is added, the system's face stays. Settings: Light, Dark, Neutral, Neutral Dark | The fewest themes, each with a reason: Neutral was always the plain one, and its blue works against that | Someone using Neutral loses the blue; its screenshots are redrawn; in the app it is the system's face, not the Inter of the drawings |
| B. A new pair beside the three | `mono` and `mono-dark`, in Inter like Paper. Settings: Light, Dark, Mono, Mono Dark, Neutral | Exactly the drawings; nothing that ships changes | Five themes; two plain light themes that differ by an accent and a face; five columns to keep measured |
| C. Neutral becomes it, in Inter | As A, and Neutral moves to Inter and Fira Code | Four themes and the look of the drawings | No theme is left that sets its own typeface, which is what proves a theme can; every Neutral layout changes size, not only colour |

## Decision 2: what the accent is

Decision 7.1 gives the accent one job: what can be acted on, and what the keyboard is on.

| | What it is | What it buys | What it costs |
|---|---|---|---|
| **A. Ink** (recommended) | The primary action is the darkest shape on the page (the lightest, in dark). The focus ring, a selected row's outline and tick and a link's underline are ink | No hue at all until something is overdue or fails: the drawings as they were | A link is told by its underline alone; selected differs from current by outline and tick, not by a tint of colour |
| B. One quiet indigo | `#4F5BC8` in light, `#8E96F0` in dark: near Linear's accent, darkened a step so it passes on every ground | Closest to Linear's app; a link and a selection read at once | One hue is always on screen |
| C. Neutral's blue, as it ships | Only the grounds and greys change; the accent stays `#3355FF` | The least change to Neutral | The most vivid accent stays in the plainest theme, and on the new `paper200` it measures 4.497, under the floor, so it would have to move a step |

## What was agreed

On 4 December 2026: **1 A**, Neutral becomes it and gains a dark twin, keeping the system's face;
**2 A**, the accent is ink. Recorded as decisions 8.0 to 8.2.

## What follows

One implementation issue, filed like the others in [`SPLIT.md`](SPLIT.md): the theme folder or
folders, the Settings labels, the columns in `DESIGN.md`'s contrast tables, `PRODUCT.md` and the
README's count of themes, and the screenshots that name the theme. No app code changes before then.
