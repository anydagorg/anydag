# The task module, depth T2: what a task is

The thing itself, before any screen: what it is called, the states it moves through, what it
remembers and how tasks know each other. Time, projects and converting are depth T3.

[`task.html`](task.html) draws it. `python3 docs/design-refresh/tasks/02-task/build.py` writes the
page, reusing depth T1's furniture.

## A task, in the folder

Drawn with every recommendation below; the week, the dates and the project are T3's.

    ---
    title: Interview customers
    kind: task
    number: 31
    state: in-progress
    priority: high
    project: Launch
    tags: [research]
    ---
    Five calls about the export, to hear where people get stuck.

    - [x] Pick five customers
    - [ ] Write the questions

    ## Log
    - 2026-11-30 09:12  Made, in Inbox
    - 2026-11-30 09:40  Inbox to Todo
    - 2026-12-02 10:05  Todo to In progress
    - 2026-12-03 16:30  Two calls done. Both stopped at the CSV step.

## Settled with no fork

- **A line says the kind**: `kind: task`. Today a task is any note with a `status:`, so a note
  cannot keep its state when it stops being a task. With its own line the kind can change and
  everything else stays, which is what T1.0 asks of a conversion.
- **Priority stays four words**: urgent, high, medium, low, or none (#311).
- **Labels are tags.** A task carries the vault's tags like any document.
- **Who is me, unless it says so.** No line means mine; `who:` names an agent (T1.2).
- **One click still finishes**, with the Undo where the click was. Cancelling is in the menu. A
  finished task reopened goes to Todo.
- **The description is a note**: the whole editor. Check items stay for the small steps.

## Decision 1: what a task is called

| | What it is | What it buys | Costs |
|---|---|---|---|
| **A. A number in the vault** (recommended) | `#31`, counted once for the vault, never reused, minted when something first becomes a task and kept through every conversion. Typed in a note it links; typed in find and run it opens | GitHub's. Short, and it does not change when a task moves project | It says nothing about which project a task is in |
| B. A key for each project | `LAU-31`: the project's letters and its own count | Linear's. The name says where the task belongs | Every project needs letters, a task with no project needs some too, and moving a task renames it |
| C. No number | The title is the name, as today | Things, Notion and Obsidian. Nothing to mint or keep | A task cannot be said, typed or found by anything shorter than its title |

An inline `#tag` is not a tag in AnyDag (tags are a line in the frontmatter), so `#31` in a note's
text is free to mean a task.

## Decision 2: the states

| | What it is | What it buys | Costs |
|---|---|---|---|
| **A. Seven, fixed** (recommended) | Waiting: Inbox (captured, not yet decided), Backlog (worth doing, not now), Todo (next). Under way: In progress, In review (the work is back and waits for me). Finished: Done, Cancelled | Linear's defaults, named once. The file, the app and an agent know the same seven words | They cannot be renamed or added to |
| B. Yours, in three groups | The same seven to start; in Settings a state is renamed, added or removed inside waiting, under way and finished | Linear's workflow settings. Fits any way of working | A settings page, a list every reader must look up, and columns that differ between vaults |
| C. Five, fixed | Backlog, Todo, In progress, Done, Cancelled. A captured thought is a Backlog task with a mark; returned work is In progress | The fewest words | Inbox and review become marks beside the state: two more things to learn |

GitHub has open and closed, with *not planned*, and its Projects add a status of your own. Things
has open, completed and cancelled, with Someday as a place. From memory.

## Decision 3: what a task remembers

| | What it is | What it buys | Costs |
|---|---|---|---|
| **A. A log, kept in the file** (recommended) | The app adds a line when the state, the week, the project or the owner changes; you add lines of your own. The last section of the file | GitHub's timeline and Linear's activity, for one person. A task explains itself months later, and an agent's work has a place to be reported | Every change of state is a line written to the file, which shows in git and in sync |
| B. Dates only | `made:`, `started:`, `finished:`, kept by the app | Enough to see how long things take; almost nothing is written | Why a task slipped, or what an agent did, has nowhere to go |
| C. Nothing | The file's own modified time, as today | Nothing to keep | Finding 4 stands |

## Decision 4: how tasks know each other

| | What it is | What it buys | Costs |
|---|---|---|---|
| **A. Sub-tasks, and blocked by** (recommended) | A sub-task is a task with a `parent:`, so it has its own number, state and week, and its parent shows *1 of 2*. `blocked-by:` names a task that must finish first, and the list says so. Check items stay | GitHub's sub-issues and Linear's relations, without *related* and *duplicate*: a link in the text already says related | Two more lines to keep true |
| B. Sub-tasks only | `parent:` and nothing else | Breaking work down is the common need | Waiting on another task is said in words |
| C. Check items only | A step is a line in the description, as today | Nothing to add | A step has no state, date or week of its own; finding 8 stands |

## Left out, and why

| Not in the model | Why |
|---|---|
| Estimates and points | One person's week is measured by how many tasks it holds. They can be added later without changing anything here |
| Recurring tasks | A rule that makes tasks is its own design, and events do not recur yet either |
| Reminders and notifications | Out of tasks and of the calendar today; a decision for the whole app |
| Other people | The vault has one user. *Who* is me or an agent |
| Fields of your own | Tags already say what a task is about. A custom field is a settings surface and a line no other reader understands |
| Time tracking | The log says when a task started and finished |

## What was agreed

On 4 December 2026, the recommendation in all four: a number in the vault, seven fixed states, a
log kept in the file, and sub-tasks with blocked by. Recorded as T2.0 to T2.4.
