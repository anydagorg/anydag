# The task module, depth T1: brief and audit

The maintainer's brief, 4 December 2026: after notes, tasks are what matter most, because they keep
the work on track and productive, and today's module does not feel right. It should be something
like GitHub Issues or Linear. Think from scratch; nothing has to stay compatible. A task, a note
and an event must convert into each other.

[`brief.html`](brief.html) draws the three directions on the dev vault's own tasks.
`python3 docs/design-refresh/tasks/01-brief/build.py` writes it. The pictures in
[`screens/`](screens/) are the app as it ships, copied from `../../01-audit/screens/`.

## What is wrong today

Read off the app as it ships and `docs/architecture/tasks-projects-calendar.md`. The mechanics are
sound: the list is fast and the keys are good. What is missing is what a tracker is for.

1. **Nothing says what to do now.** The page opens on every open task, grouped by status. The only
   time a task knows is a due date, and *Due soon* lives on Home. Staying on track needs a plan.
2. **Everything open is To do.** Three fixed statuses. No place for *not yet* and none for *decided
   not to*, so the open list is the whole pile.
3. **A task has no name but its title.** No number to say, type or link by; in the sidebar it is one
   more file in the tree.
4. **A task remembers nothing.** Its page is a note with a panel. *Changed: just now* is all the
   history there is. In the dev vault the title is also drawn twice.
5. **Opening a task leaves the list.** *3 of 4* and two arrows stand in for reading a task with the
   list still in view.
6. **A filter is forgotten, and controls come first.** Filter is the page's state, not something
   kept. Three rows of controls, about 130 px on the picture, sit above the first group's heading.
7. **A project is a folder.** Joining one moves the file. It has a status, a colour and three
   counts, and no goal, date, milestone or progress.
8. **Tasks do not know each other.** A sub-task is a check item with no status or date of its own,
   and nothing says one task waits for another.
9. **Converting is a one-way street.** An event cannot become a task, or a task an event, without
   passing through a note, and *Not a task* throws the priority away with the status.

## What stays, even from scratch

- **Plain files.** A task is a Markdown file in the folder, readable without the app.
- **The keys**: J and K, one key per property, X to select, one click to finish with an Undo where
  the click was.
- **Filter, Order and Display.** The rules exist and are tested without a browser; where they are
  kept and how they are shown changes.
- **Two writers.** A person and an agent write the same file, and every action is also an MCP tool.

## Settled with no fork

- **One item, three kinds.** A note, a task and an event are the same file. Converting changes its
  kind and keeps its text, links, number and history. Any kind becomes any other in one step.
- **Nothing is kept for its own sake.** The file's lines, the statuses and the pages can all change.
  Old task files are converted by a command a person runs, never by opening the vault.
- **It lives in the agreed shell** (depths 2 to 7), and the drawings are grey until the last depth.

## Decision 1: what the module is

| | What it is | Optimises for | Costs |
|---|---|---|---|
| A. A tracker | Linear without cycles, or GitHub Issues with a project view: a number, states from backlog to cancelled, a description, a history, views you save | Many tasks across several projects | Nothing says what today is; a tracker run by one person tends to become a backlog |
| **B. A tracker with a week** (recommended) | Everything in A, and the week: Linear's cycle for one person. Tasks are pulled into it, today's first, done stays in view, and what is left on Monday carries over and says so | Staying on track: a small promise, kept or visibly not | One more concept and a two-minute habit; skipped, it falls back to A |
| C. A planner | Things: Inbox, Today, Upcoming, Anytime, Someday; a to-do you tick; a project is a list | The day, and lightness | Not a tracker: no numbers, states or history; the furthest from what was asked |

Beside the others, from memory and not re-fetched: Linear is B (and A without cycles); GitHub Issues
is A, with Projects adding views and iterations; Things is C; Notion is A built by hand from a
database; Craft is nearest C; Obsidian keeps tasks as lines inside notes, which is none of the
three.

## Decision 2: who a task can belong to

| | What it is | What it buys | Costs |
|---|---|---|---|
| **A. Me, or an agent I hand it to** (recommended) | A task has a *who*. Handed to an agent it is worked through the Assistant or MCP, what the agent did lands in the task's history, and it comes back as *waiting for me* | The builder's half of the product, joined to tasks; what Linear and GitHub now do | A state and a surface to design at depth T5 |
| B. Me only | No *who*. An agent can still make and change tasks through MCP, as today | The simplest model | Tasks and agents stay strangers |

## What was agreed

On 4 December 2026: **1 B**, a tracker with a week; **2 A**, me or an agent I hand it to; and all
four kinds of problem weigh. Recorded as T1.0 to T1.3. The model then became two depths, so the
ladder below runs to T7 in `DECISIONS.md`.

## The depths after this one

| Depth | Subject |
|---|---|
| T2 | The model: what a task is (number, states, properties, history, sub-tasks and links between tasks), projects, and how a note, a task and an event convert |
| T3 | The places: where tasks live in the app, the views and how they are kept, capture |
| T4 | The screens in grey: the list, the task, the week, a project, the board |
| T5 | Interaction: making a task from anywhere, keys, drag, many at once, handing one over |
| T6 | Colour on the four themes, and the split into issues |

It will amend what depths 4 and 5 drew for the Tasks page, and the issues that build it (#664, #668,
#675 and #679 where they touch tasks), which is recorded when it happens.
