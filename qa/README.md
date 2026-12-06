# `qa/` — testing AnyDag the way a person uses it

What is here, and the command for each. The findings are in [`findings.md`](findings.md), the
journeys in [`workflows.md`](workflows.md), the models in [`state-machines.md`](state-machines.md).

## The suite (`npm run qa`)

Vitest, with the unit suite's config (aliases, workers) and only `qa/**/*.test.ts`. It is not part of
`npm run checks`. A test named `F-nn` shows a finding: it is `finding(…)` (`qa/finding.ts`), an
`it.fails` that passes while the bug is there and goes red once it is fixed.

| File | What it holds | Journey |
|---|---|---|
| `props/turn.test.ts` | *Turn into*, P1–P4 over generated files (BOM, CRLF, key order, comments, block lists, unicode, `---` in the body); F-01, F-02, F-03 | J-CONVERT |
| `props/front.test.ts` | where frontmatter ends; F-05 | J-NOTES |
| `props/note-body.test.ts` | the note editor through headless BlockNote: N1 untouched = same bytes, N2 one paragraph retyped, N3 `merge3` | J-NOTES |
| `props/table-model.test.ts` | table op sequences against a model, T1–T4; F-06, F-07 | J-TABLES |
| `props/series.test.ts` | repeats against an independent walk, O1–O3, DST | J-EVENTS |
| `props/grammar.test.ts` | 12 grammars on generated sources, G1–G3; F-11 | J-BOARDS |
| `server/tasks-model.test.ts` | random task actions through the real routes, invariants I1–I5; F-04 | J-TASKS, J-PLAN |
| `server/events.test.ts` | event inputs and *this one* through the routes; F-08 | J-EVENTS |

```sh
npm run qa                                # everything, default run counts
QA_RUNS=3000 npm run qa -- qa/props       # more generated cases per property
QA_SHOW=1 npm run qa -- -t F-             # run the findings as plain tests and see what each got
ANYDAG_TEST_WATCH=1 npm run qa -- qa/server   # the server tests on a watched vault, as `anydag serve` runs
```

A property that fails prints its seed and the shrunk counterexample; `fc.assert`'s `seed` and
`path` replay it.

## Sync (`F-09`)

The existing harness, on seeds nobody had run:

```sh
ANYDAG_API_SEEDS=1000 ANYDAG_API_SEED_FROM=20000 npx vitest run api/test/converge.test.ts -t "holds on"
ANYDAG_API_SEED=20633 npx vitest run api/test/converge.test.ts      # one failing seed, with its steps
```

## The app in a browser

Against `npm run dev` on a seeded scratch vault (never `boards/local/`), on ports of its own:

```sh
node qa/browser/seed.mjs /tmp/qa-vault                       # an empty folder
ANYDAG_API_PORT=3691 ANYDAG_PORT=3591 ANYDAG_HOME=/tmp/qa-home ANYDAG_VAULT=/tmp/qa-vault \
  bash scripts/dev.sh --strictPort
BASE=http://127.0.0.1:3591 node qa/browser/survey.mjs      # read-only: 19 pages × 2 widths, axe, console
BASE=http://127.0.0.1:3591 node qa/browser/journeys.mjs    # WRITES: drives F-03, F-07, F-08, F-04
```

They write `qa/report/shots/*.png`, `qa/report/survey.json` and `qa/report/journeys.json`; the
screenshots here are from the run the findings cite. They are not compared to baselines (that is
`npm run e2e:docker`'s job).

## The visual report

`report.html` is one self-contained page (data and screenshots inline) built from `data.json` and
`template.html`; edit those, not the output. The screenshots go in as WebP:

```sh
mkdir -p /tmp/qa-art && for f in qa/report/shots/*.png; do cwebp -quiet -q 70 -resize 1100 0 "$f" -o /tmp/qa-art/$(basename "${f%.png}").webp; done
python3 qa/report/build.py /tmp/qa-art
```
