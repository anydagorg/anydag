# Releasing AnyDag

How a change travels from a pull request to an installer, and the exact steps for each kind of
release. The workflows are in `.github/workflows/`; this page is what to type.

## Linux only, for now

**AnyDag ships for Linux alone until macOS and Windows come back in a later wave (#1021).** No
workflow that a pull request, the merge queue, a nightly or a release runs asks for a macOS or
Windows runner: a release and a nightly build, check and publish the x64 AppImage and its updater
file (`latest-linux.yml`, `beta-linux.yml` or `nightly-linux.yml`), and the landing page links the
AppImage and says the other two are coming. The reasons: macOS runners are scarce for the
organization and held the merge queue up for ten minutes at a time, and nothing went to those
systems that anybody checked by hand, unsigned anyway.

Nothing of theirs was deleted — `desktop/package.mjs`, signing and notarisation, the core's
cross-build, the macOS and Windows steps of `desktop-build.yml`, the updater's `latest.yml` and
`latest-mac.yml` all stay. **To bring one back**, in one pull request:

1. its runner (`windows-latest`, `macos-latest`) in `desktop-build.yml`'s default `os` — the nightly
   and the release — and in `ci.yml`'s `all`; for macOS, `macos-latest` in `checks.yml`'s `core` matrix;
2. its name (`windows`, `mac`) in `SHIPPED` in `scripts/check-release-assets.mjs`, which then asks for
   its installers and its updater file;
3. its version-free copies in `scripts/stable-downloads.mjs` (`AnyDag-Setup.exe`, `AnyDag-arm64.dmg`,
   `AnyDag-x64.dmg`), and its buttons in both groups of `site/index.html` (and *macOS on Intel*
   under *Download*) — `test/site-downloads.test.ts` holds the page and the copies to each other;
4. its walk-through in *The desktop app, by hand* below, and the wording here and in
   `docs/architecture/desktop.md`, `core.md` and `gate-and-releases.md`.

The rest of this page describes the three systems where a step is a system's; while Linux ships
alone, a step for Windows or macOS is skipped.

## The model

| Branch | Holds | Changes by |
|---|---|---|
| `develop` | the next release. **Its `VERSION` is always the next version to be released.** The default branch. | pull requests (squash merge by default; a merge commit for a long-lived component branch) |
| `main` | released code only | a pull request from `release/X.Y.Z` or `hotfix/X.Y.Z`, **merge commit**, and the merge is tagged `vX.Y.Z` |
| `release/X.Y.Z` | one version being stabilised; betas are tagged here. Kept after the release, for history | fixes as pull requests into it |
| `hotfix/X.Y.Z` | an urgent fix to what is on `main` | cut from `main`, merged into `main`, then back into `develop` |
| `nightly/<version>` | one commit that stamps a nightly's version. Made by `nightly.yml`, **never deleted** | nobody |

Versions are semver, said in two files that must agree — `VERSION` and `package.json`'s `version` —
and in `package-lock.json`'s root entry. **`node scripts/set-version.mjs <version>` writes all three**;
`npm run checks` (`check:version`) refuses a tree where they differ.

| Version | Is | Tag on | Published as | Update channel |
|---|---|---|---|---|
| `0.2.0` | stable | `main` | the *latest* release | `latest` |
| `0.2.0-beta.3` | beta | `release/0.2.0` (or `hotfix/0.2.0`) | a pre-release | `beta` |
| `0.2.0-nightly.202611070230` | nightly | `nightly/0.2.0-nightly.202611070230` | a pre-release | `nightly` |

The nightly's stamp is `YYYYMMDDHHmm` in UTC, one number: semver forbids a leading zero in a numeric
identifier, so `HHmm` after a dot would be invalid before 10:00, and one number orders by the clock.
No other pre-release word (`rc`, `alpha`) is a release: `release.yml` refuses the tag.

## What runs when

| Event | Runs |
|---|---|
| a pull request into `develop`, in the merge queue too | fast tier (typecheck, lint, contracts, unit — with only the `qa/` tests of the journeys the change reaches); the desktop app on **Linux**, if something it is made of changed; `e2e.yml`'s selection: the smoke tier plus the specs of the journeys the change reaches (#828); the policy checks (title, target, linked issue); CodeQL; dependency review |
| a push to `develop` | fast tier, every `qa/` test; the whole e2e suite |
| a push to `release/**` or `hotfix/**`, a pull request into one, a pull request into `main` | the fast tier and the desktop app on **Linux** (Windows and macOS too once they ship again, *Linux only, for now*); e2e |
| `nightly.yml`, every night at 02:00 UTC | everything: fast tier, the api server's convergence harness and Postgres suites, full e2e, the desktop app on Linux — then publishes |
| a release tag | the same everything — every e2e spec, every `qa/` property 10,000 times on a random seed — then publishes; a stable release carries its development health report |

**The QA checks are selective until a release, and a release runs them all** (#828). A pull request
and the merge queue run what the change reaches, by the journey map (`scripts/journeys.mjs`, *The merge
queue* in `docs/architecture/gate-and-releases.md`): a path the map does not know reaches everything.
A release runs every check of *The bar* (`qa/README.md`) at release counts — B1 and B3 in the whole e2e
suite, B2, B4 and B6 in every `qa/` test 10,000 times, both in `release.yml`, and B5 in the visual
review of the whole app, on the release machine before the tag (step 5 below).

Docs-only changes (`**/*.md`, `docs/**`) skip the heavy jobs; the fast tier always runs, so a required
check always reports. **`CI passed`** (in `ci.yml`) is the one check that stands for the tier — a skipped
heavy job counts as passed only when it was not owed.

Pull requests into `develop` must have a Conventional Commit title and close an issue labelled
`status: ready` (the maintainer and bots are exempt); a pull request into `main` must come from
`release/*` or `hotfix/*`. `pr-policy.yml` says which rule failed and what to do.

## A stable release

1. **Check `develop`.** `CI passed` is green on its head. `VERSION` is the version you are about to
   release — say `0.2.0`. No nightly is waited for: the release's own run is the check (*Stable means*
   in `qa/README.md`).
2. **Cut the branch.** Actions → *cut-release* → Run workflow (it makes `release/<VERSION>` from
   `develop`'s head and refuses if the branch or the tag exists). By hand:
   ```sh
   git fetch origin && git push origin origin/develop:refs/heads/release/0.2.0
   ```
3. **Stabilise.** Fixes are pull requests *into `release/0.2.0`*, and `develop` goes on. A fix made on
   the release branch is back in `develop` through step 9.
4. **Betas, if you want them.** On the release branch (through a pull request into it if the branch is
   protected):
   ```sh
   git switch release/0.2.0 && git pull
   node scripts/set-version.mjs 0.2.0-beta.1
   git commit -am "chore(release): 0.2.0-beta.1"
   git push origin release/0.2.0
   git tag -a v0.2.0-beta.1 -m "AnyDag 0.2.0-beta.1" && git push origin v0.2.0-beta.1
   ```
   `release.yml` verifies the tag is on `release/0.2.0`, runs everything and publishes a **pre-release**.
   Anyone on the `beta` channel is offered it. Another beta is the same with `beta.2`.
   **Before the final release, put the version back:** `node scripts/set-version.mjs 0.2.0` and commit
   it on the branch, or the pull request into `main` would carry a beta's version.
5. **Measure the release.** On `release/0.2.0`, with the final version set and the tree clean, build
   what the bench measures and run it on the release machine:
   ```sh
   npm run desktop:build
   node scripts/bench.mjs --release --quick      # a few minutes; without --quick it is the whole bench
   ```
   It prints one Markdown table of ten fixed rows — startup to a drawn board, the page's first
   search, the server's memory at rest, the 1k-file vault's routes and a 500-item board — with the
   previous release's numbers from `docs/bench/<version>.json` beside them. Run it on the machine
   the numbers should describe (it needs a display for the startup row), with the app quit and
   nothing else heavy running. It is **not** run in CI: a runner's numbers are not the release
   machine's. `--save` also writes `docs/bench/0.2.0.json`; commit it on the release branch, so it
   reaches `main` with this pull request, because it is what the next release compares against. A row
   the machine cannot measure says `n/a`, and `--save` refuses a file that has one. The first release
   to carry the table has no file before it; its table has no previous numbers, and its own run is
   the baseline.
   **Then audit the chrome**, on the same machine, with the `visual-review` skill:
   `node scripts/visual-review.mjs --all origin/release/0.2.0` renders every surface in light and dark in the
   Playwright image, and the agent writes a report of what is inconsistent with `DESIGN.md`
   (*The visual review* in `docs/architecture/gate-and-releases.md`). It holds nothing back: file
   what it finds as issues, and fix on the release branch only what should not ship. This is the
   release's visual review of the whole app — check B5 of *The bar* for every journey at once, which no
   pull request runs (#828) — so a release is not tagged without it; a "must fix" it reports is fixed
   on the branch first (*Stable means* in `qa/README.md`).
   **Then walk the desktop app by hand**, on each system the release ships for — Linux, for now — with the
   installer the release branch built (`release/` from `npm run desktop:dist`, or the artifacts of the
   run): the journey J-DESKTOP of `qa/workflows.md`, whose last mile no test reaches (*The desktop
   app, by hand* below). A step that fails is an issue, and a release is not tagged over one that
   loses a person's work.
6. **Open the pull request** `release/0.2.0` → `main`, titled `chore(release): 0.2.0`, with the
   required checks green — the desktop app was built for it on each system the release ships for. **Merge it with a
   merge commit** (never squash: `main` keeps the release branch's history).
7. **Tag the merge commit** on `main`:
   ```sh
   git fetch origin
   git tag -a v0.2.0 -m "AnyDag 0.2.0" origin/main
   git push origin v0.2.0
   ```
   `release.yml` refuses a stable tag that is not on `main`, or that disagrees with `VERSION`. It runs
   everything — every e2e spec and every `qa/` property 10,000 times on a random seed, whatever the
   pull requests' selections ran — and publishes the *latest* release with the AppImage and
   `latest-linux.yml` — and nothing at all unless both are there (Linux only for now; with Windows
   and macOS back, their installers, `latest.yml` and `latest-mac.yml` too, signed where it has the
   secrets). Stable builds are offered it within the day. It also uploads a copy under a version-free
   name, `AnyDag.AppImage` (`scripts/stable-downloads.mjs`): the download button on anydag.com fetches
   `releases/latest/download/AnyDag.AppImage`. **A release published or marked *latest* by hand needs
   the copy too**, or the button answers 404.
8. **The notes** are generated from the merged pull requests by their labels
   (`.github/release.yml`: `type: feature`, `type: bug`, `type: docs`, `type: chore`, `dependencies`;
   `skip-changelog` leaves one out). Read them on the release page and edit, and paste the bench table
   from step 5 at the foot — it carries its own `### Bench` heading: one table, the same rows every
   release, with no commentary. The development health report (step 9) is attached to the release
   beside the notes.
9. **Take the report.** `release.yml` ran `node scripts/release-report.mjs 0.2.0` after publishing and
   attached `0.2.0.json` and `0.2.0.md` to the release. Download them onto the back-merge branch
   instead of regenerating them, so the committed JSON is the one the release carries:
   ```sh
   mkdir -p docs/metrics
   gh release download v0.2.0 --pattern '0.2.0.*' --dir docs/metrics
   ```
   The window is fixed by the tags, so a local run writes the same numbers, but the `npm audit`
   snapshot is recorded once (a live advisory database is not a historical record) — download the
   release's file rather than regenerating it. The definitions and the `n/a` rules are in
   [`docs/metrics/README.md`](metrics/README.md).

   Its `board` job also moved the project board's **Dev** cards whose fix the tag holds to **Done**
   (`scripts/board-released.mjs`, #1007): Dev is what landed in `develop` and no stable release has
   yet. If that job warned that `PROJECT_TOKEN` is missing, run `node scripts/board-released.mjs` by
   hand (`--dry-run` first shows what it would move).
10. **Back-merge into `develop`, and bump it — in one pull request:**
    ```sh
    git fetch origin
    git switch -c chore/back-merge-0.2.0 origin/main
    node scripts/set-version.mjs 0.3.0          # the next version
    git add docs/metrics
    git commit -am "chore: merge 0.2.0 into develop and begin 0.3.0"
    git push -u origin chore/back-merge-0.2.0
    ```
    Open it into `develop`, titled `chore: merge 0.2.0 into develop and begin 0.3.0`, and merge it with
    a **merge commit**, around the merge queue, which only squashes: `gh pr merge <n> --merge --admin`
    once its checks are green (the admin bypass of the `develop: integration` ruleset, #1009). Do it the same day: until `develop` says `0.3.0`, the nightly would be stamped
    `0.2.0-nightly.…`, a version that sorts *before* the release that has already shipped.

## The desktop app, by hand

**J-DESKTOP** (*install, update and restart, the server child, `anydag://` links*) runs in the gate as far
as there is a harness, and the rest is this list, run before every stable release (#839):

- **What the gate runs.** `e2e/update.spec.ts`, in the `@smoke` tier, drives the page against a stub of
  the preload's `updates` bridge, member for member: no Update button in a browser, the button shown
  only when an update is ready and beside Settings, and a click reaching `install()`. `npm run
  desktop:smoke` (`desktop-build.yml`, on each system that ships) starts the packaged app on a fresh vault and
  waits for the page to draw a board. `test/desktop-updates.test.ts`, `desktop-launch.test.ts`,
  `desktop-forward.test.ts` and `desktop-feed.test.ts` hold the main process's half against fakes: the
  update states, the arguments a launch is given, the forward over `node:http` and the feed.
- **What nothing reaches, so a person checks it.** On each system, with a build one version behind the
  release:
  1. **Install.** Run the installer (the AppImage, the `.dmg`, `AnyDag-Setup.exe`). The app starts, asks
     for no account, and opens the folder it is given or the picker. Nothing is written to the vault
     but its `.anydag/` marker.
  2. **Update and restart.** On the `latest` channel, wait for *Update* beside Settings (or Settings →
     About → *Check for updates*), press it: the app quits, installs and comes back on the new version
     (About says so) with the same vault, tabs and a note typed before the restart intact. On a build
     that cannot install (an unsigned one, an AppImage run from a read-only place) the button says
     *Download update* and opens the release page.
  3. **The server child.** The app runs one `anydag` server process on `127.0.0.1`, started with a
     token in its environment. Quit the app: the process is gone (none in the process list) and the
     port is free. Start it again and kill the child from the process list: the app leaves with it
     (`the server went`), and no file of the vault has changed. Save a provider key in Settings →
     Providers: the server is restarted, the page keeps its tabs and reconnects, and the vaults that
     were open are open again.
  4. **`anydag://` links.** With the app running, `anydag://open?vault=<id>&note=<name>` opened from a
     terminal or a browser (`xdg-open`, `open`, `start`) brings the window of that vault forward on
     that note; with a vault that has no window it opens one; with the app not running it starts the
     app on the link. The registration is the installed build's own: an AppImage registers none, a
     packaged build does (`setAsDefaultProtocolClient`), so run it on the installer's build.
  5. **A second launch.** Starting the app again, with a folder or a link, hands it to the running
     instance (the single-instance lock) rather than starting a second server: a folder becomes a vault
     window, and on macOS a link arrives as an event while the app is cold.

## A hotfix

For something urgent that cannot wait for the next release, on top of what is on `main`.

```sh
git fetch origin
git switch -c hotfix/0.2.1 origin/main
# …the fix, as commits (or pull requests into hotfix/0.2.1)…
node scripts/set-version.mjs 0.2.1
git commit -am "chore(release): 0.2.1"
git push -u origin hotfix/0.2.1
```

Then it is a stable release from step 6: a pull request `hotfix/0.2.1` → `main` (merge commit, titled
`chore(release): 0.2.1`), the tag `v0.2.1` on the merge commit, the report attached and taken with the
back-merge (steps 9–10), and the back-merge into `develop`. A beta of a hotfix is tagged
`v0.2.1-beta.1` on the hotfix branch like any other.

**The back-merge conflicts on the version files**, because `develop` is already on the next version.
Keep `develop`'s:

```sh
git switch -c chore/back-merge-0.2.1 origin/main
git merge origin/develop            # conflicts in VERSION, package.json, package-lock.json
git checkout origin/develop -- VERSION package.json package-lock.json
git commit -am "chore: merge 0.2.1 into develop"
```

and open that into `develop`, merged the same way (a merge commit, `--admin`). No further bump:
`develop` is still on the version it was.

## The nightly

`nightly.yml` — 02:00 UTC every day, or Actions → *nightly* → Run workflow — builds `develop`.

1. **Nothing new, nothing built.** It looks at the newest `nightly/*` branch (by its stamp). If that
   commit's parent is `develop`'s head, it stops with a notice. *Force* in the manual run builds anyway.
2. It stamps `X.Y.Z-nightly.YYYYMMDDHHmm` — `X.Y.Z` is `develop`'s `VERSION` — into `VERSION`,
   `package.json` and the lockfile in **one commit on a new branch** `nightly/<version>`, and pushes the
   branch. `develop` is never written to. Branches are never
   deleted.
3. It runs everything against that branch — fast tier, `api:converge` and `api:test:pg`, full e2e, the
   desktop app on Linux (*Linux only, for now*).
4. If the AppImage and `nightly-linux.yml` are there, it pushes the tag `v<version>` and publishes a **pre-release**
   (never marked *latest*) named `AnyDag nightly <stamp>`, with the notes of what was merged since the
   previous nightly, and deletes the releases (not the tags, not the branches) of all but the newest seven
   nightlies.

If a step fails after step 2, the branch stays, there is no tag and nothing is published; the next night
builds again only if `develop` has moved (or run it with *Force*). The tag waits for step 4 because
GitHub's releases feed lists a tag that has no release, and an app installed before #1175 was fixed
looks no further than the newest one: its every check fails until a newer nightly is out. For the same
reason, delete a beta's tag if its release is given up. A pushed tag from the workflow's own
token starts no other workflow, which is why the nightly publishes itself and why `release.yml` — which
refuses a nightly anyway — never runs for one.

## Update channels

The channel is **the version's own pre-release word**, and nothing is configured for it.
`desktop/package.mjs` hands it to electron-builder (`-c.publish.channel`, which the `github` provider
does not work out for itself), the update files are named after it, and electron-updater reads the
same word off the running version:

| The installed build | Is | Reads | Is offered |
|---|---|---|---|
| `0.2.0` | stable | `latest-linux.yml` of GitHub's *latest* release (`latest.yml` on Windows, `latest-mac.yml` on macOS, once they ship again) | only stable releases (a pre-release is never *latest*) |
| `0.3.0-beta.2` | beta | `beta*.yml` | the next beta, and stable releases |
| `0.3.0-nightly.202611070230` | nightly | `nightly-linux.yml` (`nightly.yml`, `nightly-mac.yml`) | only nightlies |

That is the default. A person may choose another channel in Settings → About (#525): a stable build
set to *Nightly* reads `nightly*.yml` and is offered the newest nightly, and a nightly build set to
*Stable* reads GitHub's *latest* release — older than itself, so it is offered as a downgrade the
person has to confirm. The choice is the machine's; nothing about publishing depends on it.

`desktop/package.mjs` fails a package whose update files are not its version's channel's, and
`scripts/check-release-assets.mjs` fails a release that lacks any installer or update file of a system
it ships for (`SHIPPED`: Linux, for now), or whose
pre-release carries a `latest*.yml` (the file a stable build asks for). An unsigned macOS build —
ad hoc, as every build is without the Apple secrets — does not update itself on any channel.

Keep the number of nightly releases kept (`NIGHTLY_KEEP` in `nightly.yml`) under ten: the updater reads
GitHub's releases feed, which lists the ten newest tags, released or not, and a beta build looks there for the next beta.

## One-time repository setup

- **Default branch** `develop`. Rulesets: `develop`, `main`, `release/**` and `hotfix/**` require pull
  requests and the checks below, and block force pushes and deletion; `main` allows merge commits only;
  `develop` allows squash and merge commits. None requires an approval while the owner is the only one
  with write access (*Versions and releases* in `docs/architecture/gate-and-releases.md`). Leave `nightly/*` branches and `v*-nightly.*` tags creatable by `github-actions[bot]`, and
  `release/*` creatable by it too if you use *cut-release*.
- **Settings → Actions → General:** workflow permissions *read and write* (the nightly pushes), and the
  repository's Code scanning *default setup* off (`codeql.yml` is the advanced setup).
- **Required checks.** `develop`: `CI passed`, `PR title`, `PR target`, `Linked issue`, and the e2e check
  `e2e.yml` names. `main`: the same.
- **Secrets, all optional, and unused while only Linux ships** — a release or a nightly is built
  without them, unsigned on Windows and ad hoc on macOS: `CSC_LINK`, `CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`
  (macOS signing and notarisation); `WIN_CSC_LINK`, `WIN_CSC_KEY_PASSWORD` (Windows). See `release.yml`.
- **Labels:** `status: ready`, `type: feature`, `type: bug`, `type: docs`, `type: chore`, `dependencies`,
  `skip-changelog`.
