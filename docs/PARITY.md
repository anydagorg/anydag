# Parity: REST · CLI · MCP

Generated from `docs/parity.json` by `npm run parity` — edit that file, never this one.

**174 features, 0 gaps, 112 outside the admin CLI.** Each row is one thing the backend can do, and what reaches it
through each of the three ways in: a route the page calls, an `anydag` command, an MCP tool. A name is
done; ↳ is covered by something more general in that interface; ✗ is refused on purpose; · is outside the
admin CLI — `anydag` administers vaults, files as whole documents, the trash, sync, logs, pictures and
exports, and everything finer is the page's and MCP's, whose columns are complete. The reason for every ↳
and ✗ is numbered under the tables. A feature marked with a dagger (†) is behind a build switch
(`docs/parity.json`'s `flag`, the switch of `server/features.ts`): it is in the code and tested, and a
build may say the switch off — then these are not registered at all, and everything they are listed by
above must say so. The one switch today is `cloud`, and no release build says it on.

## Account

| Feature | REST | CLI | MCP |
|---|---|---|---|
| The time zone times are read and written in (and the app's one local "account") | `GET /api/auth/me` | · | `whoami` |
| What is answering: its version, the vault it serves, and whether it is the app or this process | `GET /api/health` | `whoami` | `whoami` |
| The local server's OpenAPI 3.1 document: every route, what it takes and what it answers, refusals included | `GET /api/openapi.json` | · | ✗ [1] |
| The app's preferences — how the window is laid out | `GET /api/settings` `PUT /api/settings` | `settings` | `settings` |
| Whether this install sends anonymous logs, and where they go — off until the person says yes † | `GET /api/telemetry` `PUT /api/telemetry` | `telemetry` | ✗ [2] |
| The page's own log events — errors, the features used, how fast a page drew † | `POST /api/telemetry/events` | ✗ [3] | ✗ [4] |
| Send a bug or an idea to the maintainers, with files and the text of chosen boards and notes — a public GitHub issue, through the relay; only when the person sends it or asks for it † | `GET /api/feedback` `POST /api/feedback` | · | `feedback` |

## Vaults

| Feature | REST | CLI | MCP |
|---|---|---|---|
| Which vaults there are — the recent list, and which are being served | `GET /api/vaults` | `vault ls` | `vault_list` |
| Serve a folder as a vault, making it the default | `POST /api/vaults/open` | `vault open` | `vault_open` |
| Make a folder and open it as a vault | `POST /api/vaults/create` | `vault create` | `vault_create` |
| Stop serving a vault, or forget it — never its folder | `POST /api/vaults/close` | `vault close` | `vault_close` |
| Run the MCP server over stdio for a vault — what Claude Code and Claude Desktop connect to | ✗ [5] | `mcp` | ✗ [6] |
| Serve a vault and the page to a browser on this machine, behind a token printed once | ✗ [7] | `serve` | ✗ [8] |
| A vault's preferences — the settings card's vault half, the favourites, the attachments folder | `GET /api/vault/settings` `PUT /api/vault/settings` | `settings` | `settings` |
| The window's document tabs in a vault, and which is in front — kept in the app's home, restored when the window opens | `GET /api/tabs` `PUT /api/tabs` | · | ✗ [9] |
| The Graph page's view in a vault — colour by, the filters, group by, the layout's sliders — kept in the app's home, restored when the page opens | `GET /api/graph-view` `PUT /api/graph-view` | · | ✗ [10] |
| Move a file, or a folder whole, to another open vault | `POST /__board/transfer` | `vault transfer` | `board_transfer` |

## Files

| Feature | REST | CLI | MCP |
|---|---|---|---|
| Every board, note, quiz, table, attachment and folder, with titles, ids, tasks and projects | `GET /__board/list` | `ls` | `board_list` `note_list` `quiz_list` `table_list` |
| Hear each change as it happens | `GET /__board/events` | · | ✗ [11] |
| What a permanent id names | `GET /__board/resolve` | · | `resolve` |
| What refers to what: references, backlinks and the vault as a graph | `GET /__board/index` `GET /__board/refs` `GET /__board/graph` | · | `refs` |
| Every place some words appear, ranked; or one tag's documents | `GET /__board/search` `GET /__board/corpus` | · | `search` |

## Boards

| Feature | REST | CLI | MCP |
|---|---|---|---|
| A board's text and its base | `GET /__board/get` | `board cat` | `board_read` |
| Make a board | `POST /__board/create` | `board new` | `board_create` |
| Replace a board's whole text | `POST /__board/put` | `board write` | `board_write` |
| Change one item and leave the rest of the file alone | `POST /__board/patch` | · | `board_patch` |
| Rename or move a board | `POST /__board/rename` | `board mv` | `board_rename` |
| Copy a board | `POST /__board/duplicate` | · | `board_duplicate` |
| Move a board to the trash | `POST /__board/delete` | `board rm` | `board_delete` |
| Call a board something, and let its name follow | `POST /__board/retitle` | · | `board_title` |
| What is wrong with a board's text — or a draft's — as codes | `GET /__board/diagnostics` `POST /__board/diagnostics` | `board diagnose` | `board_diagnose` |
| What items are on a board, without its whole text | `GET /__board/fences` | · | `board_fences` |
| Bring a `.board.md` file in as a new board | `POST /__board/create` `POST /__board/asset` | · | ↳ `board_create` `image_add` [12] |

## Notes

| Feature | REST | CLI | MCP |
|---|---|---|---|
| A note's text and its base | `GET /__board/get` | `note cat` | `note_read` |
| Make a note | `POST /__board/create` | `note new` | `note_create` |
| Replace a note's whole text | `POST /__board/put` | `note write` | `note_write` |
| Rename or move a note | `POST /__board/rename` | `note mv` | `note_rename` |
| Copy a note | `POST /__board/duplicate` | · | `note_duplicate` |
| Move a note to the trash | `POST /__board/delete` | `note rm` | `note_delete` |
| Call a note something, and let its name follow | `POST /__board/retitle` | · | `note_title` |
| The note templates in the vault's templates folder, and what each makes | `GET /__board/templates` | · | `template_list` |
| Make a note from a template, its variables filled in once | `POST /__board/from-template` | · | `note_from_template` |
| Write the starter templates (a meeting, a day, an ADR) into the templates folder, when asked | `POST /__board/templates/starters` | · | `template_starters` |

## Tasks

| Feature | REST | CLI | MCP |
|---|---|---|---|
| Every task, with its number, state, priority, due date, who, project, milestone, tags, parent, blocker and sub-task count; one number, project, state or tag | `GET /__board/list` | · | `task_list` |
| Make a task, with the vault's next number, in the vault's tasks folder, in a project by its `project:` line | `POST /__board/create` | · | `task_create` |
| Change a task's state (one of seven), priority, due date, start date, who, project or milestone, or make a note a task and back | `POST /__board/task` | · | `task_set` |
| Add a line to a task's log, the last section of its file; the app adds its own on a change of state, project or who | `POST /__board/task/log` | · | `task_log` |
| An agent takes a task: In progress, its `who:` naming the agent, and the log saying so | `POST /__board/task/take` | · | `task_take` |
| Hand a task back to the person: what was done in the log, then In review with no `who:`; taken back from the Assistant, its turn stops | `POST /__board/task/back` | · | `task_hand_back` |
| Hand a task to the app's Assistant: written over to it, and worked in a chat tied to the task whose end writes to the log and hands it back In review; nothing is written with no model set up | `POST /__board/task/hand` | · | ✗ [13] |
| Give a task the vault's next number (#31), never one given before, also after its task was trashed | `POST /__board/task/number` | · | ↳ `task_create` `task_set` [14] |
| Convert the task, project and event files written before `kind:` lines, with a dry run that prints every line and writes nothing; only when a person runs it | `GET /__board/list` `GET /__board/get` `GET /__board/task/number` `POST /__board/task/number` `POST /__board/put` | `tasks convert` | ✗ [15] |
| Plan a task: set or clear the week it is planned for (2026-W49) and its pick for a day inside that week, with its state in the same write when one is sent | `POST /__board/task/plan` | · | `task_plan` |
| A week's tasks, with what is carried into this week from a week that ended, left this week, picked for today or overdue — worked out, never written | `GET /__board/week` | · | `task_week` |
| Make a task a sub-task of another by its number, or of none; a loop through any chain is refused in words | `POST /__board/task/parent` | · | `task_parent` |
| Say which task a task waits on by its number, or none; a loop through any chain is refused in words | `POST /__board/task/blocked-by` | · | `task_blocked_by` |
| Turn a note into a note, a task, an event or a project in one step; only the kind changes, and a task made a project takes its sub-tasks | `POST /__board/turn` | · | `turn_into` |
| The vault's kept views of its tasks, each a Filter, an Order and a Display under a name | `GET /__board/views` | · | `view_list` |
| The tasks of a kept view, as it draws them today | `GET /__board/views/tasks` | · | `view_read` |
| Keep a view of the tasks under a name, or write a kept one again, under the `base` the views were read with | `POST /__board/views/keep` | · | `view_keep` |
| Rename a kept view | `POST /__board/views/rename` | · | `view_rename` |
| Remove a kept view; no task is touched | `POST /__board/views/remove` | · | `view_remove` |

## Events

| Feature | REST | CLI | MCP |
|---|---|---|---|
| Every event, with when it starts and ends, where it is, how it repeats and its reminder — a series once, with its occurrences in a range — soonest first; one project or tag | `GET /__board/list` | · | `event_list` |
| Make an event: a note that says kind: event, with a start, an end, a place, how it repeats and a reminder | `POST /__board/create` | · | `event_create` |
| Move an event, say where it is, make it repeat (`repeat`, `until`, `skip`), say when it reminds, or make a note an event and back | `POST /__board/event` | · | `event_set` |
| Move or change one occurrence of an event that repeats alone (this one): a file of its own, and the date in the series' skip | `POST /__board/event/occurrence` | · | `event_set` |
| What a day, a week or a month holds: each day's marks, events, picked tasks and count of notes; the week's tasks with no day yet and what next week holds; a month's count for each week — worked out from the index, never written | `GET /__board/calendar` | · | `calendar_range` |
| The person's other calendars, by name and when each was last read — never an address | `GET /api/calendars` | · | `calendar_list` |
| The other calendars' events between two days, repeats worked out, from the last copy of each | `GET /api/calendars/events` | · | ↳ `event_list` [16] |
| Add another calendar by the address it publishes, or from a calendar file | `POST /api/calendars/add` | · | ✗ [17] |
| Read the other calendars again: the stale ones when the calendar opens, one at once on asking | `POST /api/calendars/read` | · | ✗ [18] |
| Forget another calendar: its address and its copy | `POST /api/calendars/remove` | · | ✗ [19] |
| How the outside events kept files name stand in their calendars' last copies: there and when, gone, a series, or no such calendar here — reading only, never writing | `POST /api/calendars/kept` | · | ↳ `event_list` [20] |
| Keep an outside event in the vault: a note of its own with from: (the calendar's name) and uid:, drawn as one row with it | `POST /__board/event/keep` | · | `event_keep` |
| Take the offer a kept event makes when its outside event moved: its start and end set to the outside event's, with the base it was read at | `POST /__board/event/kept` | · | `event_follow` |

## Projects

| Feature | REST | CLI | MCP |
|---|---|---|---|
| Every project — a note that says `kind: project` — with its state, target, milestones, progress off its tasks and what is wrong with it | `GET /__board/list` | · | `project_list` |
| One project: its progress (a cancelled task not counted), every task whose `project:` line names it, and what is wrong with it in words | `GET /__board/project` | · | `project_read` |
| Make a project: a goal, a state, a target date and milestones, under a name no other project has | `POST /__board/project/create` | · | `project_create` |
| Change a project's state, target date or milestones, or make a note a project and back | `POST /__board/project` | · | `project_set` |
| Rename a project, and the `project:` line in each of its tasks, each under its own sha1; the ones that kept changing are answered | `POST /__board/project/rename` | · | `project_rename` |

## Tags

| Feature | REST | CLI | MCP |
|---|---|---|---|
| Every tag, with its colour and how many documents carry it | `GET /__board/tags` | · | `tag_list` |
| Add or remove tags on a note, task, event, board, quiz or table | `POST /__board/tags/apply` | · | `tag_apply` |
| Rename a tag, or merge it into another, in every document | `POST /__board/tags/rename` | · | `tag_rename` |
| Take a tag off every document, and out of the tag list | `POST /__board/tags/delete` | · | `tag_delete` |
| Set a tag's colour, one of the ten hues, or reset it to the default | `POST /__board/tags/color` | · | `tag_color` |

## Quizzes

| Feature | REST | CLI | MCP |
|---|---|---|---|
| Every quiz, with how many questions each asks | `GET /__board/list` | · | `quiz_list` |
| A quiz's text and its base | `GET /__board/get` | `quiz cat` | `quiz_read` |
| Make a quiz | `POST /__board/create` | `quiz new` | `quiz_create` |
| Replace a quiz's whole text | `POST /__board/put` | `quiz write` | `quiz_write` |
| Write, remove or move one question by its id, and no other byte of the quiz | `POST /__board/quiz` | · | `quiz_question_set` `quiz_question_remove` `quiz_question_move` |
| Ask a model for flashcards from a topic or a note, and add the ones kept | `POST /__board/generate` `POST /__board/quiz` | · | ↳ `generate` `quiz_question_set` [21] |
| Rename or move a quiz | `POST /__board/rename` | `quiz mv` | `quiz_rename` |
| Copy a quiz | `POST /__board/duplicate` | · | `quiz_duplicate` |
| Move a quiz to the trash | `POST /__board/delete` | `quiz rm` | `quiz_delete` |
| Call a quiz something, and let its name follow | `POST /__board/retitle` | · | `quiz_title` |
| What is wrong with a quiz — or a draft — as codes | `GET /__board/diagnostics` `POST /__board/diagnostics` | `quiz check` | `quiz_check` |
| Run a quiz a question at a time, and record the answers | `GET /__board/get` `POST /api/practice` | · | `quiz_questions` `quiz_answer` |
| Every question still in Mistakes | `GET /api/practice` | · | `quiz_mistakes` |
| How many right in a row take a question out of Mistakes | `GET /api/practice` `PUT /api/practice` | · | `quiz_threshold` |

## Tables

| Feature | REST | CLI | MCP |
|---|---|---|---|
| Every table, with its title and id | `GET /__board/list` | · | `table_list` |
| A table's text and its base | `GET /__board/get` | `table cat` | `table_read` |
| Make a table | `POST /__board/create` | `table new` | `table_create` |
| Replace a table's whole text | `POST /__board/put` | `table write` | `table_write` |
| Rename or move a table | `POST /__board/rename` | `table mv` | `table_rename` |
| Copy a table | `POST /__board/duplicate` | · | `table_duplicate` |
| Move a table to the trash | `POST /__board/delete` | `table rm` | `table_delete` |
| Call a table something, and let its name follow | `POST /__board/retitle` | · | `table_title` |
| What is wrong with a table — or a draft — as codes | `GET /__board/diagnostics` `POST /__board/diagnostics` | `table check` | `table_check` |
| A table's tabs, columns and rows as data, each addressed by id | `GET /__board/table` | · | `table_get` |
| Set cells; add, remove, move and size rows and columns; add, rename, sort, filter, remove and move tabs | `POST /__board/table` | · | `table_edit` |
| A CSV as a new table, or as a new tab of one | `POST /__board/create` `POST /__board/table` | · | ↳ `table_create` `table_edit` [22] |
| A tab as CSV | `GET /__board/get` | · | ↳ `table_get` [23] |

## Folders

| Feature | REST | CLI | MCP |
|---|---|---|---|
| Make a folder | `POST /__board/mkdir` | `folder new` | `board_mkdir` |
| Move a folder to the trash, emptied or with everything in it | `POST /__board/rmdir` | `folder rm` | `board_rmdir` |
| Rename or move a folder with everything in it | `POST /__board/mvdir` | `folder mv` | `board_mvdir` |

## Trash

| Feature | REST | CLI | MCP |
|---|---|---|---|
| What is in the trash, and how many days a thing stays before it is gone for good | `GET /__board/trash` | `trash ls` | `trash_list` |
| Put something back from the trash, with its id | `POST /__board/trash/restore` | `trash restore` | `trash_restore` |
| Delete one thing in the trash for good | `POST /__board/trash/delete` | `trash rm` | `trash_delete` |
| Empty the trash | `POST /__board/trash/empty` | `trash empty` | `trash_empty` |

## Sync

| Feature | REST | CLI | MCP |
|---|---|---|---|
| Whether a vault syncs to a sync server, and how it is going † | `GET /api/sync` | `sync status` | `sync_status` |
| Pair a vault with a sync server, with a one-time code † | `POST /api/sync/pair` | `sync pair` | ✗ [24] |
| The remote vaults the paired account holds † | `GET /api/sync/remotes` | `sync remotes` | ✗ [25] |
| Link a vault: upload it as a new remote, download a remote into an empty vault, or merge the two † | `POST /api/sync/link` | `sync link` | ✗ [24] |
| Stop syncing a vault, keeping its files and the remote † | `POST /api/sync/unlink` | `sync unlink` | ✗ [26] |
| Pull and push now † | `POST /api/sync/now` | `sync now` | `sync_now` |
| The devices paired into the sync account † | `GET /api/sync/devices` | `sync devices` | ✗ [27] |
| Sign a device out of the sync account † | `POST /api/sync/devices/revoke` | `sync devices revoke` | ✗ [28] |

## Inside a board

| Feature | REST | CLI | MCP |
|---|---|---|---|
| One item's fence line and body | `GET /__board/get` | · | `board_read` |
| Duplicate, restack, group, rename, convert or re-lay-out items | `POST /__board/patch` `POST /__board/put` | · | ↳ `board_patch` `board_write` [29] |
| A board's pages: list, add, rename, remove, reorder | `GET /__board/get` `POST /__board/patch` | · | ↳ `board_patch` [30] |
| Lines between items: list, add, change, remove | `GET /__board/get` `POST /__board/patch` | · | ↳ `board_patch` [31] |
| The cards inside one diagram | `GET /__board/get` `POST /__board/patch` | · | ↳ `board_patch` [29] |
| The edges inside one diagram | `POST /__board/patch` | · | ↳ `board_patch` [29] |
| A card's rows: columns, members | `GET /__board/get` `POST /__board/patch` | · | ↳ `board_patch` [29] |
| A chart's own statements: form, legend, scale, categories | `POST /__board/patch` | · | ↳ `board_patch` [29] |

## Images

| Feature | REST | CLI | MCP |
|---|---|---|---|
| Keep a picture beside a board, a note or a quiz — its bytes, or over MCP an https URL the server fetches | `POST /__board/asset` `POST /__board/upload` | · | `image_add` |
| A picture a document keeps | `GET /__board/assets/{path:path}` | · | `image_get` |
| Pictures beside a board that no board names | `GET /__board/assets/unused` | · | `image_unused` |
| Remove those pictures | `POST /__board/assets/sweep` | · | `image_sweep` |

## Attachments

| Feature | REST | CLI | MCP |
|---|---|---|---|
| Keep any file as an attachment — a PDF, a picture, a sheet — within the deployment's limits: its bytes, or over MCP an https URL the server fetches | `POST /__board/file` | `file upload` | `file_upload` |
| Every attachment, its size, and what the deployment accepts | `GET /__board/files` | `file ls` | `file_list` |
| An attachment's bytes, by name or id — drawn, or saved | `GET /__board/file` | `file get` | `file_get` |
| Rename or move an attachment; its extension stays its own | `POST /__board/rename` | `file mv` | `file_rename` |
| Copy an attachment | `POST /__board/duplicate` | · | `file_duplicate` |
| Call an attachment something, and let its name follow | `POST /__board/retitle` | · | `file_title` |
| Move an attachment to the trash, saying what uses it | `GET /__board/refs` `POST /__board/delete` | `file rm` | `file_delete` |

## Components

| Feature | REST | CLI | MCP |
|---|---|---|---|
| The person's saved components | `GET /__board/components` | · | `library` |
| Keep items as a component | `POST /__board/create` | · | ↳ `board_create` [32] |
| Put a saved component on a board | `GET /__board/components` `POST /__board/patch` | · | ↳ `library` `board_patch` [33] |
| Delete a saved component | `POST /__board/components/delete` | · | `component_delete` |

## Grammar

| Feature | REST | CLI | MCP |
|---|---|---|---|
| The cheat sheets | `GET /__board/dsl` | · | `dsl_reference` |
| Ready-made pieces, rendered | `GET /__board/library` | · | `library` |
| What `icon=` may say | `GET /__board/icons` | · | `icons` |

## Models

| Feature | REST | CLI | MCP |
|---|---|---|---|
| Which model providers could answer | `GET /__board/llm` | · | `llm` |
| Make one short call to a provider, to see that it really answers | `POST /__board/llm/test` | · | `llm` |
| Ask a model to draw a diagram | `POST /__board/generate` | · | `generate` |
| Run a prompt card on a board | `POST /__board/generate` `POST /__board/patch` | · | ↳ `generate` `board_patch` [34] |
| Ask a model to rewrite one diagram | `POST /__board/generate` `POST /__board/patch` | · | ↳ `generate` `board_patch` [35] |

## Pictures

| Feature | REST | CLI | MCP |
|---|---|---|---|
| A picture of a board, with what is wrong with the drawing | ✗ [36] | `snapshot` | ✗ [37] |
| Tidy a board's layout | ✗ [36] | `tidy` | ✗ [37] |
| A board as SVG or PNG, a note as PDF | ✗ [36] | `board export` `note export` | ✗ [37] |

## Assistant

| Feature | REST | CLI | MCP |
|---|---|---|---|
| The chats in a vault, newest first | `GET /__board/chats` | · | ✗ [38] |
| The providers, models and effort levels a chat can run on | `GET /__board/chat/models` | · | ✗ [38] |
| Start a chat | `POST /__board/chat` | · | ✗ [38] |
| A chat read whole: its turns, steps, changes and undo history | `GET /__board/chat` | · | ✗ [38] |
| Send a turn, with the documents it names with `@`, and follow the answer as it is written | `POST /__board/chat/turn` `GET /__board/chat/events` | · | ✗ [38] |
| Stop the turn that is answering | `POST /__board/chat/stop` | · | ✗ [38] |
| Answer a write or a vault request the assistant is waiting on | `POST /__board/chat/approve` | · | ✗ [38] |
| Let a chat reach another vault, or take the grant back | `POST /__board/chat/grant` | · | ✗ [38] |
| Take back, or put back, one block of changes a turn made | `POST /__board/chat/undo` `POST /__board/chat/redo` | · | ✗ [38] |
| Give a chat a title | `POST /__board/chat/rename` | · | ✗ [38] |
| Delete a chat and its turns | `POST /__board/chat/delete` | · | ✗ [38] |
| The chat's own recorder: group the writes that follow into one undoable block | `POST /__board/chat/block` | ✗ [39] | ✗ [40] |
| The chat's own request to reach another vault, put to the person | `POST /__board/chat/access` | ✗ [41] | ✗ [42] |

## Why

1. An agent over MCP is handed each tool with its own input schema; the document is for a client of the HTTP API, and is committed as docs/api/local.openapi.json.
2. Consent is the person's to give: an agent turning the logs on would be answering a question that was asked of somebody else.
3. Events are what the page observes about itself; a command that posted them would be logs nobody's use made.
4. Events are what the page observes about itself; an agent posting them would be inventing usage.
5. A process that speaks MCP on its own stdin and stdout; it calls the routes, it is not one.
6. It is the MCP server itself.
7. It is the server the routes are answered by.
8. An agent is already connected to a server; starting another is the person's.
9. Which documents a window has open is the person's window; an agent opens a document by the url every document tool returns.
10. How one person looks at the graph is their window's; an agent reads the links themselves through refs.
11. A change feed is a stream a page holds open, and a stateless tool call answers once. The `base` every read returns is how an agent knows a document moved.
12. Importing is reading a file off the disk the CLI runs on; an agent hands the text to `board_create` and each picture to `image_add`.
13. An MCP client is itself an agent: it takes a task under its own name with task_take rather than handing it to the person's Assistant, which would be one agent driving another's chat through the person's subscription.
14. An agent never asks for a number on its own: making a task, or making a note one, is what mints it, in the same write.
15. A one-off upgrade of a vault that a person runs from a terminal after reading its dry run, with no undo; an agent changes one file with turn_into, task_set or note_write.
16. event_list answers them as `outside` beside the vault's own events when it is given `since` and `until`.
17. The address is the person's secret — whoever holds it reads the calendar — and adding one makes this machine fetch from a host somebody else runs. It is the person's to type, in Settings; no tool takes one or answers one (#738).
18. Each read is a request to a host somebody else runs, at an address the person gave: it is made when the person opens the calendar or asks in Settings, never by an agent (#738). event_list reads the last copy.
19. Adding and removing a calendar are the person's, in Settings, like the address itself (#738).
20. event_list says each kept event's `kept` state and leaves out the outside entry a kept file stands for (#739).
21. `generate` with `kind: "flashcards"` answers the cards, each read by the quiz parser, and `quiz_question_set` adds each kept one by its `markdown`.
22. Importing is reading a file off the disk the CLI runs on; an agent hands the CSV's text to `table_edit`'s `importCsv` op, on a table `table_create` made or one that exists.
23. CSV is a file for a spreadsheet on somebody's disk; `table_get` answers every row and cell as data, which is what an agent reads and writes out in whatever shape it needs.
24. A passphrase is the person's: pairing and linking take a one-time code and a passphrase they type, in Settings → Sync or a terminal, and an agent is never handed either.
25. It is the list a link chooses from, and linking is the person's: a passphrase is the person's.
26. Undoing a link is the person's, as making one is: a passphrase is the person's, and so is the decision to stop using it.
27. The account's devices are the person's to manage, beside the passphrase that is theirs.
28. Signing a device out is the person's, beside the passphrase that is theirs.
29. An agent writes the DSL itself: `board_patch` changes one item's fence line or body, `board_write` the whole file. The CLI's version computes the same edit with the page's TypeScript for a person at a terminal.
30. Pages are the frontmatter's `pages:` and each item's `page=`: `board_patch`'s `{meta}` op and `{id, attrs}` op write them.
31. A link is a line of a page's `edges` fence: `board_patch` rewrites that fence's body, or inserts one.
32. A component is a board under `components/`: `board_create` with that name keeps one, with the text of the items to keep.
33. `library` answers every saved component's text, and `board_patch`'s `{insert}` places it.
34. `generate` answers the draft and `board_patch` puts it where the card was: `{insert}` after it, `{remove}` on it.
35. `generate` with `source` answers the rewritten body, and `board_patch`'s `{id, body}` lands it on the item.
36. Drawn by the page: the layout runs in a browser against the real webfonts, and ELK reaches it through a specifier only Vite resolves, so there is no server route to call. The CLI drives the page in Playwright.
37. A picture, a tidy and an SVG, PNG or PDF are made by the page laid out in a browser, in the real webfonts, and this server has none. Every tool that names a document returns the `url` a person opens instead.
38. An MCP client is itself an agent. A chat is a person's conversation, driven from the page or the CLI; an agent driving another model's chat through the person's own subscription is not something to offer.
39. Only a chat's own MCP server calls this: it answers a request carrying `X-AnyDag-Chat` for a turn that is running, and 403s anything else. It is not a command: nothing outside a running turn has a block to start.
40. Only a chat's own MCP server calls this: it answers a request carrying `X-AnyDag-Chat` for a turn that is running, and 403s anything else. A chat's own MCP server offers it as `change_block` (server/mcp/chat.ts), which is not one of this server's tools.
41. Only a chat's own MCP server calls this: it answers a request carrying `X-AnyDag-Chat` for a turn that is running, and 403s anything else. It is not a command: the person answers it with `chat approve`, and grants a vault up front with `chat grant`.
42. Only a chat's own MCP server calls this: it answers a request carrying `X-AnyDag-Chat` for a turn that is running, and 403s anything else. A chat's own MCP server offers it as `vault_request` (server/mcp/chat.ts), which is not one of this server's tools.
