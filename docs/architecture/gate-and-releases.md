# The gate and releases

> Versions, the branch model, how a release is cut, and what `npm run checks`, the hooks and CI run.
> [`CONTRIBUTING.md`](../../CONTRIBUTING.md) is the contributor's view of the same rules, and
> [`docs/RELEASING.md`](../RELEASING.md) the step-by-step for a maintainer.

## Versions and releases

The version is semver: `MAJOR.MINOR.PATCH`, a beta `X.Y.Z-beta.N`, or a nightly
`X.Y.Z-nightly.YYYYMMDDHHmm` (UTC, one numeric identifier, because a semver number may not start with
a zero and `0230` would). `scripts/lib/version.mjs` defines the three forms. They are said in three
places that must agree — `VERSION`, which every build reads, `package.json`'s `version`, which
electron-builder names a release by, and the lockfile's root — and `node scripts/set-version.mjs`
writes all three. `check:version` (in `npm run checks`) refuses a tree where they differ or where
any is not one of the forms.

It reaches the server's `/api/health` through `server/build.mjs`'s `__ANYDAG_VERSION__`, the desktop
shell through `desktop/build.mjs`, the page's `<meta name="version">` and Settings' About tab through
`vite.config.ts`, and `anydag --version`.

| Bump | For |
|---|---|
| `MINOR` | a feature, a page, a route — anything a person would notice (while `MAJOR` is 0, a breaking change too) |
| `PATCH` | a fix to something already released |

**The branches are Git Flow.** `develop` is the default branch, every pull request targets it, and
its `VERSION` is always the *next* version to be released. `main` holds released code only and
changes only through a pull request from `release/X.Y.Z` or `hotfix/X.Y.Z` (a merge commit; the
`PR target` check refuses anything else). A `release/X.Y.Z` branch is cut from develop to stabilise a
version and kept after it ships; betas are tagged on it. Every merge into `main` is tagged `vX.Y.Z`,
and main is merged back into develop with the version bumped. Branches are never deleted after a
merge. Rulesets on GitHub hold all of it: a pull request for `main`, `develop`, `release/**` and
`hotfix/**`, no force-push or deletion, and `v*` tags and `nightly/**` branches that cannot be moved
once made. No branch's pull request needs an approval: `develop` since 2026-11-17, `main`, `release/**`
and `hotfix/**` since 2026-11-18 (#562). Only the owner has write access, so only the owner can merge:
an outside pull request is merged after the owner has read it, and every one into `develop` lands
through the merge queue (below). A required approval could only be met by bypassing it, since the owner
cannot approve their own pull request, which meant every merge was an `--admin` merge somebody had to
sit and wait for; 0.9.0's bench commit (#561) stopped there. **Giving anyone else write access reopens
this**: put a required approval back on `main` and `develop` first.

**The merge queue** (#503, GitHub's own since #1009). `develop` merges about twenty-five pull
requests a day, nearly all written by agents, and its ruleset used not to require a branch to be up
to date: two pull requests each green on an old `develop` merged and broke it together (one push run
in eight went red in the week before), and agents caught up by merging `develop` in by hand,
restarting CI each time. Until 2026-12-07 GitHub offered its merge queue only to a repository an
organization owns, so the queue was `scripts/merge-queue.mjs` on the maintainer's machine, one pull
request at a time; the repository moved to an organization, `anydagorg`, for GitHub's (#1009), and that
organization has been called `timscave` since 2026-12-23. How it works now:

- **A pull request joins with `gh pr merge <n> --auto`** once it is ready (or *Merge when ready* on
  the page). It enters the queue when its own checks are green and its threads resolved, and leaves
  it merged or with a reason on its timeline. Nobody updates a queued branch from `develop`, and
  nobody merges into `develop` around the queue: the `develop: integration` ruleset's `merge_queue`
  rule makes the queue the only way in for everyone but the admin bypass (below).
- **The queue tests what will land.** It builds `gh-readonly-queue/develop/…` branches: `develop`,
  then each queued pull request on top of the ones before it, up to five at once, and runs the
  required checks on each (`merge_group` in `ci.yml`, `checks.yml`, `e2e.yml` and `pr-policy.yml`).
  It merges an entry when its own group is green (`ALLGREEN`), as a squash. A red group takes its
  pull request out and rebuilds the ones behind it without it. So the ruleset no longer requires a
  branch to be up to date (`strict_required_status_checks_policy` is off): the queue tests the
  merge on the current `develop` instead, and five land in the time one used to.
- **The policy checks answer the queue at once.** `PR title`, `PR target` and `Linked issue` judge
  the pull request, which a queue's branch has not got: in a `merge_group` their jobs are skipped,
  and a skipped required check passes. They already passed on the pull request it came from.
- **A conflict is the author's.** A pull request that conflicts with `develop` cannot join, and one
  that conflicts with an entry ahead of it is taken out when that entry lands. Merge `develop` in
  (or rebase a stacked branch whose base landed as a squash onto `develop`), push, and join again.
- **The back-merge after a release is the exception**, the one merge that must keep both parents:
  the queue squashes, so the maintainer merges it with a merge commit through the admin bypass
  (`gh pr merge <n> --merge --admin`, *A stable release*, step 10, in `docs/RELEASING.md`).

What the local queue's first batch (0.9.0, thirteen pull requests on 2026-11-18) taught, and how it
reads now:

- **A pull request that changes the gate, or carries a `*-baseline.json`, is best queued alone.**
  #546 added two checks to the fast tier with four pull requests queued behind it; each then failed a
  check that did not exist when it went green, and its complexity baseline, taken before the rest
  landed, read their functions as new. GitHub's queue tests each entry on top of the ones before it,
  so a new check now fails the group it lands in rather than `develop`, and the pull request that
  broke it is the one taken out; a baseline taken on an older `develop` fails the same way, and is
  retaken on the current one before it joins again. A pull request adding a **required job** to a
  workflow still needs the ruleset changed with it, by hand.
- **What lands ran the checks its change reaches, and a release runs them all** (#828, decided on
  6 December for the QA baseline, #814). From #560 the queue landed only on the whole browser suite:
  a selection of the `@smoke` tier plus the specs `scripts/e2e-plan.mjs` traced to the change missed
  what a change reaches through the page (#540 broke `e2e/touch-targets.spec.ts`, #545 shipped an
  undersized switch), so `e2e.yml` ran everything for a pull request labelled `queue`, and the queue
  kept auto-merge off until a whole run was green — about three minutes more a landing (a median 5.3
  min, p90 6.2, against 2.2, p90 3.3). Now **the selection is by journey**, and the queue lands on
  it:
  - **One map from paths to journeys**, `scripts/journeys.mjs`: each journey of `qa/workflows.md`
    names the code that reaches it, its e2e specs and its `qa/` tests (properties and model tests). A
    change to `src/table/` reaches J-TABLES — `tables.spec.ts` and the failure-state matrix, and
    the table and SM-SAVE model tests. **A path the map does not know reaches every journey** —
    the whole browser suite and every `qa/` test — and so does what everything stands on
    (`package.json`, the lockfile, `vite.config.ts`, `src/App.tsx`); prose, unit tests, CI config
    and the tooling under `scripts/` reach none.
  - **In a pull request and in the queue, the selection only.** `e2e.yml` runs the `@smoke` tier
    (always, for a change the browser can see), the specs the change's kinds ask for (screenshots,
    surfaces, sync) and the reached journeys' specs, sharded five ways — eight when it is the whole
    suite (#1008). CI's `unit` job runs the unit suite with only the reached `qa/` tests (`QA_SELECT`,
    from `e2e-plan.mjs --field qa`; `vitest.config.ts` reads it). The queue's group runs the same
    selection, traced from the group's base on `develop`. The commit hook still runs every `qa/`
    test, and the nightly the whole browser suite, so a gap in the map shows the next morning. The push to `develop` runs the `@smoke` tier only
    (#1008): its squash holds the tree the queue tested, and running everything again cost ten
    minutes and four runners a landing.
  - **At a release, everything at release counts**: every e2e spec, every property 10,000 times on a
    random seed, and the visual review of the whole app (*A stable release* in `docs/RELEASING.md`).
  - **The map is held**: `test/journeys.test.ts` (in `npm run checks`) fails when a journey of
    `qa/workflows.md`, an `e2e/*.spec.ts` or a `qa/**/*.test.ts` belongs to no journey, or the map
    names a file or a path that is not there. A new spec or `qa/` test is a line in the map in the
    same pull request. And **each phase-1 journey has its `@smoke` test**, named by its own tag
    (*The `@smoke` tag* below).

A burst lands in groups: the queue builds up to five entries at once, each tested on the ones
before it, so a green `develop` no longer costs one CI run per pull request in sequence.

**The visual review** (#528) is a local tool for how the app looks: a script
on the maintainer's machine, `scripts/visual-review.mjs`, driven by the `visual-review` skill
(`.claude/skills/visual-review/`) in the maintainer's own Claude Code or OpenCode. **Nothing of it
runs in CI and it needs no secret**; the pixel comparison above stays the gate. The comparison catches
a change nobody meant; it cannot catch one somebody meant that looks wrong — the baseline is
regenerated and committed, and the check passes — nor drift from `DESIGN.md` that looks plausible on
its own. `node scripts/visual-review.mjs <pr>`:

- **Skips at once** a pull request that touches nothing the chrome is drawn from (`src/styles/`,
  `src/ui/`, `src/settings/`, `src/blocks/`, `src/feedback/`, `src/telemetry/`, `themes/`,
  `DESIGN.md`, `e2e/surfaces.spec.ts`, or a baseline but the diagram's `reference` and `export`
  ones): it prints `{"skip": true}` after one `gh` call, and the skill stops there — no Docker, no
  agent, no cost.
- **Renders both sides**: two worktrees under the git directory (`.git/visual-review/base`, `…/head`),
  at the merge base and at `refs/pull/<n>/head`, each running the chrome's screenshot specs (every
  spec with a `toHaveScreenshot` but `reference` and `export`; `e2e/surfaces.spec.ts` holds every
  top-level surface in light and dark) through `scripts/e2e-docker.sh` with its snapshot folders
  emptied, so every picture is a fresh render in the pinned image. The worktrees and their Docker
  `node_modules` volumes are kept between runs, and a capture of the same two commits is reused.
- **Pairs the pictures** into `.git/visual-review/pr-<n>/{before,after,diff}/`, compared pixel by
  pixel (`scripts/lib/png.mjs`, no dependency): a pair whose moved pixels are under a ten-thousandth
  of it is `same`, the rest `changed`, `new` or `removed`, in `manifest.json` beside the code's
  `diff.patch`. The agent reads the changed pairs, `DESIGN.md` and the skill's critique checklist
  (`references/critique.md`, written for this repository from the *impeccable* skill's critique and
  audit dimensions; impeccable itself is used when installed, and nothing depends on it), and writes
  `review.json`.
- **Posts one comment**, edited in place on a re-run (a hidden marker finds it): the regressions with
  their before and after, the notes, what changed and looks right. The pictures are pushed as one
  commit to `refs/visual-review/pr-<n>` — outside `refs/heads`, so no clone fetches it and no
  workflow starts — and linked by that commit's sha; each review's commit is chained on the last, so
  an older comment's pictures stay reachable.

**`--all`** renders every surface at `origin/develop` (or a ref) for an audit of the whole app's
chrome, a step before a release (`docs/RELEASING.md`): the agent writes `report.md` beside the
pictures and offers its findings as issues. Its checklist carries the design refresh's decisions
(depths 1 to 8 of `docs/design-refresh/DECISIONS.md`) as rules that name their decision and say *must
fix* or *should fix* (#830), so the audit judges the shipped chrome against what was agreed as well as
against `DESIGN.md`. **It is advisory.** Whether a regression it reports
should hold a pull request — run on each one that changes chrome before it joins the queue — is decided
after a few weeks of seeing how often it is right.

**A release is a tag, and the workflow checks where it stands.** `release.yml` runs on `v*` tags that
are not nightlies: a stable tag must be on `main` and a beta on `release/<core>` or `hotfix/<core>`.
It runs the whole tier — `checks.yml` with the QA suite at 10,000 runs a property on a random seed
(every `qa/` test, whatever a pull request's selection was), the api's harness and its Postgres suites,
`e2e.yml` with `scope: full` (every spec), the desktop app packaged and opened — and publishes only
when `scripts/check-release-assets.mjs` finds every installer and the update feeds for the version's
channel.

**Linux only for now (#1021).** AnyDag ships for Linux alone until macOS and Windows come back in a
later wave: no workflow that a pull request, the merge queue, a nightly or a release runs asks for a
macOS or Windows runner. `desktop-build.yml`'s default `os` is `["ubuntu-latest"]`, `ci.yml`'s `all`
is Linux, `checks.yml`'s `core` matrix is Linux, and `check-release-assets.mjs`' `SHIPPED` is
`["linux"]`, so a release and a nightly publish the AppImage and `<channel>-linux.yml` alone. Every
macOS and Windows code path stays — `desktop/package.mjs`, signing where the secrets allow (*The
desktop app*), the core's cross-build — so turning one back on is its runner in those lists and its
name in `SHIPPED`; *Linux only, for now* in `docs/RELEASING.md` is the whole list.

**A stable release carries its development health report** (#529). After publishing, `release.yml`
runs `node scripts/release-report.mjs <version>` and attaches the JSON and the Markdown to the release.
The script gathers the window **since the previous stable tag** — fixed by the tags, not by the clock —
from the tags, the GitHub API and `docs/bench/`, and writes `docs/metrics/<version>.json`, the raw
record, plus the report rendered from every JSON in that folder. Each metric has a value, a rolling
7-day value and a trend across the releases before it; a metric whose source does not exist yet (or
depends on #526, #527, #112 or #528) says `n/a` and why. The back-merge commits the files
([`docs/RELEASING.md`](../RELEASING.md), steps 9–10), so the next release renders the trend offline and
a moved number is a diff. The report informs; it gates nothing. Definitions, the window and the
security-counts-only rule: [`docs/metrics/README.md`](../metrics/README.md).

**A nightly is built from develop by itself.** `nightly.yml` runs at 02:00 UTC (and by hand): if
develop has moved since the last one, it makes a `nightly/<version>` branch holding one commit that
stamps the version, runs the whole tier against it, and then tags it `v<version>` and publishes a
pre-release. **The tag comes last** (#1175): GitHub's releases feed lists every tag, released or not,
and an installed app takes the newest one, so a failed nightly's tag stopped every update check on the
channel until the next nightly published. It keeps the GitHub *releases* of the newest seven nightlies and never deletes a tag or a
branch — electron-updater reads the ten newest releases, and ten nightlies in a row would hide a
beta's next version from it. Beside the build it runs the two resource guards,
`node scripts/bench.mjs --guard` (idle CPU on a 1k-file vault, a 200-node layout), which go red on a
2x regression and hold nothing back, and the whole bench at every vault size (`bench, full`), whose
JSON is kept ninety days as the run's `bench-<version>` artifact so the numbers can be plotted night
over night — see *The bench* in [`limits.md`](limits.md). And it keeps
**an issue per test that passed only on retry** (#494): the suite retries a failed test once, so a
flake leaves the run green; the `flaky tests` job merges the full suite's shards into Playwright's
JSON, lists the flaky tests with `scripts/flaky.mjs`, and opens an issue for each
(`flaky: <spec> › <test>`, `status: triage`, `type: bug`, `area: ci`) or comments on the open one with
that title. The night's list is also in the run's summary, as are the whole tree's duplication and
complexity totals (#526, *Duplication and cognitive complexity* below), from the `waste` job that
runs whether or not there is a build.

**The update channel is the version's own word.** `0.2.0` is `latest`, `0.2.0-beta.1` is `beta`,
`0.2.0-nightly.…` is `nightly`. The update files are named after it (`latest*.yml`, `beta*.yml`,
`nightly*.yml`) and electron-updater reads the same word off the running version, so a
stable build never sees a pre-release and a nightly build follows nightlies. `desktop/main.ts` sets
`allowPrerelease` from it and never sets `autoUpdater.channel`, whose setter turns on
`allowDowngrade`. **electron-builder does not read the channel off the version for the `github`
provider** (its `detectUpdateChannel` is for `generic` and S3-like ones), so `desktop/package.mjs`
passes `-c.publish.channel=<word>` for a pre-release, and fails a build whose update files do not match
its channel. Without it every nightly wrote `latest*.yml` and none published (#116). The word is the
*default*: Settings → About lets a person follow another channel on their machine (#525), handed to
the updater as a feed (`desktop/feed.ts`), still without `autoUpdater.channel`, and going back to a
steadier channel installs an older version only after the person confirms it (*Updates* in
[`desktop.md`](desktop.md)). A tag in the feed with no
update file is passed over there (#1175).

**The file names are the updater's URLs**, so none has a space (Windows' and macOS' are kept for when
they ship again): `AnyDag-<v>.AppImage`,
`AnyDag-Setup-<v>.exe`, `AnyDag-<v>-<arm64|x64>.dmg` and `.zip`. electron-builder's default
Windows name has spaces, which GitHub turns into dots on upload, and `latest.yml` would then name a
file the release does not have. **The landing page's names have no version**: a stable release also
holds `AnyDag.AppImage` — and, once they ship again, `AnyDag-Setup.exe` and `AnyDag-<arm64|x64>.dmg` —
copies that `release.yml` makes with `scripts/stable-downloads.mjs`, because `site/` links
`releases/latest/download/<name>` and asks GitHub's API nothing. `test/site-downloads.test.ts` holds
the page's links to those names, so the page links nothing a release does not hold; while Linux ships
alone it says Windows and macOS are coming.

## Gate

**`npm run checks` is the fast tier** (`scripts/checks.sh`): `biome lint` → `biome format` (check only) → knip → typecheck →
`check:version` → `check:case` → `check:theme` → `check:literals` → `check:icons` → `check:skill` →
`check:design` → `check:states` → `check:site-colours` → `check:openapi` → `check:duplication` → `check:complexity` → vitest (parity and the QA suite included). It has three readers — the pre-commit hook, CI's `checks.yml`, and
`scripts/gate.sh` — one list, so a check added is added everywhere. It needs no browser and no
network and takes about half a minute, which is what lets it sit in a commit hook: `tsc` is
incremental (its build info under `node_modules/.cache/tsc/`, which CI caches too) and the unit suite
shares modules between the files each worker runs. `npm run gate` is the fast tier and then the
browser suite.

**Lint is Biome, and promises are typescript-eslint.** `biome.jsonc` holds Biome's recommended
*correctness* and *suspicious* rules, with every rule turned off or narrowed carrying its reason;
`useExhaustiveDependencies` is off on purpose (effects here deliberately have no dependency lists).
`npm run format` and `format:check` are Biome's formatter over `ts/tsx/mjs/cjs/js`; the fast tier
fails on a file it would change, so run `npm run format` before committing (or let your editor's
Biome extension do it). A whole-tree reformat is its own commit, listed in `.git-blame-ignore-revs`. `npm run lint:promises` is typescript-eslint's
three promise rules (`no-floating-promises`, `no-misused-promises`, `await-thenable`) over one program
that includes `e2e/` and `desktop/`, which no `tsc` step checks — about 27 s, so it is CI's `promises`
job and the pre-push hook's, not the commit hook's. It runs under `node --max-old-space-size=6144` (#1031): the
whole-tree program peaks at about 2.7 GB of heap (3.2 GB resident, measured December 2026) and dies under a 2 GB
limit, which is what Node chose by default on the machine #1031 failed on; the script carries the limit, so CI's job and the hook get it with no `NODE_OPTIONS`.
Raise it with the measurement when the tree outgrows it. Biome's own promise rules are not used: they infer types without `tsc`, and
missed an unawaited `fs.readFile()` while flagging correct code. **knip** (`knip.jsonc`) holds the count
of unused files, exports and dependencies at zero; each exception in it says why.

**Duplication and cognitive complexity are held still, not cleaned up (#526).** Most of the code is
written by agents, and agent-written code piles up two kinds of waste: the same block in a second and
third place, and functions whose branching has stopped fitting in a reader's head. Both are now
measured, and only a **change that adds to them** fails — the tree's existing total is a number to
bring down, not a red gate on work that did not touch it.

- **Duplication is jscpd**, pinned at 5.4.3, in `.jscpd.json`. It scans TypeScript, TSX, JavaScript
  and JSX at five lines and fifty tokens — below that a match is a coincidence more often than a
  copy. A pull request (or a commit, through the hook) is compared with the commit its branch forked
  from by clone **fingerprint**, `--baseline-from-ref`: content, not line numbers, so an untouched
  old clone in a file a change edits stays quiet, while a block pasted a second time is new and
  fails with both locations named. Its exceptions: `**/test/**` and `**/e2e/**` (a test restates a
  fixture on purpose, so the copy is the point), `**/fixtures/**` and `**/__golden__/**` (fixtures
  and goldens), `boards/**` (vault fixtures, the user's data shape rather than code), `themes/**`
  (theme JSON is data), `icons/data/**`, `src/dsl/icon-names.ts`, `src/dsl/emoji-names.ts` and
  `src/render/icon-index.ts` (generated, one from another, so their duplication is by construction),
  and `**/dist/**`, `release/**`, `test-results/**`, `.dev-home/**`, `**/node_modules/**` (built,
  installed or written by a run). jscpd's parser is strict JSON and refuses a comment, so the reasons
  are here rather than beside the patterns.
- **Complexity is Biome's `noExcessiveCognitiveComplexity` at 20.** The rule is in `biome.jsonc`
  with `level: "off"`: 306 functions were already over 20 when the check landed, and printing them
  in every lint run would bury the one line the lint is about. `scripts/check-complexity.mjs` runs it
  with `--only`, over the whole tree, and keeps the findings in the files a change touches.
  `scripts/complexity-baseline.json` holds each function's name and score per file at the landing,
  and a finding that is not in it — or whose score rose — is what fails. Names and scores rather
  than line numbers, so a block that moves within its file is not reported as new. 20
  is measured, not guessed: on 2026-11-18, 473 functions were over Biome's default 15, 306 over 20,
  201 over 25 and 141 over 30, and the worst (a chart layout) 255 — 15 is a parser's first switch
  plus two branches, which this codebase has everywhere. Suppressing 306 functions in place was the
  alternative and lost: it puts a comment in the middle of the code for a fact about a number. After
  a deliberate refactor, `npm run complexity:baseline` rewrites the file — in a commit of its own,
  and never to make a red change green.

Both run as steps of the fast tier (`check:duplication`, `check:complexity`), so the commit hook
catches them, CI's `fast tier` job is the authority, and `gate.sh` runs them too; `.githooks/pre-push`
runs them again beside its two slower checks, because a commit made with `ANYDAG_NO_HOOK=1` never saw
the hook. They compare with `--base`, else `ANYDAG_BASE` (CI sets it to the pull request's base commit
and fetches that commit, since a checkout is one commit deep), else the merge base of
`origin/develop` and `HEAD`, else `origin/main`; a nightly or a release checkout at a tag has no
change to measure and says so instead of failing. Together they cost about 0.7 s: the static half of
the fast tier measured 4.5 s before the change and 5.2 s after on a twelve-core machine, and
`npm run checks` 33 s warm before and 33–34 s after — the unit suite dominates it, and the run-to-run
spread is larger than the addition, so the tier stays where a commit hook can hold it.

The whole tree is measured **every night** by `nightly.yml`'s `waste` job (`npm run
report:duplication`, `npm run report:complexity`), which runs whether or not there is a build, holds
nothing back, and writes the totals and the largest clones and most complex functions to the run
summary — the list follow-up issues are opened from. Refactoring the existing clones and functions is
out of scope here (#526): the baseline and the nightly's list are how it gets smaller, one issue at a
time. The optional agent-assisted suggestion — where a clone's shared helper should live in terms of
the layer table in `CLAUDE.md` — is not part of it.

**The QA suite runs at two counts (#827).** `qa/` holds the property and sequence tests of the QA
baseline (#814): fast-check generating files, op sequences, grammar sources and task actions, and
holding each promise over them (`qa/README.md`). It runs twice over, decisions QP1–QP3 of #814:

- **In the fast tier, every property about 100 times on a fixed seed.** `vitest.config.ts` includes
  `qa/**/*.test.ts`, so the commit hook, CI's `unit` job (on a pull request, the tests its change
  reaches — below) and `gate.sh` run it with the unit suite, in
  the same workers — which have already imported what it imports (the server, the grammars, BlockNote),
  so it costs its tests and not a second start. Measured on eight cores against the unit suite without
  it, run alternately: 48 s and 48 s with it, 51 s and 47 s without, 200 s and 201 s of CPU with,
  201 s and 192 s without — within the run-to-run spread. The whole `npm run checks`, on the same
  machine at a load under five: 55 s and 60 s before, 57 s and 57 s after. Alone, its tests are about
  7 s of CPU. Two
  properties take a share of the count rather than all of it, because one case is slow: `series` O3b
  (0.1, 10 cases) and the `tasks-model` sequences (0.2, 20 cases). The seed is fixed (`qa/env.ts`) so a
  pull request never fails on a case its change did not reach.
- **In the nightly and a release, 10,000 times on a random seed.** `checks.yml`'s `qa` job, on with
  `qa: true` (both `nightly.yml` and `release.yml` pass it), runs `npm run qa:deep`, writes the seed to
  the run summary, and fast-check prints it with any failure's shrunk case. It holds the publish back,
  as the rest of `checks.yml` does: a failure is a bug no pull request ran into, not a flake. A full
  run was 96 s on three workers here (170 s of CPU, seed 886453386, every property green), and the
  job's limit is half an hour.
- **A counterexample is committed and filed (QP3).** Its shrunk input becomes a fixed `finding(…)`
  test beside the property — an `it.fails` naming its issue, until the fix turns it into a plain test —
  and the issue is filed with the seed and the case. The procedure is *A counterexample* in
  `qa/README.md`. `QA_RUNS=<n> QA_SEED=<seed> npm run qa` replays a run.

Sync is phase 2 (#840): `qa/phase2/` (F-09 on the convergence harness) is out of every run unless
`QA_PHASE2=1`, and `api/test/converge.test.ts` keeps its own counts — ten seeds in the unit suite, a
hundred in the nightly's `api server` job.

**A pull request runs the `qa/` tests its change reaches** (#828). On a pull request — in the merge
queue too — CI's `unit` job sets `QA_SELECT` to the `qa/` tests of the journeys the change reaches
(*The merge queue*, above): `scripts/e2e-plan.mjs --field qa` answers `all`, `none` or the list, and
`vitest.config.ts` includes only those. A changed `qa/` test runs itself; a change to what `qa/` runs
(a generator, the harness, `vitest.config.ts`) runs all of them. Unset — the commit hook, a push, the
nightly, a release — is all of them, so the fixed seed's hundred cases still run on every commit
somewhere before it lands.

**Secrets are refused before anything else** (`scripts/secrets.sh`, gitleaks with `.gitleaks.toml`).
The repository is public — the API server too — so a pushed secret is a published one, and no later
commit or history rewrite takes it back; the scan is the one check whose failure cannot be fixed after
the fact. It runs in three places: the pre-commit hook over the **staged** changes (`staged` — it reads
the index, which the rest of the hook does not, and needs no stash to do it), before the fast tier and
whether or not `node_modules` exists; `ci.yml`'s `secrets` job over the commits a pull request or push
adds (`range`, or `all` for a new branch), part of `CI passed`; and `nightly.yml` over the whole history
of `develop` (`all`), because a pull request's scan sees only its own commits and a newer gitleaks knows
key shapes an older one did not. Both CI jobs first run `selftest`, which plants a GitHub token in a
throwaway repository and fails if it is not refused — the guard against an allowance written so wide
that every scan passes. **An allowance in `.gitleaks.toml` names a file and a string, both**
(`condition = "AND"`), never a directory or a rule. Without gitleaks the hook warns and lets the commit
through (a hook that refuses every commit on a machine without the binary is a hook people turn off);
in CI, where `CI` is set, a missing binary is a failure. CI installs one pinned version, checked against
its published sha256 (`.github/actions/gitleaks/`). GitHub's own secret scanning and push protection are
on for the repository too (Settings → Code security). If a secret gets through: revoke it first
(`SECURITY.md`, *If a secret was committed*).

`.githooks/pre-commit` runs the secret scan and then the fast tier, `.githooks/pre-push` the two cheap checks CI used to be first to run (see *What runs where* below), and `npm run prepare` installs the hooks with
`git config core.hooksPath .githooks` — relative on purpose, so one setting serves every worktree.
`prepare` is `scripts/hooks.mjs`, which does nothing without git or a repository, because `npm ci`
runs it where there may be neither — and is Node, because npm runs a script line with `cmd.exe` on
Windows, where `command -v` and `true` are not commands. `ANYDAG_NO_HOOK=1` skips the hooks.

**The browser suite runs in one place, and that place is a Docker image.** Every screenshot is taken
and compared inside `mcr.microsoft.com/playwright:v<version>-noble`, where `<version>` is the exact
`@playwright/test` pin in `package.json` (`test/e2e-image.test.ts` holds `package.json`, the lockfile and
`.github/workflows/e2e.yml` to one number). `npm run e2e:docker` is that run on a laptop
(`scripts/e2e-docker.sh`: the repo mounted at `/work`, the host user's uid so the baselines and
`test-results/` it writes are yours, `node_modules` in a per-checkout named volume installed inside the
container, the dev server started by `playwright.config.ts` inside it, so it never meets your own on
3500); everything after the script's name goes to `playwright test`. `npm run e2e:smoke` is its `@smoke`
tier. **Regenerating baselines is `npm run e2e:docker -- --update-snapshots=all`, and nothing else
produces a valid one.** `npm run e2e:local` is the host's own browser and compares **no** screenshots
(`ANYDAG_NO_SNAPSHOTS=1` is set for it): the `neutral` theme is `system-ui`, so its cards are measured
by whatever fonts the machine has, and a host's layout is not the image's.

**Every spec imports `test` from `e2e/fixture.ts`**, which pins every page it opens, and every
request it makes itself, to the suite's vault (`test/e2e-fixture.test.ts` refuses the package's own `test`). One server serves the whole run, and `vaults.spec.ts` and `sync.spec.ts` move its default as the
point of their checks; a page that names no vault would pin whichever vault was opened last. A check
that is *about* the default — a bare `/`, a link to a vault that is not open — passes `onServerDefault`
beside its title and gets no pin. See *A page that names no vault lands in the server's default* in
[`things-that-will-bite.md`](things-that-will-bite.md).

**CI is a handful of workflows, and each required check always reports.**

| Workflow | Runs | On |
|---|---|---|
| `ci.yml` → `CI passed` | the fast tier (`checks.yml`: `fast tier` — `checks.sh static` —, `unit` and the watched store contracts, as three jobs side by side) and `promises`; the desktop app (`desktop-build.yml`) on Linux when something it is built from changed, on all three systems for `main`, `release/**` and `hotfix/**`; actionlint when a workflow changed | pull requests into and pushes to `develop`, `main`, `release/**`, `hotfix/**` |
| `e2e.yml` → `e2e` | on a pull request, the merge queue's included, what the change can reach (`scope: changed`: the `@smoke` tier plus the specs `scripts/e2e-plan.mjs` names, those of the journeys it reaches among them, #828), sharded five ways — eight when that is the whole suite, as for a path the journey map does not know; the `@smoke` tier sharded three ways on a push to `develop` and the whole suite eight ways on one to `release/**` (#1008), one run at a time per branch with only the newest push waiting; the shards' reports merged into one, off the path to `e2e` | the same branches; `workflow_call` with `scope: smoke \| full` |
| `ci.yml` → `secrets` (in `CI passed`) | gitleaks over the commits the pull request or push adds; the selftest first | the same events as `ci.yml` |
| `pr-policy.yml` → `PR title`, `PR target`, `Linked issue` | a Conventional Commit title; `main` only from `release/*` or `hotfix/*`; a pull request into develop closes a `status: ready` issue (the owner, bots and a PR labelled `no-issue` exempt) | every pull request event, including an edit or a label |
| `nightly.yml`, `release.yml`, `cut-release.yml` | see *Versions and releases* | a schedule, a tag, a button |
| `deploy.yml` → `backup and restore` | the api's deployment restored: a stack up, data through Caddy, `backup.sh`, a fresh stack, `restore.sh`, and the data read back | pull requests and pushes that touch `deploy/**` or `api/**`; a weekly cron (Monday 03:15 UTC); a button |
| `bench.yml` → `base against head` | when the change can reach the built page or server (`scripts/bench-plan.mjs`), the edit timings of the pull request's head and its merge base, built and measured in turn on one runner (`scripts/bench-compare.mjs`); the table in the summary and in one comment on the pull request; red only on a large regression of a stable metric — *The bench* in [`limits.md`](limits.md) | pull requests into `develop`; advisory, not required |
| `codeql.yml`, `dependency-review.yml` | static security analysis; new dependencies' advisories and licences | pull requests and develop; not required |

`CI passed` and `e2e` are summary jobs: a reusable workflow's jobs do not exist when the job that calls
them is skipped, and a workflow with `paths-ignore` never starts, and either leaves a required check
"expected" for ever. So the workflow always runs, decides what is owed, and the summary fails only when
something owed did not pass. `scripts/e2e-plan.mjs` decides what the browser can see (prose, CI config,
unit tests and the desktop shell are nothing to it; `boards/` is a fixture, not prose).

**The path from a push to a green pull request is the `e2e` chain, and it was cut to its fixed cost**
(#258, which has the numbers). A shard pays about 47 s before its first test — pulling the image,
`npm ci`, starting the dev server; about 1.2 min with the container's start — so the pull request's
selection is split five ways and the whole suite eight (#1008: four shards had taken 7–10 min, the
slowest setting the pace), and `e2e` does not wait for the merged report. A pull request's shards each ask
`e2e-plan.mjs` for the selection after `npm ci`, because only there can it ask Playwright's
`--only-changed` which specs a change under `e2e/` reaches; the `plan` job, which has no
`node_modules`, only decides whether anything runs. **A push to `develop` runs the `@smoke` tier
once for the tip, not once a merge** (the whole suite until #1008; a push to `release/**` still runs
it): the push runs share one concurrency group per branch, which lets one run finish and keeps only
the newest waiting. Ten merges in ninety seconds had started forty
four-minute shards and queued every open pull request for up to four and a half minutes. A red push
run is bisected among the merges since the last green one; the nightly runs the whole suite again.

**The `@smoke` tag** (`test("…", { tag: "@smoke" }, …)`) is a promise about *breadth*: a new surface gets
one fast test in it. Tag a test that touches a surface nothing tagged touches; do not tag a second test
for a surface that has one — the tier is about two minutes on three workers, and every pull request
runs it.

**And its depth is the journeys'** (#839, B1 of *The bar* in `qa/README.md`). Every phase-1 journey of
`qa/workflows.md` has a `@smoke` test that does the job a person comes to do, start to finish, and
reads the file on disk at the end — not only the DOM — and the test says which journey it walks in its
own tag: `{ tag: ["@smoke", "@J-NOTES"] }`. One test may walk a journey and another journey too, and a
journey may have several. **A test that already walked a journey is tagged, not rewritten.** The tag
is read statically (`smokeCoverage` in `scripts/journeys.mjs`, held by `test/journeys.test.ts`, so by
`npm run checks`): a phase-1 journey with no `@smoke` test tagged with its id, a tag in a spec the
journey does not list in the map, and a `bar` that says `B1: true` without one (or one without the
other) each fail. **The depth stays out of the tier**: a journey whose walk is slow — seconds of
waiting on a server or a timer — keeps its fast test in `@smoke` and the rest in the spec's other
tests, which run with the journey's selection and in full on a push. A journey's test that fails on a
bug that is not fixed is a `test.fail` naming the issue, never a missing tag. What no test can reach
is a line in `docs/RELEASING.md` (J-DESKTOP: *The desktop app, by hand*); J-AGENT goes through MCP
(`e2e/agent.spec.ts` spawns `anydag mcp` and speaks to it with the MCP client), J-ASSIST runs on the
scripted harness `ANYDAG_CHAT_FAKE=1` (`server/chat/fake.ts`) rather than a model login.

**What runs where** (#258 measured it; the numbers are on the issue):

| Where | Runs | About |
|---|---|---|
| pre-commit | the secret scan, then `npm run checks` (`checks.sh`: static half, then the unit suite) | 28 s on twelve cores |
| pre-push | `npm run lint:promises`, the store's contracts over a watched vault and the two waste checks, side by side; the browser selection only with `ANYDAG_PREPUSH_E2E=1` | 30 s |
| pull request, the merge queue's too | all of the above again (CI is the authority: hooks can be skipped and machines are dirty) — the unit suite with the `qa/` tests the change reaches —, the desktop app on Linux, and the browser selection below, sharded five ways (eight for the whole suite) | the required checks green in about a minute and a half |
| push to `develop` | the fast tier and the browser suite's `@smoke` tier, once for the newest push of a burst (#1008) | |
| nightly, release | everything — every e2e spec, every `qa/` test 10,000 times on a random seed — with the api's Postgres suites and the desktop app on Linux (the only system that ships for now, #1021) | |

**`pre-push` runs the two cheap checks that only CI used to run, the two waste checks, and the
browser suite only when asked.** Those two were what went red on pull requests; together they are
about half a minute, so they belong before the push. The duplication and complexity checks (#526) join
them at about a second, because the fast tier's copy is skipped by a commit made with
`ANYDAG_NO_HOOK=1`. The browser suite was the same `@smoke` grep in the same image that the pull
request runs a minute later, a minute of every push spent repeating CI, so it moved to the pull request
(`scope: changed`) and is opt-in here. Nothing new on the push (every sha is already on a remote) → no
checks, one line saying so; only prose changed (a `.md` outside `boards/`, or `docs/`) → no checks.

**The browser selection** is `scripts/e2e-plan.mjs`'s answer for the diff against `origin/develop` (else
`origin/main`, else the whole suite), one `--grep`: docs, CI config and unit tests run nothing;
application code the `@smoke` tier, and the specs of the journeys it reaches (`scripts/journeys.mjs`,
#828: `src/table/` runs J-TABLES' specs; a path the map does not know is the whole suite); what can move
pixels (`boards/`, `icons/`, `themes/`, the drawing layers of `src/`) also `reference.spec.ts` and
`surfaces.spec.ts`; the chrome (`src/ui/`, `src/settings/`) also `surfaces.spec.ts`, every top-level
surface in light and dark (#528); `api/` and `server/sync/` also `sync.spec.ts`; and a change under
`e2e/` the specs Playwright's `--only-changed` traces it to. The same answer's `qa` field is the `qa/`
tests a pull request's `unit` job runs. A pull request's shards run it; so does
`ANYDAG_PREPUSH_E2E=1 git push`, in the image when Docker answers, else on the host with no screenshots,
and it says which. The number of browsers comes from the machine (`scripts/e2e-lib.sh`: cores − 2 and
free memory at 600 MB a worker, clamped to 1..6) and the run prints why; `ANYDAG_E2E_WORKERS` overrides.

**`playwright.config.ts` sets `retries: 1`.** A check that passes on its second try is reported as
`flaky` on Playwright's summary line; one that fails twice is a failure. Under `CI` it also sets
`forbidOnly` and `trace: "on-first-retry"`.

**The hooks never stash**, the usual trick for checking the index rather than the working tree: the
stash stack is shared with every worktree, so a hook that pushes and pops could restore somebody
else's work over yours. They check the working tree, and `tsc` and `vitest` are whole-project
questions anyway.

`check:icons` fails on a manifest name that did not make it into the bundle, on a stale
`src/dsl/icon-names.ts`, and on any `icon=` in `boards/` that resolves to nothing — the vocabulary is
dense with near-misses, and `groq`/`grok`, `together`/`tether` and `zookeeper`/`keeper` are each two
different companies.

`check:skill` holds `skills/anydag/SKILL.md` — the document an agent reads before it draws anything —
to the code it describes, through the closed sets a prose document still contains: every theme is
named; the *Which type* table, `docs/dsl/` and `DiagramType` + `OWN_MODEL_TYPES` list the same
fourteen; the *Library* section names every layer and `GET /__board/library`; `docs/dsl/chart.md`'s
vocabulary is `chart`'s statement and form words; *Writing a note* names every block in
`NOTE_BLOCKS`; *Through MCP* names every tool in `TOOLS` and no other; every `anydag …` in *Through
the CLI* is a command `anydag help --json` lists, and every command group is named; and the
table code table matches `TABLE_CODES`. A missing skill is a failure, not a skip. The
cheat sheets under `skills/anydag/references/dsl` are a symlink to `docs/dsl/`, so they cannot drift.

`check:site-colours` holds the landing page's colours to the two Paper themes: the block
`scripts/site-colours.mjs` writes into `site/styles.css` must be what `themes/paper` and
`themes/paper-dark` say, the two `theme-color` tags too, and no colour is typed anywhere else in that
stylesheet. `npm run site:colours` rewrites them; *Colours* in `site/README.md` has the rest.

`check:openapi` regenerates the OpenAPI documents in memory (`scripts/openapi.mjs`, the `SPECS` list)
and fails when a committed copy in `docs/api/` is not those bytes: an API change is a diff in review,
and a spec nobody regenerated cannot land. *The OpenAPI document* in [`api.md`](api.md) has the rest.

`check:design` holds `DESIGN.md`, the chrome's design system, to the code in the same way, and counts the
descriptions longer than eight words against `scripts/chrome-descriptions.json`, a number that only goes down (#1210). Every
`--dag-*` variable it names exists in every theme. Every theme path it puts in backticks
(`ui.layer.toast`) resolves in every theme. Every class or `data-dag-*` attribute it puts in
backticks occurs under `src/` as a whole name, and every repository path exists. A trailing `*` or
`…`, or a `<placeholder>`, makes a name a prefix. A name `DESIGN.md` gives as an open decision goes
in the script's `PROPOSED` list (empty today) and must stay missing; when it lands, the check fails
until the file catches up.

**`check:states` holds the failure states (#833).** A component that writes, catches the write
failing, and nowhere shows the problem is how an edit is lost in silence, so `scripts/check-states.mjs`
reads every `.tsx` under `src/` and flags one that does all three. It is a heuristic over a file's text,
no parser, about a tenth of a second, and the script's header is its full account:

- **a write** is a `fetch` with `POST`, `PUT`, `PATCH` or `DELETE`, or a call to an exported function
  of `src/` that makes one, directly or through another of its own module (a `use…` hook is not one:
  its writes are told where it makes them);
- **a failure branch** is `.catch(`, a `catch` block, `"error" in`, `!<response>.ok`, or a `status`
  compared with a 4xx;
- **shown** is `<StateForm`, `<FileProblem`, a `Toast` with `tone="danger"`, the `dag:upload-problem`
  event (the board's toast) or `refuseLocked(` (the lock's pill).

A component that says its problem its own way and keeps what was typed goes on the script's
`ALLOWED` list with the reason; an entry that is no longer flagged fails too, so the list stays the
size of what is true. What the check cannot see — a hook's failure handled in another file, words it
does not know — is the browser's: **`e2e/failure-states.spec.ts` is the matrix** of the editors (note,
board in place and in the panel, table, task, event, project, Settings, rename, move) against the
failures (a first read that fails, a refused write, a stale `base`, the file deleted elsewhere, the
server gone, the app locked from another tab). Each cell checks that the one form (#665) says it, that
what was typed is kept, and that there is a next step. A cell is named `<journey> · <editor> · <failure>`
(`J-NOTES`, `J-CANVAS`, … for the QA journeys, #828), a cell that fails today is a `test.fail` naming
its open issue, and one that cannot happen is in its `NOT_A_CELL` with the reason. It is in the full
suite, not `@smoke`.

`test/parity.test.ts` runs in `npm run checks` too, so **a route, a command or a tool that
`docs/parity.json` does not name fails the commit that adds it** (see *Parity* in `cli.md`).

A stale HMR module can fail every check at once with a "does not provide an export named …" error,
or make the size assertion fire — restart the dev server before believing a mass failure.
