# Platform team, the engineering vault

A small team building a service that keeps documents and pulls candidates out of them: how it is put
together, the decisions behind it, and the runbooks.

Open it with `anydag serve "docs/showcase/engineering/Platform team"` (see
[the showcase README](../README.md)).

| Path | What is in it |
|---|---|
| `Overview.md` | The way in |
| `Documents and sign-in.board.md` | The `erd` *Data model* and the `sequence` *Sign-in* |
| `Architecture/`, `Decisions/`, `Runbooks/`, `Team/` | The notes behind the board and the work |
| `Projects/Autumn release.md` | The project, active, with two milestones |
| `Tasks/` | Eleven tasks |
| `Events/` | The team's week |

## What each picture reads

| Picture | Source |
|---|---|
| Map | The `erd` fence's text and the diagram it draws (workspace, app_user, document, candidate) |
| Your agent | The `sequence` diagram of the sign-in flow |
| Plan | The tasks as a board, and the week of 9 to 13 November 2026 |

## The project

*Autumn release*, active, target Friday 27 November, with the milestones *Sessions moved* (19
November) and *Invoice export out* (27 November). Eight tasks are in it, two of them done.

## The tasks the picture draws

The board's columns *Todo*, *In progress* and *Done* hold exactly these six. Keep it so: a new task
belongs in another column, or the drawing changes with it.

| Task | State | Due | The drawing says |
|---|---|---|---|
| #5 *Add the invoice export* | Todo | Friday 13 November | Due Friday |
| #6 *Write ADR 7: queue or cron* | Todo | none | No date |
| #3 *Migrate the sessions table* | In progress | Tuesday 10 November | Overdue by 2 days |
| #4 *Review the login flow* | In progress | Thursday 12 November | Due today |
| #2 *Rotate the API keys* | Done | Monday 9 November | Done Monday |
| #1 *Set up staging* | Done | Thursday 5 November | Done last week |

The overdue one is the only overdue task. A file name cannot hold a colon, so the ADR task carries it
in its title only.

## The other tasks

| Task | State | Note |
|---|---|---|
| #7 *Copy the unexpired sessions* | In review | Sub-task of #3 |
| #8 *Compare row counts* | Backlog | Sub-task of #3, blocked by #7 |
| #9 *Limit uploads by size* | Inbox | In no project |
| #10 *Suggest a fix for unreadable files* | Backlog | In no project |
| #11 *Parse small files during the upload* | Cancelled | In no project |

## The week of 9 to 13 November 2026

| Event | When |
|---|---|
| *Standup* | Every weekday from 2 November, 09:30 to 09:40; one file that repeats |
| *Planning* | Monday 9, 13:00 to 14:00 |
| *Deploy* | Wednesday 11, 11:00 to 12:30 |
| *Sprint review* | Thursday 12, 15:00 to 16:00 |

The *Invoice export* block drawn on Friday is the due date of *Add the invoice export*, not an event.
The calendar also puts the other tasks due that week in its all-day row: #2, #3 and #4.
