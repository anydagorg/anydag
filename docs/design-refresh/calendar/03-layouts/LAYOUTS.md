# The calendar, depth C3: the ranges and the layouts

How much time is shown, and in what shape. Sketches of structure, in grey, on the week of
30 November 2026 seen on Friday the 4th. The screens at window scale are depth C4.

[`layouts.html`](layouts.html) draws it. `python3 docs/design-refresh/calendar/03-layouts/build.py`
writes the page, reusing depth C1's week and depth C2's day list.

## Settled with no fork

- **Three ranges: Day, Week, Month.** The switch names how much time is shown. *Rows* and *Days*,
  with its number from 1 to 14, go: a list of a day needs no narrower week (findings 1 and 2). The
  header's title is the range, *Fri 4 Dec*, *30 Nov to 6 Dec*, *December 2026*, with Today and two
  arrows beside it.
- **It opens on the week.** This week, as the task module opens on This week (T4.0). The range last
  used is this browser's, as now.
- **The side holds the plan, not a small month.** Beside the days sits *This week, no day yet*, then
  *Pull from Todo* (C1.1). The small month goes; the header's title opens one, to jump to a date.
- **Display holds what is shown**: tasks, the notes' count (C2.3), each outside calendar by its
  name (C1.2), a project and a tag. And the layout, where there is one to choose.
- **A day's heading opens the day**, in a week and in a month. *3 more* in a month opens that day.
- **On a phone** a week is its days down the page, today first. A month keeps its dots and the
  chosen day's list, as it ships. The plan's side is a sheet opened from the header.

## Decision 1: the week, as lists

C1.1 made a day a list. Seven lists can sit side by side or one under another.

| | What it is | What it buys | Costs |
|---|---|---|---|
| **A. Side by side, and down the page when narrow** (recommended) | Seven columns. A row takes the lines its name needs. When a column would be narrower than about 120 px, a working number, the week becomes B: a window near 1100 px, and every phone | It reads as a calendar, and days are compared at a glance | Names wrap to two or three lines; a full day is a tall column beside empty ones; two shapes of one week to build |
| B. Down the page, always | Each day is a band across the page, its rows as wide as any list in the app: a time or a mark, a name, a fact at the right | One shape at every width, and no name is ever cut | It reads as a list, not as a calendar, and a full week runs past the window |

Beside others: Things' Upcoming is B, days down a page. Notion Calendar and every hour grid are
columns. Linear has no calendar. Craft draws a strip of days above a daily note. Obsidian has none
of its own.

## Decision 2: the hours

C1.1 kept the hours for when overlap matters. Where they are is open.

| | What it is | What it buys | Costs |
|---|---|---|---|
| **A. A second layout, for a week and for a day** (recommended) | Display offers *List* or *Hours*, as it offers List or Board for tasks (T4.4), and each range remembers its own. In Hours a day's marks and tasks sit in a strip above its events, and the plan's side stays | The person whose week is meetings has the week they know; C1.1's accepted cost is paid back | Five screens to draw and keep in step: a day and a week in two layouts each, and the month. Hours across a week are narrow again below about 1100 px |
| B. Only a day is in hours | A week is always lists and a day is always hours: its tasks at the left, its events at their times | One shape for each range, and no layout to choose | A free afternoon is found one day at a time |
| C. No hours | Lists only. An event says when it ends, and one that overlaps another says so in words | The least to build | Free time is never seen, only worked out, and pulling an event's end has nowhere to happen |

## Decision 3: the month

A task has a day only inside the week being worked (T3). Further out it has a week, so a month
cannot put every task on a day.

| | What it is | What it buys | Costs |
|---|---|---|---|
| **A. Days hold what is fixed; a week says what it holds** (recommended) | A day holds its marks and its events, three lines and then *3 more*. Each week's row begins with the week itself: how many tasks are planned for it, or how it is going. That cell opens the week, and a task dropped on it is planned for that week | The month says the truth about every week, in the model's own terms | A task picked for today is not on today in the month; it is in the week's count |
| B. Everything on its day | Tasks sit on the days they were picked for or finished on, with the marks and events | What a month grid usually shows | This week is crowded and every other week looks empty, which says the wrong thing about them |
| C. A list of weeks | No grid. A month is its weeks, each a row that says what it holds in words | The plainest reading of *a task has a week* | The shape of a month is gone, and with it the one place a date is found by eye |

## What was agreed

On 4 December 2026 the maintainer took the recommendation in each: **a week of lists is seven
columns, and days down the page when narrow** (C3.1); **the hours are a second layout, for a week
and for a day** (C3.2); **in a month, days hold what is fixed and a week says what it holds**
(C3.3). The entries are in [`../../DECISIONS.md`](../../DECISIONS.md).

The comparisons with Things, Notion Calendar, Linear, Craft and Obsidian are from memory, not
re-read for this depth.
