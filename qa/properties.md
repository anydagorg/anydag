# The properties

> Twenty-five rules that hold for every input: twenty-four agreed on 6 December 2026 (#814), of which
> PR1–PR23 are phase 1 and PR24, the convergence of sync, is phase 2; and PR25, the Rust core's
> Markdown, landed with it (#1183).

A property is a rule that holds for every input, not one example: "any note, opened and saved
untouched, is the same bytes". [fast-check](https://fast-check.dev) generates the inputs, and when one
breaks the rule it shrinks it to the smallest file or sequence that still breaks it. This is how the
eleven findings of 6 December were found ([`findings.md`](findings.md)).

Property testing is the engine behind three checks of *The bar* ([`README.md`](README.md)):

- **B2:** a state machine ([`state-machines.md`](state-machines.md)) driven by random sequences;
- **B4:** round trips on generated files;
- **B6:** routes fuzzed from `docs/api/local.openapi.json`.

Each property is tied to a promise ([`promises.md`](promises.md)) and a journey
([`workflows.md`](workflows.md)). A property with no test yet is **proposed**, and the issue that lands
it is named.

**How they run** (QP1–QP4 of #814; the numbers and commands are in *Run counts and seeds* in
[`README.md`](README.md)):

- `qa/` is its own suite, part of the unit suite. It runs about **100 cases a property** in
  `npm run checks`, on a **fixed seed** (QP2), so a pull request never fails on a case it did not reach.
  It runs **10,000** cases on **random seeds**, printed on failure, in the nightly and at a release.
- A pull request runs only the properties its change reaches (#828); a release runs all of them.
- **A counterexample is committed as a fixed test**, an `it.fails` until its issue is fixed, and the
  issue is filed (QP3; *A counterexample* in [`README.md`](README.md)).
- **The page's stores are tested in Node** (QP4), with a fake `fetch` and fast-check's scheduler, so
  thousands of reply orders run in a second. A store that cannot run without the DOM is a finding.

## The properties

| ID | The rule | Promise | Journey | Check | State |
|---|---|---|---|---|---|
| PR1 | **Turn into never changes a byte behind the frontmatter.** Any generated note, turned into any kind: the body is the same bytes, and a BOM stays first. | P3 | J-CONVERT | B4 | exists: `props/turn.test.ts` (P1, P4) |
| PR2 | **Turn into and back is the same file.** Task → note → task, project → note → project: byte for byte. | P3 | J-CONVERT | B4 | exists: `props/turn.test.ts` (P2, P3); F-01 (#824), F-02 (#822) |
| PR3 | **A note opened and saved untouched is the same bytes.** Any body: BOM, lists, fences, math, tables, callouts. | P1, P3 | J-NOTES | B4 | exists: `props/note-body.test.ts` (N1) |
| PR4 | **Retyping one paragraph rewrites only that paragraph.** A random paragraph of a random note, retyped; every other byte is equal. | P3 | J-NOTES | B4 | exists: `props/note-body.test.ts` (N2) |
| PR5 | **Two writers on different lines both keep their change.** `merge3` on random pairs of edits. Two laws to add: merging with an unchanged side returns the other side, and the order of the two writers does not matter. | P4 | J-NOTES | B2 | exists: `props/note-body.test.ts` (N3); the two laws are not written |
| PR6 | **Table op sequences keep ids and values.** Random add, move and remove of rows and columns, and typed cells; read back, the table is what the ops say. | P3, P6 | J-TABLES | B2 | exists: `props/table-model.test.ts` (T1–T4); F-06 (#823) |
| PR7 | **A series' dates are its rule's dates.** Any rule, skips, until, zone: the occurrences equal an independent walk, two halves of a range add up to the whole, and the wall clock holds across a clock change. | P8 | J-EVENTS | B2 | exists: `props/series.test.ts` (O1–O3b), `server/events.test.ts` |
| PR8 | **Any diagram source draws or diagnoses.** A generated source never throws, every diagnostic sits on a real line, and an edge to nothing is an error, not an invented card. All 14 types. | P11 | J-DIAGRAM | B4 | exists for 12 types: `props/grammar.test.ts` (G1–G3); F-11 (#821). `sketch` and `chart` to add, #838 |
| PR9 | **A task's number is never reused, and loops are refused.** Random sequences of route calls (create, set state, parent, blocked by, trash, restore, duplicate) against a model of what the vault should hold. | P4, P8 | J-TASKS | B2 | exists: `server/tasks-model.test.ts` (I1–I5); F-04 (#820) |
| PR10 | **Any frontmatter Obsidian writes reads without hiding text.** Generated property blocks, empty ones included. | P1 | J-NOTES | B4 | exists: `props/front.test.ts`; F-05 (#816) |
| PR11 | **Opening never writes.** A generated vault; every read route and every page opened; every file's hash unchanged and no new file. | P2 | J-VAULT | B4 | proposed, #836 |
| PR12 | **Every kind round trips.** Boards, notes, quizzes and tables: written as read is the canonical bytes (the canonical write of P3), and read again is the same value. The `spec/` conformance cases run on generated files, not only the fixed ones. | P1, P3 | J-NOTES, J-DIAGRAM, J-TABLES, J-QUIZZES | B4 | proposed, #836. Fixed cases only today (`test/spec-conformance.test.ts`) |
| PR13 | **A board edit touches only its span.** A random op (move, retype, connect, group) on a random board: every byte outside the op's span is equal. | P3 | J-CANVAS | B4 | proposed, #836 |
| PR14 | **A stale write is always a 409.** Random pairs of writes through every write route on the same file: the second one, with the old base, gets a 409 with the winner's text, never a quiet overwrite. | P4 | J-AGENT | B2 | proposed, #837. Held for one route (two event moves) |
| PR15 | **An answer lands where it was asked.** The page's stores in Node, with replies arriving in random orders while you switch board or file and edits are pending. A reply is applied only to the file it was for. | P5 | J-CANVAS | B2 | proposed, #835. Would catch #585, #586, #587, #589 |
| PR16 | **The save loop never goes silent.** SM-SAVE against a fake server that fails at random (400, 404, 409, 413, 5xx, no answer): what was typed is always kept, and every stop shows the one form. | P6, P7 | J-NOTES, J-TABLES, J-QUIZZES | B2, B3 | proposed, #834. Would catch #583, #584, #588, #611 |
| PR17 | **Undo and trash give back what was there.** *n* random ops, then *n* undos, is the original bytes; trash then restore is the same path, bytes, id and number. | P6 | J-FILES, J-CANVAS | B2 | proposed, #836. Trash and restore are held inside the task sequences |
| PR18 | **Routes refuse, never coerce.** Bodies generated from `docs/api/local.openapi.json`, then bent off the schema: a wrong one is a 400 and no byte written; a right one is never a 500. | P8 | J-AGENT | B6 | proposed, #837 |
| PR19 | **MCP does what the page does.** The same random op sequence through the routes and through the MCP tools leaves the same files. The CLI is not part of it. | P10 | J-AGENT | B6 | proposed, #837 |
| PR20 | **Renaming keeps links.** Rename or move a random file in a linked vault: every link, embed and backlink that resolved still resolves. | P1 | J-LINK | B4 | proposed, #836 |
| PR21 | **The index can be thrown away.** Delete the index and rebuild it: search, backlinks, the task list and the calendar answer the same. | P1 | J-SEARCH, J-LINK | B4 | proposed, #836 |
| PR22 | **The Rust core lists what the TypeScript lists.** Random file trees (odd names, case, sizes): the two listings are equal to the byte. | P1 | J-VAULT | B4 | proposed, #838. Fixed cases today (#704) |
| PR23 | **Layout is stable.** The same source and fonts give the same positions; no NaN; no two nodes overlap. | P11 | J-DIAGRAM | B4 | proposed, #838. The layout and quality tests check fixed boards |
| PR25 | **The Rust core reads Markdown as remark does.** Random Markdown — delimiters half-closed, run together and nested, among references, wikilinks, tasks and anchors: wherever `server/markdown.ts` lets the core read a note, `/index`'s references and `/corpus`'s units are equal to the byte. | P1, P13 | J-NOTES, J-SEARCH | B4 | exists: `props/markdown-core.test.ts` (M1, M2), #1183; only where `core/dist` is built |
| PR24 | **Devices converge.** The convergence harness: the same bytes, nothing lost, no id twice, no link to nothing. | P12 | J-SYNC | B2 | **phase 2** (#840). `api/test/converge.test.ts`, `phase2/sync.test.ts`; F-09 (#819) |

The named tests (`N1`, `T1`, `O3b`, `I1`…) are the labels the test files already carry. The first ten
properties exist; PR11–PR23 are proposed; #826 names them and the issues of #814 land them:

| Issue | Lands |
|---|---|
| #834 | PR16 — the save loop (SM-SAVE) |
| #835 | PR15 — an answer lands where it was asked |
| #836 | PR11, PR12, PR13, PR17, PR20, PR21 — files |
| #837 | PR14, PR18, PR19 — routes |
| #838 | PR8 (all 14 types), PR22, PR23 — diagrams and listings |
| #840 | PR24 — sync, phase 2 |

## Adding one

A new property names its promise and its journey in the table above, in the pull request that adds the
test, and its test file is a line under that journey's `qa` in `scripts/journeys.mjs` — the map the
merge queue selects by (#828), whose coverage check fails on a `qa/` test of no journey. If a property finds a bug, follow *A counterexample* in [`README.md`](README.md): reproduce, file,
commit it as an `it.fails`, keep the property running past it.
