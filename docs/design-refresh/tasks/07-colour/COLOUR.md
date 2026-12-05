# The task module, depth T7: colour, and the split

The last depth. The grey screens take the roles depth 7 agreed, on the four themes depth 8 leaves
the app with: Paper, Paper Dark, Neutral and Neutral Dark. No hue is invented and no role is added.
Then the work is cut into issues, in [`../SPLIT.md`](../SPLIT.md).

[`colour.html`](colour.html) draws it. `python3 docs/design-refresh/tasks/07-colour/build.py` writes
the page from depth T5's screens; Paper's and Paper Dark's values are copied from
`themes/*/theme.json` with the accent 7.2 agreed, and Neutral's and Neutral Dark's from depth 8.

## From grey to role

| On the task screens | Role |
|---|---|
| The page, a card on a board, a field | `paper`; `card` for the card and the field |
| A band, a board's column, the sidebar | `paper100` |
| The row open beside the list | `paper200` and heavy: current is grey and weight (7.1) |
| A row under the pointer | `paper100` |
| A selected row, a band or a column a task is dragged onto | `accentSoft` with an `accent` outline, and the tick |
| The row the keys are on | the `accent` ring |
| *New task* | `accent` with `card` text: the one strong shape |
| The seven state marks, the week's bar | `slate`: shape and length only |
| A title; a fact, a number, the app's lines in a log | `ink`; `slate` |
| *Overdue* | `dangerText`, heavy, first in its band |
| *Waiting for you*, *Blocked by* | `ink`, heavy: it needs you, and nothing failed |
| A finished row | `slate` words, the mark filled |

The page draws This week on the four themes, and a row's nine states on each.

## Decision 1: what has a hue on a task screen

| | What it is | What it buys | Costs |
|---|---|---|---|
| **A. Only what is overdue** (recommended) | The accent says what can be acted on, `dangerText` says overdue, and everything else is ink, slate and shape | Depth 7 as agreed, and the same page in Neutral | A finished week is no brighter than an unfinished one |
| B. And done is green | The done mark and the week's bar take `success` | A small reward where the work is | It amends 7.0, which keeps `success` for a toast and the sync line, and in Neutral the reward is a hue the theme does not otherwise have |
| C. States and priorities have hues | In progress, In review and Done each take a hue from the theme's ten; Urgent takes `dangerText` | Linear's marks. A state is found by colour before it is read | What 7.1 rejected for kinds and states: three more hues on every list, and they turn to greys in Neutral |

## Decision 2: a project's colour

Today a project has one of the ten hues, worn by its folder. T3.3 made the project a file with no
folder to wear it.

| | What it is | What it buys | Costs |
|---|---|---|---|
| **A. A project is its name** (recommended) | No colour. A project is told by its word in the slot, in the sidebar and on its page | One thing fewer to choose | Today's project colours are dropped by the conversion |
| B. A project keeps a dot | The project's hue is a dot before its name, wherever the name is | Two projects are told apart down a column without reading | A colour to pick for each project, and a dot beside every tag's dot |

The comparison with Linear is from memory, not re-read for this depth.

## What was agreed

On 4 December 2026 the maintainer took the recommendation in each: **only what is overdue has a
hue** (T7.1), **a project is its name** (T7.2), and **the split is filed** as nineteen issues with
a comment on six already filed (T7.3): #716 to #734. The table *From grey to role* above is T7.0. The entries are
in [`../../DECISIONS.md`](../../DECISIONS.md).
