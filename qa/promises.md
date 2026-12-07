# The promises

> What a person can rely on without reading the code. Fifteen, agreed on 6 December 2026 (#814).

A promise is something AnyDag keeps. Each journey in [`workflows.md`](workflows.md) and each property
in [`properties.md`](properties.md) exists to keep one. If a behaviour is not under a promise here,
nothing in the gate protects it.

**Phase 1** tests the app running locally only (`ANYDAG_CLOUD=off`). P12 waits for phase 2 (#840), and
P9 is checked on the local server alone. See *Phase 1 and phase 2* in [`README.md`](README.md).

**How a promise is held.** Each one names its source (the document that says it), the check that holds
it (the checks B1–B6 of *The bar* in [`README.md`](README.md)), and the property or journey tied to
it. A defect that breaks a promise is filed against the journey it was found in, and its test is an
`it.fails` until the fix lands ([`findings.md`](findings.md)).

| | Promise | Phase |
|---|---|---|
| [P1](#p1-the-file-is-the-truth) | The file is the truth | 1 |
| [P2](#p2-opening-never-writes) | Opening never writes | 1 |
| [P3](#p3-an-edit-touches-only-what-it-changed) | An edit touches only what it changed | 1 |
| [P4](#p4-two-writers-no-lost-write) | Two writers, no lost write | 1 |
| [P5](#p5-an-answer-lands-where-it-was-asked) | An answer lands where it was asked | 1 |
| [P6](#p6-nothing-is-lost-by-accident) | Nothing is lost by accident | 1 |
| [P7](#p7-every-problem-is-told-with-a-next-step) | Every problem is told, with a next step | 1 |
| [P8](#p8-refuse-never-coerce) | Refuse, never coerce | 1 |
| [P9](#p9-private-by-construction) | Private by construction | 1 (local server); logs and relay in 2 |
| [P10](#p10-an-agent-can-do-what-the-page-does) | An agent can do what the page does | 1 |
| [P11](#p11-any-diagram-source-draws-or-explains-itself) | Any diagram source draws or explains itself | 1 |
| [P12](#p12-sync-converges-links-intact) | Sync converges, links intact | **2** |
| [P13](#p13-fast-enough-on-a-real-vault) | Fast enough on a real vault | 1 |
| [P14](#p14-works-at-any-width-and-by-keyboard) | Works at any width and by keyboard | 1 |
| [P15](#p15-one-consistent-look) | One consistent look | 1 |

## P1 The file is the truth

Every view reads the vault's plain files. Nothing lives only in the app; any index can be thrown away
and rebuilt. A file written by Obsidian, by hand or on Windows opens and shows everything in it.

- **Source:** `PRODUCT.md` principle 1; [`overview.md`](../docs/architecture/overview.md).
- **Checked by:** B4, the round trip and `spec/` conformance on generated files.
- **Properties:** PR3, PR10, PR12, PR20, PR21, PR22.
- **Journeys:** J-VAULT, J-NOTES, J-LINK, J-SEARCH.
- **Open at baseline:** F-05 (#816), properties Obsidian emptied hide the body up to the next rule.

## P2 Opening never writes

Opening a vault, a file or a view changes no byte on disk. An id is minted only when something links to
the file.

- **Source:** `CLAUDE.md` (*Opening a vault never writes a byte of it*); [`references.md`](../docs/architecture/references.md).
- **Checked by:** B4 — seed a vault, open every page, hash every file.
- **Properties:** PR11.
- **Journeys:** J-VAULT, and every journey that opens a file.

## P3 An edit touches only what it changed

Typing in one paragraph, cell or card rewrites that span and nothing else. Turning a note into a task
and back gives the same file.

- **Exception — the canonical write (#649).** What the store writes is LF with no BOM. So the **first
  write** to a file with CRLF or mixed line endings, or a BOM, makes the line endings LF and drops the
  BOM, and changes bytes the edit did not touch. Every write after the first is held to P3 in full.
  A round-trip test compares against the canonical bytes, not the file as it was found
  (`src/board/eol.ts`; *A board file may be CRLF, mixed, or start with a BOM* in
  [`things-that-will-bite.md`](../docs/architecture/things-that-will-bite.md)).
- **Source:** `PRODUCT.md` principle 1; [`notes.md`](../docs/architecture/notes.md); #649.
- **Checked by:** B4, B2.
- **Properties:** PR1, PR2, PR3, PR4, PR6, PR12, PR13.
- **Journeys:** J-NOTES, J-CONVERT, J-TABLES, J-CANVAS, J-DIAGRAM.
- **Open at baseline:** F-01 (#824), F-02 (#822), F-06 (#823).

## P4 Two writers, no lost write

A person and an agent edit the same file. Every write carries a sha1 `base`; a stale one gets a 409
with the newer text; text merges when it can, and when it cannot, both versions stay on screen.

- **Source:** `PRODUCT.md` principle 5; *Every write carries a sha1 `base`* in
  [`things-that-will-bite.md`](../docs/architecture/things-that-will-bite.md).
- **Checked by:** B2 (the SM-SAVE model), B4.
- **Properties:** PR5, PR9, PR14, PR16.
- **Journeys:** J-NOTES, J-TASKS, J-TABLES, J-CANVAS, J-AGENT.
- **Open at baseline:** F-04 (#820); #584 and #588, edits dropped in a conflict.

## P5 An answer lands where it was asked

A model's reply, a save or a pending panel edit that arrives after you switched board or file is
applied to the one it was for, or dropped with a word. Never to the one on screen.

- **Source:** Q1 of #814. It is a promise of its own, not part of P4: it has its own test (switch while
  a request is in flight) and its own fix (tag every request with the file it was for).
- **Checked by:** B2 — a model test of the page's stores in Node (QP4).
- **Properties:** PR15.
- **Journeys:** J-CANVAS, J-SHELL, J-ASSIST.
- **Open at baseline:** #585, #586, #587, #589 (all major, canvas), landing with #835.

## P6 Nothing is lost by accident

Deleting goes to the trash. Every change can be undone. What you typed survives a refused save, a
closed card or a lost server.

- **Source:** `PRODUCT.md` principle 4; [`trash.md`](../docs/architecture/trash.md).
- **Checked by:** B3 (the failure states keep what was typed), B2.
- **Properties:** PR6, PR16, PR17.
- **Journeys:** J-FILES, J-NOTES, J-TABLES, J-QUIZZES, J-EVENTS.
- **Open at baseline:** #583 (a refused save drops quiz edits), #984 (a new event refused after the range changed is lost).

## P7 Every problem is told, with a next step

When something fails, the page says what happened and what you can do, in the one form (#665). It never
says something worked when it did not. A problem you cannot fix is prevented, not shown.

- **Source:** #665; `DESIGN.md`.
- **Checked by:** B3 — the failure-state matrix, held by `check:states` (#833).
- **Properties:** PR16.
- **Journeys:** every journey that writes.
- **Open at baseline:** a silent limbo after a refused save (SM-SAVE, #583); a new event's refusal under its row (#983, #984, both fixed: the *Not made* toast).

## P8 Refuse, never coerce

Input that does not make sense (a date that does not read, a state that does not exist, an end before the
start) is refused with a 400, in words, and nothing is written. It is never quietly turned into something
else.

- **Source:** the local API's conventions; [`server.md`](../docs/architecture/server.md).
- **Checked by:** B6 — routes fuzzed from `docs/api/local.openapi.json`.
- **Properties:** PR7, PR9, PR18.
- **Journeys:** J-AGENT, J-EVENTS, J-TASKS, J-CONVERT.

## P9 Private by construction

No account and no cloud is needed. Only this machine reaches the server (the token and the `Host` are
checked on every request). Logs are opt-in and anonymous. Sync is end-to-end encrypted.

- **Phase 1:** the local server only — the token and `Host` gate, and opening writes nothing (P2). The
  logs and the feedback relay wait for phase 2 (#840).
- **Source:** `PRODUCT.md` principle 3; *The token and the `Host` are the whole security model* in
  `CLAUDE.md`; [`server.md`](../docs/architecture/server.md), [`logs.md`](../docs/architecture/logs.md).
- **Checked by:** the gate's tests of the token and `Host`; the security audit.
- **Properties:** PR11.
- **Journeys:** J-VAULT, J-SETTINGS.

## P10 An agent can do what the page does

Every action on the page has an MCP tool or route that does the same, with the same refusals.

- **The CLI is an admin tool** (`docs/architecture/cli.md`, unchanged). It is not held to this promise:
  it needs no parity with the page, and the baseline does not bring it back (Q9 of #814). Its admin
  commands stay held by `test/parity.test.ts`.
- **Source:** `PRODUCT.md` principle 5; `docs/parity.json`.
- **Checked by:** `test/parity.test.ts` (the names exist); B6 (they behave the same).
- **Properties:** PR19.
- **Journeys:** J-AGENT, tested through MCP.

## P11 Any diagram source draws or explains itself

Whatever is in a fence, the board draws what it can and points to the line and column of what it cannot.
It never throws and never invents a card.

- **Source:** [`diagnostics.md`](../docs/architecture/diagnostics.md).
- **Checked by:** B4, B2 — the grammar fuzzing.
- **Properties:** PR8, PR23.
- **Journeys:** J-DIAGRAM.
- **Open at baseline:** F-11 (#821), an unclosed backtick swallows the next line.

## P12 Sync converges, links intact

**Phase 2.** Devices that sync end with the same files, nothing anyone wrote is lost, and no link points
at an id nothing carries.

- **Source:** [`sync.md`](../docs/architecture/sync.md).
- **Checked by:** the convergence harness on 10,000 seeds, in the nightly (`api/test/converge.test.ts`).
- **Properties:** PR24.
- **Journeys:** J-SYNC.
- **Open at baseline:** F-09 (#819), duplicate ids or a dangling link on four seeds.

## P13 Fast enough on a real vault

Opening, searching and typing stay quick on a vault of thousands of files, and memory comes back after
heavy work.

- **Source:** [`limits.md`](../docs/architecture/limits.md).
- **Checked by:** the nightly guards of `scripts/bench.mjs`. Journey-level timings come later (Q4 of #814).
- **Journeys:** J-VAULT, J-SEARCH.

## P14 Works at any width and by keyboard

Every page works at 390 px, by keyboard alone and with a screen reader, at WCAG 2 AA.

- **Source:** `PRODUCT.md`.
- **Checked by:** B5 — axe on every page at three widths, and the keyboard journeys.
- **Blocks a release** only on a "must fix" from the visual review (Q3 of #814). Every other finding is
  filed and fixed in order.
- **Journeys:** every journey with a page.

## P15 One consistent look

Every surface follows [`DESIGN.md`](../DESIGN.md) and
[`docs/design-refresh/DECISIONS.md`](../docs/design-refresh/DECISIONS.md), in all four themes, with one
control for one job.

- **Source:** `DESIGN.md`, `docs/design-refresh/DECISIONS.md`.
- **Checked by:** B5 — `scripts/visual-review.mjs --all`; the flags in `boards/local/QA ledger.md`
  become issues (#829).
- **Blocks a release** only on a "must fix" (Q3 of #814).
- **Journeys:** every journey with a page.
