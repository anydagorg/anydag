# Design refresh: the decisions log

Issue [#652](https://github.com/mouhcineToumi/anydag/issues/652). One entry per depth, written when
the maintainer has agreed and committed before the next depth starts. Each entry says what was
decided, why, and what was rejected. Nothing below a line marked **Open** is decided.

| Depth | Subject | State |
|---|---|---|
| 1 | Brief and audit | **Agreed** 3 December 2026 |
| 2 | Information architecture | **Agreed** 3 December 2026 |
| 3 | The shell skeleton | **Open**: presented 3 December 2026 |
| 4 | Key screens in greyscale | not started |
| 5 | Components, density and type | not started |
| 6 | Motion and interaction detail | not started |
| 7 | Colour, onto the three themes | not started |

## Standing rules

These come from the issue and the maintainer's brief, and hold at every depth.

- **Structure before colour.** Through depth 6 every mockup is strictly greyscale. Hierarchy comes
  from layout, space, size and weight. Selected and current are shown with weight, a grey fill, an
  outline or position, never hue. A design that only works with colour does not work yet.
- **Three themes ship as now** (Paper, Paper Dark, Neutral). Colour is depth 7 and maps onto the
  existing `--dag-*` roles in `DESIGN.md`.
- **The diagram surface is out of scope.** This is the chrome and the shell.
- **No app code changes** until the depths are agreed. Implementation is split into issues after
  depth 5.
- **Real content.** Mockups use the dev vault's content, never placeholder text.
- **`DESIGN.md` is held to the code** (`npm run check:design`), so it is extended by the
  implementation issues as each decision is built, not by this log.

## Depth 1: brief and audit

**Agreed 3 December 2026.** Presented as [`PRODUCT.md`](../../PRODUCT.md),
[`01-audit/AUDIT.md`](01-audit/AUDIT.md), [`01-audit/audit.html`](01-audit/audit.html) and
fifty-eight pictures in [`01-audit/screens/`](01-audit/screens/).

### 1.1 Neither audience leads

**Decided.** The learner (students, self-learners, researchers, writers: the README's audience) and
the builder working with an AI agent carry equal weight.

**Why.** Both are real users of the same vault, and the product's claim is that one workspace serves
the whole loop.

**Rejected.** *The learner leads* (recommended by the audit, for the tie-breaker it gives) and *the
builder leads* (which would also have changed the public positioning).

**What it costs, and the working rule.** There is no tie-breaker by audience, so one is needed by
construction. This rule is the refresh lead's reading of the decision, to be corrected if it is
wrong: *a structure that serves one audience by taking something from the other is not accepted, and
what only one of them uses must cost the other nothing to ignore.* In practice: nothing either
audience depends on loses its place without a replacement that is as near, and a feature one
audience never touches may be put away by that person without leaving a hole.

### 1.2 The skeleton is restructured, not tidied and not rebuilt as panes

**Decided.** Keep the sidebar, the tabs and the page, and redefine the regions: one right-side
region with rules for who gives way, one header contract for every page, places told apart from
files, and one way to find and run anything. The result must leave room for split screen later.

**Why.** The audit's findings are about regions that were added one feature at a time. Fixing names
and alignment leaves the regions as they are; a workspace of panes is more than the findings ask for.

**Rejected.** *Tidy in place*: cheapest, but leaves F1, F3 and F5 standing. *Rethink as panes*
(Obsidian's and VS Code's model): the most flexible and the largest build, the most for a person to
manage, and the furthest from Notion, Things and Craft.

### 1.3 The nine findings are the problem list

**Decided.** F1 to F9 in [`01-audit/AUDIT.md`](01-audit/AUDIT.md) stand as written. Depths 2 and 3
must answer each of them:

| | Finding | Answered at |
|---|---|---|
| F1 | The right edge has five tenants and no landlord | depth 3 |
| F2 | Every page builds its own header | depths 3 and 4 |
| F3 | The sidebar lists three kinds of thing as one kind | depth 2 |
| F4 | Two tab strips look alike and mean different things | depth 3 |
| F5 | Commands live in seven places, with no one way to reach them | depth 2 |
| F6 | Home is a dialog-shaped card, not a place | depths 2 and 4 |
| F7 | The shell has one breakpoint | depth 3 |
| F8 | Settings mixes four owners behind one door | depths 2 and 4 |
| F9 | What is quiet is not always what matters least | depth 5 |

**Rejected.** Nothing was struck or added.

### 1.4 Mockups are drawn for the desktop and the laptop, with the phone as a check

**Decided.** From depth 3 on, every screen is drawn at 1440 px and at 1024 px. The shell and three
key screens (board, note, Tasks) are also drawn at 390 px, to prove the structure survives.

**Why.** AnyDag is a desktop app and its phone version is not built. The narrow case that hurts
today is the laptop and the half-screen window (F7), not the phone.

**Rejected.** *All three in full*: a finished phone design alongside the desktop one, for about half
again as much work at each depth.

### Left open for depth 2

Whether the product's centre is the files or the day: what a person opens AnyDag to.

## Depth 2: information architecture

**Agreed 3 December 2026.** Presented as [`02-ia/IA.md`](02-ia/IA.md) and
[`02-ia/ia.html`](02-ia/ia.html). The maintainer chose the recommended option in all four decisions
and raised no objection to the vocabulary, so it stands as proposed.

### 2.0 The vocabulary

**Decided.** The app holds four kinds of thing, and each kind is drawn in its own form:

| Kind | What is in it | How it is drawn |
|---|---|---|
| Places | Home, Tasks, Calendar, Quizzes, Graph | a named row in the sidebar; opens in a tab |
| Files | notes, tasks, projects, events, boards, quizzes, tables, attachments, folders | the tree; a tab holds one open |
| Tools | find and run, New, the Assistant | a control, never a row in a list of places |
| Housekeeping | the vault switcher, Settings, Trash, Send feedback, the lock, sync | behind the vault's menu and the sidebar's foot |

The window's things (the vault, the places, find and run, the tabs, back and forward, the Assistant,
Settings) sit on the shell's edges and never change when the file does. A file's things (title and
folder, its own pages, view options, properties, tools, backlinks, export, rename, lock) sit inside
the page's frame and go with it. There are five ways to move, each with one job: the sidebar, tabs,
find and run, links, history.

**Why.** F3: nine rows that look the same did three different things.

### 2.1 The centre is Home and files

**Decided.** The sidebar is two lists that look like two lists: five named places, then the files.
The app opens where the person left off. Home is a page, with a row and a tab, whose sections
(Continue, Start, Today, Practise) are each drawn only when the vault has something to put in them.
A person can put a place away from the sidebar; find and run still reaches it.

**Why.** It is the only direction that keeps depth 1's rule for having no lead audience: a vault of
boards gets Continue and Start and no hole, and a learner's vault also gets the day. It answers F3
and F6 together and keeps the tree, the tabs and the toggle.

**Rejected.** *The folder* (the tree alone, the places as seven marks at its foot; Obsidian's and VS
Code's model): the places become marks to learn, and what is due is never shown unless asked.
*The day* (opens on Today; Things' and Linear's model): a vault with no tasks opens on an empty
page, so the builder pays for what only the learner uses. Sorting the sidebar by kind of object was
considered and not drawn, because it hides where a file lives.

**Accepted cost.** Home is the hardest page to design well, and is seen on a new tab more than at
launch. Its composition is depth 4.

### 2.2 Finding and running is one field with a deep end

**Decided.** One chord, working everywhere including while typing in a note, opens one field. It
lists files and places, then commands, then the first passages found in the text. Its last row opens
Search as a page in a tab, with every passage and filters by kind. `space O` keeps working on a
board. Before anything is typed the field shows the recent files. The chords are depth 6.

**Why.** F5: no command palette, and a search chord that cannot be pressed in a note. One door is
one thing to learn; a page is where a long search can be read and walked.

**Rejected.** *Two doors* (names and commands in one, text in another; Obsidian, VS Code): a choice
before the first letter. *One field* with every passage in the popover (Linear, Things): a poor
place to read forty passages, and the list is gone once one is opened.

**Accepted cost.** Two surfaces to build, and Search becomes a place with no sidebar row.

### 2.3 Settings is one door, and a document's properties leave it

**Decided.** A preference is how the app behaves for this person on this computer; a property is a
fact about a vault or a file. Settings keeps *You* (Appearance, AI, Calendar, Quizzes, Keyboard
shortcuts), *This computer* (Providers, Privacy, About) and *This vault* (General, Files, Tags,
Export, Sync, Agent access); the vault's menu opens the same door at *This vault*. A board's Layout
leaves Settings and joins the board's other properties, with the file. Keyboard shortcuts exist once.

**Why.** F8. The scope headings were found honest; the one owner that is not the app's is the document.

**Rejected.** *A door for each owner* (Settings for the person and the computer, a second surface
for the vault): a person looking for Sync has to know it is the vault's. *As now.*

### 2.4 The Assistant is a tool beside the page

**Decided.** One Assistant: a panel beside whatever is open, from one fixed control on the window's
edge and from find and run. It can grow to fill the page, and past chats are inside it. It has no
sidebar row. With AI turned off, none of it is drawn.

**Why.** F3 for this row, and it gives depth 3 one right-edge tenant with one form instead of two.

**Rejected.** *A place* (a sixth row and a page, no panel): leaving the file to ask about the file.
*Both, as now.*

**Accepted cost.** The full-page chat is one step further away than it is today.

## Depth 3: the shell skeleton

**Open.** Presented 3 December 2026 as [`03-shell/SHELL.md`](03-shell/SHELL.md) and
[`03-shell/shell.html`](03-shell/shell.html). Nothing below is decided.

Proposed as holding in every option: the library becomes a tray of the dock; Details is the one
home for properties; Display is the one name for view options.

Asked, with the recommendation first:

1. **The right side**: one side panel; two columns; nothing docks.
2. **The rows above the page**: window row and page header; one row; as now, tidied.
3. **A document's pages**: at the foot, redrawn; in the header; in the path.
4. **Giving way**: the page is protected; the panel overlays; a rail.
