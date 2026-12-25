# The state machines

> Sixteen, agreed on 6 December 2026 (#814), each written as a full transition table (#832).

A state machine is written as **states × events**, with every empty cell decided: a cell is a
transition, a refusal, or a stated "cannot happen". The silent cells (a word like *silent* below) are
where the defects live. A model or property test then drives the machine with random sequences of
events (check B2 of *The bar* in [`README.md`](README.md), property PR9, PR15, PR16 in
[`properties.md`](properties.md)).

**Test first** (Q8 of #814). Model-test the code as it is. Refactor a machine into explicit states only
where an open major lives in it (SM-SAVE, and the answer that lands where it was asked, P5). A model test
on today's code finds the bugs without moving them.

**How a cell is decided.** Every state is crossed with every event that can reach the page in it. A
cell is one of:

- **a transition** — the `To` column names the state, and `Expected` says what the person sees;
- **ignored** — the event changes nothing, and the cell says why that is right;
- **refused** — the person is told, in the words the cell quotes;
- **cannot happen** — the control is not drawn, or nothing is in flight, and the cell says which;
- **by design** — a behaviour a document decided on purpose, named with its document.

A row may group several states or events that are decided the same way. **Where the state is held** —
a `useState`, a ref, a module variable, the URL, `localStorage`, a file — is said under each machine's
heading, because that is where a fix goes.

In the tables, **held** means a test ran the transition and it behaved, and names the test; **broken**
names the issue, and the finding's number when a test or these tables found it; **not run** is a
transition no test reaches, decided by reading the code. "The model" is a model test of the machine
(#834's `qa/props/save-model.test.ts`, #835's `qa/ui/reply.test.ts`); "the matrix" is #833's
failure-state matrix (`e2e/failure-states.spec.ts`), by its cell. The results are as of `develop` at
`9ceaa75b`, with the model tests of #834 and #835 (PRs #890 and #891) counted. F-60 to F-71 were found
by reading the code for these tables, and are filed but have no test yet: *The findings of these
tables*, at the end.

| Machine | What it is | Journeys | Phase | Cells broken |
|---|---|---|---|---|
| [SM-KIND](#sm-kind--what-a-note-is) | what a note is: note, task, event, project | J-CONVERT, J-PROJECTS | 1 | F-01, F-01b |
| [SM-TASK](#sm-task--a-tasks-state-relations-and-number) | a task's state, number and relations | J-TASKS, J-PLAN | 1 | none |
| [SM-EVENT](#sm-event--an-event-and-its-series) | an event and its series | J-EVENTS | 1 | none |
| [SM-SAVE](#sm-save--a-document-open-edited-saved-in-conflict) | a document open, edited, saved, in conflict | J-NOTES, J-TABLES, J-QUIZZES | 1 | #450, #583, #584, #588, #606, #848, #849, #853, F-05, F-12–F-16, F-60 |
| [SM-GRAMMAR](#sm-grammar--a-diagram-source-read-line-by-line) | a diagram source read line by line | J-DIAGRAM | 1 | none |
| [A](#a--a-rewrite-or-prompt-card) | a rewrite or prompt card | J-CANVAS, J-ASSIST | 1 | F-18, F-19, #593, F-70 |
| [B](#b--a-pointer-gesture) | a pointer gesture | J-CANVAS | 1 | #598 |
| [D](#d--the-coalescing-runner) | the coalescing runner | J-VAULT, J-SHELL, J-GRAPH | 1 | none |
| [F](#f--the-chat-page) | the chat page | J-ASSIST | 1 | #600, #608, #609, F-71 |
| [SM-SYNC](#sm-sync--the-sync-loop-and-devices-converging) | the sync loop and devices converging | J-SYNC | **2** | F-09, a silent poke |
| [SM-TABS](#sm-tabs--tabs-and-the-open-file) | tabs and the open file | J-SHELL | 1 | #630, #633, #853, F-20, F-22, F-63 |
| [SM-PANEL](#sm-panel--the-side-panel) | the side panel | J-CANVAS, J-SHELL | 1 | #430, #846, #848, F-21, F-22, F-64 |
| [SM-LOCK](#sm-lock--the-lock) | the lock | J-LOCK | 1 | #456, #593, #624, #848 |
| [SM-TRASH](#sm-trash--the-trash) | the trash | J-FILES | 1 | #633, #634, F-61, F-62 |
| [SM-PRACTICE](#sm-practice--quiz-practice) | quiz practice | J-QUIZZES | 1 | #594, #602, F-65–F-68 |
| [SM-UPDATER](#sm-updater--the-desktop-updater-and-the-server-child) | the desktop updater and the server child | J-DESKTOP | 1 | #618, #629 |

**Letters.** A, B, D and F keep the letters of the 26 November audit
(`State machine audit 2026-11-26.md`). Its machine C, the sync loop, is part of SM-SYNC. Its machine E,
the quiz and table page, is part of SM-SAVE (below).

## SM-KIND — what a note is

Journey: J-CONVERT. `docs/architecture/tasks-projects-calendar.md` *Turn into*; `src/note/turn.ts`.

States: `note`, `task`, `event`, `project`. They are read off `kind:`; a `start:` moment with no kind
reads as an event.

| From → to | Event | Guard / fill | Expected | Result |
|---|---|---|---|---|
| any → same | Turn into X on an X | — | the file unchanged | held (P3) |
| any → X | Turn into X | YAML reads | only the kind line and the fills change; body bytes kept; BOM first | held (P1, P4) |
| task → note → task | twice | task has `number:` and `state:` | byte for byte | held when `kind:` sits right above `number:`; **broken F-01b** otherwise |
| project → note → project | twice | app-made project | byte for byte | **broken F-01** (the kind line comes back at the end) |
| any → note | Turn into a note | the block then holds only a comment, or the body opens with `---` | the rest stays frontmatter / body | held since #871 (F-02, F-02b) |
| note → X | Turn into X | YAML does **not** read (`title: a: b`) | refused, or a real X | held: refused (F-03, fixed in #845) |
| task → project | Turn into a project | the task has sub-tasks | they become the project's tasks | not run |
| X → Y while another writer saved | stale `base` | — | 409 with the winner's text | not run here (`test/server/turn.test.ts` has it) |

## SM-TASK — a task's state, relations and number

Journeys: J-TASKS, J-PLAN. *The kind, the number, the seven states and who*, *Sub-tasks and blocked
by* and *A week, a day* in `tasks-projects-calendar.md`.

```
inbox ─┬─> backlog ─┬─> todo ─> in-progress ─> in-review ─> done
       └────────────┴──────────────────────────────────────> cancelled
(any state → any state is allowed; done and cancelled are "finished")
```

| Transition | Guard | Expected | Result |
|---|---|---|---|
| set state (one of seven, any case, `to-do`, `canceled`) | the note is a task, or a plain note (made a task) | written, logged | held (route sequences) |
| set state `doing`, `""` | — | 400, nothing written | held (I3) |
| first change to a task with no number | — | the vault's next number, never one given before | held (I1, also after trash and restore) |
| duplicate a task | — | the copy gets a new number | held (I1) |
| parent / blocked-by → a number that is not a task | — | 400 `no-task` | held |
| parent / blocked-by that closes a loop, one request | — | 400 `cycle`, in words | held (I2) |
| two parent / blocked-by requests at once that together close a loop | — | one refused | held since #869 (F-04: both were 200) |
| plan a week that does not read (`soon`) | — | 400 | held |
| trash, then restore | — | the same number back, no number reused | held |
| an action on a task that is not there | — | 404, nothing written | held |

## SM-EVENT — an event and its series

Journey: J-EVENTS. *The calendar* in `tasks-projects-calendar.md`; `src/note/repeat.ts`,
`src/note/series.ts`.

States: `single`, `series` (`repeat:`), `series with skips`, `ended` (`until:`); and per date
`occurrence`, `skipped` or `detached` (a file of its own).

| Transition | Guard | Expected | Result |
|---|---|---|---|
| occurrences in a range | any rule, skips, until | the rule's dates, none skipped, none after until; two halves = the whole | held (O1, O2) |
| a timed series across a DST change | zones east and west | the same wall clock; an hour a change skipped moves on | held (O3, O3b) |
| set end before start, `every 0 weeks`, `fortnightly`, a bad `until` or `skip` date, `tomorrow` | — | 400, nothing written | held |
| set `until` **before the start** | — | 400 | held (F-08, fixed in #864) |
| *this one* on a day the series is not on, or already moved | — | 400 | held |
| two *this one* moves of one day at once | — | one copy, the other 409 | held |
| *all*: the series moved | — | until and skip move with it | not run |
| a refused new event | — | what was typed is kept, and the page says what to change | held in the model (#834): #809 replaced the New event card with the event row, which keeps its words; #611 does not reproduce, and `e2e/calendar.spec.ts` holds it in a browser. A range changed while the create is out drops the row, and the refusal is still said, in the shell's *Not made* toast with *Try again* (#984, fixed; the model's *next week* step) |

## SM-SAVE — a document open, edited, saved, in conflict

Journeys: J-NOTES, J-TABLES, J-QUIZZES. `docs/architecture/notes.md`; *Every write carries a sha1
`base`*.

**One machine, one model test.** SM-DOC (notes and tables), machine E (the quiz and table page) and the
note editor's save were the same loop: load, edit, write with a base, retry, conflict. Three copies
drifted, and #583, #584 and #588 are each a copy that drifted (Q7 of #814). They are SM-SAVE now: one
machine and one model test (PR16, #834), run against each editor — the note's BlockNote, the table
page and the quiz page.

**Where the state is held.** The quiz and the table share one controller, `DocFileController`
(`src/ui/docFile.ts`): its fields `mine`, `saved`, `base`, `pending`, `conflicted`, `timer` and
`writing`, and the React state `useDocFile` draws from (`loading`, `problem`, `ready` with `saving`
and `failed`, `conflict`). The note keeps its own copy of the loop inside `NoteView`
(`src/ui/NoteView.tsx`): `held` (text and base), `loaded` (the span map), `timer`, `writing` and
`backoff` refs, and a `status` state (`loading`, `problem`, `ready`, `failed`, `conflict`, `deleted`).
That the note's loop lives only in a component is itself F-17 (#889).

States: `loading`, `clean`, `dirty` (typed, the 250 ms timer set), `writing`, `failed` (said;
`retrying` when a timer will send it again), `conflict`, `problem` (the file could not be read),
`deleted` (the note's; the quiz and the table read a delete as `problem`, *missing*). The audit's
`limbo` is not a state the code means to have: it is where #583 left a quiz or a table, `ready` and
`saving` for ever, until it was fixed.

**Where the three differ, it is a finding.** The last three columns are the result for each editor.
"model" is #834's model test (`qa/props/save-model.test.ts`, PR #890); "matrix" is #833's
failure-state matrix (`e2e/failure-states.spec.ts`, the cell named).

| From | Event | To | Expected | Note | Quiz | Table |
|---|---|---|---|---|---|---|
| `loading` | 200 | `clean` | — | held (model) | held (model) | held (model) |
| `loading` | 404, 5xx, no answer | `problem` | the one form, with *Try again* | held (matrix *first read*) | held (matrix) | held (matrix) |
| `loading` | type, Keep mine, Use theirs | — | cannot happen: no editor is drawn until the read answers | — | — | — |
| `loading` | an outside write or delete | `loading` | ignored: the read in flight answers with the file as it is | not run | not run | not run |
| `loading`, `problem`, `clean` | leave (another file, close the tab) | gone | nothing typed, nothing to write | not run | not run | not run |
| `problem` | *Try again* | `loading` | — | held (matrix) | held (matrix) | held (matrix) |
| `problem` | type, a write's answer | — | cannot happen: no editor is drawn | — | — | — |
| `problem` | an outside write | `problem` | ignored: *Try again* reads the file as it is then | not run | not run | not run |
| `clean` | type | `dirty` | — | held | held | held |
| `clean` | an outside write, the re-read answers | `clean` | adopted; the caret stays | held (model) | held (model) | held (model) |
| `clean` | an outside write, the re-read fails | `clean` | the old text stays, and the page says it is not the file | **broken F-13** #885 (silent) | **broken** #606 (the loaded page is replaced by the problem card) | **broken** #606 |
| `clean` | an outside delete | `deleted` / `problem` | the one form, with a next step | **broken** #853 (a plain toast, no next step) | held (model: *missing*) | held (model) |
| `dirty` | type | `dirty` | the timer starts again | held | held | held |
| `dirty` | 250 ms | `writing` | the write carries the base | held | held | held |
| `dirty` | an outside write | `dirty` | ignored while the timer is set: the save meets it as a 409 and merges | held (model) | held (model) | held (model) |
| `dirty` | an outside delete | `deleted` | the one form; what was typed kept on screen | **broken** #450 (says "tried again", never deleted) | held (model, fixed #583: deleted, what was typed on screen, read only, with *Restore*; saved when the file is back) | held (model, fixed #583: deleted, what was typed on screen, read only, with *Restore*; saved when the file is back) |
| `dirty`, `writing` | lock (here or in another tab) | the same, read-only | what was typed is written: neither save asks the lock | held (matrix *locked*) | held (matrix *locked*, fixed #848: letters still waiting for the field's editor are written before the sheet replaces the form) | held (matrix *locked*, fixed #848: the cell being typed is written before the grid turns read only) |
| `dirty` | leave | gone | the pending text is written on the way out (`pagehide`, unmount, `keepalive`), and kept until that write answers; said when it did not land (#923) | held (model) | held (model) | held (model) |
| `writing` | type | `writing` | what was typed is the next write | held (model) | held (model) | held (model) |
| `writing` | 200 | `clean`, or `dirty` if typed meanwhile | — | held | held | held |
| `writing` | 200, but the answer is lost | `failed` → `writing` | the retry meets its own text as a 409 and merges to it | held (model) | held (model) | held (model) |
| `writing` | 409, the merge succeeds | `clean` | both kept, what was typed meanwhile too | held (model; F-12 fixed by #884: what was typed meanwhile is folded onto the merge and saved next); **F-14** #886 (the failed notice stays up) | held (model: folded with `merge3`) | held (model) |
| `writing` | 409, the merge fails | `conflict` | both versions on screen, and the form not editable; *mine* is what the editor holds when the 409 answers | held (the editor is not `editable`; *mine* since #884) | held (model, fixed #584: the form stays editable and draws what is typed, and *Keep mine* writes it) | held (model, fixed #584: the form stays editable and draws what is typed, and *Keep mine* writes it) |
| `writing` | 400, 413 | `failed` | the one form, what was typed kept | held (matrix *refused*) | held (model, fixed #583: *could not be saved*, not saving; the next change tries again) | held (model, fixed #583: *could not be saved*, not saving; the next change tries again) |
| `writing` | 404 | `deleted` | the one form | **broken** #450 | held (model, fixed #583: deleted, what was typed on screen, read only, with *Restore*; saved when the file is back) | held (model, fixed #583: deleted, what was typed on screen, read only, with *Restore*; saved when the file is back) |
| `writing` | 5xx, no answer | `failed` (retrying) | the one form; sent again with backoff; what was typed kept | held (matrix *server gone*) | **broken** #849 (a line of its own, not the one form) | **broken** #849 |
| `writing` | an outside write | `writing` | ignored: the write's own answer (a 409) carries it | held (model) | held (model) | held (model) |
| `writing` | leave | gone | the write in flight finishes; anything typed after it goes too, and is kept until it lands (#923) | held (model) | held (model) | held (model) |
| `failed` (retrying) | backoff | `writing` | — | held (model) | held (model) | held (model) |
| `failed` | type | `dirty` | the next save carries both | held (model) | held (model) | held (model) |
| `failed` | an outside write | `failed` | ignored: what was typed is pending, and the next save merges | held (fixed F-15, #887: the editor holds text no save wrote, so the page saves instead of adopting, and the 409 merges or asks) | held (model: `pending` holds the feed off) | held (model) |
| `failed`, `conflict` | leave (open another file in the tab, close the tab or the window) | gone | asked first, or kept: the text is not on disk | held (model, F-60 fixed by #923: kept, said by the shell's notice, put back when the file is opened again) | held (model) | held (model) |
| `conflict` | type | — | cannot happen: the form is not editable; or, where it is, what is typed is drawn and written by *Keep mine* | held | held (model, fixed #584: what is typed is drawn, and *Keep mine* writes it) | held (model, fixed #584: what is typed is drawn, and *Keep mine* writes it) |
| `conflict` | Keep mine | `writing` | mine written over the base theirs had | held (model) | held (model) | held (model) |
| `conflict` | Use theirs | `clean` | the file as it is now | held (fixed F-16 for the note by #588: the question's theirs follows the file; fixed F-101 #1103 by #1105's PR: the question drops the typing's debounce, so an outside write after the answer is read) | **broken F-16** #888 | **broken F-16** #888 |
| `conflict` | an outside write | `conflict` | the newer text is what *Keep mine* is measured against | held (fixed #588: the write moves the question's theirs, never the editor; *Keep mine* writes over the newest file) | held (model: `pending` holds the feed off) | held (model) |
| `conflict` | an outside delete | `conflict` | the question stays; *Keep mine* then answers 404 and says the file is gone, mine on screen | held (model, F-72 fixed by #961: the deleted notice, mine on screen) | held (model, #583: deleted, mine on screen with *Restore*) | held (model, #583: deleted, mine on screen with *Restore*) |
| `conflict` | 250 ms, a write's answer | — | cannot happen: no write goes while the question is open | held (fixed F-102 #1105: the question drops the debounce typing set while the save was out, and `flush` writes nothing while it asks; P5 holds it) | — | — |
| `deleted` | type | `deleted` | what is typed stays on screen; the page offers to save it as a new file | **broken** #853 (says "not saved anywhere", no next step) | — (no such state) | — |

Cells of the documents themselves, which the same loop writes:

| Transition | Guard | Expected | Result |
|---|---|---|---|
| open → save untouched | any body (BOM, lists, fences, math, tables, callouts) | the same bytes | held (N1) |
| edit one paragraph → save | — | that paragraph's bytes only (and a blank line next to it where it had none, by design) | held (N2) |
| two writers on different lines | `merge3` | both changes kept | held (N3) |
| open a note whose properties Obsidian emptied (`---\n---`) | — | an empty block, the body shown | held since #867 (F-05: the text up to the next `---` rule was hidden) |
| table: any op list naming what is not there | — | refused, no byte changed | held (T3) |
| table: delete the last column | — | refused, or the rows kept | held: refused (F-07, fixed in #844) |
| table: add, move or remove rows and columns, type cells | — | ids kept, values read back, no diagnostics | held (T1, T2, T4); cells typed `<br>` or `\|` too (F-06, fixed #872) |

## SM-GRAMMAR — a diagram source read line by line

Journey: J-DIAGRAM. Not a state machine of the app but the tokenizer's: `line`, `string`, `mono`
(backtick), `newline`.

| Transition | Expected | Result |
|---|---|---|
| any generated source, 12 types | no throw; every diagnostic on a line of the source | held (G1, G2) |
| an edge to an id nothing declares | an error, not an invented card | held (G3) |
| an unclosed backtick at the end of a line | the line ends there | held since #870 (`E_UNTERMINATED_STRING` on its line; F-11 was the next line swallowed) |
| `sketch` and `chart` sources | as for the other twelve | not run (PR8 adds them) |

## A — a rewrite or prompt card

Journeys: J-CANVAS, J-ASSIST. `docs/architecture/prompt-cards.md`, *Prompt to edit* (the rewrite) and
*Prompt cards* (Generate). Promise P5. They are two machines: a **rewrite** stops at a preview and
writes only on Accept; a **prompt card** takes a clean answer at once and is consumed by it
(`ctl.generate` → `acceptDraft`).

**Where the state is held.** The rewrite is `useState` in `src/App.tsx` (`pending`, `preview`,
`refusal`, `asking`, `askFor`, `askText`) and the request's `AbortController` in the ref `rewriteCtl`;
the bar's phase is derived from them. Nothing outside `App.tsx` holds it (#883), which is why most of
its cells are not run. The prompt card is `LivePrompt`'s own `useState` (`run`) and ref (`live`) in
`src/render/PromptItem.tsx`; the card is keyed by its item id alone and is not told its board.

### A1 — the rewrite

States: `idle`, `asking` (the dialog), `running`, `proposed`, `refused`. The audit's `landed` and
`rejected` are not states: a good Accept goes straight to `idle`, and a refused one stays `proposed`
with a reason.

| From | Event | To | Expected | Result |
|---|---|---|---|---|
| `idle` | ✨ on one diagram (AI on, unlocked) | `asking` | the dialog, the caret in it | held (`e2e/rewrite.spec.ts` *the ✨ opens a dialog with the caret in it…*) |
| `idle` | send, close, an answer, Stop, Accept, Try again | — | cannot happen: no dialog, request, preview or refusal is drawn | — |
| `idle` | Escape, a board switch, lock, AI off, unmount | `idle` | ignored: nothing is held (locked or AI off, the ✨ is not drawn) | not run |
| `asking` | send, with words | `running` | the dialog closes; *Asking the model…* | held (`e2e/rewrite.spec.ts` *ctrl+Enter sends the change…*) |
| `asking` | send, empty | `asking` | the button is disabled | held (*the ✨ opens a dialog…*) |
| `asking` | Escape, ×, the scrim | `idle` | the dialog closes; the selection stays; nothing written | held (same test) |
| `asking` | ✨, an answer, Stop, Accept, Try again | — | cannot happen: the scrim covers the bar; nothing is out | — |
| `asking` | a board switch | `asking` | the dialog closes with the board it was opened on | **broken F-70** #936 (it stays, and Send sends the new board's item with the same id) |
| `asking` | lock | `asking`, hidden | the dialog is not drawn while locked; it comes back on unlock with its words | not run |
| `asking` | AI off, unmount | `idle` | nothing written | not run |
| `running` | an answer, clean | `proposed` | the item drawn with the draft; the file untouched | held (*ctrl+Enter sends the change…*) |
| `running` | an answer refused, or an error | `refused` | the reason, and a next step | held (*a refusal says why, and Try again reopens the dialog…*) |
| `running` | Stop, Discard, Escape, AI off, unmount | `idle` | the request aborted; nothing written | not run |
| `running` | send again, ✨, Accept, Try again | — | cannot happen: the bar is the run's, with no dialog or preview | — |
| `running` | a board switch | `idle` | the request aborted, or its answer dropped | **broken F-18** #585 (the bar resets but the request lives; its answer is proposed on the new board's same-id item) |
| `running` | lock | `running` | the request finishes; its Accept is refused while locked | not run (what follows is #593) |
| `proposed` | Accept, the write lands | `idle` | one write, one undo | held (*ctrl+Enter sends the change…*) |
| `proposed` | Accept, the board moved | `proposed` | the draft kept; "The board changed while the model was answering, so the change was not saved. Try again." | not run |
| `proposed` | Accept while locked | `proposed` | refused, and the pill says why | **broken** #593 (Accept stays live and blames the board) |
| `proposed` | Discard, Escape | `idle` | dropped, because the person asked; the button says "nothing has been written" | held (*Discard throws the answer away and writes nothing*); the audit's "silent" row was a deliberate discard |
| `proposed` | a board switch, AI off, unmount | `idle` | dropped unwritten | not run |
| `proposed` | ✨, send, Stop, Try again | — | cannot happen: the bar is the proposal | — |
| `refused` | Try again | `asking` | the dialog again, with what was typed | held (*a refusal says why, and Try again…*) |
| `refused` | a reason's own action (retry, a provider) | `running` | the same change sent again | not run |
| `refused` | Discard, Escape, a board switch, AI off, unmount | `idle` | the reason goes | not run |
| `refused` | lock | `refused` | ignored: nothing here writes | not run |
| `refused` | ✨, send, Stop, Accept | — | cannot happen | — |

### A2 — the prompt card

States: `idle`, `running`, `failed` (a reason; with a draft, *Insert anyway*), `gone` (consumed).

| From | Event | To | Expected | Result |
|---|---|---|---|---|
| `idle` | Generate, ctrl+Enter | `running` | *Drawing with …*; the card's text and type sent | held (`e2e/prompt.spec.ts` *Generate puts the diagram exactly where the card was…*, *sends the text on the card…*) |
| `idle`, `failed` | Generate with nothing typed | as it is | ignored: the box takes the caret | not run |
| `idle` | Cancel, an answer, Retry, Insert anyway, Dismiss | — | cannot happen: drawn only while running or failed | — |
| `idle`, `failed` | lock, AI off | read-only | the card drawn still, with no Generate | not run |
| `idle`, `failed` | the card deleted or replaced | `gone` | nothing written | not run |
| `idle` | a board switch | `idle` | ignored: nothing is out | not run |
| `running` | an answer, clean | `gone` | the diagram where the card was; one undo brings the card back | held (*Generate puts the diagram exactly where the card was…*) |
| `running` | an answer refused, or an error | `failed` | the reason on the card; the card stays | held (*a refusal is said on the card…*, *a draft that still has errors is shown…*) |
| `running` | Cancel | `idle` | aborted; the card stays | not run |
| `running` | the card deleted, lock, AI off | `gone` / read-only | the card unmounts and aborts its request | not run |
| `running` | Generate, Retry, Insert anyway, Dismiss | — | cannot happen: the button is Cancel | — |
| `running` | a board switch | `running` | the answer belongs to the board that asked | **broken F-19** #586 (the card is not unmounted; the answer replaces the new board's same-id card) |
| `failed` | Retry, ctrl+Enter | `running` | the same text again | not run |
| `failed` | Insert anyway | `gone` | the draft put down, to be fixed there | held (*a draft that still has errors is shown, and Insert anyway…*) |
| `failed` | Dismiss | `idle` | — | not run |
| `failed` | a board switch | `failed` | the failure stays with its board | **broken** #586 (A's failure is drawn on B's same-id card) |
| `failed` | Cancel, an answer | — | cannot happen: nothing is out | — |
| `gone` | anything | — | cannot happen: the card is unmounted | — |

## B — a pointer gesture

Journey: J-CANVAS. `docs/architecture/editing.md`, `editing-drag.md`; `src/edit/useEditor.ts` (the
item move and the card move), `src/edit/gesture.ts` (how a gesture ends), `src/edit/drag.ts`,
`src/ui/pointerDrag.ts` (the tray and lists).

**Where the state is held.** In no store: each gesture is a closure the press makes. The item move's
`moved` and `at`, the card move's `moved` and `over`, and `startDrag`'s `moved` and `armed` are its
locals; `armGesture` (`src/edit/gesture.ts`) holds the listeners and says how the gesture ended —
`release`, `escape` or `cancel` — and only a `release` writes (#598). Every board gesture is armed
there: the item move, a resize, a group resize, a connect, a bend, a hanging link's stub, the `+`.

States: `pressed`, `dragging`, `tap`, `dropped`, `cancelled`, `pinched`. Escape cancels every board
gesture, the item move included since #598 (it used to listen for no key, and the move landed on
release).

| From | Event | To | Expected | Result |
|---|---|---|---|---|
| `pressed` | move under the slop | `pressed` | nothing painted | not run |
| `pressed` | move past the slop | `dragging` | the item or card follows | held (`e2e/edit.spec.ts` *a drag pins the item it moved…*; `e2e/select.spec.ts` *dragging one selected item moves every selected item…*) |
| `pressed` | pointer up | `tap` | a click, no write | held (`e2e/edit.spec.ts` *a click is not a drag*) |
| `pressed` | `pointercancel` | `cancelled` | no write, no click eaten | held (`test/gesture.test.ts`) |
| `pressed`, `dragging` | Escape, a card or message drag | `cancelled` | put back, nothing written | held from `dragging` (`e2e/drag.spec.ts` *escape mid-drag abandons it and writes nothing*); from `pressed` not run |
| `pressed`, `dragging` | Escape, an item move | `cancelled` | the item goes back; no write; the selection stays | not run |
| `pressed`, `dragging` | a pinch, an item move | `pinched` | the item goes back; no write | not run |
| `dragging` | another move | `dragging` | — | held (*dragging one selected item…*) |
| `dragging` | Shift pressed or let go of, a corner resize | `dragging` | repainted at once, the pointer still: free with Shift, in proportion without | held (`e2e/resize.spec.ts` *a shape: a side changes one dimension…*; `test/resize-rule.test.ts` *Shift in the middle of a drag*) |
| `dragging` | pointer up | `dropped` | one write: `x=`/`y=`, or a structural line for a card | held (`e2e/edit.spec.ts` *a drag pins…*; `e2e/drag.spec.ts` *a step dropped on another band…*) |
| `dragging` | `pointercancel`, an item or card move, a resize, a connect | `cancelled` | put back, nothing written | held (`e2e/pointercancel.spec.ts`), fixed #598 |
| `dragging` | a pinch, a card move | `cancelled` | nothing written | held for the browser's cancel (`test/gesture.test.ts`), fixed #598 |
| `dragging` | `pointercancel`, a tray or list drag | `cancelled` | nothing dropped | not run (`pointerDrag.ts` drops only on `pointerup`) |
| `pressed`, `dragging` | a second press | — | cannot happen: one gesture at a time | — |
| `tap`, `dropped`, `cancelled`, `pinched` | press | `pressed` | a new gesture | not run |
| `tap`, `dropped`, `cancelled`, `pinched` | anything else | as it is | ignored: the gesture is over and its listeners are off | not run |

## D — the coalescing runner

Journeys: J-VAULT, J-SHELL, J-GRAPH — the reference index, the sidebar's list and the graph use it.
Search does not: `src/search/ask.ts` supersedes and aborts instead. `src/board/refresher.ts`.

**Where the state is held.** A closure per instance (`out`, `again`, `retry`, `wait`, `era`); the
instances are module variables (`src/refs/useIndex.ts`, `src/ui/graph/data.ts`) or made in the
sidebar list's effect (`src/board/useBoard.ts`). Nothing is in React.

States: `idle`, `running`, `queued` (`running` with `again`), `waiting` (a backoff after a failed
request: the audit missed it), `cancelled` (not final: the next ask runs).

| From | Event | To | Expected | Result |
|---|---|---|---|---|
| `idle`, `cancelled` | ask | `running` | one request out | held (`test/refresher.test.ts` *keeps one request out, and one more after it…*; *forgets a waiting retry when cancelled, but keeps an ask made after*) |
| `idle`, `waiting`, `cancelled` | stale | as it is | ignored: no request is out to be stale | held from `idle` (*asks once more after a request out when told it is stale, and not at all when none is out*); the others not run |
| `idle`, `waiting`, `cancelled` | an answer, the retry timer from `idle` | — | cannot happen: nothing is out, and `cancel` clears the timer | — |
| `idle` | cancel | `idle` | nothing to forget | not run |
| `running` | ask, stale | `queued` | folded into one more run | held (*keeps one request out…*; *asks once more after a request out…*) |
| `queued` | ask, stale | `queued` | absorbed | held for ask (*keeps one request out…*); stale not run |
| `running` | an answer, ok | `idle` | the wait reset | held (*asks again on its own after a request that got no answer…*) |
| `running` | an answer, failed | `waiting` | asked again after a growing wait, never longer than the last | held (same test; *never waits longer than the last wait*) |
| `queued` | an answer, ok or failed | `running` | the queued run goes now, with no backoff | held for ok (*keeps one request out…*); failed not run |
| `running`, `queued` | cancel | `cancelled` | the answer still lands and is ignored; nothing follows | not run |
| `running`, `queued` | the retry timer | — | cannot happen: no timer while a request is out | — |
| `waiting` | ask | `running` | the wait cut short | not run |
| `waiting` | the retry timer | `running` | the next attempt | held (*asks again on its own…*) |
| `waiting` | cancel | `cancelled` | the retry forgotten | held (*forgets a waiting retry when cancelled…*) |
| `cancelled` | the cancelled request's answer | `idle` | ignored, no retry | not run |
| `cancelled` | cancel | `cancelled` | ignored: nothing more to forget | not run |

No bug found by reading it. The audit's "nothing drives it" is stale: `test/refresher.test.ts` drives
the runner in Node; its three callers' wiring is not driven.

## F — the chat page

Journey: J-ASSIST. `docs/architecture/assistant.md`; `src/assistant/Page.tsx`, `useChat.ts`,
`Surface.tsx`, `Composer.tsx`.

**Where the state is held.** The chat is a `useReducer` in `useChat.ts` (`loaded`, `missing`, `gone`,
`live`, `turns`), reset on every id and fed by the chat's event stream. The id is the URL (`?chat=`).
The surface's `sending`, `busy` and `notice` and the composer's text and chips are `useState`;
`running` is `sending || chat.live !== null`. The chat list is `useChats`' `rows` and `loaded`.

States: `loading`, `new` (the greeting, no id), `ready`, `running` (sending, or a live turn),
`missing`, `gone` (passing: the page goes to New chat). `missing` is set by any failed read, not only
a 404 (#608).

| From | Event | To | Expected | Result |
|---|---|---|---|---|
| `loading`, `ready` | the read answers | `ready` | the thread, the title, the composer | held (`e2e/assistant.spec.ts` *a fresh page says what to ask…*; *the header names the chat, renames it…*) |
| `loading`, `ready`, `running` | the read fails (5xx, network) | the chat kept | "could not be read", with *Try again* | **broken** #608 (drawn as "This chat is not here", the composer gone) |
| `loading`, `missing` | a `gone` event | as it is | ignored: no chat is loaded yet, and the read that follows says the rest | not run |
| `ready`, `running` | a `gone` event | `gone` → `new` | the row dropped; New chat | not run on the page (`test/server/chat-live.test.ts` *says gone to every listener…*) |
| `new` | send | `running` | the first message makes the chat | held (*the window row's Assistant opens the panel… and a first message makes the chat*) |
| `ready`, `loading` | send | `running` | — | held from `ready` (*removing the chip makes the chat about the whole vault…*); from `loading` not run |
| `new`, `loading`, `ready`, `running` | the send fails | as it was, with a notice | the words and chips kept | **broken** #609 (the composer is cleared before the send is taken) |
| `loading`, `ready` | a turn starts, in another tab | `running` | the live turn joined | not run |
| `running` | the turn ends | `ready` | the finished turn in the thread | held (*the window row's Assistant…*) |
| `running`, while sending | Stop | `running` | Stop drawn only once a turn exists | **broken** #600 (drawn at once; does nothing) |
| `running`, a live turn | Stop | `running` → `ready` | the stop sent; the end arrives | not run |
| `ready` | Stop | — | cannot happen: Stop is drawn only while running | — |
| `running`, a live turn | delete | — | refused: the menu item is disabled ("Stop it first") | not run |
| `ready`, `loading`, `running` while sending | delete, confirmed | `new` | the row and the page go | held from `ready` (*deleting a chat drops its row and lands on New chat*) |
| any | another chat, New chat | `loading` / `new` | the state reset for the id | held from `new` (*a fresh page says what to ask…*); the others not run |
| `missing` | the read answers (the stream reopens) | `ready` | — | not run |
| `missing`, `gone` | send, Stop, delete, a turn | — | cannot happen: no composer or header is drawn | — |
| `new` | the read, a `gone` event, a turn, Stop, delete | — | cannot happen: no id | — |
| the list | its read fails | the list kept | "could not be read", with *Try again* | **broken F-71** #937 (drawn as the greeting and "No chats yet") |

## SM-SYNC — the sync loop and devices converging

**Phase 2** (#840). Journey: J-SYNC. `docs/architecture/sync.md`; `api/test/harness/world.ts`, the
existing convergence harness. The client loop (machine C of the audit) and the harness.

States of the loop: `idle`, `syncing`, `offline`, `error`, `quota`, `halted`, `stopped`.

| From | Event | To | Result |
|---|---|---|---|
| `idle` | an edit, a poll, a poke | `syncing` | not run |
| `syncing` | ok | `idle` | not run |
| `syncing` | network | `offline` | not run |
| `syncing` | another error | `error` | not run |
| `syncing` | quota | `quota` | not run |
| `syncing` | auth, forbidden, not found | `halted` | not run |
| `offline`, `error` | backoff | `syncing` | not run |
| `quota` | an edit, a poll, a poke | `syncing` | not run |
| `halted` | Sync now | `syncing` | not run |
| `halted` | a poke | `syncing` | **silent**: a poke restarts a halted loop without the gate |
| `idle` | stop | `stopped` | not run |

Per device: `online`, `offline`, `dropped mid-request`. Per file: `same`, `edited here`, `edited there`,
`both`, `renamed`, `trashed`. The harness's own properties:

| Property | Result on 1,150 fresh seeds |
|---|---|
| every vault ends with the same bytes | held |
| no token anybody wrote is missing from every file | held |
| no id carried twice, and no `dag:` link to an id nothing carries | **broken F-09** on four seeds (20170, 20259, 20590, 20633) |

## SM-TABS — tabs and the open file

Journey: J-SHELL. *The document tabs* in `docs/architecture/sidebar.md`, *Back and forward* in
`getting-around.md`; `src/ui/tabs/` (`model.ts` the set and its changes, `store.ts`, `saved.ts` the
kept set, `keep.ts`, `keys.ts`, `DocTabs.tsx`, `WindowRow.tsx`), `src/ui/history.ts`, and
`/api/tabs` in `server/routes/meta.ts`. Promise P5: every "after a switch" major starts here.

**Where the state is held.** The tab set is a module store (`let tabs` in `store.ts`, read with
`useSyncExternalStore`). The front tab's place **is** the URL query; the tab a history entry was made
in is `history.state`. The kept set is the app home's `tabs:<vault id>` through `/api/tabs`, or
`localStorage` when the settings do not sync; `saved.ts` holds its timer, `pending` and `last`, and
the `tabFiles` and `restoredTabs` maps, as module variables. A tab holds a *place*, not a document:
the document is the page's (`useBoard`'s `name`, `NoteView`'s `name`), which is where F-20 and F-22
live.

States of the set: `single` (one tab: no `×`), `multiple`, and `restoring` (a set read back at launch,
before the first listing has said which of its files still exist). Open, switch, close and reopen,
which the stub listed as states, are events. The kept set has `kept` and `writing`; the code has no
`unread` and no `failed`, which is F-63.

| From | Event | To | Expected | Result |
|---|---|---|---|---|
| any | open a file in this tab | as it is | the front tab's place (a new history entry); a document another tab holds goes to that tab | held (`e2e/history.spec.ts` *A, then B, then C…*; `e2e/doctabs.spec.ts` *the strip's + opens Home in front…*) |
| any | open a file in a new tab | `multiple` | one more tab, behind, or in front with Shift | held (`e2e/doctabs.spec.ts` *one document is one tab…*, *Ctrl/⌘ and a click on a find-and-run row opens it behind…*) |
| `multiple` | switch tab | `multiple` | the tab in front; its view, selection and undo its own | held (`e2e/doctabs-keys.spec.ts` *Ctrl+Tab and Ctrl+Shift+Tab step round the ends…*; `e2e/doctabs-state.spec.ts` *a board's tab keeps its view, its selection and its undo…*) |
| `single` | switch, close another tab, move a tab | — | cannot happen: one tab, no `×`, no other place | held (`e2e/doctabs.spec.ts` *closing the tab in front shows its neighbour, and the last one left cannot be closed*) |
| `multiple` | close the tab in front | `multiple` / `single` | its right-hand neighbour, or the left at the end | held (same test) |
| `multiple` | close a tab behind | `multiple` / `single` | it goes; the front does not move | held (same test) |
| `single` | Ctrl/⌘+W | `single` | a file becomes Home; Home alone is ignored | held (`test/doctabs.test.ts` *never close the last tab: it becomes Home*) |
| any | reopen the closed tab | `multiple` | back where it was, in front; never open twice; ignored when none was closed | held (`test/doctabs.test.ts` *reopen the last closed tab where it was, in front*; `e2e/doctabs-keys.spec.ts` *a tab's menu closes the others…*) |
| `multiple` | move a tab (keys, a drag) | `multiple` | at its new place; the front stays; the kept order follows | held (`e2e/doctabs-keys.spec.ts` *Shift and an arrow move the focused tab…*) |
| any | its file renamed or moved elsewhere | as it is | the tab follows by id, in front or behind | held (`e2e/doctabs-restore.spec.ts` *a tab follows its file through a rename and a move…*) |
| `multiple` | a file behind trashed elsewhere | `multiple` / `single` | the tab closes and says so, with *View trash* | held (*a tab behind whose file goes to the trash closes…*); **broken** #633 when its folder went (it says the file is gone) |
| any | the file in front deleted or trashed elsewhere | as it is | the tab stays; its page says the file is gone, with a next step | held for a board (`e2e/file-problem.spec.ts` *a board whose folder is renamed on disk says it is gone*); **broken** #853 for a note |
| any | back, forward | as it is | the entry's tab comes in front with its place; an entry whose tab closed goes to the tab in front; Back never makes a tab | held (`test/doctabs.test.ts` *give an entry no tab holds to the tab in front…*; `e2e/window-row.spec.ts` *Back and Forward are in the window row, and walk across tabs*) |
| any | a second window | as it is | this window untouched; the new one opens on the tab that was in front | held (`e2e/doctabs-restore.spec.ts` *a window opens on the tabs it had…*) |
| any | a tab switch with a request in flight | as it is | a board page unmounts and aborts; a note is kept mounted behind; each answer reaches its own page | held (the model, #835: the property holds over tab switches) |
| any | open another board in the same tab, a write out | as it is | the answer applied to the board it was for | **broken F-20** #587 (adopted under the new name) |
| any | open another board in the same tab, then edit before it loads | as it is | the edit goes to the board it was made on | **broken F-22** #882 (sent to the new board with the old base) |
| any | a sidebar rename, move or delete answered after a tab switch | as it is | applied to the tab that asked | **broken** #630 (it navigates the tab now in front) |
| `restoring` | the first listing: a restored tab's file is gone | `single` / `multiple` | dropped without a word: a tab from the last run is not news | held (`e2e/doctabs-restore.spec.ts` *a tab whose file is gone is not restored, and says nothing*) |
| `restoring` | the first listing: a restored file renamed between runs | `single` / `multiple` | the tab follows its id | not run |
| `restoring` | any other event | as the row above for its event | the restored ids wait for the listing | not run |

The kept set:

| From | Event | To | Expected | Result |
|---|---|---|---|---|
| launch | the read answers | `restoring` | the window opens on its tabs | held for `localStorage` (*a window opens on the tabs it had…*); `/api/tabs` held as a route (`test/server/tabs.test.ts`) |
| launch | the read fails | `unread` | the kept set left alone, and the window says it opened without them | **broken F-63** #929 (read as none kept; the next save writes one tab over them) |
| `kept` | a tab changes | `writing` | written 500 ms after the last change; a run of changes is one write | held for `localStorage` (same e2e test) |
| `kept` | a change that leaves the set as it was | `kept` | ignored: no write | not run |
| `writing` | the write lands | `kept` | — | not run for `/api/tabs` |
| `writing` | the write fails (5xx, no answer) | `failed` | sent again, or said | **broken F-63** #929 (dropped, and never sent again) |
| `writing` | `pagehide` | `writing` | the waiting set sent with `keepalive` | not run |
| any | sync off, and `localStorage` refused | as it is | nothing kept, by design: what a private window expects | by design (`saved.ts`) |

## SM-PANEL — the side panel

Journeys: J-CANVAS, J-SHELL. *The panel is the board's Details* and *What the panel opens on* in
`docs/architecture/editing.md`, *The side panel* in `sidebar.md`; `src/ui/SidePanel.tsx`,
`src/ui/sidePanelRule.ts`, `src/edit/Inspector.tsx`, `src/edit/Props.tsx`.

**Where the state is held.** `editing` (the item the panel is open on) is `useState` in
`useEditor.ts`; whether Details was asked for on the page is `asked` in `App.tsx`, and `boardSubject` (`src/ui/details.ts`) says from the selection what is drawn (#1217); the tenant (Details or the
Assistant) is the Shell's. The draft is the Inspector's: `draft` (`useState`), and `sent`, `timer` and
`pending` refs. `pending` is `{ id, body }`, with no board, and the write goes through `useEditor`'s
newest board handle, which is F-21. There is no state for a write in flight: that is `useBoard`'s queue.

States: `closed`, `file` (the board's own Details), `item` (open on an item, nothing waiting),
`pending` (a draft waiting its 250 ms). A click only selects: the panel opens on Enter, a
double-click, Edit or Details, so the stub's *open on a selection* is not a state, and *the selection
gone* is an event.

| From | Event | To | Expected | Result |
|---|---|---|---|---|
| `closed` | select, deselect, select another item | `closed` | ignored: a click selects, and does not open | held (`e2e/window-row.spec.ts` *Details opens the panel on the item selected…*) |
| `closed` | Enter, a double-click, Edit, Details on one item | `item` | — | held (`e2e/pick.spec.ts` *a diagram's panel is its controls…*; *Details opens the panel…*) |
| `closed` | type, blur, the debounce, a write's answer | — | cannot happen: no field is drawn, no draft waits | — |
| `closed` | Escape, close, an item deleted, a board switch, the window closing | `closed` | ignored: nothing is held | not run |
| `closed` | lock | `closed` | Enter opens nothing while locked | held (`e2e/lock.spec.ts` *a locked board is selected and panned…*) |
| `file` | one item selected | `item` | the item's panel in place of the board's section (#1217) | held (`e2e/details.spec.ts` *a board's Details: the item selected…*) |
| `file` | several selected | `file` | a sentence, and no property of the board's | held (`test/board-details.test.ts`; *an open panel follows the selection…*) |
| `file` | type in a board field, blur, Enter | `file` | written on its own timer, blur or Enter | held (`e2e/board-settings.spec.ts` *board layout: the flow is the frontmatter's…*) |
| `file` | that write meets a 409 | `file` | both kept | held (*a layout written from Details over another writer's change…*) |
| `file` | that write fails | `file` | said, the value kept | not run (the board's toast; #430, #846 below) |
| `file` | Escape | `closed` in a drawer or sheet; `file` docked | docked, Escape never closes it (#681) | not run |
| `file` | the Details row of the `⋯`, or `Ctrl/⌘+Shift+\` | `closed` | — | held (*Details opens the panel…*) |
| `file` | a board switch in the tab, lock | `file` | the next board's properties; read-only when locked | not run |
| `item` | a click on another item | `item` | the panel follows the selection (#1217) | held (`e2e/details.spec.ts` *an open panel follows the selection…*) |
| `item` | Enter, a double-click or Edit on another item | `item` | the panel moves to it | not run |
| `item` | a press on the paper | `file` or `closed` | — | held to `file` (*a board's Details…*); to `closed` not run |
| `item` | type in the text or a control; a property line's blur or Enter | `pending` | — | held (`e2e/props.spec.ts` *title, meta and the flags land on that one line*) |
| `item` | Escape | `closed` in a drawer; `file` docked (the selection clears) | — | held in a drawer (`e2e/side-panel.spec.ts` *at 800px the panel is a drawer…*); docked in *an open panel follows the selection…* |
| `item` | ×, Ctrl/⌘+Enter, Details, the Assistant taking the panel | `closed` | — | held (*Details opens the panel…*) |
| `item` | the item deleted (by the person, by another writer), a board switch, lock, the window closing | `closed` | nothing waits, nothing lost | not run |
| `item`, a write out | it lands | `item` | the field shows the file; anything typed meanwhile kept | held (`e2e/props.spec.ts`); typed meanwhile not run |
| `item`, a write out | 409 | `item` | merged, or both shown | held for a field (#847: a field the other writer changed too is refused and said, with *Keep mine*; `test/board-rebase.test.ts`, `e2e/failure-states.spec.ts` *J-CANVAS · board, the panel · stale*); #846 (a body collision takes the typed text back) |
| `item`, a write out | 5xx, no answer | `item` | said, with a next step; the value kept | held (`e2e/failure-states.spec.ts` *J-CANVAS · board, the panel · refused* and *· server gone*; a 5xx in `e2e/offline-write.spec.ts`, #430, #846) |
| `item` | the debounce | — | cannot happen: no draft waits | — |
| `pending` | type | `pending` | the 250 ms start again | not run |
| `pending` | 250 ms | `item`, a write out | — | held (`e2e/props.spec.ts` *a note takes a hue, and hidden takes it off the canvas*) |
| `pending` | a click on another item | `item` | the draft written to its own item first, a field with the caret left before the panel moves (`useSettledSubject`) | held (`e2e/details.spec.ts` *an open panel follows the selection…*) |
| `pending` | Enter or Edit on another item, the paper, ×, Escape | `item` / `closed` | the draft written to its own item first | not run |
| `pending` | a tab switch | `closed` | the page unmounts, and the draft goes through its own page | held (the model, #835) |
| `pending` | another board opened in the same tab | `closed` | the draft written to the board it was typed on | **broken F-21** #589 (written onto the board switched to) |
| `pending` | lock, here or in another tab | `closed` | the draft written, or kept | held (fixed #848: the panel's `beforeLock` writes the draft and leaves the field with the caret, so a property line is written on its blur; *J-CANVAS · board, the panel · locked* runs the property line) |
| `pending` | the item deleted by another writer | `closed` | the draft said, with its words | held since #930 (`test/panel-draft-out.test.ts`: the refused op is a 400, not the board gone, and *That card was deleted elsewhere* offers *Copy my text*) |
| `pending` | the window closing, a restart into an update | — | the draft written on the way out | held since #930 (`test/panel-draft-out.test.ts`: `pagehide` sends it `keepalive`; `flushPending` writes it) |
| `pending`; `item`, a write out | Undo or Redo (the dock's, ctrl+Z) | `item`, a write out, then the step | the draft sent at once and the step chosen once it has landed: Undo takes back the panel's edit and Redo brings it back; Redo has nothing to bring back over it | held (#603: `History.draft` and `History.hold`; `e2e/undo-panel.spec.ts`, `test/history.test.ts`) |

## SM-LOCK — the lock

Journey: J-LOCK. `docs/architecture/lock.md`; `src/settings/lock.ts`, `src/ui/Lock.tsx`.

**Where the state is held.** `localStorage` key `dag:locked` (`"1"` or absent, `writeLocal`, never a
synced preference), read by `isLocked()`. `useLocked()` subscribes to `dag:lock` (this tab) and
`storage` (another tab of the browser). Pages that write copy it into a `lockedRef` so a callback
reads it when it runs. A refusal is the event `dag:lock-refused`, which `LockButton` counts in a
`useState` to shake the pill. `?snapshot=1` reads none of it.

States: `unlocked`, `locked`. Two layers hold `locked`: each page draws its read-only half, and each
write asks `isLocked()` again where it happens (the floor). A row below that names a write is the
floor's cell; the drawing is checked by the same tests.

| From | Event | To | Expected | Result |
|---|---|---|---|---|
| `unlocked` | ctrl+shift+L, or the switch in `⋯` | `locked` | one *Read only* pill with Unlock; every page draws its read-only half | held (`e2e/lock.spec.ts` *the top bar's switch and ctrl+shift+L…*) |
| `unlocked` | another tab of the browser locks | `locked` | the same, through `storage` | held (same test) |
| `unlocked` | unlock | `unlocked` | ignored: `setLocked` returns when nothing changes, and nothing is dispatched | held (`test/lock.test.ts` *says so when it changes, and only when it does*) |
| `unlocked` | reload | `unlocked` | — | held |
| `unlocked` | a write | `unlocked` | it goes | held |
| `unlocked`, a note being typed (timer set) | lock, here or in another tab | `locked` | what was typed is written (`flush` asks no lock); the editor turns read-only | held (matrix *J-NOTES · note · locked*) |
| `unlocked`, a card, a panel field, a table cell, a quiz field or a sidebar name being typed | lock, here or in another tab | `locked` | what was typed is written, or stays on screen | held (fixed #848: written by each editor's `beforeLock`, before the page draws read only; matrix *locked* for the card, the panel, the table, the quiz and the rename; `test/lock.test.ts` for here and another tab) |
| `unlocked`, a save out | lock | `locked` | the save lands; its answer is handled as it would be unlocked | not run |
| `unlocked`, a rewrite proposal up | lock | `locked` | Accept refused, the pill says why | **broken** #593 (Accept stays live and blames the board) |
| `unlocked`, the New task dialog or a task menu open | lock | `locked` | what it would write is refused | **broken** #624 (it writes) |
| `locked` | ctrl+shift+L, the switch, Unlock (the pill, the dock's chip, the empty card, the Trash page) | `unlocked` | nothing reloads; every control comes back | held (`e2e/lock.spec.ts` *a refused write shakes the Read only pill…*, *with nothing open…*; `test/lock-ui.test.ts`) |
| `locked` | another tab unlocks | `unlocked` | — | held (`e2e/lock.spec.ts`, first test) |
| `locked` | reload | `locked` | kept: it is this browser's | held (same test) |
| `locked` | a board write: move, delete, paste, type, a make chord, a drop | `locked` | refused: the pill shakes and the live region says "Read only: unlock to change this."; a drop is still cancelled | held (`e2e/lock.spec.ts` *a locked board is selected and panned…*, `@smoke`) |
| `locked` | typing in a note, its title, its bars | `locked` | refused, said | held (*a locked note is read where it is written…*) |
| `locked` | a table keystroke that would edit | `locked` | refused, said | held (*a locked table is read…*) |
| `locked` | a quiz field | — | cannot happen: a locked quiz is drawn as its sheet, with no field | not run |
| `locked` | the sidebar's New, rename, move, delete, upload, drag | `locked` | refused, said | held (*the sidebar opens and selects while locked…*) |
| `locked` | Restore, Delete forever, Empty trash, the notice's Undo | `locked` | refused: "Read only: unlock to change the trash." | held for the page (`e2e/trash.spec.ts` *…read only dims it and says so*); the Undo not run |
| `locked` | tasks, calendar, projects, tags, kept views: a drag, a status, a bar | `locked` | refused, said | not run, except #624 above |
| `locked` | a control that writes, before it is pressed | `locked` | it looks unavailable (`lockedAffordance`) | **broken** #456 (some still look enabled) |
| `locked` | a read: open, search, select, pan, export, Settings | `locked` | allowed | held (`e2e/lock.spec.ts`) |
| `locked` | practise a quiz | `locked` | allowed; a question without an id is asked and not recorded (no id is stamped) | not run |
| `locked` | an outside write (an agent, MCP, the CLI) | `locked` | drawn: the lock is this browser's, not the vault's | not run |
| `locked` | a write through MCP or the CLI | — | not refused, by design: an agent is a deliberate writer (`lock.md`, *Out*) | by design |
| `?snapshot=1`, `?view=1` | lock, unlock | — | ignored: a snapshot reads no preference, and a view draws no control that writes | held (`test/lock.test.ts` *is never read under ?snapshot=1…*) |

## SM-TRASH — the trash

Journey: J-FILES. `docs/architecture/trash.md`; `server/vault.ts` (`trash`, `trashFolder`,
`trashList`, `restore`, `forget`), `server/trash.ts`, `server/routes/trash.ts`, `src/ui/trashApi.ts`,
`src/ui/Trash.tsx`, `src/ui/TrashNotice.tsx`.

**Where the state is held.** An entry's state is on disk: `<vault>/.anydag/trash/<entry>/entry.json`
and its `files/`; expiry is read from `deleted` and `ANYDAG_TRASH_DAYS` when the trash is listed. The
page's state is `TrashView`'s `useState`s: `list`, `failed`, `asking` (one entry's id, or `"empty"`),
`busy`, `said`. The notice is the Shell's list of what a delete made (`Gone[]`) and
`TrashNotice`'s `useState` (`shown`, `restoring`, `failed`). A change anywhere reaches a page as
`dag:trash`.

States of an entry: `live` (a file or folder of the vault), `trashed`, `expired` (past its days:
never listed or restored again, its bytes gone at the next listing), `forgotten` (deleted for good).
States of the page: `reading`, `listed`, `failed`, `asking`.

| From | Event | To | Expected | Result |
|---|---|---|---|---|
| `live` | Delete in the sidebar (a row, a menu, the selection's bar), `trash_delete`, `anydag trash` | `trashed` | out of every listing, index and search; the notice with Undo for eight seconds | held (`e2e/trash.spec.ts` *a board deleted from the sidebar…*, `@smoke`; `test/server/trash.test.ts`) |
| `live` | delete a folder | `trashed` | one entry, with what it held | held (`test/server/trash.test.ts` *takes a folder whole…*; `e2e/trash.spec.ts` *…a folder is one entry*) |
| `live` | delete while locked | `live` | refused, said | held (`e2e/lock.spec.ts`, the sidebar) |
| `live` | deleted on disk (a file manager, an agent's own tools) | — | gone for good: the trash is the app's, by design (`trash.md`) | by design |
| `live`, the file open in a tab | delete | `trashed` | the tab says its file went to the trash | SM-TABS; **broken** #633 for a folder |
| `trashed` | Undo in the notice | `live` | each entry back, last first; the open file reopened; a favourite a favourite | held (`e2e/folders.spec.ts` *Undo puts a folder back…*; `e2e/attachments.spec.ts`, `e2e/calendar.spec.ts`) |
| `trashed` | Undo, after the entry left the trash (restored or deleted elsewhere, expired) | as it is | the notice says where it is | **broken F-61** #924 (it says "…that is not in the trash any more It is still in the trash.") |
| `trashed` | Undo while locked | `trashed` | refused, and the notice says so | not run |
| `trashed` | the notice's eight seconds pass | `trashed` | the notice goes; held while the pointer or focus is on it; the Trash page does the rest | not run |
| `trashed` | Restore on the Trash page | `live` | at its name; "Restored “X” to folder · Open it" | held (`e2e/trash.spec.ts`, `@smoke`) |
| `trashed` | Restore, the name taken since | `live` | numbered (`Plan 2`); a fresh id when its own was taken | held (`test/server/trash.test.ts` *numbers a name taken since…*) |
| `trashed` | Restore a folder whose path exists | `live` | `work 2`, never merged | not run |
| `trashed` | Restore a damaged entry (a manifest that climbs out, or `null`) | `trashed` | 404, nothing moves; the listing skips it | held (`test/server/vault-trust.test.ts`) |
| `trashed` | Restore or Delete forever, the entry gone since | as it is | 404 "that is not in the trash any more", said on the page | not run |
| `trashed` | Restore or Delete forever, no answer | `trashed` | "The server did not answer. Try again." | not run |
| `trashed` | Delete forever, asked in its row | `forgotten` | — | held (`e2e/trash.spec.ts` *Delete forever asks in its row…*; `test/server/trash.test.ts`) |
| `trashed` | Empty trash, asked once | `forgotten` | every entry the question counted | held (same e2e test) |
| `trashed` | Empty trash, an entry trashed after the page counted (another tab, an agent) | `forgotten` | only what the person was asked about goes | held since #925 (F-62: `/trash/empty` forgot everything live when it ran; the page sends the ids it counted — `test/server/trash.test.ts`, `e2e/trash.spec.ts` *Empty trash deletes only what it asked about…*) |
| `trashed` | its days pass | `expired` | never listed or restored from that moment; bytes gone at the next listing | not run |
| `expired`, `forgotten` | Restore, Delete forever by its id | — | 404: there is no entry | not run |
| `reading` | the list answers | `listed` | — | held |
| `reading` | the read fails | `failed` | the one form, with *Try again* | not run (the form is there now; #634 asked for it) |
| `listed` | `dag:trash` (another tab, an agent, the CLI) | `reading` → `listed` | the list read again | held (`e2e/trash.spec.ts` *the page hears a delete made somewhere else…*) |
| `listed` | that read fails | `listed` | the list is said to be stale, with *Try again* | **broken** #634 (the stale list stays, nothing said) |
| `listed` | type in the filter | `listed` | filtered; Empty trash still empties all, and its question counts all | not run |
| `listed` | Empty trash, or a row's Delete | `asking` | the question in place | held |
| `asking` | Cancel, Keep | `listed` | — | held |
| `asking` | lock | `listed` | the question is not drawn while locked | not run |

## SM-PRACTICE — quiz practice

Journey: J-QUIZZES. `docs/architecture/quizzes.md` (*a run*, *An answer is an event*, *A question in
a run is answered once*); `src/ui/quiz/Runner.tsx`, `round.ts`, `practice.ts`; the runs in `src/App.tsx`
(`QuizApp`, `MistakesRun`, `FolderRun`); `server/practice.ts` and `/api/practice` in
`server/routes/meta.ts`.

**Where the state is held.** The round is `useState` in `Runner` (`asked`, `state` — a `Round` of
`at`, `picks`, `verdicts`, `typed`, `shown`, `finished` — and `orders`), with a ref guarding an answer
given twice. What a run asks is `QuizApp`'s `runFrom` (the text when it started) or `MistakesRun`'s
`questions`. The answers waiting to be recorded are **module memory** in `practice.ts` (`queue`,
`timer`, `flushing`, `backoff`). The record is the server's: the `practice` table of the app home's
SQLite, and the threshold in its `kv`. A run records nothing itself; it is handed `record`.

States of a run: `loading`, `empty` (nothing to ask), `asking` (a question showing, nothing judged),
`revealed` (an open question's answer or a card's back shown, not judged), `answered` (a verdict; the
question read-only), `done` (the score, the skipped, *Again*), `left`. The stub's `question` and `next`
are an index and a move inside `asking`; *mistakes kept* is not a state of the run but of the queue and
the record, which have their own tables.

| From | Event | To | Expected | Result |
|---|---|---|---|---|
| — | start (a quiz, Mistakes, a folder) | `loading` | a quiz's questions get ids first (one write), then the run reads | held (`e2e/quizzes.spec.ts` *a run records a miss into Mistakes, and two right in a row…*; `e2e/quiz-runs.spec.ts` *a folder of quizzes is one run…*) |
| `loading` | the questions read | `asking` | question 1 | held (same tests) |
| `loading` | the read fails | the one form | "could not be read", with *Try again* | **broken** #594 for Mistakes and a folder (drawn as "Nothing in Mistakes"); a quiz's own file is SM-SAVE |
| `loading` | one quiz of a Mistakes run fails to read | `asking` | the run says some questions could not be read | **broken F-67** #933 (they are left out without a word) |
| `loading`, `empty` | pick, check, reveal, judge, next, finish, again | — | cannot happen: no question or control is drawn | — |
| `loading`, `empty`, `asking`, `revealed`, `answered`, `done` | leave (another file, close the tab) | `left` | the round goes; answers already given are queued | held from `asking` (`e2e/quizzes.spec.ts` *a run keeps the quiz's description behind About…*); the others not run |
| `loading`, `empty`, `asking`, `revealed`, `answered`, `done` | reload | `loading` | a new round from question 1; recorded answers stay | not run |
| `asking` | pick, or type an open answer | `asking` | kept with the question, also across a move | held (`test/quiz-round.test.ts` *keeps what was picked on a question left unanswered*) |
| `asking` | check a choice | `answered` | the verdict, and one answer recorded | held (`test/quiz-round.test.ts` *answers a question once…*) |
| `asking` | check, a question with no id (the quiz locked, or the stamp failed) | `answered` | graded, not recorded, and not said to be | **broken** #602 (the end says it went into Mistakes) |
| `asking` | reveal (an open question, a card) | `revealed` | — | held (`test/quiz-round.test.ts` *answers an open question by the person's verdict…*) |
| `asking` | judge | `asking` | ignored: there is nothing shown to judge | held (same test) |
| `asking`, `revealed`, `answered` | next, previous | the question moved to, or `done` past the last | an unanswered question is a skip; nothing recorded | held (`test/quiz-round.test.ts` *moves forward and back without answering…*; `e2e/quizzes.spec.ts` *Previous and Next move through a run…*) |
| `asking`, `revealed`, `answered` | finish | `done` | the score; the skipped counted | held (`e2e/quizzes.spec.ts` *Previous and Next…*; `test/quiz-round.test.ts` *answers an open question by the person's verdict…*, which leaves one shown and unjudged) |
| `revealed` | judge | `answered` | the person's verdict, one record | held (`test/quiz-round.test.ts` *answers an open question…*) |
| `revealed` | reveal | `revealed` | ignored: already shown | not run |
| `revealed` | pick, type, check | — | cannot happen: the box is read-only, and an open question has no options | — |
| `answered` | pick, check, judge, reveal | `answered` | ignored: answered once; the controls are disabled | held (`test/quiz-round.test.ts` *an answered question takes no more picks*, *a second answer does not replace the first*) |
| `asking`, `revealed`, `answered`, `done` | the quiz file edited: a question changed or removed | as it is | ignored: the run asks what the quiz said when it started | not run |
| `asking`, `revealed`, `answered`, `done` | the quiz's `title:` changed elsewhere | as it is | the run goes on | held (`e2e/quiz-runs.spec.ts` *a quiz's title changed elsewhere mid-run…*): the run's questions depend only on the text it started from, and the header reads the new title; F-68 #934, fixed |
| `done` | *Again* | `asking` | the whole run again, orders drawn afresh | held (`e2e/quiz-runs.spec.ts` *shuffled options keep their order… and Again draws afresh*) |
| `done` | answer the skipped | `asking` | only the skipped, in the order seen | held (`e2e/quizzes.spec.ts` *Previous and Next…*) |
| `done` | pick, check, reveal, judge, next, finish | — | cannot happen: the score has no question | — |
| `left` | anything but the queue | — | cannot happen: the runner is unmounted | — |

The queue of answers:

| From | Event | To | Expected | Result |
|---|---|---|---|---|
| `queued` | an answer | `queued` | appended in order; sent 400 ms after the last | not run (`e2e` observes the record, not the queue) |
| `queued` | 400 ms | `sending` | one batch of up to 100 | not run |
| `sending` | 2xx | `landed` | every Mistakes reader asks again | not run |
| `sending` | 5xx, no answer | `retrying` | put back; 1 s, doubling to 15 s | not run |
| `sending` | one quiz of the batch deleted | `landed` | only that quiz's answers dropped (the route names it in `gone`), and the run's end says so and counts only what was recorded | held (`test/server/practice.test.ts` *records the answers to the quizzes still there…*; `e2e/quiz-runs.spec.ts` *a quiz deleted while a folder's answers wait…*); F-65 #931, fixed |
| `sending` | another answer, 400 ms | `sending` | ignored: one batch at a time; the next follows | not run |
| `retrying` | the backoff, a new answer | `sending` | — | not run |
| `queued`, `retrying` | `pagehide` | `sending` | sent with `keepalive` | not run |
| `sending` | `pagehide`, a restart into an update | `sending` | the batch out is waited for, and what is behind it sent | held (`test/practice-queue.test.ts`): the restart waits for the batch out, sends it again if it failed, and sends what is behind it; `pagehide` sends what is behind it at once with `keepalive`, and every batch goes with `keepalive`; F-66 #932, fixed |
| `queued`, `sending`, `retrying` | reload with nothing sent | `lost` | — | by design for a reload that `pagehide` covers; see F-66 for the batch in flight |

The record, on the server (`test/server/practice.test.ts`, all held):

| From | Event | To | Expected | Result |
|---|---|---|---|---|
| not in Mistakes | a wrong answer, anywhere | in Mistakes | `wrong` +1, `streak` 0 | held (*a miss goes into mistakes and two right there take it out*) |
| not in Mistakes, in Mistakes | a right answer in a quiz | as it was | `right` +1; the streak does not move | held (*right in a quiz run counts but moves no streak*) |
| in Mistakes | a right answer in Mistakes | in Mistakes, or out at the threshold | `streak` +1 | held (*a miss goes into mistakes and two right there take it out*) |
| out (graduated) | a wrong answer | in Mistakes | — | held (*a miss counts and resets the streak wherever it happens*) |
| any | the threshold changed | in or out, by the new number | read, never stored in the record | held (*raising the threshold puts a question back*) |
| any | the question or its quiz deleted | not asked | the record kept; asked again if it comes back | held (*a question deleted from its quiz leaves mistakes and is kept…*) |
| any | the write fails | as it was | the transaction rolls back; a 5xx reaches the queue's retry | not run |

## SM-UPDATER — the desktop updater and the server child

Journey: J-DESKTOP. `docs/architecture/desktop.md` (*The child's death ends the app*, *Updates are
the app's own state*, *A build that cannot install says manual*, *`install()` quits in the order a
normal quit does*); `desktop/updates.ts`, `desktop/main.ts`, `desktop/launch.ts`, `desktop/forward.ts`,
`src/ui/updates.ts`, `src/ui/ServerLost.tsx`.

**Where the state is held.** The updater's `UpdateState` is a variable inside `createUpdates` in the
Electron main process, with the private flags `installing` and `confirmed`; the chosen channel is a
file in the app home. The page holds a copy in `useState` (`src/ui/updates.ts`). The child is
module variables in `desktop/main.ts`: `child`, `serverPort`, `serverToken`, `quitting`, and the
`restarting` promise. The page's lost-server state is the module variable `lost` in
`src/auth/lost.ts`, set by a 401 only.

States of the updater: `idle`, `checking`, `downloading`, `ready`, `manual` (a build that cannot
install: the release page), `downgrade` (an older version offered, never fetched unasked), `error`,
and `installing` (the shell's flag while `ready`). The stub's `restarting` is `installing`.

| From | Event | To | Expected | Result |
|---|---|---|---|---|
| `idle`, `error` | check (at start, every six hours, by hand) | `checking` | one question | held (`test/desktop-updates.test.ts` *goes checking → downloading → ready…*, *checks at start and then every six hours…*, *can be tried again…*) |
| `downgrade` | check | `checking` | — | held (*a nightly build set to Stable offers the older stable…*) |
| `checking`, `downloading`, `ready`, `installing` | check | as it is | ignored: one question at a time, and nothing is asked while an update waits | held (*is one question at a time, and asks nothing while an update waits*) |
| `manual` | check | — | cannot happen: the button is disabled, and `check()` refuses | — |
| `checking` | nothing newer | `idle` | when it looked is kept | held (*goes back to idle, and remembers when it looked…*) |
| `checking` | the channel's newest is older | `downgrade` | offered, nothing fetched | held (*a nightly build set to Stable offers the older stable, and never installs it unasked*) |
| `checking` | the channel's newest tag was never published | as the newest published one answers | passed over, not an error | held (`test/desktop-feed.test.ts` *a tag nobody published (#1175)*) |
| `checking` | newer, installable | `downloading` | — | held (*goes checking → downloading → ready…*) |
| `checking` | newer, not installable | `manual` | nothing downloaded; the release page offered | held (*downloads nothing and says manual, with the version*) |
| `downloading` | progress | `downloading` | `percent` | held (*goes checking → downloading → ready…*) |
| `downloading` | downloaded | `ready` | the Update button | held (same test) |
| `checking`, `downloading` | it fails, the network goes | `error` | a sentence the person can act on; the raw message only in the log | held from `checking` (*says what the person can do, and never the raw message*; *turns a rejection that emitted no event into an error…*); from `downloading` not run |
| any but `checking`, `downloading` | an answer, progress, a failure | — | cannot happen: nothing is out | — |
| `ready` | Update (restart) | `installing`, then the app quits | what is pending written first (`flushPending`), the server stopped, then the install | held (*stops the server first, and only then quits and installs*; *waits for a slow server to stop…*); the install itself not run |
| `installing` | the install fails after the quit began | `error` | "The update could not be installed. Restart AnyDag and try again."; the server put back | held (*puts the server back, and says so, when the install fails after the quit began*); it reopens only the launch folder: **broken** #618 |
| `manual` | Update | `manual` | the release page opens; nothing quits | held (*opens the release page for the install, and quits nothing*) |
| `idle`, `checking`, `downloading`, `downgrade`, `error`, `installing` | Update | — | cannot happen: the button is drawn for `ready` and `manual` only, disabled while installing, and `install()` refuses | held for `idle` (*does nothing until an update is ready*) |
| `downgrade` | the person confirms it | `downloading` | one check that may go down, then the fetch | held (*the confirmed path turns allowDowngrade on for that one check…*) |
| any else | a confirm | as it is | ignored: only the version offered is taken | held (same test) |
| any | quit | — | the state is memory; the next launch starts `idle` | not run |

States of the server child: `starting`, `up`, `restarting` (a promise: read the open vaults, stop,
start, reopen), `down` (between a stop and a start), `failed` (a start that printed no port, or whose child went),
`quitting`. There is no `crashed`: an exit the app did not ask for **quits the app**, by design (*The
child's death ends the app*).

| From | Event | To | Expected | Result |
|---|---|---|---|---|
| `starting` | the port, and one `/api/health` | `up` | requests forwarded with the token | held (`test/desktop-launch.test.ts` *takes the port the child prints on stdout…*) |
| `starting` | slow, the child alive | `starting` | waited for, up to 60 s (300 s translated); after 1.5 s a window says the app is starting | held (`test/desktop-launch.test.ts` *waits for a slow child that is alive*, *gives a translated start far longer than a native one*) |
| `starting` | no port in the deadline, or the child exits | `failed` | the child stopped, and a dialog with the reason: *Try again* or *Quit* | held (`test/desktop-launch.test.ts` *fails a silent child at the deadline, and not before*, *fails at once when the child exits, long before the deadline*); the dialog not run |
| `starting`, in a restart | no port in the deadline, or the child exits | `failed` | said, with a next step: *Try again* or *Quit* | held (`test/desktop-launch.test.ts` *F-69: a server that never says its port is said, with its reason, and Try again starts it*) |
| `up` | the child exits, unasked | `quitting` | the app quits with it, by design | by design; not run |
| `starting`, in a launch or a restart | the spawn fails | `failed` | the reason, with *Try again* or *Quit* | held (`test/desktop-launch.test.ts` *fails at once when the child cannot be spawned*) |
| `up` | a request | `up` | forwarded | held (`test/desktop-forward.test.ts` *sends the path, the query, the method, the headers and the body…*) |
| `up`, `failed`, `down` | a restart (a key, a provider, a failed install) | `restarting` | the open vaults read, the server stopped and started, the vaults reopened | not run |
| `up` | a restart while the server is not answering | `restarting` | the vaults it had are reopened | **broken** #618 (only the launch folder) |
| `restarting` | the old child's exit, after the new one started | `restarting` | ignored: it is not the running child | **broken** #629 (the handler reads the new `child` and quits the app) |
| `restarting` | the new child's port | `up` | — | not run |
| `restarting` | a request | `restarting` | a 502 in the gap, normal once up | not run |
| `restarting` | another restart | `restarting` | joins the one running | not run |
| `down`, `failed` | a request | as it is | a 502 "the server is not answering": the stopped server's port is forgotten | not run (the forwarder's rejection is held by `test/desktop-forward.test.ts` *rejects when nothing is listening…*) |
| `down` | the stopped child's late exit | `down` | ignored: `child` is already null | not run |
| any but `quitting` | quit | `quitting` | stop, then exit | not run |
| `quitting` | an exit, a request, quit again | `quitting` | ignored: the app is leaving | not run |
| any | the page sees a 401 | — | cannot happen in the desktop: the shell adds the token on every request; the lost-server page is `anydag serve`'s (held by `test/server-lost.test.ts`) | — |

## The findings of these tables

Found by reading the code for the tables above (#832), and filed in the milestone *QA baseline*, each
naming its machine and promise. None has a test yet: each issue names the test that proves its fix,
and a model test that reaches the cell (#834, #835, or the next one) turns it into an `it.fails`
([`findings.md`](findings.md), *A counterexample* in [`README.md`](README.md)). Every other broken
cell above names an issue that was open before, or a finding of #834 or #835.

| ID | Machine | Promise | What breaks | Severity | Issue |
|---|---|---|---|---|---|
| F-60 | SM-SAVE | P6 | leaving a note, quiz or table whose save failed or is in conflict loses the text without a word | major | #923, fixed: the text is kept, said, and put back when the file is opened |
| F-61 | SM-TRASH | P7 | the trash notice's Undo says an entry is still in the trash when it is not | minor | #924 |
| F-62 | SM-TRASH | P6 | Empty trash deletes for good entries trashed after the page counted them | minor | #925, fixed: the page, the CLI and `trash_empty` send the ids they counted, and only those go |
| F-63 | SM-TABS | P6, P7 | a failed read or write of the kept tabs loses them without a word | minor | #929 |
| F-64 | SM-PANEL | P6 | a panel draft is dropped when the window closes or its item is deleted elsewhere | minor | #930, fixed: written on `pagehide` and before an update; a draft whose item is gone is said, with its words |
| F-65 | SM-PRACTICE | P6, P7 | one deleted quiz drops every practice answer in the batch, and the run says they went into Mistakes | minor | #931, fixed: the route records the rest and names the quiz in `gone`; each answer's promise says what became of it, and the end says what was not recorded |
| F-66 | SM-PRACTICE | P6 | answers being sent when the app restarts into an update or the page closes are lost | minor | #932, fixed: the batch out is a promise every way out waits for; `pagehide` sends the rest beside it, and every batch is `keepalive` |
| F-67 | SM-PRACTICE | P7 | a Mistakes run leaves out a quiz whose read failed without a word | minor | #933 |
| F-68 | SM-PRACTICE | P6 | a quiz's title changed elsewhere restarts the run and loses its answers | minor | #934, fixed: the quiz's run builds its questions from the text it started from and its name, not the listing's title or id |
| F-69 | SM-UPDATER | P7 | a server restart that never reports its port leaves the app open with no server and no word | minor | #935, fixed |
| F-70 | A | P5 | the Change with AI dialog stays open across a board switch and sends the new board's item | minor | #936 |
| F-71 | F | P7 | a failed read of the chat list is drawn as no chats yet | minor | #937 |

**Where the three editors differ** (Q7 of #814): SM-SAVE's per-editor columns. The quiz and the table
share `DocFileController` and break together (#583 and #584, both fixed, #606, #848, #849); the note's own copy of the
loop breaks in other cells (#450, #588 (fixed), #853, F-12 (fixed), F-13, F-14, F-15 (fixed)). Only F-16 (the note's fixed by #588) and F-60 (fixed, #923) broke all three. Every
difference is filed.
