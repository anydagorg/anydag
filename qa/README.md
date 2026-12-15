# `qa/` — what AnyDag promises, and how it is held to it

The QA baseline (#814): the lists that say what AnyDag must do, the bar every journey clears, and the
property and sequence tests that hold it. This directory is the source of truth for all of it.
`CONTRIBUTING.md` points here for the bar a feature is held to.

## The lists

Four lists, agreed on 6 December 2026, one layer at a time. Each layer cites the one before it.

| File | List | Count |
|---|---|---|
| [`promises.md`](promises.md) | what a person can rely on | P1–P15 (P12 is phase 2) |
| [`workflows.md`](workflows.md) | the journeys: what a person comes to do | 27: 26 in phase 1, J-SYNC in phase 2 |
| [`state-machines.md`](state-machines.md) | the machines behind the journeys, as states × events | 16, every cell decided (#832); SM-SYNC is phase 2. Its own findings: F-60–F-71 |
| [`properties.md`](properties.md) | the rules a generated input must keep | PR1–PR24 (PR24 is phase 2) |
| [`findings.md`](findings.md) | the defects the workflow testing found | F-01–F-11 |

A promise is kept by journeys; a journey runs on state machines; a property holds a promise on a
journey. A change that adds or changes any of them changes the list in the same pull request.

## The bar

A journey is **baselined** when these six checks pass, or one has a written exception (below). Every
future feature is held to the same six.

| | Check | What it means | Held by |
|---|---|---|---|
| **B1** | **Happy path** | the journey runs end to end in the `@smoke` tier: one test that does the job and reads the file on disk at the end, tagged with the journey's id (`{ tag: ["@smoke", "@J-NOTES"] }`) | the e2e suite (#839), `smokeCoverage` in `scripts/journeys.mjs`, `test/journeys.test.ts` |
| **B2** | **Its state machine** | written as states × events with every empty cell decided, and driven by a model or property test. Each finding is an `it.fails` test until it is fixed | [`state-machines.md`](state-machines.md), `qa/` (#832, #834, #835) |
| **B3** | **Failure states** | a failed first read, a refused write, a 409, deleted elsewhere, server gone and locked each show the one form (#665), keep what was typed, and offer a next step | the failure-state matrix and `check:states` (#833) |
| **B4** | **Its files** | what it writes round-trips and passes `spec/` conformance, including on generated files | `qa/props/`, `spec/`, `test/spec-conformance.test.ts` (#836) |
| **B5** | **Its look** | every surface it touches at 1440, 1024 and 390 px in four themes, with no "must fix" from the visual review against [`DESIGN.md`](../DESIGN.md) and [`docs/design-refresh/DECISIONS.md`](../docs/design-refresh/DECISIONS.md) | `scripts/visual-review.mjs` (#830) |
| **B6** | **An agent can do it** | the same journey works through the routes MCP calls, and those routes, fuzzed from `docs/api/local.openapi.json`, refuse bad input with a 400 | `test/parity.test.ts`, `qa/server/` (#837) |

- **An exception is written.** A check a journey does not pass, and will not yet, is named in the issue
  that stays open for it — the journey, the check, why, and what ends it. A pull request that relies on
  one links that issue. Without a written exception the journey is not baselined.
- **The merge queue runs the checks a change reaches.** A pull request runs only the QA checks for the
  journeys its change reaches; a release runs all of them (#828). The map from paths to journeys, and
  from each journey to its e2e specs and `qa/` tests, is `scripts/journeys.mjs`: a new spec or `qa/`
  test is a line in it, and `test/journeys.test.ts` fails on one that belongs to no journey. Its `bar`
  records the checks each journey clears, which the release health report counts.
- **A feature meets the bar before it merges.** *Definition of Ready* and *Definition of Done* in
  [`CONTRIBUTING.md`](../CONTRIBUTING.md): the issue names its journey and the promises it touches; the
  pull request shows its checks pass, or writes the exception.
- **An escaped bug adds a row** to the failure checklist, and its journey stops counting as baselined
  until it is fixed.

## Stable means

The baseline is done, and the feature freeze ends, when all of these hold:

1. **No open data-loss or `severity: major` bug**, and every open bug names its journey.
2. **Every journey is baselined** — the 26 of phase 1: B1–B6 pass, or an exception is written.
3. **The release run is green:** what `release.yml` runs, which includes every e2e spec and every
   `qa/` property 10,000 times on a random seed. The convergence harness on 10,000 seeds joins in
   phase 2. No nightly is waited for: one that fails is read, and its cause recorded like any other
   failure.
4. **No flaky test hides an app bug that loses data or crashes.** A flake whose cause is the test does
   not block: it is recorded as an issue (`qa: baseline`, `severity: minor`, the run linked). Until the
   release is out, nobody runs the suite under load to look for more; one that shows up is recorded,
   and work moves on.
5. **The whole-app visual review has no "must fix"** (`scripts/visual-review.mjs --all`).

That release is the baseline release, and from then on the release health report says how many
journeys are baselined (`docs/metrics/README.md`).

While it is not true, only issues in the *QA baseline* milestone are made `status: ready`: fixes, and the
QA work. **Its scope is frozen:** nothing new joins the baseline release unless it loses data or
crashes. Look and reach (P14, P15) block a release only on a "must fix".

## Phase 1 and phase 2

| | Phase 1 — this baseline | Phase 2 — after it (#840) |
|---|---|---|
| **The app** | running locally only, with `ANYDAG_CLOUD=off` | sync, the logs and the feedback relay |
| **Journeys** | the 26 of `workflows.md` | J-SYNC |
| **Promises** | P1–P11, P13–P15; P9 on the local server (the token and `Host` gate, opening writes nothing) | P12; the rest of P9 (logs, the relay) |
| **State machines** | fifteen | SM-SYNC |
| **Properties** | PR1–PR23 | PR24, and the convergence harness on 10,000 seeds |

`ANYDAG_CLOUD=off` is the build's feature switch (`server/features.ts`): the journeys and checks of
phase 1 are run on the app without the features that talk to an AnyDag server. The unit suite itself
still runs with it on (`scripts/checks.sh`), so the routes those features add stay held by parity.
Phase 2 starts when #814 closes.

## The suite

Vitest, with the unit suite's config: its aliases, workers and setup files, so every answer of the
local server a `qa/server/` test asks for is held to its OpenAPI document too. **It is part of the unit
suite**: `vitest.config.ts` includes `qa/**/*.test.ts`, so `npm test` and `npm run checks` run it, in
the same workers, which have already imported what it imports — the server, the grammars, BlockNote.
`npm run qa` runs it alone (`qa/vitest.config.ts`).

| File | What it holds | Journey |
|---|---|---|
| `props/turn.test.ts` | *Turn into*, P1–P4 and P2b over generated files (BOM, CRLF, key order, comments, block lists, unicode, `---` in the body); F-01, F-02 (fixed) | J-CONVERT |
| `server/turn.test.ts` | *Turn into* through the route; F-03, fixed | J-CONVERT |
| `props/front.test.ts` | where frontmatter ends; F-05, fixed | J-NOTES |
| `props/note-body.test.ts` | the note editor through headless BlockNote: N1 untouched = same bytes, N2 one paragraph retyped, N3 `merge3` | J-NOTES |
| `props/table-model.test.ts` | table op sequences against a model, T1–T4; F-06, F-07 (fixed) | J-TABLES |
| `props/save-model.test.ts` | SM-SAVE: the note, quiz and table save loops and the event row against one model, P1–P5, on a fake server whose answers fast-check's scheduler orders, with the page left and opened again; #583 (fixed), #584 (fixed), #588 (fixed), #450 (fixed), F-12 (fixed), F-13, F-14, F-15 (fixed), F-16 (the note's fixed), F-60 (fixed), F-72 (fixed), F-101 (fixed), F-102 (fixed), #984 (fixed) | J-NOTES, J-TABLES, J-QUIZZES, J-EVENTS |
| `props/series.test.ts` | repeats against an independent walk, O1–O3, DST | J-EVENTS |
| `props/grammar.test.ts` | all fourteen types on generated, half-typed sources, G1–G3; F-11 and F-23, fixed | J-DIAGRAM |
| `props/layout.test.ts` | a source that reads, laid out in Node (ELK and the six other layouts, `TableMeasurer`): the same twice, finite, nothing overlapping, L1–L3; F-24, F-25, F-26, F-27, F-90, F-91 | J-DIAGRAM |
| `props/core-listing.test.ts` | the Rust core's walk, scans and listing equal to the TypeScript's, to the byte, on random file trees, C1–C2; **only where `core/dist` is built** | J-VAULT |
| `props/markdown-core.test.ts` | PR25: the Rust core's Markdown — `/index`'s references and `/corpus`'s units — equal to remark's wherever `server/markdown.ts` lets it read, on fuzzed Markdown, M1–M2; a counterexample is a new guard or comrak patch; **only where `core/dist` is built** | J-NOTES, J-SEARCH, J-VAULT |
| `server/tasks-model.test.ts` | random task actions through the real routes, invariants I1–I5; F-04, fixed | J-TASKS, J-PLAN |
| `server/events.test.ts` | event inputs and *this one* through the routes; F-08, fixed | J-EVENTS |
| `ui/window-row.test.ts` | the window row folded on a phone; F-10, fixed | J-SHELL |
| `server/stale.test.ts` | PR14: every write route that takes a `base`, two at once against both orders, a stale write a 409 with the winner's text; F-40, F-41, F-42 | J-TASKS, J-EVENTS, J-NOTES |
| `server/refuse.test.ts` | PR18: every write route's body generated from its OpenAPI schema and bent off it, R1–R5, and every field of each sent as each type it does not take; F-43 to F-47 | — |
| `server/mcp.test.ts` | PR19: the same op sequences through the routes and through the MCP tools, the same refusals and files ; F-48 | — |
| `ui/reply.test.ts` | PR15: a reply lands only on the file it was asked for. The page's board and tab stores in jsdom (`ui/page.ts`), with the scheduler choosing the order of the answers; F-18–F-22 | J-BOARDS, J-SHELL |
| `props/files.test.ts` | PR12 every kind reads the same in its canonical form, reads back the same, and a no-op writer leaves every byte; PR13 a board edit touches only its span (CRLF, mixed endings, a mark), and a move lands where its ids said; F-32 | J-FILES, J-CANVAS |
| `props/vault-gen.ts` · `props/ops.ts` | not tests: the generated vault (notes with a mark, CRLF or emptied properties, boards with a fence of every type, quizzes, tables, attachments, links, ids) and the ops the properties apply | — |
| `server/opening.test.ts` | PR11 opening adds nothing but `.anydag/vault.json`; no GET route changes a byte, copies with their original's id among them; F-31, fixed | J-VAULT |
| `server/files.test.ts` | PR12 through the store: what `/get` says, `/put` writes in canonical form; attachment bytes | J-FILES |
| `server/history.test.ts` | PR17 N ops then N undos give the original; trash then restore gives path, bytes, id and number; F-30 | J-FILES |
| `server/renames.test.ts` | PR20 a rename, a move, a case change, a retitle or a folder move keeps links, embeds and backlinks | J-FILES |
| `server/index.test.ts` | PR21 the app's index thrown away and rebuilt: search, backlinks, the task list and the calendar answer the same | J-FILES |
| `phase2/sync.test.ts` | the convergence harness on the seeds that broke it; F-09. **Not in the gate** — see *Phase 2* | J-SYNC |

```sh
npm run qa                                    # the suite alone, at the gate's count and seed
npm run qa -- qa/props/turn.test.ts           # one file
QA_SHOW=1 npm run qa -- -t F-                 # the findings as plain tests, to read what each one got
ANYDAG_TEST_WATCH=1 npm run qa -- qa/server   # the server tests on a watched vault, as `anydag serve` runs
npm run core:build && npm run qa -- qa/props/core-listing.test.ts   # the core's listing: skipped, with its reason, where no binding is built
npm run core:build && npm run qa -- qa/props/markdown-core.test.ts  # the core's Markdown, the same way
```

## Run counts and seeds

Decisions QP1 and QP2 of #814. Two environment variables, read once by the vitest config
(`qa/env.ts`) and printed at the top of every run:

| | `QA_RUNS` | `QA_SEED` | Where |
|---|---|---|---|
| **The gate** | 100 | 827, fixed | `npm run checks` (the commit hook and CI's `unit` job), `npm test`, `npm run qa` |
| **Deep** | 10,000 | `random`: drawn per run, printed | `npm run qa:deep`; the nightly and a release (`checks.yml`'s `qa` job, with the seed in the run summary) |

- **The gate's seed is fixed** so that a pull request never fails on a case its change did not reach:
  the same 100 cases run on every branch, and a case that fails there fails on `develop` too, until a
  change fixes it or breaks it.
- **The deep run's seed is random** so that every night looks at cases no pull request has run.
- **Each property runs its share of `QA_RUNS`** (`runs(share)` in `qa/runs.ts`). Most take all of it.
  Two whose one case is slow take less, so the fast tier stays around half a minute, and each says
  why beside its `numRuns`:

  | Property | Share | In the gate | Deep | One case |
  |---|---|---|---|---|
  | `series` O3b, a daily series with an offset over a year, in two zones | 0.1 | 10 | 1,000 | about 60 ms |
  | `tasks-model` I1–I5, up to 25 actions through the routes | 0.2 | 20 | 2,000 | about 50 ms |
  | `layout` L1–L3, a parse and a layout of each of 14 types (ELK's seven take about 25 ms) | 0.1 | 10 each | 1,000 each | up to 25 ms |
  | `core-listing` C1–C2, up to 40 files written, walked and listed both ways | 0.2 | 20 | 2,000 | about 15 ms |

- **A property's time limit** grows with the count (`LIMIT` in `qa/runs.ts`): a minute at 100, 200 ms
  a case past it. At 10,000 the job's own limit, half an hour, is the one that counts; a full run
  takes about a minute and a half.
- **To run the same cases again**, pass the two numbers a run printed: `QA_RUNS=10000 QA_SEED=1234567
  npm run qa`. A seed draws the same cases in the same order whatever the count; the count says how
  far into them a property goes, so a case found at the 3,184th needs at least that many. The version
  of fast-check is part of it too, which is why it is pinned exactly in `package.json`.

## A counterexample

Decision QP3 of #814. When a property fails — in the nightly, in a release, or on your machine with a
deeper count — fast-check prints the seed, the path and the **shrunk** case: the smallest input it
found that still breaks the property, e.g.

```
Property failed after 3184 tests
{ seed: 1234567, path: "3183:2:0:1", endOnFailure: true }
Counterexample: [["---\r\nkind: task\r\n---\r\n",{…}],"note"]
Shrunk 14 time(s)
```

1. **Reproduce it.** `QA_RUNS=<count> QA_SEED=<seed> npm run qa -- <file>` fails the same way. Read
   the shrunk case until you can say what is wrong in one sentence: that sentence is the finding.
2. **File the issue**, as #815–#825 are: `type: bug`, `qa: baseline`, a severity, an `area:`, an
   `agent:` tier and `status: triage`, in the milestone *QA baseline*. Give it the seed, the run count,
   the shrunk case and the property it broke, and add it to [`findings.md`](findings.md) with the
   next `F-nn`.
3. **Commit the case as a fixed test**, beside the property, in that file's `findings` block:
   `finding("F-nn", <issue>, "<what must hold>", () => { … })` (`qa/finding.ts`). It is an `it.fails`:
   it passes while the bug is there, so the gate stays green, and it names its issue. Write the
   shrunk input out literally — the test must not depend on the seed — and check that it fails for the
   reason you filed, not on a typo: `QA_SHOW=1 npm run qa -- -t F-nn` runs it as a plain test.
4. **Keep the property running past it.** If the property would keep failing on the same case, add
   an `fc.pre(…)` or narrow its generator, with a comment naming the finding (`/* F-11: … held below */`),
   so the property goes on looking for other bugs. Remove it when the finding is fixed.
5. **The fix turns `finding(…)` into a plain `it(…)`**, in the pull request that fixes the issue,
   and drops the property's `fc.pre` — the `it.fails` going red is what tells it to.

A fixed seed is never moved to make a gate green. If the gate's own 100 cases find a bug, the pull
request that found it files it and commits it as above.

## The ledger

UI flags start as a bullet under *New* in `boards/local/QA ledger.md` (local, untracked: the maintainer's
own file) and end up as GitHub issues (#829). Ask an agent to **file the QA ledger**: the `qa-ledger`
skill (`.claude/skills/qa-ledger/`, `scripts/qa-ledger.mjs`) merges duplicates, comments on an open issue
that already covers a flag, matches the rest to a journey and to the rule they break, files them as
`type: bug`, `qa: baseline` in the *QA baseline* milestone, and moves each bullet to *Filed* with its
issue number. It never writes a secret or a path outside the vault into an issue.

## The findings

| Finding | Issue | Test | State |
|---|---|---|---|
| F-01 | #824 | `props/turn.test.ts` | fixed (#919): F-01 and F-01b plain tests, and P2b holds every kind in any line order and spelling |
| F-02 | #822 | `props/turn.test.ts` | fixed (#871): F-02 and F-02b plain tests, and P1 and P4 no longer skip a body that opens with a rule |
| F-03 | #815 | `server/turn.test.ts` | fixed (#845): a plain test |
| F-04 | #820 | `server/tasks-model.test.ts` | fixed (#869): a plain test, and the model's two-writer step runs in every sequence |
| F-05 | #816 | `props/front.test.ts` | fixed (#867): a plain test |
| F-06 | #823 | `props/table-model.test.ts` | fixed (#872): a plain test, and T1 types `<br>` and `\|` |
| F-07 | #817 | `props/table-model.test.ts` | fixed (#844): a plain test, and T1–T4 expect the refusal |
| F-08 | #818 | `server/events.test.ts` | fixed (#864): a plain test |
| F-09 | #819 | `phase2/sync.test.ts` | `it.fails`, phase 2, out of the gate |
| F-10 | #825 | `ui/window-row.test.ts` | fixed (#865): a plain test |
| F-11 | #821 | `props/grammar.test.ts` | fixed (#870): a plain test, and G1–G3 take unclosed backticks |
| F-12 | #884 | `props/save-model.test.ts` | fixed (#884): two plain tests, the merge and the conflict |
| F-13 | #885 | `props/save-model.test.ts` | `it.fails` |
| F-14 | #886 | `props/save-model.test.ts` | `it.fails` |
| F-15 | #887 | `props/save-model.test.ts` | fixed (#887): a plain test, an outside write after a refused save |
| F-16 | #888 | `props/save-model.test.ts` | `it.fails`, two (quiz, table); the note's is a plain test, fixed by #588 |
| F-17 | #889 | `props/save-model.test.ts` | the note's loop and the event row run as pinned copies (`PINS`) |
| SM-SAVE | #583, #584, #588, #450 | `props/save-model.test.ts` | `it.fails`, filed before the model found them; #450 is fixed (#853), #588 by #588's PR and #583 and #584 by #583's PR, their replays plain `it`s |
| F-60 | #923 | `props/save-model.test.ts` | fixed (#923): three plain tests a kind, the page left after a refused save, mid-conflict and with a write that gets no answer |
| F-18 | #585 | `ui/reply.test.ts` | fixed (#972): a plain test |
| F-19 | #586 | `ui/reply.test.ts` | fixed (#974): a plain test, and PR15's property runs every board switch as it comes |
| F-20 | #587 | `ui/reply.test.ts` | fixed (#970): a plain test |
| F-21 | #589 | `ui/reply.test.ts` | fixed (#971): a plain test |
| F-22 | #882 | `ui/reply.test.ts` | fixed (#970): a plain test, with a Generate answered while the next board loads |
| F-23 | #893 | `props/grammar.test.ts` | fixed (#969): a plain test, and G1–G3 take a stray `}` |
| F-24 | #895 | `props/layout.test.ts` | `it.fails` |
| F-25 | #896 | `props/layout.test.ts` | `it.fails` |
| F-26 | #897 | `props/layout.test.ts` | fixed (#897): a plain test, and L0–L3 draw edges to a card's own group |
| F-27 | #902 | `props/layout.test.ts` | `it.fails` |
| F-30 | #899 | `server/history.test.ts` | `it.fails` |
| F-31 | #900 | `server/opening.test.ts` | fixed (#900): a plain test, and PR11a and PR11b open vaults whose copies carry their original's id |
| F-32 | #901 | `props/files.test.ts` | fixed (#901): a plain test, and PR13 moves cards with no `#id` and checks where they land |
| F-40 | #907 | `server/stale.test.ts` | fixed (#907): a plain test, and PR14 runs a based event write against every other write |
| F-41 | #908 | `server/stale.test.ts` | `it.fails` |
| F-42 | #909 | `server/stale.test.ts` | `it.fails` |
| F-43 | #910 | `server/refuse.test.ts` | fixed (#990): a plain test with #425's and #556's cases, PR18 asks a 400 naming the field, and a sweep sends every field each other type |
| F-44 | #911 | `server/refuse.test.ts` | `it.fails` |
| F-45 | #912 | `server/refuse.test.ts` | fixed (#990): a plain test, and `UNLISTED_400` is gone from the PR18 run |
| F-46 | #913 | `server/refuse.test.ts` | fixed (#913): a plain test, and `tooLong` is gone from the PR18 run |
| F-47 | #914 | `server/refuse.test.ts` | fixed (#914): a plain test, and `throughAFile` is gone from the PR18 run |
| F-100 | #988 | `server/refuse.test.ts` | fixed (#988): a plain test, and PR18 sends `retitle` and `project/rename` every name |
| F-48 | #918 | `server/mcp.test.ts` | `it.fails` |
| F-90 | #980 | `props/layout.test.ts` | fixed (#980): a plain test, which lays the case out as well |
| F-91 | #981 | `props/layout.test.ts` | fixed (#981): a plain test, with the card named like its own group |
| F-72 | #961 | `props/save-model.test.ts` | fixed (#961): a plain test, the nightly's case |
| F-101 | #1103 | `props/save-model.test.ts` | `it.fails`, the nightly's case |
| F-69 | #935 | `../test/desktop-launch.test.ts` | fixed (#935): a plain test; the shell's finding, so it is held beside the shell's other tests |

## Where a board's identity lives (PR15)

What tells a request or a pending edit which board it is about: a `Doc` (`src/board/useBoard.ts`),
the board an edit was made on, which it keeps until its answer lands. Written for the fixes of F-18 to
F-22 (#585, #586, #587, #589, #882), all fixed, and for machines A, SM-TABS and SM-PANEL. `ui/reply.test.ts` drives every place listed here except App's own lines, which
`ui/page.ts` transcribes (#883).

- **The tab (SM-TABS) holds a place, not a document.** A tab is `board=A` (`src/ui/tabs/model.ts`).
  Opening another board in the tab in front changes the place, and the board page stays mounted:
  frames are keyed by the tab's id (`App.tsx`, `frames`). Switching tabs unmounts a board page,
  because only notes are kept live behind. An unmount aborts the rewrite and a Generate, and the
  panel flushes through its own page, so a tab switch with anything in flight holds in the model.
- **The document is a `Doc`** (`useBoard.ts`; F-20 and F-22, fixed by #970). A read adopts one —
  the name, the version, the queue — and `board` draws it; a name change keeps the last one drawn,
  and the page's document, until the next read answers (`App.tsx` shows its loading card only when
  there is no board), so an edit made meanwhile is that board's. A write takes the `Doc` it was
  queued on and goes to its name with its version; its answers, the 200's and the 409's, are that
  board's, drawn only while it is still the page's, and handed back for an undo entry only then.
  `handle.doc()` is the page's now. The same file read again, or the same id read under a new name
  (a rename), is the same `Doc`.
- **The editor resolves late.** `useEditor`'s `boardRef` and `handleRef` are whatever is newest.
  `acceptDraft`, `applyRewrite` and `setBody` find the item and the handle when they run, not when
  they were asked. Its reset on a board change is an effect on `board?.name`, so it runs only once
  the next board has been adopted.
- **Machine A, a rewrite:** `App.tsx` holds the controller and the preview, the preview by item id
  and the `Doc` it was asked on (F-18, fixed by #972). The board-switch effect aborts the request as
  well as clearing the preview, and Accept passes the `Doc` to `applyRewrite`, which refuses once the
  page is on another board.
- **Machine A, a prompt card:** `PromptItem` holds its request in the card. The item is keyed by its
  id alone, and the live card inside it by its `Doc` too, so a same-id card on the next board is
  another card: the last one unmounts, aborting its Generate, and its typed text is written to the
  board it was typed on. `generate` puts an answer down only on the board it was asked on (F-19,
  fixed by #974).
- **SM-PANEL:** `Inspector`'s pending edit is `{ id, body, on }`, `on` the `Doc` its first keystroke
  was typed on (F-21, fixed by #971). It is flushed by the debounce, or on unmount, through
  `editor.setBody(id, body, on)`, so to that board whatever the page is on by then. The panel stays
  mounted across a switch until `editing` is let go. An `md` card open as rich text (`CardText`) holds
  the `Doc` it was opened on the same way, is keyed by it, and `writing` is let go on a board change.

## SM-SAVE — the save loop (#834)

`qa/state-machines.md` will hold it once #826 writes the agreed machines in; until then, the states as
`props/save-model.test.ts` has them. One machine for the note, the quiz and the table (decision Q7):

| State | Quiz and table (`DocFileController`) | Note (`NoteView`) | Left by |
|---|---|---|---|
| `loading` | `loading` | `loading` | the first read's answer |
| `saved` | `ready`, not saving, not failed | `ready`, the editor equal to `held` | an edit, an outside write |
| `saving` | `ready`, `saving` | `ready` with a timer or a write out (nothing says so) | the write's answer |
| `failed` | `ready`, `failed` | `failed` (`retrying` or not) | a retry or the next edit that lands |
| `conflict` | `conflict` | `conflict` | *Keep mine*, *Use theirs* |
| `problem` | `problem` (missing, unreadable, unreachable) | `problem` | *Try again* |
| `deleted` | — (a delete is `problem: missing`) | `deleted` | — |

**The model** is what the file holds (`FakeServer`), what the editor shows (and the conflict view), and
what was typed: every token the person typed and has not given up with *Use theirs*. **The events** are
a person typing (the way that kind's form builds an edit), *Keep mine*, *Use theirs*, leaving the page
and opening the file again (#923), time passing, another writer changing or deleting the file, and the
change feed; each request is answered 200, 400,
404, 409 (the merge succeeding or failing), 413, 5xx, dropped, or landed with its answer lost.
**The properties:** P1 what was typed is never lost (after every step; what a page that was left
kept in `src/ui/unsaved.ts` counts); P2 every stop that is not "saved" is one of the forms (`failed`,
`conflict`, `problem`, `deleted`), and a page that was left says what it kept; P3 at a stop, a screen that
differs from the file is one of those forms; P4 with the server healthy again, answering the question
and typing once more ends saved, or on the card of a file that is gone. The event row (#809, which
replaced #611's card) saves once through `/__board/create`, not through this loop, and is held to
P1, P2 and P4 on the same server: #611 does not reproduce there. Its refusal is said in the shell's
*Not made* toast, which outlives the row when the range changes before the answer (#984).

A case that breaks a property the way a held finding does is skipped (`HELD`, with `fc.pre`), so the
property runs past it; `QA_SAVE_FIND=<finding>` holds every one but that one, to see it shrunk. The
gate's 100 cases reach F-13 and F-14; F-16 needs the deep run's count.

## The phase 2 tests

Sync and the server features are tested after this baseline (#840). Until then:

- `qa/phase2/` is out of every run unless `QA_PHASE2=1`: `QA_PHASE2=1 npm run qa -- qa/phase2`. It holds
  F-09's four seeds of the convergence harness, as `it.fails`.
- `api/test/converge.test.ts` keeps its own counts (10 seeds in `npm test`, 100 under
  `npm run api:converge` in the nightly), and the 10,000-seed run waits for phase 2.

```sh
ANYDAG_API_SEEDS=1000 ANYDAG_API_SEED_FROM=20000 npx vitest run api/test/converge.test.ts -t "holds on"
ANYDAG_API_SEED=20633 npx vitest run api/test/converge.test.ts      # one failing seed, with its steps
```

## The app in a browser

Outside the gate, run by hand. Against `npm run dev` on a seeded scratch vault (never `boards/local/`),
on ports of its own:

```sh
node qa/browser/seed.mjs /tmp/qa-vault                       # an empty folder
ANYDAG_API_PORT=3691 ANYDAG_PORT=3591 ANYDAG_HOME=/tmp/qa-home ANYDAG_VAULT=/tmp/qa-vault \
  bash scripts/dev.sh --strictPort
BASE=http://127.0.0.1:3591 node qa/browser/survey.mjs      # read-only: 19 pages × 2 widths, axe, console
BASE=http://127.0.0.1:3591 node qa/browser/journeys.mjs    # WRITES: drives F-03, F-07, F-08, F-04
```

They write `qa/report/shots/*.png`, `qa/report/survey.json` and `qa/report/journeys.json`, which git
ignores. Nothing compares the screenshots with a baseline — that is `npm run e2e:docker`'s job.
