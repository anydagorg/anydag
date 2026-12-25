# The journeys

> What a person comes to AnyDag to do, from start to finish. Twenty-seven agreed on 6 December 2026
> (#814): twenty-six for phase 1, and J-SYNC, which waits for phase 2.

A journey is **baselined** when it clears the six checks of *The bar* in [`README.md`](README.md), or
one has a written exception. The journeys are what a feature issue names (*Definition of Ready* in
[`CONTRIBUTING.md`](../CONTRIBUTING.md)), and what the merge queue selects the QA checks by (#828).

Taken from the product itself: the 174 features of `docs/parity.json` (grouped by its areas),
`README.md`, `CLAUDE.md`, `docs/architecture/tasks-projects-calendar.md` and the shell's sidebar. The
parity IDs say which features a journey walks through. Every journey also touches P1, P7, P14 and P15
([`promises.md`](promises.md)); the *Promises* column lists the others it leans on.

**An agent drives it (J-AGENT) is tested through MCP.** The tools of `docs/parity.json` are the
interface, and PR19 compares them with the routes. The CLI stays an admin tool
(`docs/architecture/cli.md`); no journey asks it for parity with the page.

## Tier 1 — what everyone touches on day one, and where data can be lost

Baselined first.

| ID | Journey | What a person does | Parity features | Promises | Machines |
|---|---|---|---|---|---|
| J-VAULT | Open or create a vault | open a folder, make a new one, switch vaults, close one; opening writes nothing | `vault.list` `vault.open` `vault.create` `vault.close` `vault.settings` `vault.transfer` | P2, P9, P13 | — |
| J-SHELL | Get around | the sidebar, tabs (kept by the server), back and forward, the side panels, phone width | `vault.tabs` `files.list` `files.watch` | P5 | SM-TABS, SM-PANEL |
| J-NOTES | Write notes | type in the block editor, `[[wikilinks]]`, `#31`, math, callouts; open notes written by Obsidian or on Windows | `note.*` `template.*` `files.refs` | P1, P3, P4, P6 | SM-SAVE |
| J-DIAGRAM | Write a diagram | a fence by hand or by an agent, its diagnostics, the 14 types. **Text, grammar, diagnostics: agents first** | `board.*` `grammar.*` | P3, P8, P11 | SM-GRAMMAR |
| J-CANVAS | Work on the canvas | select, move, retype where it is drawn, grow the next card, connect, group, prompt cards. **The pointer: people first** | `item.*` `page.edit` `link.edit` `node.edit` `edge.edit` `row.edit` `chart.edit` `picture.*` `image.*` `component.*` | P3, P4, P5, P6 | A, B, SM-PANEL |
| J-FILES | Files, folders, trash | attachments, folders, trash and restore | `file.*` `folder.*` `trash.*` | P2, P6 | SM-TRASH |
| J-AGENT | An agent drives it | an agent does what the page does, through MCP | `vault.mcp` `vault.serve` `server.openapi` | P4, P8, P10 | — |
| J-TASKS | Run tasks | capture, the seven states, numbers, sub-tasks, blocked by, the log, hand to an agent, the list as a board | `task.list` `task.create` `task.set` `task.log` `task.number` `task.parent` `task.blocked-by` `task.take` `task.back` `task.hand` | P3, P4, P8 | SM-TASK |
| J-LINK | Link things | ids, `dag:` references, wikilinks, backlinks, embeds, and what happens on rename and delete | `files.refs` `files.resolve` | P1, P2, P6 | — |
| J-CONVERT | Turn into another kind | note ↔ task ↔ event ↔ project from the ⋯ menu, the sidebar or a row; Undo | `kind.turn` `task.convert` | property tests P1–P4 on generated files, browser journey | **F-01 F-02 F-03** |
| J-PLAN | Plan the week | put a task in a week, pick a day, carry over, This week | `task.plan` `task.week` | route sequences (plan actions), browser survey | passes (in what ran) |
| J-PROJECTS | Run a project | make one, its tasks by `project:`, progress, rename it | `project.*` | browser survey; turn-into properties (project kind) | partly (F-01 touches it) |
| J-VIEWS | Keep a view | a filter, an order and a display kept under a name | `view.*` | not tested | not tested |
| J-EVENTS | Calendar events and repeats | make an event, repeat it, skip a day, move *this one* or *all*, a reminder | `event.list` `event.create` `event.set` `event.occurrence` `calendar.range` | series properties O1–O3 against an independent walk, route tests, browser before/after | **F-08** |
| J-CALENDARS | Other calendars | add a published calendar, keep one of its events, follow a move | `calendars.*` `event.keep` `event.follow` | not tested | not tested |
| J-TAGS | Tags | tag anything, rename, merge, colour | `tag.*` | not tested | not tested |
| J-SEARCH | Find and run, Search | `Ctrl K`, `#31`, search text | `files.search` `files.resolve` | browser survey (page opens, axe) | passes (shallow) |
| J-TABLES | Tables | add and move rows and columns, type cells, delete a column | `table.*` | model-based op sequences (T1–T4), browser journey | **F-06 F-07** (both fixed) |
| J-QUIZZES | Quizzes | write, practise, mistakes | `quiz.*` | not tested | not tested |
| J-BOARDS | Diagrams on boards | write a fence by hand or by an agent, read its diagnostics | `board.*` `grammar.*` `item.*` `picture.*` | grammar fuzzing G1–G3 over all 14 types; layout properties L1–L3 over all 14 types, in Node | **F-11** (fixed), **F-23** (fixed), **F-24 F-25 F-27**, **F-26** (fixed), **F-90 F-91** |
| J-SYNC | Sync between devices | pair, sync, edit offline, rename, conflict copies | `sync.*` | the existing seeded convergence harness, 1,150 fresh seeds | **F-09** |
| J-ASSIST | The Assistant and models | chat, approve, undo, prompt cards | `chat.*` `models.*` | not tested (needs a model login) | not tested |
| J-SETTINGS | Settings, privacy, feedback | preferences, the logs question, send feedback | `account.*` | browser survey (the logs prompt) | passes (known #564 seen) |
| J-GRAPH | The graph view | the vault as a graph | `vault.graph-view` | browser survey (opens, axe) | passes (shallow) |

J-DIAGRAM and J-CANVAS were one journey, J-BOARDS (Q5 of #814). They fail in different ways and have
different machines: the grammar carries no open major, the canvas carries four.

## Tier 2

| ID | Journey | What a person does | Parity features | Promises | Machines |
|---|---|---|---|---|---|
| J-CONVERT | Turn into another kind | note ↔ task ↔ event ↔ project from the ⋯ menu, the sidebar or a row; Undo | `kind.turn` `task.convert` | P3, P7, P8 | SM-KIND |
| J-PLAN | Plan the week | put a task in a week, pick a day, carry over, This week | `task.plan` `task.week` | P8 | SM-TASK |
| J-PROJECTS | Run a project | make one, its tasks by `project:`, progress, rename it | `project.*` | P3 | SM-KIND |
| J-EVENTS | Events and repeats | make an event, repeat it, skip a day, move *this one* or *all*, a reminder | `event.list` `event.create` `event.set` `event.occurrence` `calendar.range` | P6, P8 | SM-EVENT |
| J-TABLES | Tables | add and move rows and columns, type cells, delete a column | `table.*` | P3, P4, P6 | SM-SAVE |
| J-SEARCH | Find and run, Search | `Ctrl K`, `#31`, search text | `files.search` `files.resolve` | P1, P13 | D |
| J-SETTINGS | Settings, privacy, feedback | preferences, the logs question, send feedback | `account.*` | P9 | — |
| J-LOCK | Lock and read-only views | lock a vault or a file, `?view=1`, snapshots, embeds read-only | none: the lock is the page's (`docs/architecture/lock.md`) | P6 | SM-LOCK |
| J-HOME | First run | install, first open, an empty vault, the first note and the first board | `vault.create` `vault.open` `template.starters` | P2 | — |

## Tier 3

| ID | Journey | What a person does | Parity features | Promises | Machines |
|---|---|---|---|---|---|
| J-VIEWS | Keep a view | a filter, an order and a display kept under a name | `view.*` | P3 | — |
| J-CALENDARS | Other calendars | add a published calendar, keep one of its events, follow a move | `calendars.*` `event.keep` `event.follow` | P8 | — |
| J-TAGS | Tags | tag anything, rename, merge, colour | `tag.*` | P3 | — |
| J-QUIZZES | Quizzes | write, practise, mistakes | `quiz.*` | P3, P6 | SM-SAVE, SM-PRACTICE |
| J-ASSIST | The Assistant | chat, approve, undo, prompt cards, with the person's own model login | `chat.*` `models.*` | P5 | A, F |
| J-GRAPH | The graph view | the vault as a graph | `vault.graph-view` | P13 | — |
| J-EXPORT | Export and import | an item as SVG or PNG, a board out, Obsidian or Mermaid in | `picture.export` `picture.snapshot` `board.import` `table.import` `table.export` | P1, P3 | — |
| J-DESKTOP | The desktop app | install, update and restart, the server child, `anydag://` links | none: the shell is `desktop/` | P9 | SM-UPDATER |

## Phase 2

| ID | Journey | What a person does | Parity features | Promises | Machines |
|---|---|---|---|---|---|
| J-SYNC | Sync between devices | pair, sync, edit offline, rename, conflict copies | `sync.*` | P4, P12 | SM-SYNC |

J-SYNC is out of phase 1: the baseline runs with `ANYDAG_CLOUD=off`, and sync, the logs and the
feedback relay are tested after it (#840).

## What tests them today

At `develop` `cd328046`, when the journeys were walked, plus what has landed since. *Not tested* means
no test of the baseline's kind reached the journey; every journey has e2e specs. The findings are in
[`findings.md`](findings.md).

| Journey | Tested here by | Result |
|---|---|---|
| J-VAULT | `server/opening.test.ts` (PR11: opening and every read route write nothing, over generated vaults), `e2e/vault-open.spec.ts` (the pages of a generated vault), browser survey | F-31 |
| J-SHELL | browser survey, 19 pages × 2 widths, axe; `ui/window-row.test.ts` | F-10, fixed (#865) |
| J-NOTES | `props/note-body.test.ts` (N1–N3), `props/front.test.ts`, browser | F-05 |
| J-DIAGRAM | `props/grammar.test.ts` (G1–G3, all 14 types), `props/layout.test.ts` (L1–L3, all 14 types in Node) | F-11 fixed (#870); F-23 fixed (#969); F-24 to F-27 |
| J-CANVAS | `props/files.test.ts` (PR13: a board edit touches only its span) | **F-32** (fixed) |
| J-FILES | `props/files.test.ts` and `server/files.test.ts` (PR12 round trips), `server/history.test.ts` (PR17 undo, trash and restore), `server/index.test.ts` (PR21 the index thrown away); trash and restore inside the task sequences; browser survey of Trash | F-30 |
| J-AGENT | indirectly: every route test is what MCP calls | partly |
| J-TASKS | `server/tasks-model.test.ts` (I1–I5), browser | F-04 |
| J-LINK | `server/renames.test.ts` (PR20: a rename keeps links, embeds and backlinks) | passes (in what ran) |
| J-CONVERT | `props/turn.test.ts` (P1–P4), `server/turn.test.ts`, browser | F-01, F-02; F-03 fixed (#845) |
| J-PLAN | route sequences (plan actions), browser survey | passes (in what ran) |
| J-PROJECTS | browser survey; turn-into properties (project kind) | partly (F-01 touches it) |
| J-EVENTS | `props/series.test.ts` (O1–O3), `server/events.test.ts` | F-08, fixed (#864) |
| J-TABLES | `props/table-model.test.ts` (T1–T4), browser | F-06; F-07 fixed (#844) |
| J-SEARCH | browser survey (the page opens, axe) | passes (shallow) |
| J-SETTINGS | browser survey (the logs prompt) | passes (#564 seen) |
| J-LOCK, J-HOME | not tested | not tested |
| J-VIEWS, J-CALENDARS, J-TAGS, J-QUIZZES, J-ASSIST | not tested | not tested |
| J-GRAPH | browser survey (opens, axe) | passes (shallow) |
| J-EXPORT, J-DESKTOP | not tested | not tested |
| J-SYNC | `phase2/sync.test.ts`; the convergence harness | F-09 (phase 2) |

**B1, the happy path, since #839.** Every phase-1 journey has a `@smoke` test that walks it and reads the
file on disk at the end, tagged with its id in the test itself — `{ tag: ["@smoke", "@J-NOTES"] }` — and
`bar: { B1: true }` in `scripts/journeys.mjs` says so; `test/journeys.test.ts` holds the two together.
The *Result* column above is about the other checks, which are not B1's: a journey `not tested` there has
a happy path in the smoke tier and nothing deeper yet. Where the test is, by journey:

| Journey | Its `@smoke` test | Through |
|---|---|---|
| J-VAULT | `vaults.spec.ts` · a vault is made, a folder is opened, one is closed and opened again | the page; the folder on disk |
| J-SHELL | `history.spec.ts` · Back and Forward; `doctabs-restore.spec.ts` · a window opens on the tabs it had | the page; the vault's bytes |
| J-NOTES | `notes.spec.ts` · typing rewrites the block it is in and no other byte | the editor; the note |
| J-DIAGRAM | `problems.spec.ts` · a fence written by hand, its mistake by code and line, and the fix | the file; the diagnostics route |
| J-CANVAS | `build.spec.ts` · retype where it is drawn; `edit.spec.ts` · a drag pins; `groups.spec.ts` · a group | the pointer; the board |
| J-FILES | `trash.spec.ts` · delete, the trash, Restore | the page; the folder |
| J-AGENT | `agent.spec.ts` · diagnose, create, patch, a task, through `anydag mcp` | **MCP**, not the CLI; the page and the files |
| J-TASKS | `tasks.spec.ts` · a task is checked off, with its log line | the page; the note |
| J-LINK | `refs.spec.ts` · a link follows its target through a rename and a move | the note; the board |
| J-CONVERT | `turn.spec.ts` · note, task and event and back, byte for byte, and Undo | the menu; the note |
| J-PLAN | `this-week.spec.ts` · carry over, Keep, the log line | the page; the task's note |
| J-PROJECTS | `projects.spec.ts` · made, its tasks, progress, renamed | the page; every `project:` line |
| J-VIEWS | `kept-views.spec.ts` · Keep view, pinned, found in find and run | the page; `.anydag/views.json` |
| J-EVENTS | `calendar.spec.ts` · `N`, `16:30 Dentist`, Enter | the calendar; the event's note |
| J-CALENDARS | `calendars.spec.ts` · add and remove one; `kept-event.spec.ts` · keep one event, follow its move | Settings and the calendar; the kept file |
| J-TAGS | `tags.spec.ts` · a tag made where it is typed; `tag-manager.spec.ts` · rename and merge | the page; every document's `tags:` |
| J-SEARCH | `search.spec.ts` · a board result opens on its item | the page; the file, unchanged |
| J-TABLES | `tables.spec.ts` · typing into a cell | the grid; the table file |
| J-QUIZZES | `quizzes.spec.ts` · a run records a miss into Mistakes | the run; the quiz file and its pool |
| J-ASSIST | `assistant.spec.ts` · a turn makes a note, Undo and Redo; a delete waits on approval | the **scripted harness** (`ANYDAG_CHAT_FAKE=1`), no model login; the note |
| J-SETTINGS | `settings.spec.ts`, `telemetry.spec.ts` · the logs question, `feedback.spec.ts` · send | the page; the board, unchanged |
| J-GRAPH | `graph.spec.ts` · settles, a file found by name opens | the page; the vault's files, unchanged |
| J-LOCK | `lock.spec.ts` · a locked board is never written | the page; the board's bytes |
| J-HOME | `home.spec.ts` · an empty vault, the first note, the first board, `telemetry.spec.ts` · the logs question | the page; the folder |
| J-EXPORT | `export-menu.spec.ts`, `io.spec.ts` · a note and a board out, text in | the download; the file |
| J-DESKTOP | `update.spec.ts` · the Update button and `install()` | the page, with the preload's bridge stubbed; the rest is *The desktop app, by hand* in `docs/RELEASING.md` |
