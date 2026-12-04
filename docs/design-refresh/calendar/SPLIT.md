# The calendar: the split into implementation issues

Issue [#652](https://github.com/mouhcineToumi/anydag/issues/652). Proposed with depth C6 and agreed on
4 December 2026 (C6.2). Numbers in the *Builds* column are entries in [`../DECISIONS.md`](../DECISIONS.md);
`C-01` to `C-14` are the names the drawings and the decisions use; the *Issue* column is the number each was filed under.

**Status: agreed and filed 4 December 2026**, as #735 to #748 at `status: triage`, with a comment on each of #668, #678, #679, #720, #721 and #729.

## What every issue carries

As the first split agreed ([`../SPLIT.md`](../SPLIT.md)): the decisions it builds, by number, and
the drawing that shows them; an acceptance list a reviewer can check in the running app at 1440,
1024 and 390 px; `DESIGN.md` and `docs/architecture/tasks-projects-calendar.md` extended in the same
pull request; `docs/parity.json` in the same commit as any route, command or MCP tool; screenshot
baselines regenerated in the Docker image and committed on their own. Each is filed at
`status: triage` for the maintainer to mark ready.

The app has to work after every issue: wave 1 keeps today's calendar working on the new lines until
wave 2 replaces it.

## The issues

### Wave 1: the model

| # | Issue | What it is | Builds | Size | Needs |
|---|---|---|---|---|---|
| C-01 | #735 | **The event's file.** `kind: event` with `start:`, `end:` and `where:`; all day, and across days. The reader, the writer, the index, the routes and the MCP tools. Today's calendar keeps working on it. | C2.0 | M | #721 |
| C-02 | #736 | **An event repeats.** `repeat:`, `until:` and `skip:`. One file is the series; its days are worked out, not stored. Moving one asks *this one* or *all*. | C2.1 | L | C-01 |
| C-03 | #737 | **Reminders.** `remind:` on an event. The system's notification from the desktop app, the page's permission in a browser, and a plain line in Settings that it is silent when the app is closed. | C2.2, C5.0 | M | C-01 |
| C-04 | #738 | **Other calendars, read by address.** A name and an address, or a file. Read on opening and on asking; the last copy when offline. The address is kept in the app's home on this machine: never in the vault, never synced, never in a log. Settings lists them under This computer. | C1.2, C2.0, C5.0 | L |  |
| C-05 | #739 | **Keeping an outside event.** *Keep in the vault* makes an event file with `from:` and `uid:`. One row, not two; the file is never rewritten by a refresh. | C2.4 | M | C-01, C-04 |
| C-06 | #740 | **What a range holds.** One route and one MCP tool that answer a day, a week or a month: each day's marks, events, picked tasks and count of notes; the week's tasks with no day; what next week holds; a month's count for each week. | C2.0, C2.3, C3.3, C4.3 | L | C-01, #719, #720 |

### Wave 2: the screens

| # | Issue | What it is | Builds | Size | Needs |
|---|---|---|---|---|---|
| C-07 | #741 | **The calendar's frame.** Day, Week and Month; the range, its arrows and Today in the header, with how the week is going; Display; the plan's side. *Rows* and *Days* go, and the small month with them. | C3.0, C4.0, C4.3 | L | C-06, #668 |
| C-08 | #742 | **A week and a day, as lists.** Seven columns, and the days down the page when narrow and on a phone. The row, the marks, the notes' count. Past days go quiet. | C3.1, C4.0, C4.1 | L | C-07 |
| C-09 | #743 | **The hours.** The second layout of a week and a day: the strip, the hours the range needs, two events that overlap, the line of now. | C3.2, C4.0, C4.2 | L | C-07 |
| C-10 | #744 | **The month.** Days hold what is fixed; each week begins with what it holds; an event across days is one band. On a phone, the dots and the chosen day. | C3.3, C4.0 | M | C-07 |
| C-11 | #745 | **An event's page, and the card.** The property line of an event: when, where, how it repeats, its reminder, each a control. The card where a thing was pressed, for an event, a task, a mark and an event from another calendar. | C4.0, C5.0, C5.1 | L | C-01, C-08, #679 |

### Wave 3: working it

| # | Issue | What it is | Builds | Size | Needs |
|---|---|---|---|---|---|
| C-12 | #746 | **Making an event.** A row to type in, the time first; *New event* in find and run; a drag over the hours. | C5.2 | M | C-08, C-09, #676 |
| C-13 | #747 | **The keys and the drags.** The keys of C5.0, checked against the page's own, and every drag in its table, each with its key. | C5.0 | L | C-08, C-09, C-10 |
| C-14 | #748 | **Colour on the calendar.** The map from each calendar surface to its role, in `DESIGN.md`. | C6.0, C6.1 | S | C-08, #683 |

## What it changes in issues already filed

A comment on each, not a rewrite. All six were posted on 4 December 2026.

| # | Issue | The comment |
|---|---|---|
| #668 | Every place on the page header | The Calendar's header is the range with its arrows and Today, then *Day, Week, Month*: *Rows* and *Days* go (C3.0 amends depth 4's drawing). |
| #678 | Settings: one door, documents out | This computer gains the list of other calendars, since their addresses stay on this machine (C5.0). |
| #679 | The reading column and the property line | An event's line is when, where, how it repeats and its reminder (C4.0). |
| #720 | The week and the day | It writes `week:` and `day:` and leaves today's calendar as it is; how the calendar draws a task on its day is C-06 and C-08. |
| #721 | Kinds convert | It converts, and `kind: event` is read. The event's own lines are C-01 to C-05. |
| #729 | The keys and the drags | A row dragged onto a calendar day lands with C-13. |

## The order

C-01 first: everything reads the event's file, and it needs `kind: event` from #721. C-02, C-03
and C-04 can run side by side after it; C-05 needs C-04. C-06 needs the task's week and day (#720)
and the project's milestones (#719). Wave 2 starts with C-07, the frame; C-08, C-09 and C-10
follow it in any order, and C-11 needs the list. Wave 3 is two issues and the colour, which waits
for #683.

## Two things an issue has to settle

- **C-04 asks another host.** It is the one place the local app reads from an address a person
  gave it. The address is a secret: it is kept outside the vault, is never synced or logged, and
  the issue has to say what the token gate and `SECURITY.md` say about it.
- **C-11's clock.** Settings has no choice of clock today. The issue uses the 24-hour clock the
  calendar already draws; whether Settings offers a 12-hour one is its open question.

Four more are written in their issues as open: what `monthly` does on a day a month lacks (C-02),
a reminder missed because the app was opened late (C-03), which leading words are a time (C-12),
and what a phone shows for a week in hours (C-09). The keys of C-13 are proposals to check against
the page's own.
