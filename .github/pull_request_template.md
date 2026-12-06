<!--
Read CONTRIBUTING.md first. A pull request into `develop` must close an issue labelled
`status: ready`. The title must be a Conventional Commit, e.g. `fix(notes): keep the caret on save`.
-->

Closes #

## What changed

<!-- What does this do, and why? Describe what a user will notice. Keep it to one issue. -->

## How it was checked

<!-- What you ran and what you tried by hand. For a UI change, a screenshot or recording. -->

## Checklist

- [ ] `npm run checks` is green.
- [ ] Tests are added or updated (a bug fix has a test that fails without it).
- [ ] Docs are updated: `docs/architecture/`, `docs/dsl/` or `skills/anydag/` where what I changed is described there — or none describe it.
- [ ] Screenshots changed only on purpose (`--update-snapshots=all` in the Docker runner, every changed image reviewed) — or I changed none.
- [ ] No colour literals in `src/`, no edits to `themes/*/theme.json`, no secrets.

## The bar

<!-- The journey this change touches (`J-…`, qa/workflows.md) and the promises it leans on (`P…`,
     qa/promises.md). The six checks are in qa/README.md. -->

Journey: `J-`  ·  Promises: `P`

- [ ] The journey's `@smoke` spec is green, and each new transition has a test (B1, B2).
- [ ] Each failure state it adds shows the one form, keeps what was typed, and offers a next step (B3).
- [ ] What it writes round-trips and passes `spec/` conformance (B4).
- [ ] For chrome, the visual review's verdict is posted on this PR (B5) — or I changed none.
- [ ] An agent can do the same through MCP, and bad input is a 400 (B6) — or it adds no route.
- [ ] A bug fix turns its `it.fails` finding into a passing test — or this fixes no finding.
- [ ] Or an **exception** is written below and in an open issue: the check, why, and what ends it.

## Parity

- [ ] Every route, `anydag` command or MCP tool this adds or renames is in `docs/parity.json`, and
      `npm run parity` redrew `docs/PARITY.md` — or it adds none. `test/parity.test.ts` fails
      otherwise.
