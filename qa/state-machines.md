# State machines

Small models of the stateful journeys, each from the product's docs (cited), with the transitions
and the illegal or unlikely sequences the tests in `qa/` drive. **Held** means a test ran it and it
behaved; **broken** names the finding; **not run** is a transition no test here reached.

## SM-KIND — what a note is (J-CONVERT)

`docs/architecture/tasks-projects-calendar.md` *Turn into*; `src/note/turn.ts`.

States: `note`, `task`, `event`, `project` (read off `kind:`; a `start:` moment with no kind reads as an event).

| From → to | Event | Guard / fill | Expected | Result |
|---|---|---|---|---|
| any → same | Turn into X on an X | — | the file unchanged | held (P3) |
| any → X | Turn into X | YAML reads | only the kind line and the fills change; body bytes kept; BOM first | held (P1, P4) |
| task → note → task | twice | task has `number:` and `state:` | byte for byte | held when `kind:` sits right above `number:`; **broken F-01b** otherwise |
| project → note → project | twice | app-made project | byte for byte | **broken F-01** (kind line comes back at the end) |
| any → note | Turn into a note | the block then holds only a comment, or the body opens with `---` | the rest stays frontmatter / body | **broken F-02, F-02b** |
| note → X | Turn into X | YAML does **not** read (`title: a: b`) | refused, or a real X | **broken F-03** (200, "Turned into a task", still a note) |
| task → project | Turn into a project | the task has sub-tasks | they become the project's tasks | not run |
| X → Y while another writer saved | stale `base` | — | 409 with the winner's text | not run here (existing `test/server/turn.test.ts`) |

## SM-TASK — a task's state, relations and number (J-TASKS, J-PLAN)

*The kind, the number, the seven states and who*, *Sub-tasks and blocked by*, *A week, a day*.

```
inbox ─┬─> backlog ─┬─> todo ─> in-progress ─> in-review ─> done
       └────────────┴──────────────────────────────────────> cancelled
(any state → any state is allowed; done and cancelled are "finished")
```

| Transition | Guard | Expected | Result |
|---|---|---|---|
| set state (one of seven, any case, `to-do`, `canceled`) | the note is a task, or a plain note (made a task) | written, logged | held (route sequences, 200 runs) |
| set state `doing`, `""` | — | 400, nothing written | held (I3) |
| first change to a task with no number | — | the vault's next number, never one given before | held (I1, also after trash and restore) |
| duplicate a task | — | the copy gets a new number | held (I1) |
| parent / blocked-by → a number that is not a task | — | 400 `no-task` | held |
| parent / blocked-by that closes a loop, one request | — | 400 `cycle`, in words | held (I2) |
| two parent / blocked-by requests at once that together close a loop | — | one refused | **broken F-04** (both 200) |
| plan a week that does not read (`soon`) | — | 400 | held |
| trash, then restore | — | same number back, no number reused | held |
| an action on a task that is not there | — | 404, nothing written | held |

## SM-EVENT — an event and its series (J-EVENTS)

*The calendar*, `src/note/repeat.ts`, `src/note/series.ts`.

States: `single`, `series` (`repeat:`), `series with skips`, `ended` (`until:`), and per date `occurrence | skipped | detached (a file of its own)`.

| Transition | Guard | Expected | Result |
|---|---|---|---|
| occurrences in a range | any rule, skips, until | the rule's dates, none skipped, none after until; two halves = the whole | held (O1, O2; 1,500 runs per property) |
| a timed series across a DST change | zones east and west | same wall clock; an hour a change skipped moves on | held (O3, O3b) |
| set end before start, `every 0 weeks`, `fortnightly`, a bad `until` or `skip` date, `tomorrow` | — | 400, nothing written | held |
| set `until` **before the start** | — | 400, or at least the first occurrence kept | **broken F-08** (200; on no day at all) |
| *this one* on a day the series is not on, or already moved | — | 400 | held |
| two *this one* moves of one day at once | — | one copy, the other 409 | held |
| *all*: series moved | — | until and skip move with it | not run |

## SM-DOC — a document open, edited, saved, in conflict (J-NOTES, J-TABLES)

`docs/architecture/notes.md`; *Every write carries a sha1 `base`*.

| Transition | Guard | Expected | Result |
|---|---|---|---|
| open → save untouched | any body (BOM, lists, fences, math, tables, callouts) | same bytes | held (N1) |
| edit one paragraph → save | — | that paragraph's bytes only (and a blank line next to it where it had none, by design) | held (N2) |
| two writers on different lines | `merge3` | both changes kept | held (N3) |
| open a note whose properties Obsidian emptied (`---\n---`) | — | an empty block, the body shown | **broken F-05** (text up to the next `---` rule hidden) |
| table: any op list naming what is not there | — | refused, no byte changed | held (T3) |
| table: add / move / remove rows and columns, type cells | — | ids kept, values read back, no diagnostics | held (T1, T2, T4); cells typed `<br>` or `\|` too (F-06, fixed #872) |
| table: delete the last column | — | refused, or the rows kept | **broken F-07** (every row deleted) |

## SM-SYNC — devices converging (J-SYNC)

`docs/architecture/sync.md`, `api/test/harness/world.ts` (the existing harness, run on new seeds).

Per device: `online | offline | dropped mid-request`; per file: `same | edited here | edited there | both | renamed | trashed`.

| Property (the harness's own) | Result on 1,150 fresh seeds |
|---|---|
| every vault ends with the same bytes | held |
| no token anybody wrote is missing from every file | held |
| no id carried twice, and no `dag:` link to an id nothing carries | **broken F-09** on 4 seeds (20170, 20259, 20590, 20633) |

## SM-GRAMMAR — a diagram source read line by line (J-BOARDS)

Not a state machine of the app, but the tokenizer's: `line`, `string`, `mono` (backtick), `newline`.

| Transition | Expected | Result |
|---|---|---|
| any generated source, 12 types | no throw; every diagnostic on a line of the source | held (G1, G2; 3,000 runs) |
| an edge to an id nothing declares | an error, not an invented card | held (G3) |
| an unclosed backtick at the end of a line | the line ends there | held since #870 (`E_UNTERMINATED_STRING` on its line; F-11 was the next line swallowed) |
