# The state machines

> Sixteen, agreed on 6 December 2026 (#814). Ten are written down here; six are stubs that #832 fills.

A state machine is written as **states × events**, with every empty cell decided: a cell is a
transition, a refusal, or a stated "cannot happen". The silent cells (a word like *silent* below) are
where the defects live. A model or property test then drives the machine with random sequences of
events (check B2 of *The bar* in [`README.md`](README.md), property PR9, PR15, PR16 in
[`properties.md`](properties.md)).

**Test first** (Q8 of #814). Model-test the code as it is. Refactor a machine into explicit states only
where an open major lives in it (SM-SAVE, and the answer that lands where it was asked, P5). A model test
on today's code finds the bugs without moving them.

In the tables, **held** means a test ran the transition and it behaved; **broken** names the finding,
whose test is an `it.fails` until its issue is fixed ([`findings.md`](findings.md)); **not run** is a
transition no test here has reached. The results are as of `develop` at `cd328046`, with the fixes that
have landed since.

| Machine | What it is | Journeys | Phase | State |
|---|---|---|---|---|
| [SM-KIND](#sm-kind--what-a-note-is) | what a note is: note, task, event, project | J-CONVERT, J-PROJECTS | 1 | written |
| [SM-TASK](#sm-task--a-tasks-state-relations-and-number) | a task's state, number and relations | J-TASKS, J-PLAN | 1 | written |
| [SM-EVENT](#sm-event--an-event-and-its-series) | an event and its series | J-EVENTS | 1 | written |
| [SM-SAVE](#sm-save--a-document-open-edited-saved-in-conflict) | a document open, edited, saved, in conflict | J-NOTES, J-TABLES, J-QUIZZES | 1 | written |
| [SM-GRAMMAR](#sm-grammar--a-diagram-source-read-line-by-line) | a diagram source read line by line | J-DIAGRAM | 1 | written |
| [A](#a--a-rewrite-or-prompt-card) | a rewrite or prompt card | J-CANVAS, J-ASSIST | 1 | written |
| [B](#b--a-pointer-gesture) | a pointer gesture | J-CANVAS | 1 | written |
| [D](#d--the-coalescing-runner) | the coalescing runner | J-SEARCH | 1 | written |
| [F](#f--the-chat-page) | the chat page | J-ASSIST | 1 | written |
| [SM-SYNC](#sm-sync--the-sync-loop-and-devices-converging) | the sync loop and devices converging | J-SYNC | **2** | written |
| [SM-TABS](#the-stubs) | tabs and the open file | J-SHELL | 1 | stub |
| [SM-PANEL](#the-stubs) | the side panel | J-CANVAS, J-SHELL | 1 | stub |
| [SM-LOCK](#the-stubs) | the lock | J-LOCK | 1 | stub |
| [SM-TRASH](#the-stubs) | the trash | J-FILES | 1 | stub |
| [SM-PRACTICE](#the-stubs) | quiz practice | J-QUIZZES | 1 | stub |
| [SM-UPDATER](#the-stubs) | the desktop updater and the server child | J-DESKTOP | 1 | stub |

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
| a refused new event | — | what was typed is kept, and the page says what to change | **broken** #611 (the title is lost) |

## SM-SAVE — a document open, edited, saved, in conflict

Journeys: J-NOTES, J-TABLES, J-QUIZZES. `docs/architecture/notes.md`; *Every write carries a sha1
`base`*.

**One machine, one model test.** SM-DOC (notes and tables), machine E (the quiz and table page) and the
note editor's save were the same loop: load, edit, write with a base, retry, conflict. Three copies
drifted, and #583, #584 and #588 are each a copy that drifted (Q7 of #814). They are SM-SAVE now: one
machine and one model test (PR16, #834), run against each editor — the note's BlockNote, the table
page and the quiz page.

States: `loading`, `clean`, `dirty`, `writing`, `retrying`, `conflict`, `problem`, `limbo`.

| From | Event | To | Expected | Result |
|---|---|---|---|---|
| `loading` | 200 | `clean` | — | held |
| `loading` | 404, 5xx, no answer | `problem` | the one form, with *Try again* | not run |
| `problem` | try again | `loading` | — | not run |
| `clean` | change | `dirty` | — | held |
| `dirty` | 250 ms | `writing` | the write carries the base | held |
| `writing` | ok | `clean` | — | held |
| `writing` | ok, and typed meanwhile | `dirty` | what was typed is the next write | not run |
| `writing` | 5xx or network | `retrying` | what was typed is kept | not run |
| `retrying` | backoff | `writing` | — | not run |
| `writing` | 409, merge fails | `conflict` | both versions on screen | **broken** #584, #588 (edits dropped) |
| `writing` | 400, 404, 413 | `limbo` | the one form, what was typed kept | **broken** #583 (silent: the page stays as if saved) |
| `clean` | an outside write, the reload fails | `problem` | the one form | **broken** (silent) |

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

Journeys: J-CANVAS, J-ASSIST. `docs/architecture/prompt-cards.md`. Promise P5.

States: `idle`, `asking`, `running`, `refused`, `proposed`, `landed`, `rejected`.

| From | Event | To | Result |
|---|---|---|---|
| `idle` | the sparkle | `asking` | not run |
| `asking` | send | `running` | not run |
| `running` | send again | `running` (the first aborts) | not run |
| `running` | an error | `refused` | not run |
| `running` | a draft | `proposed` | **broken** #585, #586: an answer after a board switch lands on the new board |
| `refused` | retry | `running` | not run |
| `proposed` | accept, ok | `landed` | not run |
| `proposed` | accept, fails | `rejected` | not run |
| `rejected` | accept, ok | `landed` | not run |
| `landed` | — | `idle` | not run |
| `proposed` | Escape, or discard | `idle` | **silent**: the draft is dropped without a word |

## B — a pointer gesture

Journey: J-CANVAS. `docs/architecture/editing.md`, `editing-drag.md`.

States: `pressed`, `tap`, `dragging`, `dropped`, `cancelled`, `pinched`.

| From | Event | To | Result |
|---|---|---|---|
| `pressed` | pointer up | `tap` | not run |
| `pressed` | past the slop | `dragging` | not run |
| `dragging` | pointer up | `dropped` | not run |
| `dragging` | Escape | `cancelled` | not run |
| `dragging` | a pinch | `pinched` | not run |
| `dragging` | `pointercancel` | `dropped` | **silent**: it drops instead of cancelling |

## D — the coalescing runner

Journey: J-SEARCH, and the index and layout, which use it. One job at a time; an ask during a run is
folded into one more run.

States: `idle`, `running`, `queued`, `stopped`.

| From | Event | To | Result |
|---|---|---|---|
| `idle` | ask | `running` | not run |
| `running` | ask | `queued` | not run |
| `queued` | ask | `queued` (absorbed) | not run |
| `running` | done | `idle` | not run |
| `queued` | done | `running` (go again) | not run |
| `running` | stop | `stopped` | not run |

No bug found by reading it. Nothing drives it yet: it needs a model test to stay that way.

## F — the chat page

Journey: J-ASSIST. `docs/architecture/assistant.md`.

States: `loading`, `ready`, `missing`, `gone`.

| From | Event | To | Result |
|---|---|---|---|
| `loading` | read | `ready` | not run |
| `loading` | 404 | `missing` | not run |
| `ready` | deleted elsewhere | `gone` | not run |
| `gone` | another chat | `loading` | not run |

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

## The stubs

Six machines are named and sketched, and **#832 writes their transition tables**, from the code the
design refresh and the tasks and calendar work rewrote. A stub is not a promise that the machine is
right; it is the list of what #832 must decide. Each one's states and events below are the starting
point.

| Machine | Journey | States and events to decide | Why it is listed |
|---|---|---|---|
| **SM-TABS** | J-SHELL | open, switch, close, reopen; the file renamed or deleted under an open tab; tabs kept by the server across restarts | every "after a switch" major (P5) starts here |
| **SM-PANEL** | J-CANVAS, J-SHELL | closed, open on a selection, editing, a pending edit, the selection gone | #589 lives here |
| **SM-LOCK** | J-LOCK | unlocked, locked, a write arriving while locked, unlock | the lock has two layers and both must hold (`docs/architecture/lock.md`) |
| **SM-TRASH** | J-FILES | live, trashed, restored, a name taken on restore, emptied | held in part by the task sequences |
| **SM-PRACTICE** | J-QUIZZES | question, answered, revealed, next, mistakes kept | never tested |
| **SM-UPDATER** | J-DESKTOP | checking, downloading, ready, restarting; the server starting, up, crashed, restarted | #629 lives here |
