# The task module, depth T5: the screens in grey

The agreed model (T2, T3) and places (T4), drawn inside the agreed shell at 0.72 of their pixels,
with no hue: Friday 4 December, in the development vault. Keys, drag and capture are depth T6.

[`screens.html`](screens.html) draws them. `python3 docs/design-refresh/tasks/05-screens/build.py`
writes the page; the window and its furniture are depth 4's (`../../04-screens/`).

## What the earlier depths already settle

| Rule | On these screens |
|---|---|
| One list row (4.0, 5.1) | 36 px: the state mark, the number, the title, then quiet facts at the right. A group is a filled band with a count. Heavy means current or needs you, so *Overdue* and *Waiting for you* are heavy and nothing else is |
| The property line (4.2, 5.3) | A task and a project carry one line of quiet words under the title, the state mark in front. Each word is a control. Details holds every property |
| One header (3.2) | Where you are, then Display, the main action, More. A place has no title inside the page |
| Seven states, seven marks (T2.2) | Dotted for Inbox, dashed for Backlog, open for Todo, half for In progress, three quarters for In review, full for Done, struck for Cancelled. Shape only |
| Finished is quiet | A done row keeps its place in the week and loses its weight. Done and Cancelled fold to a heading in All tasks |

## The screens

| | Screen | What it shows |
|---|---|---|
| 1 | This week, 1440 and 390 px | Where the module opens. Today, Left this week with *Pull from Todo* as its last row, then Done this week, each done row saying its day. At 390 px a row keeps the date and drops project and priority |
| 2 | A task beside the list, 1440 px; the task as a page, 390 px | T4.2. The list keeps the mark, the number and the title. The task: its title with the number after it, the property line, the description with check items, sub-tasks as rows (one says *Blocked by #37*), then the log with a field to add a line |
| 3 | All tasks, 1440 px | Grouped by state with what needs you first: In review (*Waiting for you*), In progress, Todo with the overdue task first, Backlog, then Done and Cancelled folded |
| 4 | All tasks as a board, 1440 px | T4.4. A column is a state. Inbox and Cancelled are folded to a mark and a count. A card is the number, the title and one line of facts; a long column ends with how many more it holds |
| 5 | A project, 1440 px | T3.3. The reading column: the title, a property line with the state, the target date and progress, the goal, then the tasks under their milestones. The text is the project's file; the rows are drawn from the tasks that name the project |
| 6 | Inbox and Projects | Inbox: the row in hand offers the four answers (this week, Todo, Backlog, cancel). Projects: a row is a project with its state, target date and progress |

## Decision 1: what a row carries at the right

| | What it is | What it buys | Costs |
|---|---|---|---|
| **A. Slots that keep their place** (recommended) | Project, priority and date each have a fixed slot, filled or empty | GitHub Projects' table and Linear's list. The eye runs down a column | Empty slots leave gaps in a sparse list |
| B. A run of words | The facts a task has, as one phrase, set flush right. As depth 4 drew it | The tightest | Dates do not line up, so finding what is due means reading every row |
| C. Two lines | The title, and under it the number and the facts | GitHub Issues' list. Long titles get the whole width | A row is about 52 px, so a third fewer tasks are in view, and it breaks the one row size of 5.1 |

## Decision 2: where the sub-tasks and the log sit in a task

| | What it is | What it buys | Costs |
|---|---|---|---|
| **A. One column, in the file's order** (recommended) | The description, the sub-tasks, then the log, as the file has them | GitHub's issue page. One scroll and nothing hidden | A long log makes a long page |
| B. The log behind a switch | The header switches between the task and its log | A short page | What an agent did is one click away, and the count has to say something happened |
| C. The log in Details | The log is a section of the Details panel | The page is the description only | The log shows only while Details is open, and never beside the Assistant (3.1) |

## Decision 3: a project's page

| | What it is | What it buys | Costs |
|---|---|---|---|
| **A. One page** (recommended) | The goal, then the tasks under their milestones, in one reading column | The goal and the work are read together | A project of forty tasks is a long page; Display can fold finished milestones |
| B. Overview and Tasks | Two views in the header: the goal and milestones, and the tasks as a full list or board | Linear's project. The list gets the whole width | The goal and the work are never seen together |
| C. The list, with the goal in Details | A project is a filtered list; its goal, state and target are in the side panel | The least to build | A project has no page of its own, so nothing says what it is for unless the panel is open |

## Decision 4: how the week says how it is going

| | What it is | What it buys | Costs |
|---|---|---|---|
| **A. A count and a bar** (recommended) | The header says *5 of 9 done* beside a bar | Quiet, one line, no new control | It says how much, not when |
| B. The seven days | A strip of the week's days under the header: what was finished on each, today filled. A task dropped on a day is picked for it | The shape of the week, and planning ahead | 36 px more before the first row, and a second way to pick a day |
| C. Nothing | The dates, and the bands say the rest | The least | How much of the promise is kept is a sum to do by eye |

The comparisons with Linear and GitHub are from memory, not re-read for this depth.

## What was agreed

On 4 December 2026, the screens as drawn and the recommendation in all four decisions: slots that
keep their place, one column in the file's order, a project as one page, and a count and a bar for
the week. Recorded as T5.0 to T5.4.
