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
| F-90 | J-DIAGRAM | A group nested in a group of its own id, with an edge into it, loops the layout for ever | crash (a hang) | critical | #980, fixed (#980's PR) |
| F-91 | J-DIAGRAM | A card and a group with one id parse clean, then the layout throws | swallowed failure | major | #981, fixed (#980's PR) |
| F-32 | J-BOARDS | A move by position (`md-1` after `md-2`, cards with no `#id`) lands the card after the wrong one | wrong state | major | #901, fixed (#901's PR) |
| F-30 | J-FILES | Redo does nothing after Undo on a file with CRLF or a byte-order mark | wrong state | minor | #899 |
| F-31 | J-VAULT | The first listing of a vault with a duplicated id rewrites a file: opening writes | file bytes changed on open | minor | #900, fixed |
| F-03 | J-CONVERT | *Turn into* a note whose frontmatter YAML does not read says "Turned into a task" and leaves a note | swallowed failure | medium | #815, fixed (#845) |
| F-05 | J-NOTES | A note whose properties Obsidian emptied (`---\n---`) hides its text up to the first `---` rule | data hidden (file corruption on read) | medium | #816, fixed (#867) (#394, #460 are the BOM half) |
| F-07 | J-TABLES | Deleting a table's last column deletes every row; the confirm says only "and 2 values" | data loss | medium | #817, fixed (#844) |
| F-08 | J-EVENTS | An `until:` before the series starts is accepted, and the event then is on no day at all | input coerced instead of refused | medium | #818, fixed (#864) (#313 is the feature) |
| F-09 | J-SYNC | After renames on two devices, a document's id can be on no file: its `dag:` links dangle | data loss (references) | medium | #819 (#18 closed, a flake) |
| F-04 | J-TASKS | Two parent / blocked-by writes at once can make a loop the app refuses one at a time | illegal transition allowed | low | #820, fixed (#869) |
| F-11 | J-DIAGRAM | A stray backtick in a diagram swallows the next line; later errors land a line early | grammar edge case | low | #821, fixed (#870) (#437, #442 are other cascades) |
| F-02 | J-CONVERT | *Turn into a note* that empties the frontmatter turns a comment into a heading, or a body rule pair into frontmatter | file corruption | low | #822, fixed (#871) |
| F-06 | J-TABLES | A cell typed with `<br>` or `\|` reads back changed | input coerced | low | #823, fixed (#872) |
| F-01 | J-CONVERT | Turned into a note and back is not byte for byte for app-made projects, and for tasks written in another order | file bytes changed on save | low | #824, fixed (#919) |
| F-10 | J-SHELL | On a phone, "All tasks · 3 open" counts tabs, and reads as three open tasks (there are four) | cosmetic | cosmetic | #825, fixed (#865) |
| F-18 | J-BOARDS | A *Change with AI* answered after a board switch is proposed on the new board's item with the same id, and Accept writes it there | async result on the wrong document | high | #585 (found again by PR15), fixed (#972) |
| F-19 | J-BOARDS | A prompt card's Generate answered after a board switch replaces the new board's card with the same id | async result on the wrong document | high | #586 (found again by PR15), fixed (#974) |
| F-20 | J-BOARDS | A write answered after a board switch is adopted under the new name: the page on B holds A's text and base | async result on the wrong document | high | #587 (found again by PR15), fixed (#970) |
| F-21 | J-BOARDS | A panel edit still pending when the board changes is written onto the board switched to | async result on the wrong document | high | #589 (found again by PR15), fixed (#971) |
| F-22 | J-BOARDS | An edit made while the next board loads is sent to it with the old board's base, rebased, and written into it | async result on the wrong document | high | #882, fixed (#970) |
| F-12 | J-NOTES | What is typed into a note while a save that merges is out is dropped by the merge's `adopt` | data loss | major | #884, fixed (#884's PR): folded onto the merge with `merge3` and saved next, or asked |
| F-15 | J-NOTES | After a save that failed and is not retried, an outside write replaces the note's unsaved text | data loss | major | #887 (#588 is the conflict state), fixed (#887's PR): the write is not adopted over text no save has written; the page saves, and the 409 merges or asks |
| F-16 | J-NOTES, J-TABLES, J-QUIZZES | *Use theirs* shows the file as it was at the conflict, not as it is now, and says nothing | wrong state | minor | #888; the note's fixed (#588's PR): an outside write while it asks moves the question's theirs |
| F-13 | J-NOTES | A note whose re-read after an outside write fails keeps the old text without a word | swallowed failure | minor | #885 (#606 is the quiz's opposite) |
| F-14 | J-NOTES | A save that lands through the merge leaves "could not be saved" up | wrong state | minor | #886 |
| F-101 | J-NOTES | An outside write just after *Use theirs* or *Keep mine*, while the typing's debounce stands, is skipped: the note says "saved" over older text | wrong state | minor | #1103, fixed (#1105's PR): the question drops the debounce |
| F-102 | J-NOTES | While a note asks after a failed fold, the typing's debounce writes *mine* over the other writer's line, and *Use theirs* says "saved" over a file without it | data loss | major | #1105, fixed (#1105's PR): no write goes while the page asks |
| F-17 | J-NOTES, J-EVENTS | The note's save loop and the event row run only inside React components, out of a Node test's reach | testability | minor | #889 |
| F-23 | J-DIAGRAM | A stray `}` in a `chart` or a `sequence` loops forever and runs the process out of memory | crash (a hang) | critical | #893, fixed (#969) |
| F-26 | J-DIAGRAM | An edge from a card to its own group parses clean, then the layout throws and the item shows ELK's message | swallowed failure | major | #897, fixed (#897's PR) |
| F-24 | J-DIAGRAM | A fork or join bar in an `activity` is drawn through a card between its branches | layout | low | #895 |
| F-25 | J-DIAGRAM | A timeline entry with a title past three lines is drawn under the entry in the next row | layout | low | #896 |
| F-27 | J-DIAGRAM | A chart too narrow for its bars draws the bars of neighbouring categories on top of each other | layout | low | #902 |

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

- **Journey:** J-NOTES (SM-SAVE, open).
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
- **Issue:** #816, fixed by #867; its test is now a plain one.

### F-07 — Deleting a table's last column deletes every row

- **Journey:** J-TABLES (SM-SAVE, table ops).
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
- **Issue:** #820, fixed by #869 (a vault's relation writes run one after the other, and the walk
  reads each task on the chain from its file); its test is now a plain one.

### F-11 — A stray backtick swallows the next line of a diagram

- **Journey:** J-DIAGRAM.
- **Steps:** a `flow` fence `step a "A"` / `` ` `` / `step b "B"` / `a --> b`.
- **Expected:** an error on line 2; `b` declared; the edge drawn.
- **Actual:** `step b` is never declared, and the edge's `E_UNKNOWN_ID` is reported on line 3
  though the edge is on line 4; every later line number is one early. In `erd`, the entity under the
  backtick vanishes with only *unexpected text* on line 1.
- **Class / severity:** grammar edge case / low — agents write backticks.
- **Test:** `qa/props/grammar.test.ts` › *F-11*.
- **Where:** `src/dsl/tokenizer.ts` (the backtick run): it stops at `\n`, then `i++` steps over the
  newline without counting the line or emitting the statement's end.
- **Issue:** #821, fixed by #870 (an unclosed backtick ends at its line and reports `E_UNTERMINATED_STRING`); its test is now a plain one. #437 and #442 are other cascades.

### F-23 — A stray `}` in a chart or a sequence never ends

- **Journey:** J-DIAGRAM.
- **Steps:** a `chart` fence holding the one line `}`; or a `sequence` fence `participant a "A"` / `}`.
- **Expected:** an `E_UNEXPECTED` on that line, and the rest of the source read.
- **Actual:** the parser never returns and pushes a diagnostic each time round until the process is out
  of memory (`FATAL ERROR: Ineffective mark-compacts near heap limit`). The other twelve answer in milliseconds.
- **Class / severity:** crash / critical — the page, the grammar worker and the MCP tools all parse a fence
  the moment it is saved.
- **Test:** `qa/props/grammar.test.ts` › *F-23*, in a worker with a time and a memory limit (`qa/isolated.ts`).
- **Where:** `Cursor.skipStatement()` in `src/dsl/tokenizer.ts` stops *at* a `}` at depth 0 for the brace
  dialects' block parsers; `parseChart` and `parseSequence` have no blocks, so their loop meets the same `}` again.
- **Issue:** #893, fixed by #969 (`skipStatement(stopAtBrace)`: `chart` and `sequence` pass `false`, so the brace is skipped with its statement and reported as `E_UNEXPECTED`); its test is now a plain one, and G1–G3 take `}`.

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
- **Issue:** #897, fixed by its pull request: the parser says `E_OWN_GROUP` on the line, and the layout leaves the edge
  out. F-26 is a plain test, and L0–L3 write the case instead of skipping it.

### F-90 — A group nested in a group of its own id hangs the layout

- **Journey:** J-DIAGRAM (found while fixing #897).
- **Steps:** an `arch` fence `group a "A" {` / `group a "A2" {` / `service x` / `}` / `}` / `service y` / `y --> x`.
- **Expected:** a diagnostic and the rest drawn. **Actual:** no diagnostic, the inner group is its own parent, and `layoutGraph` never returns: the page freezes.
- **Class / severity:** crash (a hang) / critical.
- **Test:** `qa/props/layout.test.ts` › *F-90*, asked of the parse so that it does not hang.
- **Where:** `chainOf` in `src/layout/elk.ts`; `parseGroup` takes an id already taken (#446).
- **Issue:** #980, fixed by its pull request: a group with a taken id is `E_DUPLICATE_ID` and its cards stay in the group
  around it, and `chainOf` and `inside` are bounded. F-90 is a plain test that lays the case out.

### F-91 — A card and a group with one id throw in the layout

- **Journey:** J-DIAGRAM (found while fixing #897).
- **Steps:** an `arch` fence `group a "A" {` / `service x` / `}` / `service a` / `x --> a`.
- **Expected:** a diagnostic, or the edge drawn. **Actual:** no diagnostic; `layoutGraph` rejects with ELK's `UnsupportedGraphException`.
- **Class / severity:** swallowed failure / major.
- **Test:** `qa/props/layout.test.ts` › *F-91*.
- **Where:** `src/layout/elk.ts` keys cards and groups by id in one map; no duplicate check between the two (#446).
- **Issue:** #981, fixed with #980: cards and groups are one namespace, and the later declaration is `E_DUPLICATE_ID`.
  F-91 is a plain test.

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
- **Where:** `toNote` in `src/note/turn.ts` took the kind line out whatever the rest then read as.
- **Issue:** #822, fixed by #871: where taking the line out would change the body, it is rewritten
  `kind: note` and the block stays one. Its tests are now plain ones; F-02b holds that `key` is not
  read and the body is the same bytes, since the block now reads `{kind: "note"}`.

### F-06 — A cell typed with `<br>` or `\|` reads back changed

- **Journey:** J-TABLES.
- **Steps:** set a cell to `Use <br> for a break`, or to `C:\path \| not a pipe`.
- **Expected:** the text as typed.
- **Actual:** `Use ⏎ for a break` (a line break) and `C:\path | not a pipe` (the backslash gone).
- **Class / severity:** input coerced / low.
- **Test:** `qa/props/table-model.test.ts` › *F-06* (found by T1); T1's values now include `<br>`, `\|` and a backslash before a break.
- **Where:** `cellSource` / `cellText` in `src/table/parse.ts` escape `|` and line breaks but not a
  literal `<br>` or backslash.
- **Issue:** #823, fixed by #872; its test is now a plain one. A literal `<br>` is written `\<br>`, and `spec/table.md` (*Cells*) holds the rule. The `\|` half was the test's own second `cellText` over `Row.cells`; the writer already round-tripped it.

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
- **Issue:** #824, fixed by #919: a kind line that comes back goes above `number:`, else above `state:`
  (where `projectText` puts it), else at the end; into a note, it is taken out only when `withKind` would
  put it back as the same bytes, and otherwise says `kind: note` where it was; a one-word kind line changes
  only its word, in the case it was written in (`kind: Task` ↔ `kind: Note`). F-01 and F-01b are plain
  tests, and P2b holds the round trip for every kind, its lines in any order, its kind spelled `task`,
  `Task` or `TASK`. An event written before #735, with no kind line, still comes back with `kind: event`.

### F-32 — A move by position lands after the wrong card

- **Journey:** J-BOARDS (property PR13, #836).
- **Steps:** a board of three cards with no `#id` (`md-1`, `md-2`, `md-3`); `move: { after: "md-2" }` on `md-1`.
- **Expected:** B, A, C. **Actual:** B, C, A: the target is looked up after the card was taken out.
- **Class / severity:** wrong state / major — agent-written boards usually have no ids.
- **Test:** `qa/props/files.test.ts` › *F-32*.
- **Issue:** #901, fixed by its pull request: a move finds both its cards before it cuts, and follows them through
  the patch's other writes. F-32 is a plain test, PR13 moves cards with no `#id`, and *a move lands where its ids
  said* holds the order after several moves and removes.

### F-30 — Redo does nothing after Undo on a file with CRLF or a byte-order mark

- **Journey:** J-FILES (PR17a, #836).
- **Steps:** a board written with CRLF and a BOM; edit a card; undo (the version put back is stored canonical: LF, no mark); redo.
- **Expected:** the edit comes back. **Actual:** `History.redo` finds a version it never saw, clears both stacks and answers `null`.
- **Class / severity:** wrong state / minor.
- **Test:** `qa/server/history.test.ts` › *F-30*; PR17a's redo loop is held to canonical originals.
- **Issue:** #899.

### F-31 — The first listing of a vault with a duplicated id rewrites a file

- **Journey:** J-VAULT (PR11, #836).
- **Steps:** two notes with `id: 0123456789` (a copy made in a file manager); open the vault, list it.
- **Expected:** no file of the person's changes. **Actual:** the copy gets a new id, written into it, on the first listing.
- **Class / severity:** file bytes changed on open / minor. It also makes a listing before and after a rebuilt index differ (a task's `changed`), which PR21 would otherwise report.
- **Test:** `qa/server/opening.test.ts` › *F-31*; the generator's `copies` option makes such vaults, and PR11a and PR11b turn it on.
- **Issue:** #900, fixed: the copy's new id is the index's until something links it; a vault that syncs still writes it.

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

### F-12 to F-17 — the save loop (SM-SAVE, #834)

Found by `qa/props/save-model.test.ts`, the model of SM-SAVE (see `README.md`, *SM-SAVE*), each the case
fast-check shrank to, replayed literally in the file's `findings` block; the issues carry the steps,
the cause and the test. The model also found four bugs filed before it: #583 and #584 (quiz and
table), #588 and #450 (note); their replays are there too. #583 and #584 are fixed (#583's PR): a quiz's or
table's save refused 404, or the feed's delete with a change pending, keeps what was typed on screen, read only,
with *Restore*, and saves it when the file is back; any other 4xx says the change was not saved; and the form
draws what is typed while it asks. #450 is fixed by #853 (a note's save that
meets the file gone no longer replaces the deleted notice), and its replay is a plain test. F-12 is fixed (#884): what
was typed while the merging save was out is folded onto the merge and saved next, and a conflict's *mine* is the
editor as it is when the 409 answers; both replays are plain tests. #588 is fixed: an outside write while a note asks moves the question's *theirs* and never the editor, and
*Keep mine* writes over the newest file; that also fixes F-16 for the note. F-15 is fixed (#887): an outside write that lands while the editor holds text no
save has written is not adopted; the page saves, and the save merges with it or asks. #611 does not reproduce: #809 replaced
the New event card with the event row, which keeps its words and says why.

### F-18 to F-22 — a reply lands on the board switched to (PR15)

Found by PR15's model test (#835), which runs the page's board and tab stores in Node with
fast-check's scheduler choosing the order the answers come back (`qa/ui/page.ts`). F-18 to F-21 are
the four majors filed by reading the code (#585, #586, #587, #589), each found again by the model
rather than written by hand. F-22 is new. All five are one class: nothing a request carries names its
document, and each answer, or pending edit, is resolved against whatever the page holds when it
arrives. *Where a board's identity lives* in [`README.md`](README.md) says where each one is held.

- **Journey:** J-BOARDS, with a board opened in the tab in front (SM-TABS) while something is in
  flight. Boards A, B and C each have `#svc` (a diagram), `#ask` (a prompt card) and `#pic` (an
  image), and every text carries a tag naming its board, so a wrong landing is a byte check.
- **Steps (shrunk by the model, at `QA_SEED=827`):**
  - **F-18:** A drawn; C opened; *Change with AI* on `#svc` while A is still drawn; C's read
    answers, then the model's; Accept. C's `#svc` gets A's draft.
  - **F-19:** Generate on A's `#ask`; B opened; B's read answers, then the model's. B's `#ask` is
    replaced by the diagram A's prompt asked for.
  - **F-20:** two moves of A's `#svc` queued; B opened. The answers come back in turn: the first
    move's, B's read, then the second move's 409 (it carried B's base, the version the page held by
    then) and its retry. Each is adopted under A's name while the page is on B.
  - **F-21:** a word typed in A's `#pic` panel; B opened before the debounce; B's read answers. The
    panel lets go and flushes through B's handle, so B's `#pic` gets A's words.
  - **F-22:** B opened; A, still drawn while B loads, has `#svc` moved. The move goes to B with A's
    base, the 409 hands back B's text, and the rebased move lands on B's `#svc`.
- **Expected:** a reply changes only the file it was asked for, through a write with that file's
  base. A reply for a board no longer open is dropped with a word, or applied to that board on disk.
- **Class / severity:** async result on the wrong document / high: one board's content written
  into another's file, or drawn under its name, in an everyday switch.
- **Test:** `qa/ui/reply.test.ts` › *F-18* … *F-22*, each the model's shrunk case replayed with
  `fc.schedulerFor`, now plain tests. The property *PR15* ran with a board switch in the tab in front
  settled first until they were fixed; it now runs every switch as it comes.
- **Where:** `src/App.tsx` (the rewrite's controller and preview, F-18); `src/render/PromptItem.tsx`
  (aborts on unmount only, F-19); `src/board/useBoard.ts` (`send` adopts under its captured name, F-20,
  and `held` outlives a name change, F-22); `src/edit/Inspector.tsx` (`{ id, body }`, flushed through
  the newest handle, F-21).
- **Issues:** #585, #586, #587, #589, #882. #883 is the seam the model could not reach: the
  rewrite's state lives only in `App.tsx`, so the model runs a transcription of it.
- **Fixed:** F-20 (#587) and F-22 (#882) by #970: a `Doc` (`useBoard.ts`) is the board a write is
  about. A write takes the one it was queued on and goes to that board with that board's base, and
  its answer is drawn, and handed back for an undo entry, only while that board is still the page's.
  Their tests are plain ones. The model's first shrink of F-19 let the model answer before B's read,
  which was F-22's case; it is a plain test beside F-22's, and F-19 replays the order its issue names.
- **Fixed:** F-21 (#589) by #971: the panel's pending edit carries the `Doc` it was typed on, and its
  flush goes there; an `md` card's in-place text does the same. Its test is a plain one.
- **Fixed:** F-18 (#585) by #972: a board switch aborts the rewrite still out, and Accept carries the
  `Doc` it was asked on, so `applyRewrite` refuses on another board. Its test is a plain one.
- **Fixed:** F-19 (#586) by #974: a live prompt card is keyed by its board, so the one on the board
  left unmounts and takes its Generate with it, its text is written to the board it was typed on,
  and an answer is put down only on the board it was asked on. Its test is a plain one, and PR15's
  property no longer settles a board switch first (`settled` is gone from `page.ts`).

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

## Route properties (#837)

Found by PR14, PR18 and PR19 over every write route in `docs/api/local.openapi.json`
(`qa/server/stale.test.ts`, `refuse.test.ts`, `mcp.test.ts`) on `develop` at `70e8fb5e`. Numbered from
F-40 because other branches were taking numbers from F-12 up at the same time. PR19 (MCP does what
the page does) found F-48.

| ID | Property | Finding | Class | Severity | Issue |
|---|---|---|---|---|---|
| F-40 | PR14 | Two writes to an event at once under one base both land | wrong state allowed | medium | #907, fixed (#907's PR) |
| F-41 | PR14 | Two renames of a project at once leave its tasks naming a title it no longer has | data hidden | medium | #908 |
| F-42 | PR14 | A copy made while its folder moves or goes answers 404, and is made | a failure reported for a success | low | #909 |
| F-43 | PR18 | A body field of the wrong type is read as text and written with (`name: false` makes `false.md`) | input coerced instead of refused | medium | #910, fixed (#990): a field of a type its schema does not take is a 400 naming it, on every route (#425, #556 the same cause) |
| F-44 | PR18 | A name left out of a body is a 404 for `` or `[object Object]`, not a 400 | input coerced instead of refused | low | #911 |
| F-45 | PR18 | Five routes answer a 400 their OpenAPI row does not list | wrong contract | low | #912, fixed (#990): every row that reads a JSON body lists its 400 |
| F-46 | PR18 | A vault path too long for the disk is a 500 | swallowed failure | low | #913, fixed (#913's PR): a 400, *that path is too long*, with nothing opened or made |
| F-47 | PR18 | A folder made where a file is, or a name through a file, is a 500 | swallowed failure | low | #914, fixed (#914's PR): refused in words, naming the file, with nothing written |
| F-48 | PR19 | A task set to a project no note has: the route writes it, `task_set` refuses it | wrong state allowed | low | #918 |
| F-100 | PR18 | A name that is a key of `Object.prototype` (`valueOf`) is a 500 on `retitle` and `project/rename` | swallowed failure | low | #988, fixed (#988's PR): the listing's maps by name have no prototype |
| F-72 | SM-SAVE | *Keep mine* on a note's conflict whose file was then deleted leaves it failed for good, not saying the file is gone | wrong state | minor | #961, fixed (#961's PR): a 404 on *Keep mine* is the file gone, and "failed" never covers "deleted" |
| F-69 | SM-UPDATER | a server restart that never reports its port leaves the app open on the stopped server's port, with no word | swallowed failure | minor | #935, fixed (#935's PR): the person is asked *Try again* or *Quit*, and the port is forgotten |

### F-40 — Two writes to an event at once under one base both land

- **Steps:** `Events/e.md`, a series; at once, `POST /__board/event {name, where: "Room 9", base}` and `{name, remind: "30m", base}`, one `base`.
- **Expected:** 200 and 409, the 409 with the first's text. **Actual:** 200 and 200. The same with any other based write to the file at once.
- **Where:** `server/routes/docs.ts`, `/__board/event`: `base` is checked once, then the write goes through `recompute`, which redoes it on the text there by then.
- **Test:** `qa/server/stale.test.ts` › *F-40*, a plain test now, and PR14 runs the pair. **Issue:** #907, fixed: a based event write is one conditional write (`writeEdit`, `server/http.ts`), never redone; an occurrence refused the same way carries the series' text.

### F-41 — Two renames of a project at once leave its tasks out of it

- **Steps:** `Projects/Launch.md` and a task with `project: Launch`; at once, two retitles of the project (or `project/rename`).
- **Expected:** the task names the title the project ends with. **Actual:** the task names the first title; the project has the second.
- **Where:** each rename rejoins the tasks from the title it read; the second finds none under `Launch`.
- **Test:** `qa/server/stale.test.ts` › *F-41*; kept out of the PR14 run (`projectRace`). **Issue:** #908.

### F-42 — A copy made while its folder moves says it failed, and is made

- **Steps:** `Tasks/t.md`; at once, `rmdir Tasks` (recursive) or `mvdir Tasks → Done`, and `duplicate Tasks/t → Tasks/t-copy`.
- **Expected:** 200, or a refusal and no copy. **Actual:** 404 "no note `Tasks/t-copy`"; the copy is in the trash, or at `Done/t-copy.md`.
- **Where:** `/__board/duplicate` reads the copy back after writing it; the folder moved in between.
- **Test:** `qa/server/stale.test.ts` › *F-42*; kept out of the PR14 run (`copyRace`). **Issue:** #909.

### F-43 — A body field of the wrong type is read as text and written with

- **Steps:** `create {name: false}` makes `false.md`; `rename {to: []}` renames to `Untitled`; `rename {name: ["Notes/a"]}` renames `Notes/a`; `mkdir {name: false}`. Other fields are dropped (`follow: 0`, `forget: []`, `x: []`, `kind: null`).
- **Expected:** a 400 naming the field, nothing written. **Actual:** 200, and the file written as the coerced value says.
- **Where:** `server/schema/fields.ts` declares these fields `kept`, so `bodyAs` does not check them; handlers read them with `str()`/`String()`.
- **Test:** `qa/server/refuse.test.ts` › *F-43*; the PR18 run lets a wrong-typed field be taken, but never with a 5xx, and a refusal must write nothing. **Issue:** #910.
- **Fixed** (#990): `body` checks every field's JSON type against its schema before a reader or a handler sees it, and refuses with a 400 that names it (`` `to` is a string, not a number ``). F-43 is a plain test with #425's and #556's cases; the PR18 run asks a 400 naming the field of every wrong-typed one, and a sweep sends every field of every write route as each type it does not take.

### F-44 — A name left out of a body is a 404 for ``, not a 400

- **Steps:** `delete {kind: "board"}` → 404 "no board ``"; `task/log {name: {}}` → 404 "no note `[object Object]`"; on about twenty routes.
- **Expected:** a 400 naming the field. **Actual:** a 404 naming a document. Nothing written.
- **Where:** as F-43. A name of the wrong type (`{name: {}}`) is a 400 since F-43's fix; a name left out is still read as `""`.
- **Test:** `qa/server/refuse.test.ts` › *F-44*; the PR18 run lets a left-out name be a 404 (`NAMING`). **Issue:** #911.

### F-45 — Five routes answer a 400 their OpenAPI row does not list

- **Steps:** a body of `{` (or `[]`, `null`, `42`) to `trash/restore`, `trash/delete`, `components/delete`, `calendars/read`, `calendars/remove`.
- **Expected:** the 400 in each row. **Actual:** a 400 the document does not list; `answers.setup.ts` throws on it.
- **Test:** `qa/server/refuse.test.ts` › *F-45*; the PR18 run puts the 400 back for these five (`UNLISTED_400`). **Issue:** #912.
- **Fixed** (#990, which made every route that reads a JSON body answer a 400 for a wrong-typed field): `route()` lists that 400 on every such row. F-45 is a plain test, and `UNLISTED_400` is gone.

### F-46 — A vault path too long for the disk is a 500

- **Steps:** `vaults/open {path: <300 characters>}`, or `vaults/create {parent: <300 characters>}`.
- **Expected:** a 400 in words. **Actual:** 500 "Internal Server Error" (`ENAMETOOLONG`).
- **Where:** `server/routes/vaults.ts` stats the path without catching it.
- **Test:** `qa/server/refuse.test.ts` › *F-46*; kept out of the PR18 run (`tooLong`). **Issue:** #913.
- **Fixed** (#913's PR): both routes answer 400 *that path is too long*, and `create` takes back the folder it made when the disk takes it and not the vault's file in it. F-46 is a plain test, and `tooLong` is gone. The same two routes also answered 500 for a NUL byte, no permission, a read-only disk and a link loop (#1122, found by hand): each is a 400 in words now, held by the test beside F-46.

### F-47 — A folder made where a file is, or a name through a file, is a 500

- **Steps:** `mkdir {name: "f.pdf"}` where `f.pdf` is a file; `mkdir`, `mvdir`, `create`, `rename` to `f.pdf/x`.
- **Expected:** a 409 in words, as `mvdir {to: "f.pdf"}` already gives. **Actual:** 500 (`EEXIST`, `ENOTDIR`).
- **Where:** `server/routes/folders.ts` and the store's writes do not catch either.
- **Test:** `qa/server/refuse.test.ts` › *F-47*, a plain test now, and `throughAFile` is gone from the PR18 run. **Issue:** #914.
- **Fixed** (#914's PR): the store checks for a file in the way before it makes a folder (`makeDirs`, `server/vault.ts`) and refuses with `` `f.pdf` is a file `` (a 409 from `mvdir`, a 400 elsewhere). A name read through a file is not there: a 404, where `lstat`'s `ENOTDIR` was a 500 too.

### F-48 — A task set to a project no note has: the route writes it, `task_set` refuses it

- **Steps:** rename `Projects/Launch` to `Liftoff`; then `POST /__board/task {name: "Tasks/u", project: "Launch"}`, and `task_set` with the same.
- **Expected:** the two answer alike. **Actual:** the route writes `project: Launch`, a project no note has; the tool refuses "no project `Launch`". A page whose picker is stale writes it.
- **Where:** `server/routes/docs.ts`, `/__board/task`, writes `project` as given; `server/mcp/tools.ts`, `projectLine`, resolves it first.
- **Test:** `qa/server/mcp.test.ts` › *F-48*; the PR19 run keeps the sequence out (`projectGone`). **Issue:** #918.

### F-100 — A document named like a key of `Object.prototype` is a 500

- **Steps:** `retitle {name: "valueOf", title: "A title"}`; `project/rename {name: "valueOf", to: "Notes/z"}`. Found at `QA_RUNS=10000 QA_SEED=108655541`.
- **Expected:** a 404 in words, nothing written. **Actual:** 500, `TypeError: name.trim is not a function`.
- **Where:** `tree.projects[name]` and `tree.titles[name]` read as plain objects (`server/projects.ts`, `server/routes/docs.ts`): `valueOf` is found on the prototype, and `retitle` reaches `keepingMembers` before reading the document.
- **Test:** `qa/server/refuse.test.ts` › *F-100*, a plain test. **Issue:** #988. **Fixed:** the listing's maps by name are made
  with no prototype (`nameMap`, `server/names.ts`), by the walk and by the kept listing's copies, and `protoName` is gone.

### F-69 — A server restart that never reports its port leaves the app open with no server and no word

- **Steps:** make the server take longer than 20 s to print its port; save a provider key. Found by reading the code for SM-UPDATER (#832).
- **Expected:** the failed restart is said, with a next step. **Actual:** nothing catches it: the window stays up, `serverPort` names the stopped server, every request is a 502.
- **Where:** `desktop/main.ts`, `restartServer()` and `stopServer()`.
- **Test:** `test/desktop-launch.test.ts` › *F-69*, a plain test. **Issue:** #935. **Fixed** with #999: a slow live child is
  waited for, a failed start asks *Try again* or *Quit* at launch and at a restart alike, and a stopped server's port is forgotten.

### F-72 — *Keep mine* on a conflict whose file was then deleted leaves the note failed for good

- **Steps:** another writer changes a note twice, so it asks (a conflict); the person types, picks *Use theirs*, and time passes; another writer deletes the file; the person picks *Keep mine* and types once more. Found by the nightly's deep run (seed `1014508386`, 5059 cases in).
- **Expected:** the note says its file is gone, with Restore or Save as a new note (#926), as it does when the file is deleted without a conflict. **Actual:** *Keep mine* writes with the old base: 409, then 404, then 404 on the next typing. The page stays "failed, not retrying" with the server healthy.
- **Where:** the note's save loop, the answer to a write made from a conflict's *Keep mine* (compare #450, fixed by #853, which handled the plain save's 404).
- **Test:** `qa/props/save-model.test.ts` › *F-72*, a plain test. **Issue:** #961. **Fixed:** a 404 on *Keep mine*'s write
  goes to the deleted notice, as a plain save's does, and a write that fails after the feed's delete never
  replaces that notice with "could not be saved".

### F-101 — An outside write just after *Use theirs* is skipped, and the note says "saved" over older text

- **Steps:** the person types and another writer changes the note, so the save meets a 409 and merges. While the merged write is out, the person types on the line the other writer changed: the fold fails, and the page asks. The person picks *Use theirs*, and another writer changes the file before 250 ms pass. Found by the nightly's deep run (seed `1613735532`, 9302 cases in, run 48063528911). A shorter road, with no merge, also reaches it: a plain question, with typing while its save was out.
- **Expected:** the outside write is read and drawn. **Actual:** the page stays on the older text and says "saved"; no request follows the merged write (P3). Nothing is lost: `held` keeps the older base, so the next save meets a 409 and merges it, or asks.
- **Where:** `src/ui/NoteView.tsx`. The `onNote` listener skips a change while `timer.current` is set, but `flush` writes nothing when the editor equals `held`. `takeTheirs` and `keepMine` reopen the editor with `openText`, and nothing clears the debounce that the typing before the question set. The lines date from 0.1.0. #975 (the fold's question) made it easier to reach, and it is not a regression from 7–8 December.
- **Test:** `qa/props/save-model.test.ts` › *F-101*, a plain test. **Issue:** #1103. **Fixed** with #1105's PR: the page drops
  the debounce when a save ends in the question (`hush`, in `landed` and `ask`), so after the answer no timer stands and
  the listener reads the outside write.

### F-102 — While a note asks after a failed fold, the debounce writes *mine* over the other writer's line

- **Steps:** the person types and another writer changes a different line, so the save meets a 409 and merges. While the merged write is out, the person types on the line the other writer changed: the fold fails (#975), and the page asks, with `held` at the file's current base. A moment later the debounce that typing set runs. Found while finding F-101's cause, and checked against the model.
- **Expected:** nothing is written while the page asks (`state-machines.md`, `conflict` × 250 ms: cannot happen). **Actual:** the debounce's save writes *mine* with the current base, a 200: the other writer's `o2` is gone from the file before the person answers, and *Use theirs* then says "saved" over a file without it. The plain question, raised by `ask` on the first 409, was safe only because `held` kept the older base.
- **Where:** `src/ui/NoteView.tsx`, `landed`'s `folded === null` branch, which left `timer.current` standing. Introduced by 48d41cef (#975). The model missed it: P1 tracks only what the person typed, and a page that asks is one of P3's forms.
- **Test:** `qa/props/save-model.test.ts` › *#1105*, a plain test, and the model's new **P5**: at a stop, every other writer's token the person took with *Use theirs* is in the file. **Issue:** #1105. **Fixed** with it: the question drops the debounce, and `flush` writes nothing while the page asks.
