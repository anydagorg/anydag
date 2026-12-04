# The calendar, depth C1: brief and audit

The maintainer's brief, 4 December 2026: most of the app is redesigned, so it is the calendar's
turn, to be imagined again as the task module was.

[`brief.html`](brief.html) draws the three directions on one week, seen on Friday 4 December.
`python3 docs/design-refresh/calendar/01-brief/build.py` writes it. The pictures in
[`screens/`](screens/) are the app as it ships (`npm run dev`, 4 December 2026), taken by
[`capture.js`](capture.js) on a vault it makes for itself: eight events, six tasks, three notes.

## What is wrong today

Read off the app and `docs/architecture/tasks-projects-calendar.md`. The mechanics are sound: the
time zone is handled with care and the gestures are good. What is missing is a reason to open it.

1. **Most of the week is empty hours.** The week gives the hours from eight to eight, on seven days,
   to six timed events. The week's other seven things, four tasks and three notes, share a strip
   along the top that shows three to a day and puts the rest behind *1 more*
   ([week](screens/week.webp)).
2. **A task is drawn where it is due.** On the model agreed in T3 a task has a week, a day and,
   rarely, a deadline. A task promised for this week with no day yet has no square to be in, so the
   calendar cannot show the plan.
3. **Notes are here by the day they were made.** History, among plans: three of Friday's four
   things in the strip are notes made that day. A note cannot be moved, because no line of its file
   says its day.
4. **Four views, and two are the same week.** Month, Week, Rows and Days, with a number from 1 to
   14. Rows is the week on its side: 24 hours across about 600 px, so a 45-minute call is a mark
   20 px wide with no name and no time ([rows](screens/rows.webp)).
5. **A name often does not fit.** At 1440 px two calls that overlap show *10:00* and *10:30* and no
   name. At 1024 px a week's column is about 40 px wide ([laptop](screens/laptop-week.webp)) and at
   390 px about 44 px ([phone](screens/phone-week.webp)). What can be read is three days wide
   ([days](screens/days.webp)), or the phone's month with a day's list under it
   ([phone month](screens/phone-month.webp)).
6. **Opening anything leaves the calendar.** A click opens the event or the task as a page, and
   nothing shows an event's text beside the days.
7. **An event knows only when.** A start, an end, the zone and tags ([event](screens/event.webp)).
   No place, no repeat and no reminder: a weekly call is a file a week. The architecture notes list
   these as left out on purpose; from scratch, each is asked again at C2.
8. **Only what was typed here is here.** The person's other calendars are not shown, so an empty
   Friday here does not mean a free Friday, and the day is planned in two places.
9. **Its own header, its own names, its own clock.** *Calendar* in the top bar and *December 2026*
   under it. View options are called *Show* ([show](screens/show.webp)), where the agreed name is
   Display. The grid says 14:00 while the event's page and the card that makes one
   ([new](screens/new.webp)) use the browser's own fields, which in the capture say 02:00 PM and
   12/05/2026.
10. **No keys, and a menu that cannot plan.** No key goes to today, to the next week or to another
    view: the page answers Escape and the menu key. An item's menu is Open, Open in new tab,
    Duplicate and Move to trash ([menu](screens/item-menu.webp)). Nothing turns an event into a
    task, and no list of tasks sits beside the days to drag from.

## What stays, even from scratch

- **Plain files.** An event is a Markdown file with its time in the frontmatter.
- **The arithmetic.** Placing, packing and snapping are in `src/calendar/model.ts`, with no drawing,
  tested without a browser. A time carries its offset, and one zone serves the page.
- **The gestures.** A drag on empty time makes an event, a drag on one moves it, its last pixels
  pull an end, and Enter in the title makes it at once.
- **Two writers.** A person and an agent write the same file, and every action is also an MCP tool.
- **The phone's month.** Dots under the days and the chosen day's list beneath: the one layout
  today in which every name can be read.

## Settled with no fork

- **It lives in the agreed shell.** One page header with the range, the views, Display, *New event*
  and More; one side panel; find and run. Calendar stays one of the five places.
- **It reads the agreed task model.** `kind: event`. A task has a day, not an hour, and one that
  needs an hour becomes an event. A task is drawn on its day and a deadline on its due date. The
  week is the one *Weeks start on* says. Kinds convert in one step (T3, T4.0).
- **No hue of its own.** A project is its name (T7.2), so an event is not coloured by its project.
  Only what is overdue has a hue. The drawings are grey until the last depth.
- **Nothing is kept for its own sake.** The four views, the strip, the card and the event's lines
  can all change, as the task module's did.

## Decision 1: what the calendar is

| | What it is | Optimises for | Costs |
|---|---|---|---|
| A. Every date in the vault | What it is today, in the agreed shell: a grid of hours with a strip above it, drawing whatever file holds a date | Seeing everything dated in one place, with nothing new to learn | It says nothing about the plan; findings 1 to 3 stand |
| **B. The week's plan, in time** (recommended) | The other face of *This week*. A day is a list: its events with their times, then the tasks picked for it. The week's tasks with no day yet wait at the side. A deadline is a mark on its day. The hours are a layout for when overlap matters | Staying on track: one picture of what the week holds and how it is going | The week is shown in two places, which must be one plan in two layouts. Less of a calendar app: ten meetings a day want the hours first |
| C. Your calendar | A full calendar: the hours first, events that repeat, other calendars among your own, a task given hours | Days made of meetings, and one calendar instead of two | The most to build, and measured against the calendar people already have. Giving a task hours reopens T3.0 |

Beside the others, from memory and not re-fetched: in Notion a calendar is a view of a database
(A), with Notion Calendar a separate app that is C; Obsidian has no calendar of its own, only daily
notes and plugins that draw a month of them (A); Linear has no calendar, and its cycle is the
week's plan as a list (B without the days); Things' Upcoming is a list of days, each with its
to-dos and the system calendar's events read only (B); Craft has a daily note for each day with the
device's events in it (between A and B).

## Decision 2: the calendars a person already has

| | What it is | What it buys | Costs |
|---|---|---|---|
| A. Not here | As today: the calendar holds what was written in the vault | Nothing leaves the machine and nothing is read from outside | Finding 8 stands: the day is planned in two places |
| **B. Read, by address** (recommended) | A calendar is added by the address it publishes, or from a file. Its events are drawn among the vault's, quieter, and cannot be changed here. *Keep in the vault* makes one a file of its own | The fixed points of the day are in the plan. What Things and Craft do | The app asks another host for something, only at addresses the person added. Those events are not files: a copy the app can rebuild, kept outside the vault. Repeats have to be read |
| C. Both ways | Sign in to Google or Microsoft; their events are changed here and written back | One calendar for everything | An account, a sign-in and two writers on a server the app does not own: what the product says it is not |

## And what weighs most

The ten findings are four kinds of problem: **it does not show the plan** (1, 2, 3); **it is hard
to read** (4, 5); **an event is thin and alone** (7, 8); **how it feels** (6, 9, 10).

## What was agreed

On 4 December 2026: **1 B**, the week's plan, in time; **2 B**, other calendars are read, by
address; and all four kinds of problem weigh. Recorded as C1.0 to C1.3 in
[`../../DECISIONS.md`](../../DECISIONS.md).

## The depths after this one

| Depth | Subject |
|---|---|
| C2 | What is on it: the event (a repeat, a place, a reminder), a task's three dates, notes, a project's target and milestones |
| C3 | The ranges and layouts: month, week and day, what Rows and Days become, a list of what is coming, the phone |
| C4 | The screens in grey |
| C5 | Interaction: making, moving, opening a thing beside the days, the keys, giving a task a day |
| C6 | Colour on the four themes, and the split into issues |

It will amend what depth 4 drew for the Calendar, and what T3.0 and T4.0 said the calendar draws,
which is recorded when it happens.
