# AnyDag's workflows, as journeys

Taken from the product itself on `develop` at `cd328046`: the 174 features of `docs/parity.json`
(grouped by its 22 areas), `README.md`, `CLAUDE.md`, `docs/architecture/tasks-projects-calendar.md`
and the shell's sidebar (Places: Home, Tasks › Inbox / This week / All tasks / Projects, Calendar,
Quizzes, Graph; Files; Tools: Search, New; the vault menu; Trash, Send feedback, Settings). Each
journey is something a person does end to end; the parity IDs say which features it walks through.

| ID | Journey | What a person does | Parity features | Tested here by | Result |
|---|---|---|---|---|---|
| J-VAULT | Open or create a vault | open a folder, make a new one, switch vaults, close one; opening writes nothing | `vault.list` `vault.open` `vault.create` `vault.close` `vault.settings` `vault.transfer` | browser survey (opened a seeded vault, checked its files' bytes after) | passes |
| J-SHELL | Get around | the sidebar, tabs (kept by the server), back and forward, the side panels, phone width | `vault.tabs` `files.list` `files.watch` | browser survey, 19 pages × 2 widths, axe | **F-10** |
| J-NOTES | Write notes | type in the block editor, `[[wikilinks]]`, `#31`, math, callouts; open notes written by Obsidian or on Windows | `note.*` `template.*` `files.refs` | property tests N1–N3 (bodies, edits, `merge3`), frontmatter property, browser | **F-05** |
| J-CONVERT | Turn into another kind | note ↔ task ↔ event ↔ project from the ⋯ menu, the sidebar or a row; Undo | `kind.turn` `task.convert` | property tests P1–P4 on generated files, browser journey | **F-01 F-02 F-03** |
| J-TASKS | Run tasks | capture, the seven states, numbers, sub-tasks, blocked by, the log, hand to an agent | `task.list` `task.create` `task.set` `task.log` `task.number` `task.parent` `task.blocked-by` `task.take` `task.back` `task.hand` | model-based sequences through the real routes (I1–I5), browser | **F-04** |
| J-PLAN | Plan the week | put a task in a week, pick a day, carry over, This week | `task.plan` `task.week` | route sequences (plan actions), browser survey | passes (in what ran) |
| J-PROJECTS | Run a project | make one, its tasks by `project:`, progress, rename it | `project.*` | browser survey; turn-into properties (project kind) | partly (F-01 touches it) |
| J-VIEWS | Keep a view | a filter, an order and a display kept under a name | `view.*` | not tested | not tested |
| J-EVENTS | Calendar events and repeats | make an event, repeat it, skip a day, move *this one* or *all*, a reminder | `event.list` `event.create` `event.set` `event.occurrence` `calendar.range` | series properties O1–O3 against an independent walk, route tests, browser before/after | **F-08** |
| J-CALENDARS | Other calendars | add a published calendar, keep one of its events, follow a move | `calendars.*` `event.keep` `event.follow` | not tested | not tested |
| J-TAGS | Tags | tag anything, rename, merge, colour | `tag.*` | not tested | not tested |
| J-SEARCH | Find and run, Search | `Ctrl K`, `#31`, search text | `files.search` `files.resolve` | browser survey (page opens, axe) | passes (shallow) |
| J-TABLES | Tables | add and move rows and columns, type cells, delete a column | `table.*` | model-based op sequences (T1–T4), browser journey | **F-06 F-07** |
| J-QUIZZES | Quizzes | write, practise, mistakes | `quiz.*` | not tested | not tested |
| J-BOARDS | Diagrams on boards | write a fence by hand or by an agent, read its diagnostics | `board.*` `grammar.*` `item.*` `picture.*` | grammar fuzzing G1–G3 over all 14 types | **F-11 F-23** |
| J-DIAGRAM | A diagram is laid out | a source that reads is drawn, the same each time, with nothing on top of anything | `layout` (the page's own service) | layout properties L1–L3 over all 14 types, in Node | **F-24 F-25 F-26 F-27** |
| J-FILES | Files, folders, trash | attachments, folders, trash and restore | `file.*` `folder.*` `trash.*` | trash and restore inside the task sequences; browser survey of Trash | passes (in what ran) |
| J-SYNC | Sync between devices | pair, sync, edit offline, rename, conflict copies | `sync.*` | the existing seeded convergence harness, 1,150 fresh seeds | **F-09** |
| J-ASSIST | The Assistant and models | chat, approve, undo, prompt cards | `chat.*` `models.*` | not tested (needs a model login) | not tested |
| J-AGENT | CLI and MCP | an agent drives everything the page can | `vault.mcp` `vault.serve` parity | indirectly: every route test is what MCP tools call | partly |
| J-SETTINGS | Settings, privacy, feedback | preferences, the logs question, send feedback | `account.*` | browser survey (the logs prompt) | passes (known #564 seen) |
| J-GRAPH | The graph view | the vault as a graph | `vault.graph-view` | browser survey (opens, axe) | passes (shallow) |

**Journeys with no test here:** J-VIEWS, J-CALENDARS, J-TAGS, J-QUIZZES, J-ASSIST. They are the next
place to point the same methods (see the end of [`findings.md`](findings.md)).
