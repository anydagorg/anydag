# Depth 7: colour, last

The agreed structure painted with the three themes as they ship. The drawing is
[`colour.html`](colour.html), opened in a browser as it is; three buttons repaint its first frames
in Paper, Paper Dark and Neutral. `build.py` beside it writes that file from `colour.css`, whose
values are copied from `themes/<name>/theme.json`, and depth 5's `components.css`.

No hue is invented and no role is added for the structure: every frame reads the roles `DESIGN.md`
already names. Three things are forks.

## 1. How much colour, and what the accent means

The structure already tells current, selected, focused and overdue apart without hue (decision
5.0). The question is what colour adds on top.

| | A. The accent means act (recommended) | B. The accent also says where you are | C. Kinds and states have hues |
|---|---|---|---|
| The accent is on | the primary action, the focus ring, a selected row's outline and tick, a link | all of A, and the current sidebar row, the switch's choice and the current tab's edge | as A |
| Where you are | the surface colour coming forward on a strip, the deeper grey on the page, and the heavy weight | the accent's soft tint | as A |
| Other hues | danger for what failed, what destroys and what is overdue; warning and success on a toast and a status line only | as A | a hue per kind of file on its mark, warning for *due today*, success on a done task |
| Optimises for | finding the one action; an accent with one meaning | finding where you are | scanning a mixed list by kind |
| Costs | the current row is quieter than today's blue tint | the accent means three things on one screen, and a selected row and the current row share a tint | four more hues beside a coloured canvas, and it cannot hold in Neutral, whose hues are greys by design |
| Who does it | Linear, Things | Obsidian's default; the sidebar today | Notion, Craft |

## 2. From grey to role (drawn once)

| What it was in grey | Role | Where |
|---|---|---|
| The page | `paper` | behind a board, a list, a note's column, the page header |
| A strip | `paper100` | the sidebar, the window row, a list's section band, a row under the pointer on the page |
| One step deeper | `paper200` | a row under the pointer on a strip, the switch's choice, a pressed control |
| A raised surface | `card` | a menu, a dialog, a toast, a field, the side panel, and the current row on a strip |
| Text, and quiet text | `ink`, `slate` | a row and a title; a fact, a label, an icon at rest |
| A control's edge, a divider | `outline`, `outlineSoft` | a field, a secondary button; between rows and regions |
| The one strong shape | `accent` with `card` text | the primary action |
| The ring and the selection | `accent`; `accentSoft` under `ink` | focus; a selected row's outline, tick and tint; a drop target |
| Needs you, failed, destroys | `dangerText`, and `danger` for a fill | an overdue date, a failure's words, the button that empties the trash |
| Saved, synced; a caution | `success…`, `warning…` | a toast and the sidebar's status line only |

Two rules for the states. **Current is grey and weight; selected is accent.** And **a state keeps
its means from depth 5**: the hue is added to the words, the weight, the outline and the tick, and
replaces none of them, so the app reads the same in Neutral, in greyscale, and to someone who
cannot tell red from green.

## 3. Paper's accent on its deepest strip

Open in `DESIGN.md`: in Paper, accent text on `paper200` measures 4.3 to 1, under the 4.5 floor.
With direction A a row under the pointer on the sidebar is `paper200`, so a link can land there.

- **A. Move the accent a step (recommended).** `#2A63E0` becomes `#235EDF`: the same blue to the
  eye, and it passes on every ground (5.62 on card, 5.30 on paper, 4.95 on paper100, 4.52 on
  paper200, 4.83 on accentSoft). One value in one theme.
- **B. Forbid the pair.** Keep the value; a check refuses accent text on `paper200`. One more rule,
  and a link in a row under the pointer has to change colour to obey it.
- **C. Leave it.** It stays an open line, and direction A makes the case less rare.

## 4. The scrim behind a dialog

Open in `DESIGN.md`: the scrim borrows `color.shadow` because no theme has a scrim of its own.

- **A. Its own role, today's values (recommended).** Each theme gains `color.scrim`, set to what
  its shadow is now. Nothing changes on screen; a theme can tune its shadows without moving its
  scrim, and the open line closes.
- **B. Its own role, and deeper.** About a third of the ink in the light themes and 60% black in
  Paper Dark. A visible change to every dialog, for a problem nobody has reported.
- **C. Keep borrowing the shadow.** No change; two jobs stay on one token.

The third open line in `DESIGN.md`, the tooltip's layer sitting above its token, is not a colour
question and gets its own small issue.

## 5. What this leaves

This is the last depth. Once it is agreed, its issues and depth 6's are proposed before they are
filed, and the branch is ready for a pull request when the maintainer asks for one.
