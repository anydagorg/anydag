# The calendar, depth C4: the screens in grey

The agreed ranges and layouts (C3), drawn inside the agreed shell at 0.72 of their pixels, with no
hue. Friday 4 December 2026 at 11:36, in the development vault. Making, moving and opening a thing
are depth C5.

[`screens.html`](screens.html) draws it. `python3 docs/design-refresh/calendar/04-screens/build.py`
writes the page; the window is depth 4's and the task marks are depth T5's. The finished tasks on
each day are This week's, as T5 drew them.

## What the earlier depths already settle

| Rule | On these screens |
|---|---|
| A day is a list (C1.1, C2.0) | Its marks, then its events by time, then the tasks picked for it, then how many notes were made. In a column a row leads with its time or its state mark and the name wraps under it |
| Told by shape (C2.0, T5.0) | A mark is outlined. An event from another calendar is dashed and quiet. A task carries its state mark. *Overdue* is heavy and nothing else is |
| One header (3.2, C3.0) | The range, two arrows and Today; how the week is going (T5.4); then Day, Week and Month, Display, New event |
| Today is a filled disc (depth 4) | On its number, in every range. The line of now is drawn on today only |
| Finished is quiet (T5.0) | A done task keeps its day and loses its weight |

## The screens, as drawn

1. **A week, as a list**, at 1440 and 390 px. Seven columns of about 140 px. The side holds the week's
   tasks with no day, *Pull from Todo*, and at its foot what next week already holds. A hairline
   parts a day's events from its tasks. On a phone the days run down the page, opened at today;
   the range is a menu and the plan's side is a sheet.
2. **A week, in hours**, at 1440 px. The same side. A strip holds each day's marks and tasks; the
   events sit at their times. Two events that overlap are drawn one over the other, the later one
   set in, so both names stay readable.
3. **A day.** In hours at 1440 px: the side adds what was picked for the day, so the page is only
   time, and an event shows its place when it has the room. As a list at 1024 px: the reading
   column, a row being the time, the name and one fact at the right.
4. **A month**, at 1440 and 390 px. Each row begins with its week and what it holds. An event that
   spans days is one band across them. A day shows three lines, then how many more. On a phone a
   dot is an event and a square is a mark; under the grid sits the chosen day, then its week in
   one line.
5. **A week when the window is narrow**, at 1024 px: the days down the page, opened at today.
6. **An event** is a file, so it opens as a page: its title, one line of quiet words that are each
   a control (when, where, how it repeats, its reminder), then its text. More holds *Turn into*
   (T3). **An event from another calendar** is not a file, so not a page: a card where it was
   pressed, with *Keep in the vault* (C2.4). **Display** holds the layout of each range, what is
   shown, and each outside calendar by its name and when it was last read.

## Decision 1: the days already past

On a Friday, four of the seven columns are over.

| | What it is | What it buys | Costs |
|---|---|---|---|
| **A. They stay, and go quiet** (recommended) | An event that is over loses its weight, as a finished task does | The week still shows what it held, and the eye lands on what is left | Four of seven columns hold little that is still to come |
| B. They stay as they were | Past and coming events are drawn alike; only the tasks say what is done | As the calendar ships, and as most calendars do | The eye has to find today before it reads anything |
| C. They fold | A day that is over folds to its name and what was finished; the days left take the room | Names fit on one line | A day changes place and width through the week, and dropping a thing back on Tuesday means unfolding it |

## Decision 2: which hours are drawn

Finding 1: most of a week in hours is empty.

| | What it is | What it buys | Costs |
|---|---|---|---|
| **A. The hours the range needs** (recommended) | From the first event to the last, never less than 09:00 to 18:00, fitted to the window | No scroll and no setting; nothing is ever below the window | An hour is not the same height every week, and one late dinner makes every hour shorter |
| B. All twenty-four | The whole day, scrolled to now. As it ships, and as Notion Calendar does | An hour is always the same height | Most of it is empty, and dinner at 19:30 is below the window until it is scrolled to |
| C. A working day, the rest folded | 09:00 to 19:00, with what is earlier or later as a line of words above or below | Steady and compact | An evening is never a block, and an event cannot be pulled past the fold |

## Decision 3: what is coming, past Sunday

A week ends on Sunday, so on a Friday little of what is coming is on the page. C1 named *a list of
what is coming* for C3, and C3 did not draw one; it is settled here.

| | What it is | What it buys | Costs |
|---|---|---|---|
| A. Nothing more | The arrows and the month answer | The least | On Friday afternoon the milestone on Wednesday is one press away, not in view |
| **B. Next week, at the foot of the side** (recommended) | The side ends with what next week already holds: its count of tasks and its marks. It opens next week | A few lines, where the plan is read | It says what is fixed, not the whole week |
| C. A fourth range, Coming | A list of the days from today on, as Things' Upcoming | A full answer | A fourth entry in the switch, and on a phone it is nearly the week |

## What was agreed

On 4 December 2026 the maintainer agreed the screens as drawn (C4.0) and took the recommendation
in each decision: **the days already past stay, and go quiet** (C4.1); **the hours drawn are the
hours the range needs** (C4.2); **what is coming is next week, at the foot of the side** (C4.3).
The entries are in [`../../DECISIONS.md`](../../DECISIONS.md).

The comparisons with Things, Linear and Notion Calendar are from memory, not re-read for this
depth.
