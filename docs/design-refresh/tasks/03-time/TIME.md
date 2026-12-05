# The task module, depth T3: time, projects and kinds

The other half of the model: how a week and a day are planned, what happens when a week ends, what
a project is, and how a note, a task and an event turn into each other. No screen yet.

[`time.html`](time.html) draws it. `python3 docs/design-refresh/tasks/03-time/build.py` writes the
page, reusing depth T1's list rows and depth T2's marks and file blocks.

## Settled with no fork

- **The week is the calendar's.** It starts on the day *Weeks start on* says in Settings. A task
  planned for a week carries `week: 2026-W49`. A sub-task has a week of its own.
- **Due is a deadline, and rare.** `due:` is a date something outside the person sets. It is not a
  plan: most tasks have a week and no due date. Overdue is said in words.
- **A task has a day, not an hour.** It shows on the calendar on its day. A thing with an hour is
  an event, and a task that needs one becomes an event in one step.
- **Converting is one step, from any kind to any other** (T1.0): *Turn into* in the page's More
  menu, in a row's menu and in find and run.

## Decision 1: the day inside the week

| | What it is | What it buys | Costs |
|---|---|---|---|
| **A. A week, and a day you pick** (recommended) | Each morning the person picks from the week what today holds, one key on a row. A pick is `day: 2026-12-04`. What is not finished goes back to *Left this week* the next morning | Two sizes of promise: the week, and today. A day never has to be given to a task not being done yet | One more line and one more key |
| B. A week, in your order | No day. The week is one list dragged into order, and today is whatever is on top | Linear's cycle as it is. One concept fewer | Nothing separates what today holds from the rest of the week, and the order has to be kept somewhere |
| C. Every task on a date | No week line. Planning is giving each task a date, and this week is the dates that fall in it | Things. It reads like a calendar | Every task needs a date to be planned at all, and a date that passes is a small failure each time |

## Decision 2: when a week ends

| | What it is | What it buys | Costs |
|---|---|---|---|
| **A. Carried over, and it says so** (recommended) | Unfinished tasks stay at the top of the new week under their own heading, each saying how long it has been carried, until the person keeps it, sends it to Backlog or cancels it. The log gets a line | The promise stays visible, and the second week of carrying a task is the moment to drop it | It asks for a decision on Monday |
| B. Back to Todo | The week starts empty. What was not finished returns to Todo, to be pulled again or not | A clean start | Nothing shows that the same task has been pulled four weeks running |
| C. Rolled over | They move into the new week by themselves | Linear's default. No decision is asked | A week stops meaning anything: it only grows |

## Decision 3: what a project is

    ---
    title: Launch
    kind: project
    state: active
    target: 2026-12-18
    milestones:
      - Beta closes, 2026-12-09
      - Launch review, 2026-12-17
    ---
    The spring release: the export fixed, the copy written,
    five customers heard.

| | What it is | What it buys | Costs |
|---|---|---|---|
| **A. A thing of its own kind** (recommended) | `kind: project`: a goal in words, a state (planned, active, paused, done, cancelled), a target date, and milestones that group its tasks. How far along it is comes from its tasks. A task joins by a line, `project: Launch`, so its file can be anywhere and joining moves nothing. A task that grew can become a project | Linear's projects. It answers finding 7 | A project renamed rewrites that line in each of its tasks, as a renamed tag does today |
| B. A folder, with a goal and a date | As today: a task is in a project when its file is in the project's folder. The project's note gains a target date and its progress | Nothing new to learn, and the folder is the project in every other editor | Joining still moves the file, a task cannot be in a project and stay where it is, and there are no milestones |
| C. A view over a tag | No project at all. *Launch* is a tag and a kept view of the tasks that carry it | The least machinery | No goal, no date, no state and no sense of being finished |

## How the kinds convert

| Converting | What happens |
|---|---|
| Note to task | It gains `kind: task` and a number if it never had one. It lands in Inbox, or in Todo and this week if it was made a task by dropping it there |
| Task to event | It starts on the task's day, else its due date, else today, at the next whole hour and for an hour. Its state is no longer shown |
| Event to task | Its day is the day the event starts. Its state is the one it had before, else Todo |
| Task or event to note | Only the kind goes. The number still links to it |
| Task to project | For a task that grew: its sub-tasks become the project's tasks, and its description the project's |

## Decision 4: what a conversion leaves behind

| | What it is | What it buys | Costs |
|---|---|---|---|
| **A. Everything stays in the file** (recommended) | Only the kind line goes. The state, the priority and the week stay, unread, so turning it back into a task restores it exactly as it was | Converting is safe to try and to undo, at any distance in time | A note can carry lines that mean nothing while it is a note |
| B. The old kind's lines go | The number and the log stay. The state, the priority and the week are removed, and a task made from it again starts in Inbox | The file says only what is true now | Converting back is a fresh start, which is the loss finding 9 describes |

The comparisons with Linear and Things are from memory, not re-read for this depth.

## What was agreed

On 4 December 2026, the recommendation in all four: a week with a day the person picks, unfinished
tasks carried over and saying so, a project as a thing of its own kind joined by a line, and a
conversion that removes only the kind. Recorded as T3.0 to T3.4.
