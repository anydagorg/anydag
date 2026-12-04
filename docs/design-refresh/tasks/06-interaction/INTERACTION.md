# The task module, depth T6: interaction

How the agreed screens are worked: the keys, what can be dragged where, how a task is made from
anywhere, how a week is planned and how a task is handed to an agent. Motion is depth 6's and is
not reopened: what a person does to their own tasks is instant, and what arrives moves in.

[`interaction.html`](interaction.html) draws it.
`python3 docs/design-refresh/tasks/06-interaction/build.py` writes the page, reusing depth T5's rows
and small frames.

## A task's life, by key

| Keys | What happens |
|---|---|
| `Ctrl/⌘ K`, *Call the printer*, `Ctrl/⌘ Enter` | A task is made, in Inbox, from wherever you are |
| `W` | On Monday, or whenever: it is in this week, in Todo |
| `T` | This morning: it is under Today |
| `S` `4` | It is In progress. The log says when |
| `L`, *Left a message, calling back at three* | A line of yours in the log |
| `Ctrl/⌘ Enter` | Done. It moves to Done this week, with an Undo |

## Settled with no fork: the keys

While a row or a card has the focus. They are bare keys, answered only when nothing is being typed
into, as the task keys are today; the leader stays the board's (6.3).

| Key | What it does |
|---|---|
| `J` `K` | Walk the rows, as now. With a task open beside the list, the task follows |
| `Enter` | Open the task beside the list. Again: open it as a page in its own tab |
| `Ctrl/⌘ Enter` | Finish, or reopen. As now, with the Undo where the row was |
| `S` | The state menu; `1` to `7` pick. As now, with seven states |
| `W` | Into this week, or out of it. New |
| `T` | Picked for today, or put back. New |
| `P` `D` `M` | Priority, due date, project. As now; the project no longer moves the file |
| `L` | Add a line to the log of the task in hand. New |
| `X` | Select; Shift with `J` or `K` extends. Every key above then acts on the selection, and the bar at the foot says how many |
| `N` | A new task in this place, as a row to type in. As now |
| `Esc` | Close the task beside the list, then let go of the selection, then of the filter |

Inbox has no keys of its own: its four answers are `W`, and `S` with Todo, Backlog or Cancelled.
Every command is also a row in find and run, with its key beside it.

## Settled with no fork: the pointer

- **One click finishes.** The state mark is the control. A click finishes the task and leaves an
  Undo where the row was; a click on a finished mark reopens it in Todo (T2.0).
- **A fact is its own menu.** A click on a slot in a row, or on a word in the property line, opens
  that fact's menu. An empty slot shows what it would hold under the pointer and on focus.
- **The rest is in the menu.** A row's menu holds *Turn into*, *Hand to*, *Make a sub-task of*,
  *Blocked by*, *Copy the link* and *Move to trash*.

| Drag | Onto | What happens |
|---|---|---|
| A row or a card | This week, in the sidebar | It is in this week |
| A row in This week | Today, or Left this week | It is picked for today, or put back |
| A card on a board | Another column | Its state changes (T4.4) |
| A row or a card | A project in the sidebar or in Projects | It joins the project; its file does not move |
| A row or a card | A day in the calendar | Its day is that day |
| A note in the files | Inbox or This week | It becomes a task there (T3.0) |
| A row | Another task | It becomes that task's sub-task |

A list keeps the order its Order says; rows are not dragged into a hand-made order (T3.1). Every
drag has a key or a menu that does the same.

## Decision 1: making a task from anywhere

In a place, `N` makes a row to type in and the task lands there (T4.0). This is the other case: a
thought while a note or a board is open.

| | What it is | What it buys | Costs |
|---|---|---|---|
| **A. In find and run** (recommended) | Type the task in the field that is already everywhere and press `Ctrl/⌘ Enter`: it is made, in Inbox, and the field closes. *New task* is also a row in the list | Nothing new to learn or to find a chord for | The field does two jobs, told apart by the key that ends it |
| B. A field of its own | A second chord opens a one-line field that only makes tasks | Things' Quick Entry. One meaning per field | A chord the browser and the note editor do not own, and it looks like the first field |
| C. A dialog | A chord opens a dialog: the title, a description, and the state, priority, project and week | Linear's new issue. Everything can be said at once | It asks for decisions at the moment a thought should only be caught |

## Decision 2: handing a task to an agent

T1.2 agreed that a task has a *who*, and that handed work comes back as waiting for me.

| | What it is | What it buys | Costs |
|---|---|---|---|
| **A. From the task, to the Assistant** (recommended) | *Hand to* is a word in the property line and a row in the menu. The task's text is the brief, the Assistant works it in a chat tied to the task, writes what it did to the log, and the task comes back In review. The person finishes it, or sends it back with a line. The `who:` line is in the file, so an agent outside the app can take a task through MCP the same way | The app's two halves meet in the task. While it works the mark turns, the one thing that loops (6.0) | The Assistant gains a way to be started from a task and to end by writing to it |
| B. A place for handed work | Everything in A, and a place under Tasks that lists what agents hold and what came back | One list to watch | One more row in the sidebar for something All tasks already shows under In review |
| C. A line, and nothing else | The app writes `who:` and stops. An agent connected through MCP finds the task | The least to build | Nothing happens unless an agent is watching, and the Assistant in the app is not one |

## Decision 3: planning the week

T3.2 agreed that what is unfinished is carried over and asks for an answer.

| | What it is | What it buys | Costs |
|---|---|---|---|
| **A. In place** (recommended) | No mode. The carried rows offer their three answers, as an Inbox row does. *Pull from Todo* opens Todo beside the week, and `W` on a row brings it in | Nothing to start or to finish, so it can be done in half a minute or left | It does not remind you |
| B. A step, on Monday | The first time This week is opened in a new week, a three-step sheet: last week's leftovers, pull from Todo, pick today | A ritual that makes the habit | A dialog stands between the person and the list, and it needs a Skip that is not a failure |
| C. Nothing of its own | The carried rows are plain rows. Planning is pressing `W` in All tasks | The least | The carried band only says; it never asks |

The comparisons with Things and Linear are from memory, not re-read for this depth. The new bare
keys (`W`, `T`, `L`) are proposals: they are checked against the page's own keys when built.

## What was agreed

On 4 December 2026, the keys, the pointer and the drags as listed, and the recommendation in all
three decisions: a task made from anywhere in find and run, handed over from the task to the
Assistant, and a week planned in place. Recorded as T6.0 to T6.3.
