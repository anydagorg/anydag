# The task module, depth T4: the places

The model is agreed (T2, T3). This depth is where it lives in the app: which places the module has,
where they sit, how a task opens, how a view is kept and what shapes a list takes. The screens are
depth T5.

[`places.html`](places.html) draws it. `python3 docs/design-refresh/tasks/04-places/build.py` writes
the page, reusing the earlier depths' sketches.

## Settled with no fork

| Place | Holds | Note |
|---|---|---|
| Inbox | What was captured and not yet decided: the tasks in state Inbox | Each is sent to Todo, to Backlog or cancelled; the place is meant to be empty |
| This week | The plan: Today, Left this week, Carried over, Done this week | Where the module opens |
| All tasks | Every task, grouped by state. Backlog is one of its bands | The tracker: Filter, Order and Display |
| Projects | Every project with its state, target date and progress | A project opens as a page: its goal, its milestones and its tasks |
| A kept view | A filter, an order and a display, under a name | Decision 3 |

- **A task lands where it was made.** Made from anywhere, it lands in Inbox. Made in This week, it
  is in Todo and in this week. Made in a project, it is in that project's Backlog.
- **A task is still a file.** A new one is made in one folder, `Tasks/` unless the vault says
  otherwise, named after its title as a note is. It can be moved anywhere and nothing changes.
- **Home and the calendar read the plan.** Home's Today is today's picks and today's events, then
  how many are left this week. The calendar draws a task on its day and a deadline on its due date.

## Decision 1: where the places sit

Depth 2 agreed a sidebar of five named places, then the files (2.1). Tasks is one of the five.

| | What it is | What it buys | Costs |
|---|---|---|---|
| **A. In the sidebar, under Tasks** (recommended) | The Tasks row opens like a folder: Inbox, This week, All tasks and Projects, then whatever is pinned, a project or a kept view. Closed, it is one row | Linear's sidebar. One click to the week from anywhere, and an Inbox count always in view | Four to eight more rows above the files, and it amends 2.1: one of the five places has places inside it |
| B. In the page's header | Tasks stays one row. Its places are a switch in the header, as depth 4 drew *Open, Done, All*, and kept views are a menu beside it | The sidebar stays as agreed | Every place is two clicks from a note, a pinned project has nowhere to be, and the header carries six things before Display |
| C. The sidebar follows the place | While Tasks is open, the sidebar's lower list is the tracker's: places, projects and views where the files were | Room for every project and view | A mode: the files are gone while tasks are open, and a note cannot be dragged onto a project |

## Decision 2: opening a task

Finding 5: today a click replaces the list with the task.

| | What it is | What it buys | Costs |
|---|---|---|---|
| **A. Beside the list** (recommended) | The page splits. The list narrows to marks, numbers and titles, and the task takes the rest at reading width. J and K walk the list and the task follows. Enter opens it as a page in its own tab | A mail client's layout. A task is read with the list in view | The list loses its facts while a task is open, and under about 900 px of page the task opens as a page instead |
| B. A sheet over the list | The list keeps its width and a sheet with the task comes over its right half | Linear's peek and Notion's side peek. Nothing reflows | The sheet covers the facts of every row, and it is a third thing at the right edge beside Details and the Assistant |
| C. A page of its own | As today, and as Linear and GitHub open an issue: the task replaces the list, and the header says *1 of 4* with J and K to step | The most room for the task | Finding 5 stands |

## Decision 3: how a view is kept

Finding 6: today a filter is forgotten when the page is left.

| | What it is | What it buys | Costs |
|---|---|---|---|
| **A. A name, kept in the vault** (recommended) | Every place remembers its own Filter, Order and Display. *Keep view* gives the current one a name; it is found in find and run and can be pinned under Tasks. The names are kept in the vault's settings folder beside the tags, so they sync and an agent can list them | Linear's custom views | A list of views to look after |
| B. Remembered, not named | Each place remembers the last Filter, Order and Display it had, and that is all | Nothing to manage | One filter per place, so *Launch, high* and *Overdue* cannot both be kept |
| C. A view is a file | A view is a document in the tree. It can be linked, moved into a folder and embedded in a note | Obsidian's Bases and Notion's linked database. The most a view can be | A new kind of file to parse, edit and give to an agent. Nothing in A prevents it later |

## Decision 4: the shapes a list takes

| | What it is | What it buys | Costs |
|---|---|---|---|
| **A. A list, and a board** (recommended) | Display offers *List* or *Board* in All tasks, in a project and in a kept view. A board's columns are the states, a card is a task, and dragging a card changes its state. Empty columns fold to their heading. This week stays a list: its bands are days, not states | Linear's and GitHub Projects' two layouts | A second layout to draw, to key and to keep in step with the list |
| B. A list only | One layout everywhere, grouped by state | The least to build | How the work is spread across the states is read from band counts, and a state is changed by a key or a menu, never by a drag |
| C. A list, a board and a timeline | A third layout: projects and their milestones along dates | Linear's timeline. It suits many projects with dates | One person's vault has a few, and the calendar already shows a target date |

The comparisons with Linear, GitHub, Notion and Obsidian are from memory, not re-read for this depth.

## What was agreed

On 4 December 2026, the recommendation in all four: the places in the sidebar under Tasks, a task
opening beside the list, a view kept by name in the vault, and a list that can be drawn as a board.
Recorded as T4.0 to T4.4. T4.1 amends decision 2.1 and replaces the header switch 4.0 drew.
