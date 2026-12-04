# The calendar, depth C2: what is on it

The things themselves, before any screen: what a day holds, what an event's file says, and what
comes from outside the vault. Which layouts draw them is depth C3.

[`model.html`](model.html) draws it. `python3 docs/design-refresh/calendar/02-model/build.py`
writes the page, reusing depth C1's furniture.

## An event, in the folder

Drawn with every recommendation below.

    ---
    title: Dentist
    kind: event
    start: 2026-12-04T16:30+00:00
    end: 2026-12-04T17:15+00:00
    where: 12 Rue Tarik Ibn Ziad
    remind: 30m
    ---
    Bring the X-rays.

And one that repeats, where one file is the whole series:

    ---
    title: Weekly review
    kind: event
    start: 2026-12-04T17:30+00:00
    end: 2026-12-04T18:00+00:00
    repeat: weekly
    until: 2027-03-26
    skip: [2026-12-25]
    ---

## Settled with no fork

- **A day holds marks, events, then tasks.** Its marks first: a deadline, a project's milestone or
  target, an event that lasts all day. Then its events in the order of their times. Then the tasks
  picked for it. A finished task stays on the day it was finished.
- **An event is its own kind**: `kind: event`, with `start:` and `end:` as today. A date is all
  day; a time is a time and carries its offset. An event that spans days is one mark across them.
- **A place is a line.** `where:` holds an address or a link, and a link opens.
- **A task is here three ways** (T3): on its day; beside the days when it has a week and no day; as
  a mark on its due date, which says *Overdue* once passed. It is never given an hour.
- **A project is its marks.** Each milestone and the target date are marks on their days, saying
  the project's name. Moving a mark changes the date in the project's file.
- **An outside calendar is a name and an address** (C1.2). The address is a secret: whoever holds
  it reads the calendar. It is kept in the app's home on this machine, never in the vault and never
  synced. It is read when the calendar opens and on asking. Offline, the last copy is drawn and
  says when it was read. A calendar file dropped on the page is read the same way, once.
- **An outside event is not a file.** It says which calendar it is from, is told from the vault's
  own by its shape, cannot be moved or renamed, and is not counted in what the week has done.

## Decision 1: an event that repeats

| | What it is | What it buys | Costs |
|---|---|---|---|
| A. It does not | As today: a weekly review is a file a week | Nothing to build or to learn | Finding 7 stands |
| **B. A line, in a few words** (recommended) | `repeat:` says daily, weekdays, weekly, every 2 weeks, monthly or yearly, and `until:` when it stops. One file is the series. Moving one asks *this one* or *all*: this one becomes a file of its own, and the series skips that date (`skip:`) | A file a person can read and write by hand | It cannot say *the third Thursday*, and every move of a repeating event asks a question |
| C. The calendar standard's rules | The rule every calendar exchanges, kept as written: `rrule: FREQ=MONTHLY;BYDAY=3TH` | Says anything; an event kept from outside keeps its rule | Nobody reads or writes it by hand, so it needs a builder on the page |

Whatever is chosen, an outside calendar's repeats are read (C1.2).

## Decision 2: reminders

Left open for the whole app at T2.0. A reminder is the first time the app would speak without being
looked at.

| | What it is | What it buys | Costs |
|---|---|---|---|
| A. None | As today: the calendar is read, never heard | Nothing to trust and nothing to doubt | An event typed only here is easy to miss |
| **B. On an event, while the app is open** (recommended) | `remind: 30m` on an event. The desktop app shows the system's notification; in a browser, the page asks for permission once | Enough for a call in half an hour | Silent when the app is closed, and Settings has to say so plainly |
| C. On events, deadlines and the morning | Everything in B, a deadline the day before, and one line each morning saying what the day holds | The app keeps the day in front of the person | Three more things that can interrupt |

## Decision 3: notes

Today a note sits on the day it was made, among the plans (finding 3).

| | What it is | What it buys | Costs |
|---|---|---|---|
| A. Plans only | Notes leave the calendar | The calendar says one thing | *What did I write last Tuesday* is answered elsewhere |
| **B. A count on the day** (recommended) | A day says how many notes were made on it; the count opens their list. No note is a row among the plans | The memory stays, out of the way | One more small thing on every day that has notes |
| C. A note for each day | Each day has a note of its own, made the first time it is opened from the day's heading | The daily note of Obsidian and Craft | A new habit and a folder of dated files; it can be added later without undoing B |

## Decision 4: keeping an outside event

*Keep in the vault* makes a file for an event that came from another calendar, so notes can be
written on it.

| | What it is | What it buys | Costs |
|---|---|---|---|
| A. A copy that goes its own way | A plain event with the time copied; the outside event is no longer drawn | The simplest file | When the meeting moves outside, the copy is wrong and nothing says so |
| **B. A note tied to the outside event** (recommended) | The file says which calendar it is from (`from:`) and carries the outside event's id (`uid:`). One row is drawn, not two. When the outside event moves, the row shows the new time and offers to update the file; when it is gone, the file stays and says so | Notes on a meeting survive the meeting moving | The file is never rewritten by a refresh, so it can be a step behind until the person says yes |
| C. Not kept | An outside event is only looked at | Nothing to keep in step | The meeting and what was said in it are never one thing |

## What was agreed

On 4 December 2026 the maintainer took the recommendation in each: **a repeat is a line, in a few
words** (C2.1); **a reminder is on an event, while the app is open** (C2.2); **notes are a count
on the day** (C2.3); **a kept outside event is a note tied to it** (C2.4). The entries are in
[`../../DECISIONS.md`](../../DECISIONS.md).

## Left out, and why

| Left out | Why |
|---|---|
| Guests and invitations | One person's calendar; who is coming is written in the text |
| A colour for each event | A project is its name (T7.2), and hue is kept for what is overdue |
| Busy and free | Nothing here is shared, so nothing asks |
| An hour on a task | A thing with an hour is an event (T3.0) |
| Repeating tasks | Left out at T2.0; an event repeats, a task is done once |
| Writing to an outside calendar | Rejected at C1.2 |

The comparisons with Things, Obsidian and Craft are from memory, not re-read for this depth.
