# The calendar, depth C5: interaction

How the agreed screens (C4) are worked: the keys, what can be dragged where, how a thing is opened
without leaving the days, and how an event is made. Motion is depth 6's and is not reopened.

[`interaction.html`](interaction.html) draws it.
`python3 docs/design-refresh/calendar/05-interaction/build.py` writes the page.

## Settled with no fork

**The keys.** One day and one row are in hand, as one row is in a list. Bare keys, answered only
when nothing is being typed into, and proposals to check against the page's own keys when built, as
T6.0's are. The calendar ships with none (finding 10).

| Key | What it does |
|---|---|
| `←` `→` | The day before, the day after. Past the edge of the range, the range follows |
| `↑` `↓` or `J` `K` | Walk a day's rows. From the first day, `←` goes to the side |
| `Enter` | Open what is in hand. Again: open it as a page in its own tab. On a day's heading: open the day |
| `N` | A new event on the day in hand |
| `Shift` `←` `→` | Move what is in hand a day earlier or later: an event, a task, a deadline, a milestone |
| `Shift` `↑` `↓` | In Hours: a quarter of an hour earlier or later. With `Alt`: its end |
| `1` `2` `3` | Day, Week, Month |
| `H` | List or Hours |
| `[` `]` `.` | The range before, the range after, today |
| `Esc` | Close what is open, then let go of what is in hand |

On a task, every key of T6.0 means what it means in Tasks: `T` picks it for today or puts it back,
`W` takes it into the week or out, `S` its state, `D` its due date. That is why the ranges are
digits and today is `.`, not letters. Every command is also a row in find and run.

**The pointer.** A press on a row, a block or a mark takes it in hand and opens it (decision 1). A
day's heading opens the day. A task's state mark finishes it. In an event's line, *when* opens the
app's date menu with a time to type, in the clock Settings says: one clock everywhere (finding 9).
An event's menu holds *Open in a new tab*, *Duplicate*, *Turn into*, *Copy the link* and *Move to
trash*; an event from another calendar has *Keep in the vault* and nothing else.

**Drag.**

| Drag | Onto | What happens |
|---|---|---|
| An event | Another day | Its date changes and its time stays. In Hours it also takes the hour it is dropped on, to the quarter |
| The lower edge of an event, in Hours | Down or up | Its end changes |
| A task in the side | A day | Its day is that day (T6.0) |
| A task on a day | Another day, or the side | Its day changes, or it has no day again |
| A task | *Next week* in the side, or a week's cell in a month | It is planned for that week (C3.3) |
| A deadline | Another day | The task's due date changes |
| A milestone or a target | Another day | The date in the project's file changes (C2.0) |
| A row in Tasks, or a note in the files | A day | Its day is that day; a note becomes a task there (T6.0) |
| An empty hour, in Hours | Down | An event is made over those hours, with its name to type |

A task dropped on an hour takes the day and no hour: a thing with an hour is an event (T3.0,
C1.1). A repeating event asks *this one* or *all* (C2.1). An event from another calendar does not
move. Every drag has a key or a menu that does the same. A move is undone with `Ctrl/⌘ Z`, a
proposal to check when built.

**Three smaller things.** A reminder's notification says the event, how long until it, its time
and its place; pressing it opens the calendar on that event. *Add a calendar* in Display asks for a
name and an address, or a file; the list of them, with *Read again* and *Remove*, is in Settings
under This computer, since the address stays on this machine. An event made with a time and no end
lasts an hour, a working number; with no time it is all day.

## Decision 1: opening a thing from the calendar

Finding 6: opening anything leaves the calendar. T4.2 opens a task beside its list; a week of
columns has less room to give.

| | What it is | What it buys | Costs |
|---|---|---|---|
| **A. A card, where it was pressed** (recommended) | The title, the line of words that are each a control, the start of the text, and *Open*. `Enter` again opens it as a page in its own tab. An event from another calendar already opens this way (C4.0) | The week keeps its shape | A third way for a thing to open, after the page and the split, and a long note needs the second step |
| B. Beside the days | The page splits, as Tasks does (T4.2): the days at the left, the event's page at the right | One rule for the whole app, and the whole text at once | At 1440 px the days no longer fit as columns, so the week becomes a list down the page for as long as a thing is open |
| C. In Details | The side panel shows the facts of what is in hand (3.1) | Nothing new | The text is not in Details, the panel takes the Assistant's place, and with it open the week is again a list down the page |

Notion Calendar and most calendars open a card. Things and Linear have no calendar to compare.

## Decision 2: making an event

Today: a drag over hours, or a card of native fields. In Hours the drag stays. This is the other
case: the keys, and a week of lists.

| | What it is | What it buys | Costs |
|---|---|---|---|
| **A. A row to type in** (recommended) | `N`, or a press on the empty part of a day, makes a row in that day. A time typed first is its time; `Enter` makes it. *New event* is also a row in find and run, as *New task* is (T6.1) | An event is made the way a task is (T6.0), in the time it takes to type it | One rule to learn: the time goes first. Where, repeat and reminder are set after, on its card |
| B. A card of fields | A card asks for the title, the day, the times, the place, the repeat and the reminder | As it ships, and as most calendars do; everything can be said at once | Seven fields stand between a thought and its event |
| C. In words, in find and run | The field reads a sentence: the day and the time are found in it | The quickest when it is right (Fantastical, Todoist) | A reader of dates to build and to be wrong, in every language the app is used in |

## What was agreed

On 4 December 2026 the maintainer took the recommendation in each: **a thing opens as a card,
where it was pressed** (C5.1); **an event is made as a row to type in** (C5.2). The entries are in
[`../../DECISIONS.md`](../../DECISIONS.md).

The comparisons with Notion Calendar, Things, Linear, Fantastical and Todoist are from memory, not
re-read for this depth.
