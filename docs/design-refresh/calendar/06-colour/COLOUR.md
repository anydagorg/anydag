# The calendar, depth C6: colour on the four themes, and the split

The last depth. The grey screens of C4 take the roles depth 7 agreed, on the four themes depth 8
leaves the app with: Paper, Paper Dark, Neutral and Neutral Dark. No hue is invented and no role
is added.

[`colour.html`](colour.html) draws it. `python3 docs/design-refresh/calendar/06-colour/build.py`
writes the page; the themes' values and the way a grey frame reads a theme's roles are depth
T7's. The split is in [`../SPLIT.md`](../SPLIT.md).

## From grey to role

Every grey on the calendar maps onto a role that exists, by the rules of 7.0, 7.1 and T7.0.

| On the calendar | Role |
|---|---|
| The page; the side, a week's cell in a month, today's column | `paper`; `paper100` |
| An event of the vault, in Hours | `paper200` with a `slate` edge, `ink` words |
| An event that is over | `paper100` and `slate` words |
| An event from another calendar | `paper` with a dashed `outline`, `slate` words |
| A mark: a deadline, a milestone, a target | an `outline` border and `ink`; an event across days is a `paper200` band |
| *Overdue* | `dangerText`, heavy |
| Today's disc, and the line of now | `ink` with `paper` figures: where you are is grey and weight (7.1) |
| The thing whose card is open; the card | `paper200` and heavy; `card` with an `outline` border and a menu's shadow |
| The row the keys are on; a row being typed | the `accent` ring |
| A day, or a week's cell, a thing is dragged onto | `accentSoft` with an `accent` outline (T7.0) |
| *New event* | `accent` with `card` text: the one strong shape |
| A task's state mark, the week's bar | `slate`: shape and length only (T7.0) |

Drawn on the page: a week as a list on the four themes, the same week in hours on Paper and Paper
Dark, and a row's states on all four.

## Decision 1: what has a hue on the calendar

| | What it is | What it buys | Costs |
|---|---|---|---|
| **A. Only what is overdue** (recommended) | Today's disc and the line of now are ink. An event is told from another calendar's by its shape | Depth 7 and T7.1 as agreed, and the same page in Neutral | Now is found by its weight, not by a colour |
| B. And now is the accent | Today's disc and the line of now take the accent | Most calendars colour now, and it is found at a glance | It amends 7.1: the accent would say where you are as well as what can be acted on, and in Neutral it is ink again |
| C. And each calendar has a hue | The vault, Work and Family each take one of the theme's ten hues as an edge | Two calendars are told apart without reading (Notion Calendar, Google Calendar) | A hue on every event, a colour to pick for each calendar, and greys in Neutral. C2 left it out |

## Decision 2: the issues

Fourteen issues in three waves, and a comment on six already filed: [`../SPLIT.md`](../SPLIT.md).
File them and comment, or change the cut first.

## What was agreed

On 4 December 2026: **1 A**, only what is overdue has a hue; **2**, the fourteen issues are filed
as cut, and the six comments posted. They are #735 to #748. The entries are C6.0 to C6.2 in
[`../../DECISIONS.md`](../../DECISIONS.md).

## One correction

C5.0 said *the clock Settings says*. Settings has *Weeks start on* and no choice of clock today.
The split's C-11 uses the 24-hour clock the calendar already draws, in its fields too; a 12-hour
choice is an open question for that issue.

The comparisons with Notion Calendar and Google Calendar are from memory, not re-read for this
depth.
