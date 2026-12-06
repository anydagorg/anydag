# QA findings — app workflows on `develop` (cd328046)

> **Progress (2026-12-06):** done. 11 findings (F-01…F-11), each with a test, each filed as its own
> issue (#815–#825). F-23…F-27 (#893, #895–#897, #902) came from the diagram, layout and core properties (#838). The screenshots the findings name, and the visual report built from them, are on
> the branch `qa/app-workflow-testing` (`qa/report/`); `qa/browser/` makes them again (README).

Built from a fresh `origin/develop` (`cd328046`, *feat(tasks): a list drawn as a board (#813)*):
`npm ci`, `npm run checks` green (324 files, 6,224 tests). Journeys are in [`workflows.md`](workflows.md),
the models in [`state-machines.md`](state-machines.md), how to run everything in [`README.md`](README.md).

**Severity:** *high* — data lost or corrupted in normal use; *medium* — wrong state, data hidden
or lost in a plausible case, or a failure the app reports as success; *low* — an edge case, or
bytes changed without changing meaning; *cosmetic* — words or looks only.

**Class** is one of: data loss or file corruption · wrong state or illegal transition allowed ·
async result on the wrong document or a swallowed failure · input coerced instead of refused ·
grammar edge case · layout or accessibility · cosmetic.

Every finding's test is an `it.fails` (`finding(…)` in `qa/finding.ts`): it passes while the bug is
there and turns red the day it is fixed. `QA_SHOW=1 npm run qa -- -t F-` runs them as plain tests
and prints what each got. When they were found no GitHub issue existed for any of them (searched
open and closed issues by the words of each; the related ones are named); each is now filed, and its
test names its issue.

## Summary table

| ID | Journey | Finding | Class | Severity | Issue |
|---|---|---|---|---|---|
| F-03 | J-CONVERT | *Turn into* a note whose frontmatter YAML does not read says "Turned into a task" and leaves a note | swallowed failure | medium | #815, fixed (#845) |
| F-05 | J-NOTES | A note whose properties Obsidian emptied (`---\n---`) hides its text up to the first `---` rule | data hidden (file corruption on read) | medium | #816 (#394, #460 are the BOM half) |
| F-07 | J-TABLES | Deleting a table's last column deletes every row; the confirm says only "and 2 values" | data loss | medium | #817, fixed (#844) |
| F-08 | J-EVENTS | An `until:` before the series starts is accepted, and the event then is on no day at all | input coerced instead of refused | medium | #818, fixed (#864) (#313 is the feature) |
| F-09 | J-SYNC | After renames on two devices, a document's id can be on no file: its `dag:` links dangle | data loss (references) | medium | #819 (#18 closed, a flake) |
| F-04 | J-TASKS | Two parent / blocked-by writes at once can make a loop the app refuses one at a time | illegal transition allowed | low | #820 |
| F-23 | J-BOARDS | A stray `}` in a `chart` or a `sequence` loops forever and runs the process out of memory | crash (a hang) | critical | #893 |
| F-26 | J-DIAGRAM | An edge from a card to its own group parses clean, then the layout throws and the item shows ELK's message | swallowed failure | major | #897 |
| F-11 | J-BOARDS | A stray backtick in a diagram swallows the next line; later errors land a line early | grammar edge case | low | #821 (#437, #442 are other cascades) |
| F-24 | J-DIAGRAM | A fork or join bar in an `activity` is drawn through a card between its branches | layout | low | #895 |
| F-25 | J-DIAGRAM | A timeline entry with a title past three lines is drawn under the entry in the next row | layout | low | #896 |
| F-27 | J-DIAGRAM | A chart too narrow for its bars draws the bars of neighbouring categories on top of each other | layout | low | #902 |
| F-02 | J-CONVERT | *Turn into a note* that empties the frontmatter turns a comment into a heading, or a body rule pair into frontmatter | file corruption | low | #822 |
| F-06 | J-TABLES | A cell typed with `<br>` or `\|` reads back changed | input coerced | low | #823 |
| F-01 | J-CONVERT | Turned into a note and back is not byte for byte for app-made projects, and for tasks written in another order | file bytes changed on save | low | #824 |
| F-10 | J-SHELL | On a phone, "All tasks · 3 open" counts tabs, and reads as three open tasks (there are four) | cosmetic | cosmetic | #825, fixed (#865) |

## Findings

### F-03 — *Turn into* on a note whose frontmatter does not read says it worked, and did not

- **Journey:** J-CONVERT (SM-KIND, note → task).
- **Steps:** a note `Budget Q1.md` holding `---\ntitle: Budget: Q1\n---\nNumbers for the first quarter.\n`
  (a colon in a title: YAML cannot read it; Obsidian writes such titles). Open it, ⋯ → *Turn into a task*.
- **Expected:** a task (the kind and state lines in readable frontmatter), or a refusal that says the
  properties cannot be read.
- **Actual:** the server writes `kind: task` and `state: inbox` into the unreadable block, answers
  200, and the page says *Turned into a task: Budget Q1 · Undo*. The file is still read as a note: no
  number is given, it is in no task list. The same for *an event* and *a project*.
- **Class / severity:** swallowed failure / medium — the app reports success for a change that did
  not happen, on a kind of file Obsidian users have.
- **Test:** `qa/server/turn.test.ts` › *F-03*, through the route (it was `qa/props/turn.test.ts`); browser: `qa/browser/journeys.mjs` (screenshots
  `j-f03-menu.png`, `j-f03-after.png`). Smallest: `turnInto("---\ntitle: Budget: Q1\n---\n", "task", ctx)` reads as `note`.
- **Where:** `server/routes/turn.ts` `turn()` writes whatever `turnInto` gives and never checks
  `kindNow(out) === to`; the page also does not say the frontmatter is unreadable.
- **Issue:** #815, fixed by #845; its test is now a plain one.

### F-05 — An emptied Obsidian properties block hides the text under it

- **Journey:** J-NOTES (SM-DOC, open).
- **Steps:** a note `---\n---\n# Meeting\nAgenda: budget\n\n---\n\nMore text after the rule.\n`
  (Obsidian leaves `---\n---` when every property is removed). Open it.
- **Expected:** an empty frontmatter block; the heading, the line and the rule shown.
- **Actual:** the editor shows only *More text after the rule.* `# Meeting` and `Agenda: budget`
  are read as frontmatter (`{Agenda: "budget"}`) and are not on screen; the note's properties say
  `Agenda: budget`. The bytes are still in the file, but a person cannot see or edit them, and a
  properties writer edits that block.
- **Class / severity:** data hidden (corruption on read) / medium.
- **Test:** `qa/props/front.test.ts` › *F-05*; screenshot `note-obsidian-1280.png`.
- **Where:** `BLOCK` in `src/note/front.ts` needs a line between the two `---` lines, so `---\n---`
  never matches as an empty block and the lazy match runs on to the next `---` line.
- **Issue:** #816.

### F-07 — Deleting a table's last column deletes every row

- **Journey:** J-TABLES (SM-DOC, table ops).
- **Steps:** a table with columns *Name*, *Stage* and two rows. Column menu → *Delete column…* →
  *Delete it and 2 values* on *Name*, then the same on *Stage*.
- **Expected:** the last column refused, or the rows kept (their ids are what links and agents name).
- **Actual:** *2 rows* becomes *0 rows* and *This tab has no columns yet.*; the confirm said only
  "Delete it and 2 values". Adding a column back gives an empty table. Through MCP or the CLI the
  same op list (`removeColumn` × 2) is accepted with `ok: true`.
- **Class / severity:** data loss / medium (whether the page's undo brings the rows back was not checked).
- **Test:** `qa/props/table-model.test.ts` › *F-07*; screenshots `j-f07-before.png`,
  `j-f07-confirm-last.png`, `j-f07-after.png`.
- **Where:** `removeColumn` in `src/table/write.ts` rewrites the grid with no columns, which writes no rows.
- **Issue:** #817, fixed by #844; its test is now a plain one.

### F-08 — An `until` before the start is accepted and the series vanishes

- **Journey:** J-EVENTS (SM-EVENT).
- **Steps:** a weekly event starting Mon 7 Dec 2026 09:00. `POST /__board/event {name, until: "2026-11-01"}`
  (what MCP `event_set` sends).
- **Expected:** 400, as an end before the start is; or at least the first occurrence kept.
- **Actual:** 200, `until: 2026-11-01` written, and the calendar shows the event on no day — not
  even Mon 7, its own start. The week said *09:00 Standup · Weekly* before and *Nothing yet* after.
- **Class / severity:** input coerced instead of refused / medium.
- **Test:** `qa/server/events.test.ts` › *F-08*; screenshots `j-f08-before.png`, `j-f08-after.png`.
- **Where:** `eventCheck` in `server/routes/docs.ts` checks end before start but not `until` before start.
- **Issue:** #818, fixed by #864; its test is now a plain one.

### F-09 — Sync: renames on two devices can leave a document's id on no file

- **Journey:** J-SYNC (SM-SYNC).
- **Steps:** the existing convergence harness on fresh seeds:
  `ANYDAG_API_SEEDS=1000 ANYDAG_API_SEED_FROM=20000 npx vitest run api/test/converge.test.ts -t "holds on"`.
  4 of 1,000 fail; each replays alone, deterministically: `ANYDAG_API_SEED=20633 npx vitest run api/test/converge.test.ts`
  (also 20170, 20259, 20590). Seeds 5000–5149 all passed.
- **Expected:** the harness's third rule: no `dag:` link to an id nothing carries unless a step deleted it.
- **Actual:** e.g. seed 20633: `notes/draft.md links dag:ctkekypksp, which no file carries`. Every
  failing seed has a rename of the file that carries the id — two devices renaming the same file
  while unwatched (20633: `log.md → notes/draft.md` on C, `log.md → plan.md` on A), or a case-only
  rename (20590: `notes/ideas.md → notes/Ideas.md`), or a rename, a trash and a re-create (20170,
  20259). The bytes converge and no token is lost; the link's target is.
- **Class / severity:** data loss (references) / medium — rare (0.4% of random schedules) but silent,
  and links break in every vault.
- **Test:** `qa/phase2/sync.test.ts` › *F-09*, the convergence harness on the four seeds above (the
  steps are printed on failure). Phase 2: out of the gate unless `QA_PHASE2=1` (README).
- **Issue:** #819 (#18, closed, was a flake of the same harness).

### F-04 — Two relation writes at once can close a loop

- **Journey:** J-TASKS (SM-TASK).
- **Steps:** tasks #1 and #2. At the same moment: `POST /__board/task/blocked-by {name: #1's, by: 2}`
  and `{name: #2's, by: 1}` (the same with `/task/parent`).
- **Expected:** one 200, one 400 `cycle` — what each gets when sent one after the other.
- **Actual:** both 200: #1 waits on #2 and #2 on #1 (or each is the other's parent).
- **Class / severity:** illegal transition allowed / low — reproduced every time in-process (the
  server's own routes, `app.request`); over HTTP against `npm run dev`, 0 of 20 tries, so it needs
  two writers inside one request's await (an agent and the page, two agents).
- **Test:** `qa/server/tasks-model.test.ts` › *F-04* (also with `ANYDAG_TEST_WATCH=1`).
- **Where:** `relate` in `server/routes/relations.ts` checks the loop against the listing read
  before its `recompute`, so the other write is not seen.
- **Issue:** #820.

### F-11 — A stray backtick swallows the next line of a diagram

- **Journey:** J-BOARDS.
- **Steps:** a `flow` fence `step a "A"` / `` ` `` / `step b "B"` / `a --> b`.
- **Expected:** an error on line 2; `b` declared; the edge drawn.
- **Actual:** `step b` is never declared, and the edge's `E_UNKNOWN_ID` is reported on line 3
  though the edge is on line 4; every later line number is one early. In `erd`, the entity under the
  backtick vanishes with only *unexpected text* on line 1.
- **Class / severity:** grammar edge case / low — agents write backticks.
- **Test:** `qa/props/grammar.test.ts` › *F-11*.
- **Where:** `src/dsl/tokenizer.ts` (the backtick run): it stops at `\n`, then `i++` steps over the
  newline without counting the line or emitting the statement's end.
- **Issue:** #821 (#437 and #442 are other cascades).

### F-23 — A stray `}` in a chart or a sequence never ends

- **Journey:** J-BOARDS.
- **Steps:** a `chart` fence holding the one line `}`; or a `sequence` fence `participant a "A"` / `}`.
- **Expected:** an `E_UNEXPECTED` on that line, and the rest of the source read.
- **Actual:** the parser never returns and pushes a diagnostic each time round until the process is out
  of memory (`FATAL ERROR: Ineffective mark-compacts near heap limit`). The other twelve answer in milliseconds.
- **Class / severity:** crash / critical — the page, the grammar worker and the MCP tools all parse a fence
  the moment it is saved.
- **Test:** `qa/props/grammar.test.ts` › *F-23*, in a worker with a time and a memory limit (`qa/isolated.ts`).
- **Where:** `Cursor.skipStatement()` in `src/dsl/tokenizer.ts` stops *at* a `}` at depth 0 for the brace
  dialects' block parsers; `parseChart` and `parseSequence` have no blocks, so their loop meets the same `}` again.
- **Issue:** #893.

### F-24 — A fork or join bar is drawn through a card between its branches

- **Journey:** J-DIAGRAM.
- **Steps:** an `activity` fence `action n0` / `action n1` / `fork n2` / `action n3` / `n2 --> n0` / `n2 --> n3`.
- **Expected:** no two boxes overlap (`nodeOverlaps` in `src/quality/` is "always zero").
- **Actual:** the bar is 6 × 256 at x 299 and `n1` is x 218…386 at the same height: the bar runs through it.
  A `join` with every card connected does the same.
- **Class / severity:** layout / low — the bar spans its branches and another card sits in their column.
- **Test:** `qa/props/layout.test.ts` › *F-24*.
- **Where:** `src/layout/lanes.ts` (around line 161): the bar's height comes from the cards it splits into or joins, once they are placed; nothing checks what else is inside that span.
- **Issue:** #895.

### F-25 — A long timeline title is drawn under the next row

- **Journey:** J-DIAGRAM.
- **Steps:** a `timeline` fence of two entries on 2025-01-01, the first with a 90-character title.
- **Expected:** the second card starts below the first.
- **Actual:** the first card is 169 px tall from y 0 and the second starts at y 128.
- **Class / severity:** layout / low.
- **Test:** `qa/props/layout.test.ts` › *F-25*.
- **Where:** `src/layout/timeline.ts` line 60: a new row starts at the previous row's top plus the height of the entry that *opens the new row*, not of the card above it.
- **Issue:** #896.

### F-26 — An edge from a card to its own group throws in the layout

- **Journey:** J-DIAGRAM.
- **Steps:** an `arch` fence `group g0 "Group" {` / `service n0 "A"` / `service n1 "B"` / `}` / `n0 --> g0`.
- **Expected:** the edge drawn, or a diagnostic and the edge left out.
- **Actual:** no diagnostic; `layoutGraph` rejects with ELK's `UnsupportedGraphException` and the item shows that message.
- **Class / severity:** swallowed failure / major — the diagram is not drawn.
- **Test:** `qa/props/layout.test.ts` › *F-26*.
- **Where:** `src/layout/elk.ts`, where a cross-boundary edge is hoisted to the nearest pair of sibling ancestors: when one end is the other's ancestor there is no such pair.
- **Issue:** #897.

### F-27 — A chart too narrow for its bars overlaps them

- **Journey:** J-DIAGRAM.
- **Steps:** a `bar` chart of 7 categories and 3 series, drawn in a 244 × 160 box; the legend is 128 px.
- **Expected:** no two bars overlap, at any size.
- **Actual:** the plot is 64 px wide, a bar is never under 1 px and the gap stays 4 px, so a group of three
  is wider than its slot: Q2's `s2` (x 58.21) and Q3's `s0` (x 57.36) overlap by 0.85 px.
- **Class / severity:** layout / low — an extreme size; whether so narrow a chart should draw is the maintainer's.
- **Test:** `qa/props/layout.test.ts` › *F-27*; found by the deep run (`QA_SEED=1367827286`, the 433rd case).
- **Issue:** #902.

### F-02 — *Turn into a note* that empties the block changes what the rest means

- **Journey:** J-CONVERT.
- **Steps:** (a) a task `---\nkind: task\n# from my template\n---\nBody\n` → *Turn into a note*;
  (b) a task `---\nkind: task\n---\n---\nkey: value\n---\nText\n` → *Turn into a note*.
- **Expected:** only the kind line goes.
- **Actual:** (a) the result `---\n# from my template\n---\nBody` is no longer frontmatter (YAML reads a
  lone comment as nothing), so the comment becomes a heading in the note; (b) the emptied block is
  removed and the body's own `---` pair becomes the frontmatter: `key: value` disappears from view.
- **Class / severity:** file corruption / low (needs a comment or a rule in that place).
- **Test:** `qa/props/turn.test.ts` › *F-02*, *F-02b* (found by P1/P4 on generated files).
- **Issue:** #822.

### F-06 — A cell typed with `<br>` or `\|` reads back changed

- **Journey:** J-TABLES.
- **Steps:** set a cell to `Use <br> for a break`, or to `C:\path \| not a pipe`.
- **Expected:** the text as typed.
- **Actual:** `Use ⏎ for a break` (a line break) and `C:\path | not a pipe` (the backslash gone).
- **Class / severity:** input coerced / low.
- **Test:** `qa/props/table-model.test.ts` › *F-06* (found by T1).
- **Where:** `cellSource` / `cellText` in `src/table/parse.ts` escape `|` and line breaks but not a
  literal `<br>` or backslash.
- **Issue:** #823.

### F-01 — Turned into a note and back is not always the same bytes

- **Journey:** J-CONVERT. The doc promises *a task turned into a note and back is the same file, byte for byte*.
- **Steps:** a project made by the app (`projectText`: `title`, `kind: project`, `state`, `target`) →
  *Turn into a note* → *Turn into a project*. Or a task written `kind`, `state`, `number` in that order.
  Or `kind: Task`.
- **Expected:** the same file.
- **Actual:** the kind line comes back at the end of the block (projects, and tasks whose `kind:` was
  not right above `number:`), and `Task` comes back `task`. Events are fine: they keep a `kind: note` line in place. Meaning
  is kept; a sync or `git diff` sees a change. Tasks the app made round-trip exactly (held by P2).
- **Class / severity:** file bytes changed on save / low.
- **Test:** `qa/props/turn.test.ts` › *F-01*, *F-01b*.
- **Where:** `withKind` in `src/note/turn.ts` puts a returning kind line above `number:` or at the end.
- **Issue:** #824.

### F-10 — "3 open" on a phone counts tabs, beside "All tasks"

- **Journey:** J-SHELL, at 390 px.
- **Steps:** open All tasks on a phone-width window with three tabs open.
- **Expected:** a count that says what it counts.
- **Actual:** the header reads **All tasks 3 open**; the list under it has four open tasks. The
  number is the window's folded tabs (`WindowRow`, `{count} open`).
- **Class / severity:** cosmetic.
- **Test:** `qa/ui/window-row.test.ts` › *F-10*; screenshot `tasks-all-390.png` (from
  `qa/browser/survey.mjs`).
- **Issue:** #825, fixed by #865; its test is now a plain one.

## Also seen (not new, or not a bug)

- **#452 may be stale:** axe found **no** critical or serious violation on any of 19 pages at 1280 px,
  Calendar and Tasks included (`qa/report/survey.json`). Worth re-checking before working it.
- **#564** (the logs question cuts off "Never your files or names") is still visible (`j-f07-after.png`).
- A hand-written task whose `week:` and `day:` disagree is listed in two weeks (seeded by me, not a
  state the app writes: the plan route takes the day off when the week does not hold it).
- Over HTTP the server serialised the F-04 race in 20 of 20 tries; the in-process race is real but
  narrow.

## Summary

**Covered.** 16 of 21 journeys: file formats for notes, tasks, events, projects and tables (the
`turnInto` writers, the note editor's span map and `merge3`, table ops, the frontmatter reader);
the task state machine, relations, numbers, planning and trash through the real routes; repeats
and occurrences against an independent walk, across DST; event inputs; the grammars of 12 diagram
types; sync convergence on 1,150 new seeds; 19 pages at two widths in a real browser with axe and
console checks; four findings driven in the UI with before and after screenshots.

**Not covered.** Kept views (J-VIEWS), other calendars (J-CALENDARS), tags (J-TAGS), quizzes
(J-QUIZZES), the Assistant and models (J-ASSIST, needs a model login); the board canvas's gestures,
layout and export; the desktop shell; reminders firing; multi-vault; the e2e suite in Docker (CI
runs it on every merge).

**Which method found the most per hour.**

| Method | Time (about) | Findings | Per hour |
|---|---|---|---|
| Running the existing sync harness on new seeds | 0.25 h | 1 (F-09) | 4 |
| Grammar fuzzing (G1–G3) | 0.3 h | 1 (F-11) | 3 |
| Property tests on file formats and pure writers (turn, front, table ops, note body, series) | 2 h | 6 (F-01, F-02, F-03, F-05, F-06, F-07) | 3 |
| Route-level tests and model-based sequences | 1.25 h | 2 (F-04, F-08) | 1.6 |
| The app in a browser (survey + journeys) | 1.25 h | 1 new (F-10); confirmed F-03, F-05, F-07, F-08 visibly | 0.8 new |

Property tests on the pure writers paid most for the work, with the existing harnesses run on new
seeds close behind for almost no work. The browser found little that was new but turned four
findings into something a person can see.

**What to add next.** (1) Run the convergence harness on 10,000 seeds nightly and shrink F-09 to
its smallest schedule. (2) Point the table model at quizzes (`applyQuizOps`) and at kept views and
tags, the journeys with no test. (3) A generated-file round trip through the store (`/__board/put`
and back) for every kind, with BOM and CRLF, to hold *what the store writes is LF with no BOM* and
*opening writes nothing*. (4) Concurrency as a property: two random route calls at once against the
in-process server, checking the same invariants (it found F-04 in minutes). (5) A refusal sweep: every
route given each field's wrong type and out-of-range value (it found F-08; #425 and #556 are the same family).
