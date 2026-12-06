---
name: qa-ledger
description: File the maintainer's QA ledger (`boards/local/QA ledger.md`, local and untracked) as GitHub issues — merge duplicate flags, comment on an open issue that already covers one, match each flag to a journey and to the rule it breaks, file the rest as QA-baseline bugs, and move each bullet to Filed with its issue number. Use when asked to "file the QA ledger", "file my flags", "turn the ledger into issues", "file the UI flags", or "what is in the QA ledger".
---

# File the QA ledger

The maintainer writes UI flags — things that look or feel wrong — in `boards/local/QA ledger.md`
while using the app. **That file is the inbox; GitHub is the record** (decided 6 December 2026,
#814). This skill turns the inbox into issues. The judgement is yours: which flags are one flag,
which journey, which rule. Everything that must not vary — the shape of the issue, the labels, the
milestone, the pictures, refusing a secret or a path, moving the bullets — is
`scripts/qa-ledger.mjs`, so every run files the same way (#829).

## The ledger

One top-level bullet per flag under a heading *New*, in the maintainer's words (they may be short,
rough, or in French). A screenshot sits under its bullet, as `![[name.png]]` or `![](path)`. A
heading *Filed* holds what has an issue. The vault is the ledger's own folder (`boards/local/`); pass
`--vault <dir>` if a copy of the ledger lives elsewhere.

**It is the maintainer's file, written by them while this runs.** Read it only through `parse`,
and change it only through `file` (which re-reads it first and writes beside it, then renames).
Never edit it by hand, and never read it to quote it in a message to anyone.

## The run

1. **Read.** `node scripts/qa-ledger.mjs parse "boards/local/QA ledger.md"` prints each *New* bullet
   as JSON: its `id`, its words, whether the same words came earlier, and its pictures (`file` is the
   picture's place on disk; `notUploaded` says why one has none: outside the vault, not a picture,
   not found). Nothing in *New*: say so in one line and stop.
   - **Look at every picture** you mean to upload (Read tool). A screenshot of the vault can show
     private notes, a name or an address; the repository is public, so a picture that shows what the
     flag does not need is **left out**, and the flag is filed without it. Say so in the report.
2. **Merge duplicates.** Two bullets about the same defect — the same surface, the same thing wrong,
   whatever the words — are one entry in the plan; list both ids. Do not merge two defects because
   they share a page: *the Tasks header button is the wrong blue* and *the Tasks header is too tall*
   are two issues.
3. **Check GitHub for what already covers a flag.** For each merged flag, search open issues by the
   surface and the thing wrong, in two or three phrasings:
   `gh issue list --state open --search '<words>' --json number,title,labels,milestone`, and
   `gh issue list --state open -l 'qa: baseline' --limit 200 --json number,title` to read the lot.
   Open the likeliest (`gh issue view <n>`) before deciding. Only an issue that covers **the same
   defect** counts: the same page is not enough. A match becomes `"commentOn": <n>` in the plan, and the
   script comments instead of opening a second issue. A *closed* issue is never a match (the script
   refuses it): a fixed bug that came back is filed as a new issue that names the old one in `wrong`.
   When you are unsure, file it: a duplicate costs a close, a lost flag costs a bug.
4. **Match each flag to a journey and a rule.**
   - The **journey** is an ID of `qa/workflows.md` (`J-SHELL`, `J-TASKS`, `J-NOTES`…). A flag on a
     page with no journey of its own takes the nearest one.
   - The **rule** is the line it breaks, from one of: `DESIGN.md` (read the section of the surface:
     *Controls*, *A list row*, *The sidebar's four kinds*…), `docs/design-refresh/DECISIONS.md` (the
     decision number, and *must fix* or *should fix*), `PRODUCT.md` (a principle), or a promise of
     `qa/promises.md` (`P15` for look, `P14` for width and keys, `P7` for a problem told with a next
     step…). Quote it, short and exact, with where it is: `{ "source": "DESIGN.md › Controls",
     "text": "…" }`.
   - **A flag no rule covers is filed anyway**, with `"rule": null`: the issue then says that no rule
     matches and the maintainer decides which document is missing a line. Never invent a rule, and
     never stretch one to fit.
   - A flag that is about **behaviour** (data, a wrong result), not looks, is a promise of
     `qa/promises.md` (P1–P10) rather than a design rule; its severity may be `major` or `critical`.
5. **Write the plan** (`plan.json`, outside the repository and outside the vault: a scratch folder).
   One entry per issue or comment, every *New* bullet in exactly one entry:

   ```json
   [
     {
       "bullets": ["d2e62004", "8f19c5e7"],
       "title": "fix(design): a file's row in the sidebar moves when the pointer is over it",
       "journey": "J-SHELL",
       "severity": "cosmetic",
       "area": "design",
       "agent": "light",
       "wrong": "What is wrong, as a person would see it. Numbers when the flag has them.",
       "where": "The surface, the width, the theme. Vault-relative names only.",
       "expected": "What it should do, and the rule says so.",
       "rule": { "source": "qa/promises.md › P15", "text": "…" },
       "acceptance": ["Each criterion is a check someone can run."],
       "pictures": ["sidebar-hover.png"]
     },
     { "bullets": ["c5779df2"], "commentOn": 912, "journey": "J-TASKS",
       "wrong": "…", "where": "…", "expected": "…", "rule": null }
   ]
   ```

   - **`title`** is `fix(<area>): <what is wrong>`, one line, in the words of the page. **`area`** is an
     `area:` label's name (`design`, `notes`, `tasks-calendar`, `tables`, `quizzes`, `canvas`, `dsl`,
     `sync`, `cli-mcp`, `desktop`, `assistant`, `core`, `ci`, `api`); a chrome flag is `design`.
   - **`severity`** (the labels of the repository): `critical` data loss, a corrupted file, a crash,
     the app unusable · `major` a feature is broken or gives a wrong result · `minor` works but
     wrong in an edge case · `cosmetic` visual only. A flag the maintainer made about looks is
     `cosmetic` unless it makes something unusable (a button clipped off the window is `major`).
   - **`agent`** is the tier that can fix it: `light` mechanical, one place, the issue says what to
     change · `standard` a normal fix that follows patterns · `deep` crosses layers, touches a trap
     (`docs/architecture/things-that-will-bite.md`), or the cause is unknown.
   - **`pictures`** lists, by the name in the ledger, only the pictures you looked at and mean to
     upload. A flag with no picture has none and gets no *Screenshots* section.
   - **`acceptance`** is what a reviewer ticks, taken from the rule and the journey's bar
     (`qa/README.md`, B1–B6), not "fix it".
   - Write `wrong`, `where` and `expected` yourself, from the flag: do not paste the ledger. The
     script adds the maintainer's own words under *What is wrong*.
6. **Dry-run, read, then file.**
   `node scripts/qa-ledger.mjs file "boards/local/QA ledger.md" plan.json --dry-run` prints every
   issue and comment it would write, with its labels, its milestone and its pictures, and the ledger as it
   would become. Read it as the maintainer would. Then run it again without `--dry-run`: it uploads the
   pictures, creates each issue (`type: bug`, `qa: baseline`, `severity:`, `area:`, `agent:`,
   `status: triage`, milestone *QA baseline*) or comments, and moves the bullets.
   - If the maintainer asked for a **dry run** (or "show me what you'd file"), stop after the dry run.
   - Exit 2 is a refusal, with the entry and field that caused it and nothing sent: fix the plan and run
     again. Exit 1 is an error (`gh` not signed in, offline): nothing in the ledger changed, say what failed.
7. **Report.** One line per flag: the bullet's first words → `#<issue>` (new, or comment), the
   severity and journey, `no rule` where it had none, and any picture left out and why. Do not
   fix a flag, and do not edit another issue.

## What is never written into an issue

The third criterion of #829: **no secret, and no path outside the vault.** It holds in layers:

- **You write relative names.** `attachments/sidebar-hover.png`, `src/ui/Sidebar.tsx`: the name as the
  sidebar or the repository shows it, never `/home/…`, `C:\…`, `~/…` or a `file://` URL. The
  `file` field of `parse` is for you to open a picture; it is never copied into the plan.
- **The script refuses the rest.** Every title, body and comment, the maintainer's words included, goes
  through `scrub` before anything is sent. It refuses, and names the entry, field and kind (never the
  value): GitHub, API and cloud keys, private keys, tokens and JWTs, a `Bearer` header, a password in a
  URL or assigned in prose (`password: …`), the `?token=` of a URL, the server's `/s/<secret>/` path, a
  long random string, and any absolute path of this machine (a home, a temp folder, a drive letter, a
  share, `$HOME`). A path **inside** the vault is written relative to it. A path outside it is refused,
  not rewritten, so the maintainer's words are never changed behind their back: reword that entry.
- **A picture comes only from inside the vault** — a real path after links are followed — and only if it
  is a picture file. One named by a URL, outside the vault, or through a link that leaves it is not
  uploaded, and the flag is filed without it. Pictures go to the ref `refs/qa-ledger/pictures` (outside
  `refs/heads`, so no clone fetches it and no workflow runs), as `visual-review` does, and are linked
  by commit.
- **Test a change to the rule** with `test/qa-ledger.test.ts`, and by hand:
  `printf 'password: aaaaaaaa' | node scripts/qa-ledger.mjs scrub --vault boards/local` exits 2.
- When a secret is in the ledger itself, **do not repeat it** in your report or anywhere else: name the
  bullet by its first words, say what kind it is, and tell the maintainer to remove it.

## Never

- Never read, edit, copy or commit `boards/local/QA ledger.md` other than through this script, and
  never commit anything under `boards/local/`.
- Never file a flag twice: a bullet in *Filed* is done. If the maintainer edited a filed flag, that is a
  new bullet in *New*.
- Never file against a milestone other than *QA baseline*, set `status: ready` (the maintainer does
  that when triaging), or close or edit an issue the script did not create.
- Never test the skill on the real ledger or with real flags: copy the ledger shape to a scratch
  folder, use made-up flags, and run `--dry-run`. If you must prove a real `gh issue create`, close the
  issue straight after and say so.
