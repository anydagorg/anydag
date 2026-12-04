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

## What each picture reads

| Picture | Source |
|---|---|
| Map | The `erd` fence's text and the diagram it draws (workspace, app_user, document, candidate) |
| Your agent | The `sequence` diagram of the sign-in flow |
| Plan | The tasks and events below, not added yet |

## Still to be added

The tasks and the events wait for the new task format (#716) and event format (#735). The project's
own format, `kind: project`, is #719. The pictures treat **today as Thursday 12 November 2026**.

### The project

| File | State |
|---|---|
| `Projects/Autumn release.md` | Active; every task below belongs to it |

### The tasks

| File | Status | Due | Drawn as | Links |
|---|---|---|---|---|
| `Tasks/Add the invoice export.md` | Todo | Friday 13 November | Due Friday | `[[Invoice export]]` |
| `Tasks/Write ADR 7, queue or cron.md`, titled *Write ADR 7: queue or cron* | Todo | none | No date | `[[ADR 4 Parse documents in a worker]]` |
| `Tasks/Migrate the sessions table.md` | In progress | Tuesday 10 November | **Overdue by 2 days** | `[[Sessions table migration]]` |
| `Tasks/Review the login flow.md` | In progress | Thursday 12 November | Due today | `[[Sign-in flow]]` |
| `Tasks/Rotate the API keys.md` | Done, Monday 9 November | | Done Monday | `[[Rotating API keys]]` |
| `Tasks/Set up staging.md` | Done, Thursday 5 November | | Done last week | `[[Staging environment]]` |

`Migrate the sessions table` is the one overdue task. A file name cannot hold a colon, so the ADR
task carries it in its title only.

### The week of events, 9 to 13 November 2026

| Event | When |
|---|---|
| Standup, five events (repeating events are #736) | Monday 9 to Friday 13, 09:30 to 09:45 |
| Planning | Monday 9, 13:00 to 14:00 |
| Deploy | Wednesday 11, 11:00 to 12:30 |
| Sprint review | Thursday 12, 15:00 to 16:00 |

The *Invoice export* block drawn on Friday is the due date of `Add the invoice export`, not an event.
