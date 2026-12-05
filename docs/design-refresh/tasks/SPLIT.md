# The task module: the split into implementation issues

Issue [#652](https://github.com/mouhcineToumi/anydag/issues/652). Proposed with depth T7 and agreed on
4 December 2026 (T7.3). Numbers in the *Builds* column are entries in [`../DECISIONS.md`](../DECISIONS.md);
`T-01` to `T-19` are the names the drawings and the decisions use; the *Issue* column is the number each was filed under.

**Status: agreed and filed 4 December 2026**, as #716 to #734 at `status: triage`, with a comment on each of #664, #668, #670, #674, #675 and #679.

## What every issue carries

As the first split agreed ([`../SPLIT.md`](../SPLIT.md)): the decisions it builds, by number, and
the drawing that shows them; an acceptance list a reviewer can check in the running app at 1440,
1024 and 390 px; `DESIGN.md` and `docs/architecture/tasks-projects-calendar.md` extended in the same
pull request; `docs/parity.json` in the same commit as any route, command or MCP tool; screenshot
baselines regenerated in the Docker image and committed on their own. Each is filed at
`status: triage` for the maintainer to mark ready.

Nothing has to stay compatible (T1.0), and the app has to work after every issue: T-01 keeps
today's page working on the new lines until wave 2 replaces it.

## The issues

### Wave 1: the model

| # | Issue | What it is | Builds | Size | Needs |
|---|---|---|---|---|---|
| T-01 | #716 | **The task's file.** `kind: task`, the vault's number, seven states, `who:`. The reader, the writer, the index, the routes and the MCP tools; `#31` links and opens. Today's page keeps working on the new lines. | T1.0, T2.0 to T2.2 | L |  |
| T-02 | #717 | **The log.** The last section of the file. The app adds a line on a change of state, week, project or owner; a person and an agent add their own. | T2.3 | M | #716 |
| T-03 | #718 | **Sub-tasks and blocked by.** `parent:` and `blocked-by:`, the count on the parent, the word on the row. | T2.4 | M | #716 |
| T-04 | #719 | **A project is a kind.** `kind: project` with a state, a target date and milestones; a task joins by a line; a rename rewrites it. | T3.3 | L | #716 |
| T-05 | #720 | **The week and the day.** `week:` and `day:`; due is a deadline; carried over is worked out, not stored. The calendar draws a task on its day. | T3.0 to T3.2 | M | #716 |
| T-06 | #721 | **Kinds convert.** *Turn into* a note, a task, an event or a project in one step, removing only the kind. `kind: event`. | T1.0, T3.0, T3.4 | M | #716, #719 |
| T-07 | #722 | **The conversion command.** A command a person runs that turns today's task and project files into the new ones, with a dry run. Never on opening a vault. | T1.0, T3.3 | M | #716, #719 |

### Wave 2: the places

| # | Issue | What it is | Builds | Size | Needs |
|---|---|---|---|---|---|
| T-08 | #723 | **The row, the marks and All tasks.** Seven marks, three slots, what needs you first, Done and Cancelled folded. | T5.0, T5.1 | L | #716, #664 |
| T-09 | #724 | **Tasks in the sidebar.** The Tasks row opens: Inbox, This week, All tasks, Projects, and what is pinned. | T4.1 | M | #723, #674 |
| T-10 | #725 | **Inbox.** The place and its four answers. A task lands where it was made. | T4.0, T5.0 | S | #720, #723 |
| T-11 | #726 | **This week.** Today, Left this week, Carried over, Done this week; the count and the bar; planning in place. | T3.1, T3.2, T5.4, T6.3 | L | #720, #723 |
| T-12 | #727 | **A task beside the list, and its page.** The split; the title with its number; the property line; sub-tasks as rows; the log with its field. | T4.2, T5.2 | L | #717, #718, #723, #679 |
| T-13 | #728 | **Projects, and a project's page.** The list of projects; a project as one page with its tasks under their milestones. | T4.0, T5.3 | L | #719, #723, #679 |

### Wave 3: working it

| # | Issue | What it is | Builds | Size | Needs |
|---|---|---|---|---|---|
| T-14 | #729 | **The keys and the drags.** `W`, `T`, `L`, Enter beside the list; every drag in the table, each with its key. | T6.0 | M | #726, #727 |
| T-15 | #730 | **A task from anywhere.** `Ctrl/⌘ K`, a title, `Ctrl/⌘ Enter`. | T6.1 | S | #725, #676 |
| T-16 | #731 | **Kept views.** A place remembers its view; *Keep view* names one; kept in the vault, pinned under Tasks, listed by an agent. | T4.3 | M | #724 |
| T-17 | #732 | **The board.** Display's second layout: a column for each state, cards dragged between them, folded columns. | T4.4, T5.0 | L | #723 |
| T-18 | #733 | **Hand to the Assistant.** *Hand to* on a task; the Assistant works it in a chat tied to the task, writes to the log, and it comes back In review. | T1.2, T6.2 | L | #717, #727 |
| T-19 | #734 | **Colour on the task screens.** The map from each task surface to its role, in `DESIGN.md`. | T7.0 to T7.2 | S | #723, #683 |

## What it changes in issues already filed

A comment on each, not a rewrite.

| # | Issue | The comment |
|---|---|---|
| #664 | One list row | The row's slots and the seven marks are #723. #664 builds the shared row and its states. |
| #668 | Every place on the page header | Tasks' header has no *Open, Done, All* switch: its places are in the sidebar (T4.1). |
| #670 | Details is the one home for properties | A task's fields are the new model's: state, priority, project, milestone, week, day, due, who, tags. |
| #674 | The sidebar in four kinds | One place has places inside it (T4.1 amends 2.1). |
| #675 | Home | Today is today's picks and events, then how many are left this week (T4.0). |
| #679 | The reading column and the property line | A task's line and a project's line are the ones T5 drew. |

## The order

T-01 (#716) first: everything reads the task's file. T-02 to T-05 (#717 to #720) can run side by side after it; T-06 (#721) and
T-07 (#722) need the project (T-04 (#719)). Wave 2 starts with T-08 (#723), the row, which needs the shared row of #664;
T-09 to T-13 (#724 to #728) follow it in any order their needs allow. Wave 3 is five independent issues and the
colour, which waits for #683.

T-10 gained T-05 as a need when it was filed: *this week* as one of Inbox's four answers writes the week line.
