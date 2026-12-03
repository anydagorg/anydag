# Product

<!-- impeccable:product-schema 1 -->

> **Status: agreed with the maintainer on 3 December 2026** (design refresh #652, depth 1), except
> the one point under *Open decisions*. Everything here is taken from the repository (`README.md`,
> `site/index.html`, `docs/guide/`, `CLAUDE.md`, `DESIGN.md`) and from the running app. Nothing is
> invented.

## Platform

web

AnyDag is a desktop app: an Electron shell (`desktop/`) around a web page served by a local server.
The same page runs in a browser through `anydag serve`. Its design language is the web's, not an
operating system's. A hosted web app and phones are planned surfaces, not shipped ones.

## Users

**Who.** Students, self-learners, researchers, writers, and anyone who keeps notes and wants them to
add up to something (`README.md`). They work alone, on their own computer, in long sittings: reading,
writing, mapping a subject out, testing themselves, planning the week.

**A second audience shares the same vault: the builder working with an AI agent.** Everything the
page can do, an agent can do through the MCP server, and a board is as often written by an agent as
by a pointer (`CLAUDE.md`, `docs/parity.json`). People who work this way are often developers, and
the fourteen diagram types lean technical (ERD, sequence, C4, state, git graph).

**Neither leads.** The learner and the builder carry equal weight (decided 3 December 2026). A
structure that serves one by taking something from the other is not accepted; what only one of them
uses must cost the other nothing to ignore.

**Their jobs**, in the words the product already uses:

| Job | What it means | Where it happens today |
|---|---|---|
| Write | Take notes: headings, checklists, equations, pictures, PDFs | A note |
| Connect | Link notes and see what links back | `[[wikilinks]]`, backlinks, the Graph |
| Think visually | Map a subject out; diagrams that lay themselves out | A board |
| Remember | Turn notes into quizzes and practise what was missed | A quiz, Quizzes, Mistakes |
| Organise | Reading lists and trackers; what to do next and when | A table, Tasks, projects, the Calendar |
| Find | Get back to any word in any file | Search |
| Ask | Question the vault, or have a model draft a quiz or a diagram | The Assistant, prompt cards |

## Product Purpose

One private workspace for everything a person learns and makes, instead of a notes app, a
whiteboard, a flashcard app, a spreadsheet and a to-do list. Every piece is a plain file in a folder
the person chose, and every piece links to every other. Success is that a person can do the whole
loop (write, map, test, plan) without moving their work between apps, and can leave with all of it.

## Positioning

- **The files are the product.** A vault is a folder of Markdown: notes, boards, quizzes and tables
  alike. The app keeps only rebuildable indexes outside it. Any other editor can open the same folder.
- **No account, no cloud, no paid tier.** Nothing leaves the computer unless the person asks.
- **Diagrams are written, not drawn.** A board renders diagrams from a text grammar and lays them
  out itself, so a person or an agent says what is in a diagram and never where it goes.
- **The person's own AI, or none.** Models run through the person's Claude Code, OpenCode, Codex
  login or API key, and every AI feature can be turned off and then is not drawn at all.

## Operating Context

- A desktop window on a laptop or a monitor, kept open for hours beside a browser, a PDF reader or
  a terminal. The window is as often half a screen as a whole one.
- A vault of tens to thousands of files in folders, sometimes several vaults.
- Two writers on one file: the person in the app, and an agent or another editor on disk. The app
  shows the other writer's change without a reload.
- The keyboard matters: a leader key on the board, browser-style tab keys, a block editor.
- Three themes ship: Paper (light), Paper Dark and Neutral.

## Capabilities and Constraints

**Objects** (each a file): a note; a task, a project and an event (each a note with `status:`,
`project:` or `start:`); a board, with pages; a quiz; a table, with tabs; an attachment; a folder.

**Places** (each a view over the vault, none a file): Home, Search, Tasks, the Calendar, the Graph,
Quizzes, the Assistant, the Trash, Settings.

**Constraints the design must keep:**

- Opening a vault never writes a byte of it. View state (open folders, tabs, filters) lives in the
  app's home or the browser, never in the vault.
- Every gesture on a board is a write to its file; there is no editor state outside the document.
- A snapshot (`?snapshot=1`) and the read-only view (`?view=1`) draw no shell.
- The read-only lock, the trash (nothing is deleted at once) and undo-as-a-version are promises.
- Anything the page can do, an agent can do through MCP (`docs/parity.json`).
- The chrome and the diagram share one class and `data-dag-*` namespace, and the diagram wins.
- No colour in `src/`: every colour is a `--dag-color-*` role. The chrome's rules are `DESIGN.md`.

**Terms.** A *vault* is the folder. A *board* is the canvas file; its *pages* are tabs along its
foot. A *document tab* is a window tab along the top. The *dock* is the board's floating toolbar.
The *inspector* is the board's properties panel. The *library* is the board's component panel.

## Brand Commitments

- The name is AnyDag. The mark and its provenance are in `icons/`.
- Voice is in `DESIGN.md` (*Voice*): sentence case, a button says what happens, full forms over
  contractions, British spelling, no "Oops", no exclamation mark, plain words over product words.
- The three themes ship as they are. The design refresh changes structure, not colour.

## Evidence on Hand

- The running app and its dev vault (`boards/local/`); the guide in `docs/guide/`.
- Screenshots of every surface as it ships: `docs/design-refresh/01-audit/screens/`, and the
  suite's baselines in `e2e/surfaces.spec.ts-snapshots/`.
- Marketing screenshots: `docs/assets/screenshots/`.
- **Not on hand, and not to be invented:** usage data (logs are opt-in and anonymous), user
  research, testimonials, download or retention numbers.

## Product Principles

1. **The file is the truth.** The interface is a view of files a person owns. It never hides where
   something lives or makes a thing that only the app can read.
2. **One loop, one place.** Writing, mapping, testing and planning are kinds of page in one
   workspace, linked to each other, not separate products behind one launcher.
3. **Private by construction.** No account and no cloud by default. Anything that leaves the
   computer is asked for, and says what it costs.
4. **Nothing is lost by accident.** Trash before delete, a lock against stray edits, undo as a
   version of the file.
5. **A person and an agent are equal writers.** What one can do, the other can. The interface never
   assumes it is the only author.

## Accessibility & Inclusion

WCAG 2 AA is the working floor, held by the e2e suite: 4.5:1 for text, a visible focus ring on every
stop, 24 px minimum targets and 44 px under 720 px, reduced motion honoured, keyboard reach for every
operation. A person's **Text size** (Small, Default, Large) scales the chrome and notes together.

## Open decisions

1. **Whether the product's centre is the files or the day**: does a person open AnyDag to a place
   in their folder, or to what is due and recent? This is the first question of the design
   refresh's depth 2.

Settled on 3 December 2026, and recorded in `docs/design-refresh/DECISIONS.md`: neither audience
leads; and the desktop window (1440 px) and a laptop or half-screen window (1024 px) are designed in
full, with the phone (390 px) as a check that the structure survives, not as a finished design.
