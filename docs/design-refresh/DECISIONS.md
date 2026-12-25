# Design refresh: the decisions log

Issue [#652](https://github.com/timscave/anydag/issues/652). One entry per depth, written when
the maintainer has agreed and committed before the next depth starts. Each entry says what was
decided, why, and what was rejected. Nothing below a line marked **Open** is decided.

| Depth | Subject | State |
|---|---|---|
| 1 | Brief and audit | **Agreed** 3 December 2026 |
| 2 | Information architecture | **Agreed** 3 December 2026 |
| 3 | The shell skeleton | **Agreed** 3 December 2026; 3.0 and 3.2 **amended** 9 December 2026 by 3.5 (#1150) |
| 4 | Key screens in greyscale | **Agreed** 3 December 2026 |
| 5 | Components, density and type | **Agreed** 3 December 2026 |
| 6 | Motion and interaction detail | **Agreed** 3 December 2026; F6 in 6.0 **amended** 9 December 2026 by 6.4 (#1150) |
| 7 | Colour, onto the three themes | **Agreed** 3 December 2026 |
| 8 | A monochrome theme | **Agreed** 4 December 2026 |
| 9 | The sidebar's sections | **Agreed** 9 December 2026; its head and the Places label **removed** 25 December 2026 (#1206) |

## Standing rules

These come from the issue and the maintainer's brief, and hold at every depth.

- **Structure before colour.** Through depth 6 every mockup is strictly greyscale. Hierarchy comes
  from layout, space, size and weight. Selected and current are shown with weight, a grey fill, an
  outline or position, never hue. A design that only works with colour does not work yet.
- **Three themes ship as now** (Paper, Paper Dark, Neutral). Colour is depth 7 and maps onto the
  existing `--dag-*` roles in `DESIGN.md`. Depth 8 amends this: Neutral becomes monochrome and gains
  a dark twin, so four ship.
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

**Amended (2026-12-25, #1220): two groups, *App* and *This vault*.** *You* and *This computer* are one
group, and no heading has a caption. Which of the two a setting was in said where it is stored, which a
person looking for it had to guess. A setting that never leaves this computer says so on its own row.

### 2.4 The Assistant is a tool beside the page

**Decided.** One Assistant: a panel beside whatever is open, from one fixed control on the window's
edge and from find and run. It can grow to fill the page, and past chats are inside it. It has no
sidebar row. With AI turned off, none of it is drawn.

**Why.** F3 for this row, and it gives depth 3 one right-edge tenant with one form instead of two.

**Rejected.** *A place* (a sixth row and a page, no panel): leaving the file to ask about the file.
*Both, as now.*

**Accepted cost.** The full-page chat is one step further away than it is today.

## Depth 3: the shell skeleton

**Agreed 3 December 2026.** Presented as [`03-shell/SHELL.md`](03-shell/SHELL.md) and
[`03-shell/shell.html`](03-shell/shell.html). The maintainer chose the recommended option in all
four decisions and raised no objection to what was proposed as common ground, so it stands.

### 3.0 The regions

**Amended by 3.5** (#1150): the page header is drawn only on the Calendar and the Tasks pages, and
the window row loses *Details*.

**Decided.** The window has these regions and no others. Sizes are working numbers until depth 5.

| Region | Holds | Belongs to | Working size |
|---|---|---|---|
| Sidebar | the vault's menu, find and run, the places, the files, Trash; its toggle stays top left | the window | 272 px, 232 to 640 |
| Window row | back, forward, the tabs, the two side-panel buttons; the desktop app's title bar | the window | 40 px |
| Page header | where you are, the page's views, then Display, the main action, More | the page | 40 px |
| Page | the file or the place | the file | a floor of 560 px |
| Dock, tray, zoom, selection bar | the board's tools, floating over the canvas | the board | as now |
| Foot | the document's own pages | the document | 32 px |
| Side panel | Details, or the Assistant | the window | 360 px |

Three things hold whatever else is chosen: **the library becomes a tray that rises from the dock**
and stops being a tenant of the right edge; **Details is the one home for properties** (the selected
item's, else the file's: tags, backlinks, a board's layout, a task's fields); **Display is the one
name for view options** on every page, and the Graph's floating panel becomes its Display. Split
screen is not built now: it would be two pages under one window row, each with its own header and
foot, with Details following the page in focus, and nothing agreed here blocks it.

### 3.1 The right side is one side panel

**Decided.** One region, one width, one tenant at a time: Details or the Assistant, switched from
two buttons in the window row that never move.

**Why.** F1: five tenants and no landlord left a 1440 px window with 116 px of canvas. With one
panel the canvas keeps 808 px, and the page always knows how much it has.

**Rejected.** *Two columns* (Details inside the page's frame, the Assistant outside it): 468 px of
canvas at 1440 with both open, they do not both fit at 1024, and a split screen would need a Details
column per page. *Nothing docks* (floating cards): the cards cover what they describe, and an item
with twelve fields does not fit one.

**Accepted cost.** Details and the Assistant are never side by side.

### 3.2 Two rows above every page: the window's, then the page's

**Amended by 3.5** (#1150): two rows only above the Calendar and the Tasks pages; one, the window
row, above every other page.

**Decided.** A window row and a page header, on every page, at any number of tabs. The window row
holds only the window's things. The page header holds only the page's, always in one order: where
you are, the page's views, then Display, the main action and More. The tabs are always drawn, so
nothing moves when a second one opens.

**Why.** F2: one, two or three rows before the content depending on the page, plus one more from
the second tab; view options under four names; the Assistant's button among a file's actions.

**Rejected.** *One row* (tabs and the page's controls together; Arc, Things): no room for where a
file lives, and the controls wrap at 1024 px, so the count is not fixed. *As now, tidied*: the page
still jumps at the second tab and the count still varies by page.

**Accepted cost.** 40 px of a board's canvas when one tab is open, and Tasks' permanent filter field
and tag picker become a Filter button.

### 3.3 A document's pages stay at the foot, redrawn

**Decided.** A board's pages and a table's tabs stay along the foot, as plain words: the current one
marked by weight and a rule, no close button (a page is removed from its menu), and "Add page" in
words. The rule that sorts the two kinds: **parts of a document** (written in its file) are at the
foot; **ways of looking** at a page (Open, Done, All; Month, Week) are a switch in the header.

**Why.** F4: two strips with the same shape, close button and plus, meaning different things.

**Rejected.** *In the header* (Notion's database views): eight pages crowd a header at 1024 px, and
two tab-like rows sit one above the other. *In the path* (Figma's page menu): the other pages are
out of sight and two presses away, and a table's tabs suffer most.

### 3.4 The page is protected when the window narrows

**Decided.** The page has a floor of 560 px. When the window cannot give it that, regions give way
in a fixed order and come back in the reverse order: first the sidebar steps aside while a panel is
open (under 1192 px at the working sizes); then the panel becomes a drawer over the page (under
920 px); last, under 720 px, both are sheets, the tabs fold into the title and a count, and controls
grow to 44 px as now. The widths come from the floor and the regions' own widths, so a sidebar
dragged wider is honoured.

**Why.** F7: one breakpoint, and 96 px of canvas on a 1024 px window with two board panels open.

**Rejected.** *The panel overlays* under 1280 px: 408 px of the page in view at 1024, and the drawer
covers what is being edited. *A rail* of place marks under 1280 px: a third sidebar state, and the
unlabelled marks depth 2 turned down.

**Accepted cost.** The sidebar moves without being asked, once, when a panel opens on a laptop.

### 3.5 The bar under the tabs goes, but on the Calendar and the Tasks pages

**Amends 3.0 and 3.2. Asked for by the maintainer in #1150, 9 December 2026.** It was not presented
as a fork: the issue is the brief, and what it left open is chosen here and said in the pull request.

**Decided.** Only the Calendar and the Tasks pages (This week, Inbox, All tasks, a kept view and
Projects) keep the page header, as 3.2 drew it. Every other page has no bar under the tab row, and
what its header held goes to one of three places, chosen by what the page is:

| Page | Where its controls are | What that holds |
|---|---|---|
| A board | **the corner**: floating buttons over the canvas, side by side at its top right | its backlinks when it has any, Export, More |
| A note, a task, an event, a project, a quiz, an attachment, a chat | **the corner**, the same group at the page's top right; a reading page starts its first line under it | what the header held but the title and the folders: backlinks, a task's place in its list, Export, Display, the main action (*Practice*, *New task*, *New chat*), More |
| The Graph | **the corner, folded into one button** that opens it as a floating menu | the counts, *Find a file*, Display's options and More's rows |
| Quizzes, a practice run, the Trash, Search | **the page's head**: the first line of the page's own column, with no fill and no rule | the filter, Display, *New*, *Empty trash*, the query and its kinds, a run's count, *About* and way out |
| A table | **the head, at the end of its facts line** (*10 rows*) | backlinks, Export, Display, *New row*, More |
| Home | nowhere | its header said *Home* and held only *Lock: read only*, which find and run and `Ctrl/⌘+Shift+L` already have |

- **The title leaves the page.** The tab already says it. A note's title is in its text, as before; a
  board, a table and a quiz are named in their tab and, while being renamed, in a box at the head of
  their controls (More's *Rename*, and a file just made from the sidebar arrives with it open).
- **Why each place.** A board and the Graph are a canvas with no first line, so their controls float.
  A note, a quiz, an attachment and a chat are a column with room either side on a laptop, so the
  corner sits there, and the page starts its first line under it so nothing is covered at rest. A
  table already has a line of its own above the grid (how many rows it shows), and its controls end
  that line: a corner there covered the description under it. A listing page's filter and *New* act
  on the list, so they head it.
- **The folders leave the page.** The sidebar marks the open file in its tree, and on a phone the
  sidebar is one press away, as 3.4 already had it.
- **The window row loses *Details*.** Details still opens by `Ctrl/⌘+Shift+\` and from a row in More
  on every page that has one. The window row's end keeps *Assistant*, and the lock's *Read only* and
  *Unlock* move there: the lock is the vault's, not a page's, and it needs a place every page has now
  that most pages have no header.
- **A floating control has a name and a tooltip**, the zoom bar's surface (`card`, an `outline`
  border, the raised elevation), and the corner of what it floats over: 12px in from the page's top
  and right edges, the zoom bar's inset.
- **Under 720px** the corner's controls are 44px, Export folds into More as it did, a popover hangs
  from the corner inside the 16px gutters, and the page's head wraps.

**Why.** The header on a board was a 40px row for two buttons, under a tab that already said the
board's name; on a note, a table and a quiz it said the name a second time above the page that says it
too. A corner gives the canvas its whole height back and reads as the page's, where the window row's
end would read as the window's. A listing page's filter and *New* are about the list under them, so
they sit on top of it. The Calendar's range and the Tasks pages' views are the page's subject and its
way of looking, so they keep the bar that holds them in one line.

**Rejected.** *A slimmer header* (32px with no title): still a row of height for two buttons. *The
page's controls at the window row's end* (Arc, Chrome): the window row is the window's (3.2), and the
page's controls would sit away from the page and change with every tab. *A head line on every page*:
a board has no column to hold it, and a note's text would start lower than it does now.

**Accepted cost.** A board's, a table's and a quiz's name is drawn only in its tab. The folders are
only in the sidebar. A floating group covers the corner of what scrolls under it. *Details* has no
button of its own, so it is found in More or by its chord. The title was also a way to Search, and
that way goes with it: Search stays the sidebar's (*Search*) and find and run's last row. The
Graph's counts are read with its menu open, at the head of the card.

## Depth 4: the key screens

**Agreed 3 December 2026.** Presented as [`04-screens/SCREENS.md`](04-screens/SCREENS.md) and
[`04-screens/screens.html`](04-screens/screens.html). The maintainer chose the recommended option in
three decisions and the other option in one (Settings), and raised no objection to the screens drawn
with no fork, so they stand as drawn.

### 4.0 The screens with no fork, and four rules they share

**Decided.** The board, a note, Tasks, the Calendar, the Graph, Search and the first-run screen are
the agreed skeleton applied, as drawn. In particular: the Graph's floating panel becomes *Display*,
a popover from the header, and its floating search the header's field; the logs question is a line
at the foot of the first-run screen, not a dialog over it; Tasks' three rows of chrome are the one
header; the Calendar has one header. Every screen keeps four rules:

| Rule | What it means |
|---|---|
| One reading column | text pages share one column, 650 px wide, centred, the same at every width |
| One list row | a mark, a name, quiet facts at the right; a group heading is a filled band with a count |
| State without hue | current is a fill and weight; overdue is its word, weight and first place; today is a filled disc; a main action is the one filled button in the header |
| A page says what it is | one quiet line of key properties under a file's title; Details holds all of them |

### 4.1 Home is one column

**Decided.** Home is the reading column a note uses: the date, then Today, Continue, Practise and
Start, top to bottom, each drawn only when the vault has something for it. It is one layout at 1440,
1024 and 390 px. In a vault of boards and nothing else it is Continue and Start.

**Why.** One reading path, no second layout for a vault with no day, and nothing to redesign for a
narrow window. It answers F6.

**Rejected.** *Two columns* (work left, day right; Notion's Home): two reading paths, an empty right
column in a vault with no day, and it stacks at 1024 px. *Find first* (the field grown large; a
browser's new tab): it repeats the sidebar's field and shrinks the day to a count.

**Accepted cost.** Wide margins on a wide window, and a long Continue list pushes Practise down.

### 4.2 A file's key properties are a line under its title

**Decided.** Every file carries one quiet line under its title with its key properties, each one a
control: a task's status, priority, project, due date and tags; a note's tags and links. Details
holds every property and opens only when asked.

**Why.** The page says what it is at every width, including a phone, and no region moves by itself.

**Rejected.** *Details opening by itself* for a task, a project or an event: the panel would open
and close between tabs, and on a laptop the sidebar would step aside each time. *Chips in the
header*: no room at 1024 px, and far from the title.

**Accepted cost.** A line of height on every file that has properties.

### 4.3 Settings stays a dialog

**Decided.** Settings is the dialog it is today, over whatever is open, holding what depth 2
settled: *You*, *This computer* and *This vault*, with a document's properties out and keyboard
shortcuts once. The vault's menu opens it at *This vault*. **Amended by 2.3's note** (#1220): the
groups are *App* and *This vault*.

**Why.** The maintainer's choice against the recommendation. The dialog is quick in and quick out,
it is the most consistent screen in the app today, and the audit listed its frame among what should
survive.

**Rejected.** *A page in a tab* (recommended; Linear, Notion, VS Code): it would stay open beside a
file and need no second design at narrow widths, at the cost of no longer being over the work.

**What it leaves for depth 5.** The costs named for the dialog are now things to design: how it fits
a 1024 px half-screen and a 390 px window, and how a long task in it (providers, sync, agent access)
reads. Settings is therefore not a place, has no tab, and is not reached by Back.

### 4.4 An empty vault is Home with Start grown

**Decided.** An empty vault shows Home with one section, in which each kind of file is a row that
says in a line what it is for. Nothing is written until the person makes something; files put in
the folder by an agent or another editor appear as they are written. The sidebar's tree says nothing
of its own.

**Why.** It is the page a person keeps using, it serves both audiences, and it keeps the promise
that the app writes nothing the person did not ask for.

**Rejected.** *Example files* (Notion's Getting started): the app would write files the person did
not make into a folder that is theirs. *A checklist*: state to keep outside the vault, a tour's
tone, and steps for places a person may never want.

## Depth 5: components, density and type

Agreed on 3 December 2026. The drawings and the account are in
[`05-components/`](05-components/COMPONENTS.md). Every size is one `DESIGN.md` already has, except
the row, which 5.1 adds.

### 5.0 What is settled with no fork

**Decided.** As drawn in `components.html`, sections 5 to 11:

| Part | The rule |
|---|---|
| A row's states | Each has its own means, so two can show together and none is told by hue. Under the pointer: the lightest fill. Current: a darker fill and the heavy weight. Selected as one of several: a fill, an outline and a tick. Focus: the one ring, inside the row. Needs you: said in words, and heavy. Done: the mark filled and the name quiet, with no line through it. Refused: dimmed, with the reason in words. Depth 7 adds a hue to each and replaces none. |
| Controls | The existing set. One primary on a surface, the one filled shape. Busy holds its width and says what it is doing. Danger is told by its words and a question before it acts. A switch is an outline when off, filled when on, and its knob moves. A field with focus has a heavier border; a refused one says why under it. |
| The two rows | 40 px each. A header never wraps. It gives things up in order: the main action shortens to its verb, the page's other view controls move into Display, a file's folder drops from its path. Under 720 px the tabs fold into the title, the views take a row of their own, and the rest is in More. |
| The foot | A document's pages as plain words, 32 px. A document with one page draws no foot. |
| Details | The selected thing first, then the file. A property is one 32 px line, its name quiet on the left and its value on the right. |
| Over the page | A menu's rows are sidebar rows. Find and run divides files, commands and passages with labels. A toast is one line and its actions, and a failure leads with what did not happen. |
| Empty, failed, refused | One form: a heading that says the state, one sentence, at most two actions, at the top of the reading column where content would begin. No picture and no centred card. A failed file is a page that keeps its tab, not a dialog. |
| Settings as a dialog | Its sizes stay as they ship: 900 by 680, the window less 24 px a side when narrower, the whole window under 720 px. New: work that outlasts a few seconds (a first upload, a download into the vault) lets go of the dialog. It carries on when Settings closes, the sidebar's sync status shows it, and a toast says when it ends or fails. A moment of work holds the dialog as now. |
| The other pages | Quizzes, a quiz, a practice run, a table, a project, an event, an attachment, the Trash and the Assistant as a page are made of these parts and are drawn in full when their issue is built. |

### 5.1 Density is Regular, and a row becomes a size

**Decided.** Two row sizes join the `ui.*` tokens: a list row of 36 px (a task, a result, a file on
Home, a line in the Trash) and a sidebar and menu row of 30 px, both at 13 px text. The Text size
setting stays the only scale and scales the rows with the text. Under 720 px rows and controls are
44 px with 15 px text, as now. There is no density setting.

**Why.** No row size exists today, so each list sets its own (a task is 39 px). One size serves both
audiences: 17 tasks and 21 files in 640 px, at the text size the chrome already reads at.

**Rejected.** *Compact* (30 and 26 px at 12 px; Obsidian, VS Code): four more tasks in view, with
text under today's size and a 26 px pointer target. *Roomy* (44 and 34 px at 14 px; Things, Craft):
a third fewer rows than Compact on a laptop. *A density setting*: nine combinations with the three
text sizes.

### 5.2 Type is told apart by weight and tone

**Decided.** Four voices with one job each, from the existing steps. A title once per page: 20 px,
and 26 px for a file's own title. A section's label: 11 px, heavy, quiet, with 12 px of space above
it. A row: 13 px. A fact beside it: 12 px, quiet. Heavy weight inside a list means one thing only:
current, or needs you. No capitals.

**Why.** It answers F9: the sidebar's sections separate by a quiet label and space rather than by
lines, and the most rows stay in view.

**Rejected.** *Size steps* (a 26 px title on every page, 14 px headings and rows; Things, Craft):
about 60 px of every page before the first row, a place says its name twice, and the sidebar gains
nothing because its rows cannot grow.

**Accepted cost.** It needs discipline: nothing else in a list may be heavy.

### 5.3 The property line is quiet words

**Decided.** The line under a file's title (4.2) is words at 12 px with a dot between them and the
status mark in front. Each is a control: it takes a fill under the pointer, shows the focus ring,
and opens its menu on a press. A property that needs you is heavy. It is one line in the reading
column and wraps like a sentence where there is less room.

**Why.** It reads as a sentence about the file, costs one line, and leaves the pill to mean a tag.

**Rejected.** *Chips* (Linear): five outlines between the title and the text, and a status looks
like a tag. *Label and value* (Notion, Obsidian): five lines before the text, repeating Details.

**Accepted cost.** It says less clearly that it can be pressed, so the fill under the pointer and
the focus ring carry that.

**Amended (2026-12-10, #1167): a task's line is a sheet.** The maintainer found a task's page said
its properties twice, the line under the title and Details beside it, and Details could not be
folded. A task now has *label and value* under its title after all, and no Details: the five lines
it is planned by and anything set, the rest under *Show N more*, and a *Properties* card in the
page's corner once the sheet has scrolled away. The repetition 5.3 rejected it for is gone with
Details. A project's and an event's line stay words.

### 5.4 Loading is quiet, then a line

**Decided.** A page's frame is drawn at once and its body stays blank for a beat. If the wait goes
on, one quiet line says what is being read. Work with a length shows a count and a bar where it was
asked for. A working control says so in its own words and holds its width. How long a beat is
belongs to depth 6.

**Why.** The files are on this computer, so most things arrive before a placeholder could be read.

**Rejected.** *Skeleton rows* (Linear, Notion, which wait on a network): a flicker on a local disk,
and every list needs its own. *A spinner*: says nothing about what or how long.

### 5.5 The split into implementation issues

**Decided.** The agreed structure is built as 18 issues in four waves (the parts, the shell, places
and finding, files and the remaining pages), as listed in [`SPLIT.md`](SPLIT.md), and all were filed
on 3 December 2026 as #663 to #680 at `status: triage`. Each extends `DESIGN.md` in its own pull
request and ships on today's colours. Motion (depth 6) and colour (depth 7) get their own issues
when those depths are agreed.

**Rejected.** *Finer* (about 28 issues): more to coordinate. *Coarser* (one per wave): pull requests
too large to review and to land through the merge queue. *Filing later*, after depth 7: nothing in
the structure waits on motion or colour.

## Depth 6: motion and interaction detail

Agreed on 3 December 2026. The drawing and the account are in [`06-motion/`](06-motion/MOTION.md).
Nothing here adds a duration to the two `DESIGN.md` has.

### 6.0 What is settled with no fork

**Decided.** As drawn in `motion.html`, sections 4 to 7:

| Part | The rule |
|---|---|
| Timings | Instant: changing tab, page or view, selecting, typing, a list after a sort. 120 ms (the fast token): a fill under the pointer, a tooltip or a menu appearing. 160 ms (the base token): the side panel, a drawer, a sheet, the dock's tray, a toast. One new constant, the beat before a loading line: 400 ms, the delay a tooltip already waits. Work in flight is the only thing that loops. |
| The page under a panel | It does not animate its own width. The panel moves and the page is redrawn once at its new size. |
| The keys every page shares | `Ctrl/⌘+K` find and run (6.2). `Ctrl/⌘+\` the sidebar, as now. `Ctrl/⌘+Shift+\` Details, new. `Ctrl/⌘+J` the Assistant, new. `Ctrl/⌘+,` Settings and the tab keys, as now. `F6` and `Shift+F6` the next region and the one before, new. |
| Escape | Closes one thing at a time, innermost first: a menu, popover or tooltip; find and run or a dialog; the dock's tray; the side panel when it is a drawer; then what is selected. A docked side panel is not closed by Escape. |
| F6 | Walks the regions in reading order: sidebar, window row, page header, page, side panel. The focus lands on the region's current thing. A closed region is skipped. **Amended by 6.4** (#1150): the third region is the page's controls, wherever 3.5 put them. |
| Small rules | Nothing opens under the pointer but a tooltip. Shown on hover means shown on focus, and always drawn where there is no pointer. Details follows what is selected and never opens by itself. A thing leaves the way it came. The focus goes back to what opened the thing that closed. Reduced motion turns movement off, as now. |

### 6.1 Arrivals move, and nothing else

**Decided.** What comes from outside the page moves in: the side panel, a drawer, a sheet, the dock's
tray, a menu, a toast. What the person did to their own content is instant.

**Why.** It is the rule `DESIGN.md` already states (motion says something arrived or answered),
applied to the new shell. The motion says where a thing came from, and nothing stands between a
press and its result.

**Rejected.** *Still* (Obsidian, VS Code): a panel or a toast that simply appears is easy to miss.
*Everything eases* (Things, Craft): a quarter of a second between a press and the page, a third
duration, and a choreography for every list.

### 6.2 Find and run opens on Ctrl/⌘+K

**Decided.** `Ctrl/⌘+K` opens find and run on every page. In a note with text selected it makes the
selection a link, as now; with nothing selected it opens the field. `space O` keeps working on a
board, and the sidebar's field shows the chord beside its name.

**Why.** It is the one chord that works while writing, and Notion, Linear and Slack split it the
same way, so the double meaning is one people already know.

**Rejected.** `Ctrl/⌘+P` (VS Code's key for files, Obsidian's for commands): under `anydag serve`
the page would have to take the browser's Print. *The leader only*: no chord at all in a note.

**Accepted cost.** One chord with two meanings in a note, told apart by whether text is selected.

### 6.3 The leader key stays the board's

**Decided.** Space then a letter stays the board's vocabulary for making and arranging. Everything
that is the app's has a chord with a modifier that works on every page, and find and run lists
every command with its chord.

**Why.** The new places are made of rows and buttons, where space already means *press this*: it
ticks a task and presses the focused button. A keyboard and a screen reader expect that.

**Rejected.** *Every page not typed in*: space would stop doing what it does on a row or a button,
and it still could not work in a note. *Retire it*: a learnt vocabulary and the overlay that
teaches it thrown away, and about fifteen chords needing modifiers the browser does not use.

**Accepted cost.** Two vocabularies, with a clear line between them.

### 6.4 F6 walks the page's controls wherever they are

**Amends 6.0's F6 row, with 3.5. #1150, 9 December 2026.**

**Decided.** F6 still walks five regions in reading order: sidebar, window row, the page's
controls, page, side panel. The third is the page header on the Calendar and the Tasks pages, the
corner on a document and the Graph, and the head on a listing page; it lands on the first control
in it, or on the Graph's one button. A page with none of them (Home) skips the region, as a closed one
is skipped.

**Why.** A keyboard user reached a board's Export and More with one F6 from the tabs; a corner
floating over the board keeps that, instead of making them Tab through the dock and the canvas.

**Rejected.** *Four regions*, with the corner part of the page: the page's region lands on its
current thing (the board, the note's text), so the corner would be reached only by Tab from there,
after everything else on the page.

## Depth 7: colour, onto the three themes

Agreed on 3 December 2026. The drawing and the account are in [`07-colour/`](07-colour/COLOUR.md).
This is the last depth. No hue is invented and no role is added for the structure.

### 7.0 From grey to role

**Decided.** Every grey used through depth 6 maps onto one existing role.

| What it was in grey | Role | Where |
|---|---|---|
| The page | `paper` | behind a board, a list, a note's column, the page header |
| A strip | `paper100` | the sidebar, the window row, a list's section band, a row under the pointer on the page |
| One step deeper | `paper200` | a row under the pointer on a strip, the switch's choice, a pressed control |
| A raised surface | `card` | a menu, a dialog, a toast, a field, the side panel, and the current row on a strip |
| Text, and quiet text | `ink`, `slate` | a row and a title; a fact, a label, an icon at rest |
| A control's edge, a divider | `outline`, `outlineSoft` | a field, a secondary button; between rows and regions |
| The one strong shape | `accent` with `card` text | the primary action |
| The ring and the selection | `accent`; `accentSoft` under `ink` | focus; a selected row's outline, tick and tint; a drop target |
| Needs you, failed, destroys | `dangerText`, and `danger` for a fill | an overdue date, a failure's words, the button that empties the trash |
| Saved, synced; a caution | `success…`, `warning…` | a toast and the sidebar's status line only |

A state keeps its means from depth 5: the hue is added to the words, the weight, the outline and
the tick, and replaces none of them.

### 7.1 The accent means act

**Decided.** The accent has one job: what can be acted on, and what the keyboard is on. It is on the
primary action, the focus ring, a selected row, a drop target and a link. Where you are is grey and
weight: the current row on a strip is `card` and heavy, the current tab is `paper`, the switch's
choice is `paper200`. Current is grey and weight; selected is accent.

**Why.** A page then has one or two accent shapes, so its one action is found at once, and the
accent never means two things on one screen. It is also the only direction that reads the same in
Neutral.

**Rejected.** *The accent also says where you are* (the sidebar today; Obsidian's default): the
accent means three things, and a selected row and the current row share a tint. *Kinds and states
have hues* (Notion, Craft): four more hues beside a coloured canvas, and it cannot hold in Neutral,
whose hues are greys by design.

**Accepted cost.** The current sidebar row is quieter than today's blue tint.

### 7.2 Paper's accent moves a step

**Decided.** In Paper, `accent` goes from `#2A63E0` to `#235EDF`. It measures 5.62 on `card`, 5.30
on `paper`, 4.95 on `paper100`, 4.52 on `paper200` and 4.83 on `accentSoft`.

**Why.** It closes the open line in `DESIGN.md` (4.3 on `paper200`) with one value, and 7.1 makes
that strip the sidebar's row under the pointer, so the case is no longer rare.

**Rejected.** *Forbid the pair*: one more rule, and a link in a row under the pointer would have to
change colour. *Leave it*: the line stays open.

### 7.3 The scrim is its own role

**Decided.** Each theme gains `color.scrim`, set to the value its `color.shadow` has now, and a
dialog reads it. Nothing changes on screen.

**Why.** Two jobs leave one token: a theme can tune its shadows without moving its scrim, and the
open line in `DESIGN.md` closes.

**Rejected.** *Its own role, and deeper*: a visible change to every dialog for a problem nobody has
reported. *Keep borrowing the shadow*: the line stays open.

### 7.4 The issues for depths 6 and 7

**Decided.** Four more issues were filed on 3 December 2026, like the first eighteen and listed with
them in [`SPLIT.md`](SPLIT.md): #681 the keys every page shares, #682 arrivals move and nothing
else, #683 colour on the new structure, and #684 Paper's accent, the scrim's role and the tooltip's
layer. With them every decision in this log has an issue that builds it.

## Depth 8: a monochrome theme

**Agreed 4 December 2026**, a day after depth 7 closed. Presented as
[`08-mono/MONO.md`](08-mono/MONO.md) and [`08-mono/mono.html`](08-mono/mono.html). The maintainer
asked for it on seeing the grey drawings of depths 1 to 6: a note-taking app should sometimes get
out of the way with its colours, near Linear's palette. It amends the standing rule that three
themes ship as now.

### 8.0 What is settled with no fork

- **No role is added.** The theme has the same roles as the others and is read by the same chrome.
  Decisions 7.0 to 7.3 hold in it, the scrim's own role included.
- **Hue is kept for what needs you.** Danger, warning and success keep their colours and are the
  only hues in the window. They are Neutral's in light and Paper Dark's in dark, unchanged.
- **Diagrams are greys**, as Neutral's ten hues already are: a kind is told by shade, size and
  label. A chart with many series is harder to read than in Paper; that is the theme's known price.
- **The values are measured.** `08-mono/build.py` computes every pair `DESIGN.md` lists and stops if
  one of the proposal's is under its floor. `muted` fails as in every theme and stays out of text.
- **Paper stays the default**, and the landing page stays in Paper and Paper Dark (L5.0).

| Role | Light | Dark |
|---|---|---|
| `paper` | `#FFFFFF` | `#141416` |
| `card` | `#FFFFFF` | `#1D1D20` |
| `paper100` | `#F4F4F5` | `#0E0E10` |
| `paper200` | `#EAEAEB` | `#08080A` |
| `ink` | `#161618` | `#EDEDEE` |
| `slate` | `#5C5D61` | `#A6A7AC` |
| `muted` | `#9A9BA0` | `#6C6D73` |
| `outline` | `#D9D9DC` | `#36363B` |
| `outlineSoft` | `#E8E8EA` | `#27272B` |
| `accent` | `#161618` | `#EDEDEE` |
| `accentSoft` | `#E6E6E8` | `#2B2B30` |

### 8.1 Neutral becomes it, and gains a dark twin

**Decided.** Neutral's colours move to the values above and a second theme, `neutral-dark`, is
added. Neutral keeps the system's typeface. Settings lists Light, Dark, Neutral and Neutral Dark.

**Why.** Neutral's reason was always to be the plain one, and its accent (`#3355FF`, the most vivid
of the three) worked against that. This gives the fewest themes, each with a reason, and the plain
theme a night.

**Rejected.** *A new pair beside the three*, `mono` and `mono-dark` in Inter: exactly the drawings
and nothing that ships changes, at the cost of five themes, two of them plain and light. *Neutral
becomes it, in Inter*: the look of the drawings, and no theme left that sets its own typeface, which
is what proves a theme can.

**Accepted cost.** Someone using Neutral loses the blue. Its screenshots are redrawn. In the app the
theme is in the system's face, not the Inter the drawings use.

### 8.2 Its accent is ink

**Decided.** In both schemes `accent` is the theme's `ink`: the primary action is the darkest shape
on the page in light and the lightest in dark, with `card` text. The focus ring, a selected row's
outline and tick and a link's underline are ink; `accentSoft` is a grey.

**Why.** It is the drawings as they were agreed through depth 6, and nothing has a hue until
something is overdue or fails.

**Rejected.** *One quiet indigo* (`#4F5BC8`, `#8E96F0`), near Linear's own: a link and a selection
read at once, and one hue is always on screen. *Neutral's blue as it ships*: the least change; the
most vivid accent would stay in the plainest theme, and on the new `paper200` it measures 4.497,
under the floor.

**Accepted cost.** A link is told by its underline alone. Selected differs from current by its
outline and tick, not by a tint of colour. Accent on its own tint, the pair `DESIGN.md` forbids, is
ink on a grey here and passes.

### 8.3 The issue

**Decided.** One issue builds this depth, filed on 4 December 2026 and listed in
[`SPLIT.md`](SPLIT.md): #708, Neutral becomes monochrome and gains Neutral Dark.

## Depth 9: the sidebar's sections

**Agreed 9 December 2026**, after the seven depths and the monochrome theme, in issue
[#995](https://github.com/timscave/anydag/issues/995). Presented as
[`09-sidebar/SIDEBAR.md`](09-sidebar/SIDEBAR.md) and [`09-sidebar/sidebar.html`](09-sidebar/sidebar.html):
the sidebar as it ships at 272 by 800 px, and three greyscale directions. The maintainer picked A,
with three specifics of their own, written in the issue's last comment. It amends 2.0, 2.1, 3.0,
5.2 and T4.1.

### 9.0 What is settled with no fork

- **Find and run and New are two icons in the sidebar's head**, each with a name and a tooltip
  (*Find and run (Ctrl+K)*, *New board, note, task…*). The Tools label and its two rows go.
- **Favourites are a section of their own, above Files**, drawn only when something is a favourite.
- **Files is the label right above the tree**, with the filter beside it as now.
- **Every row has a mark**, Tasks' places included: Inbox a tray, This week a week, All tasks a list
  with ticks, Projects a board of folders, a pinned project its briefcase, a kept view a stack.
- **Putting a place away is unchanged** (2.1).
- **F6 still lands on the sidebar as one region**, and Tab walks it top to bottom: the head's
  controls, then each section.

### 9.1 Folding labels, with housekeeping in the vault's menu

**Decided.** Direction A, with B's raised well for Favourites:

- **The head is the vault's menu, then find and run and New**, in the row beside the window row,
  right after the toggle. The AnyDag lockup leaves it; the Home place is the way home.
- **Housekeeping is inside the vault's menu**: below the vaults, opening a folder, making and closing
  a vault and its settings come **Settings** (which keeps `Ctrl/⌘+,`), **Trash**, **Send feedback**
  and sync's line. So the column has **no foot**; *Update*, when a new version waits, is still a row
  at its foot, the one thing housekeeping draws unasked.
- **Amended (2026-12-10): the vault's menu moved to the foot**, as the column's last row with nothing
  below it, and its trigger lost the two-letter mark (the name and `ChevronsUpDown` alone). In the
  head the mark read as a signed-in account's avatar, and the name had about 40px between the toggle
  and the two icons. The head is now the toggle's slot, find and run and New; *Update* sits above the
  vault in the foot. The marks stay on the menu's rows, where they tell vaults apart.
- **Amended (2026-12-25, #1206): the head is gone.** Hide the sidebar, find and run and New are the
  first three controls of the window row, before Back and Forward, and stay there while the sidebar is
  hidden. The Places label went too, and its fold with it, so the column begins with Home. The head and
  the label took 66px above the first row a person can use, and Files was left a third of the column.
- **Every section's label folds its section**: Places, Favourites and Files. A folded label keeps how
  many its section holds, and its chevron, which otherwise shows under the pointer and on focus.
  Folded is the person's preference, the same in every vault (`dag:sidebar-folded`), as Tasks' own
  fold is.
- **Favourites sit in a raised well**: `card` on the column's `paper100`, ringed in `outlineSoft`, so
  they are told from the tree before their label is read. On the well a row follows the page's map
  (`paper100` under the pointer, `paper200` and heavy for the open file), since `card` is the well.
- **The order is Places, Favourites, Files.** The maintainer's *Favourites at the top* is read as the
  top of the files, set apart from them: above the Files label and the tree, under the places, as
  every direction drew it.

**Why.** It gives the files the most room of the three without anything moving by itself: on an
800 px window the tree went from four rows to eleven, and to seventeen with sections folded. It is
Linear's shape in AnyDag's words: the vault and the tools at the top, named sections that fold, and
nothing drawn that is not pressed often. It is also what 3.0 already half said: housekeeping
"behind the vault's menu".

**Rejected.** *B, fixed labels and a foot of icons*: the least change, but three unlabelled icons at
the foot and 40 px of foot kept; its well is taken into A. *C, one scroll that follows the place*:
the most rows, but rows appear and go by themselves, the places scroll out of view, and the Inbox
count is in view only while Tasks is open, which undoes T4.1's reason.

**Accepted cost.** Trash and Settings are one press further with the pointer (Settings keeps its
chord; both are in find and run), the brand leaves the column, a fold to remember per section, and
sync's state is in view only with the menu open.

**This amends** 2.0 (housekeeping is behind the vault's menu only; the tools are two icons in the
head), 3.0 (the sidebar holds the vault's menu, find and run and New in its head, then the places,
Favourites and the files; Trash leaves the column), 5.2 (a section's label also folds it, and
Favourites are set apart by a well as well as by space) and T4.1 (Tasks' places carry marks). 2.1
is unchanged: the places, then the files.

## The landing page

Added on 4 December 2026, at the maintainer's request, as a second surface with a shorter ladder of
its own. Its earlier start is [#259](https://github.com/timscave/anydag/issues/259), which
stays in triage until these depths are agreed and is then rewritten to the agreed design. The
standing rules above hold, with two changes: the page is a place that persuades, not one that is
operated; and nothing in `site/` changes until the depths are agreed.

| Depth | Subject | State |
|---|---|---|
| L1 | Brief and audit | **Agreed** 4 December 2026 |
| L2 | The story | **Agreed** 4 December 2026 |
| L3 | The first screen | **Agreed** 4 December 2026 |
| L4 | The sections in grey | **Agreed** 4 December 2026 |
| L5 | Colour, type, pictures and motion | **Agreed** 4 December 2026 |

### L1: brief and audit

**Agreed 4 December 2026.** Presented as [`landing/01-audit/AUDIT.md`](landing/01-audit/AUDIT.md)
and [`landing/01-audit/audit.html`](landing/01-audit/audit.html). The eight findings there are the
problem list.

#### L1.1 The page speaks to two readers

**Decided.** The learner and the builder, on one page. Each sees a vault like theirs: a study vault
and an engineering vault whose boards use the grammars for a kind of system (ERD, sequence, C4).

**Why.** It is decision 1.1 carried to the page, and the technical diagrams are the rarest thing the
product does and the one thing the page never draws (finding 4).

**Rejected.** *Five personas*, as #259 proposed: five vaults and thirty pictures or more, a page that
becomes a catalogue, and two readers (a manager, an artist) `PRODUCT.md` does not name. *The
learner, as today*: half of the product stays undrawn.

**Accepted cost.** Two vaults to write and keep, and a page that has to stay one story.

#### L1.2 The proof is drawn by a script

**Decided.** Every picture of the app on the page is drawn by one command from vaults kept in the
repository, in light and dark.

**Why.** The app's chrome changes with #663 to #684, so a picture taken by hand is wrong within
weeks (finding 5). With a script the page can be designed now and its pictures taken again when the
shell lands.

**Rejected.** *The diagrams alone*: never stale, but it shows a diagram tool and drops notes,
quizzes, tables and tasks. *Hand captures*: nothing to build, and nobody can reproduce them.

**Accepted cost.** The script and the two vaults are real work, and belong to the implementation.

#### L1.3 The page is restructured

**Decided.** A new story, a new first screen and new sections. Every fact stays, and so do the
identity (Paper, Inter, the brush-pen mark) and the page as it is built: plain HTML, CSS and
JavaScript, no build, no analytics, no cookies, working with scripting off.

**Why.** Six of the eight findings are about what the page says and shows, not how it looks.

**Rejected.** *Restyle*, which settles finding 8 and the dark pictures only. *Polish*, which leaves
the page as it is.

#### L1.4 The page first, the README after

**Decided.** The depths design the page. The repository's README then takes the page's pictures and
words, as a last and smaller step.

**Why.** GitHub's Markdown allows few of the page's decisions, so drawing both at each depth doubles
the work for little.

**Rejected.** *Both together*. *The page only*, which leaves the two disagreeing.

#### L1.5 The page shows a complex Graph

**Decided** by the maintainer on 4 December 2026, while L2 was being drawn: the Graph is on the
page, and it is a dense one, because people like it.

**What it costs.** The Graph draws `[[wikilinks]]` and `dag:` references only, so one of the two
vaults has to hold several hundred linked notes. A small vault's Graph is a ring of loose dots.

### L2: the story

**Agreed 4 December 2026.** Presented as [`landing/02-story/STORY.md`](landing/02-story/STORY.md)
and [`landing/02-story/story.html`](landing/02-story/story.html).

#### L2.0 What is settled with no fork

- **One action, placed twice.** Download sits under the headline, a button for each system, and once
  more at the foot beside a last picture. The header carries the wordmark, Download, GitHub and the
  theme.
- **A claim beside its picture.** No grid of cards and no gallery.
- **A picture that can be read.** A crop of the page, not the whole window; on a desktop the app's
  13 px text is drawn no smaller than 11 px.
- **The Graph is the widest picture**, in a section of its own, from the large vault (L1.5).
- **Each claim once.** Ownership is one section, built on the table of promises. About 450 words on
  the page, against 964.
- **The button fetches the file** for the system the page detects; with scripting off it opens the
  release page.
- **Nothing the project does not have**: no number, quote or logo is invented.

#### L2.1 The story is the loop

**Decided.** The page is ordered by what a person does: the first screen, then *Write* (a note),
*Connect* (the Graph), *Map* (a few lines of a board's text beside the diagram they draw),
*Remember* (a quiz), *Plan* (tasks and the week), *Yours* (the folder and the table of promises),
*Your agent* (the MCP command and what it drew), and the download again. About 7.3 screens at
1440 px and nine pictures.

**Why.** The product's claim is the loop, and this is the only order that shows it as five moments a
visitor can name. It keeps the folder story's best device where it is the point, in *Map*.

**Rejected.** *The folder* (each kind of file as its text beside its page): raw Markdown five times
reads as a developer's tool to the learner, which takes from one reader to serve the other. *Two
vaults*, one after the other: two pages glued together, the loop told twice, twelve pictures.

**Accepted cost.** Ownership waits until the sixth section, so the first screen has to carry one
line of it.

#### L2.2 Each section takes the vault that shows it best

**Decided.** *Write*, *Connect* and *Remember* are drawn from the study vault; *Map*, *Plan* and
*Your agent* from the engineering vault. There is no switch.

**Why.** One page with nothing hidden, which works with scripting off, and every visitor sees both
kinds of work.

**Rejected.** *One switch that flips every picture*: twice the pictures, a control to explain, and a
default to choose for a reader the page cannot know. *Both vaults in every section*: two pictures at
half the size bring back the thumbnails of finding 2.

**Accepted cost.** A learner meets an ERD in *Map*, and a builder a quiz on memory.

### L3: the first screen

**Agreed 4 December 2026.** Presented as
[`landing/03-first-screen/FIRST-SCREEN.md`](landing/03-first-screen/FIRST-SCREEN.md) and
[`landing/03-first-screen/first-screen.html`](landing/03-first-screen/first-screen.html).

#### L3.0 What is settled with no fork

- **Four things, in this order**: the sentence that says what it is; one sentence under it; the
  download, a button for each system; the picture. All four are on the first screen at 1280 × 800.
- **No label above the headline.** One plain line of small print under the buttons carries what
  the tracked capitals said.
- **On a phone, nothing is detected.** The button says *Download for your computer* and opens the
  release page.

#### L3.1 The app leads, open on a board

**Decided.** The first picture is the app's window on a board that holds a mind map, a note and a
study plan, with the vault's files beside it.

**Why.** The first picture has to say what the thing is, and a board is the one page that shows
three kinds of content at once. At 1440 × 900, 432 px of the app show, against 95 today.

**Rejected.** *The app open on the Graph*: the most striking picture, but it says one fifth of the
loop, it is the picture Obsidian already owns, and *Connect* would lose its own. *The Graph alone,
edge to edge*: memorable, and nothing on the screen says it is a workspace.

**Accepted cost.** The Graph waits for the second scroll, where it is the widest picture on the page.

#### L3.2 The headline says what it holds

**Decided.** *Everything you learn and make, in one folder.* Under it: *AnyDag is a free desktop app
for notes, diagrams, quizzes, tables and tasks. They are plain files on your computer, with no
account.*

**Why.** It says what the thing is for and where it lives, which carries the one line of ownership
the first screen owes (L2.1).

**Rejected.** *Notes, diagrams, quizzes and tasks. One app.*: literal, and it reads like a feature
line. Today's *Your notes. Your files. Your AI.*: a stance that does not say what the thing is.

#### L3.3 The first screen is stacked

**Decided.** The words are centred above; the app runs across the full container and is cut by the
fold.

**Why.** The whole width of the window shows at the app's real size, so its text can be read.

**Rejected.** *Split*, words left and the app right: the app gets the screen's height and loses half
its width.

### L4: the sections

**Agreed 4 December 2026.** Presented as
[`landing/04-sections/SECTIONS.md`](landing/04-sections/SECTIONS.md) and
[`landing/04-sections/sections.html`](landing/04-sections/sections.html). The words of every section
and the picture each one shows are in `SECTIONS.md`.

#### L4.0 What is settled with no fork

- **The headings carry the loop.** Each starts with its verb: write, connect, map, remember, plan.
  No label sits above a heading.
- **281 words** on the whole page, against 964.
- **On a phone, a picture is a crop** of the same page, drawn a second time by the script so its
  text stays near 11 px. Nothing is shrunk to fit.
- **One quiet band.** *Yours* and the footer sit on the strip tone; the rest is on one ground.
- **The download ends the page**: the three buttons, the version, the terminal way in, and the
  app's window once more.
- **States are said in words** inside the pictures, as the app does (decision 5.0).

#### L4.1 Each picture is the width it needs

**Decided.** The claim leads at the top left of its section. A wide picture (the note, the board,
tasks and the week) sits under it; a narrow one (a quiz, the table of promises, the agent's command)
sits beside it.

**Why.** The pictures are the argument and they are not the same shape. This lets each be read at
the app's real size.

**Rejected.** *Alternating halves*: even, and the template's rhythm; every picture is 640 px wide.
*A rail of verbs*: the loop as a list, at the cost of a quarter of the width and a script, and gone
on a phone. The headings already carry the loop.

**Accepted cost.** Each section is composed by hand.

#### L4.2 The Graph runs edge to edge

**Decided.** In *Connect* the Graph is the full width of the screen and 620 px tall: the one place
the page leaves its container.

**Why.** It is the widest picture, as L2.0 and L1.5 ask, and the page's one large moment.

**Rejected.** *In the container*: calmer, and the same width as the note above it.

**Accepted cost.** The picture has to be drawn wide enough for a large screen.

### L5: colour, type, pictures and motion

**Agreed 4 December 2026.** Presented as
[`landing/05-colour/COLOUR.md`](landing/05-colour/COLOUR.md) and
[`landing/05-colour/colour.html`](landing/05-colour/colour.html). This is the page's last depth.

#### L5.0 What is settled with no fork

- **The page reads the themes' roles**: ground `paper`, the quiet band `paper100`, a picture's frame
  `card` with an `outline` line, text `ink` and `slate`, in Paper and Paper Dark. The visitor's
  system picks and the header's switch overrides it.
- **The palette is read, not copied.** A script writes the page's colour variables from
  `themes/paper` and `themes/paper-dark` and a check holds them (finding 8 of the audit).
- **The accent means act** (decision 7.1): the download buttons, links and the focus ring. No
  coloured headline, label or icon tile. L5.1 is the one exception.
- **Inter and Fira Code**, as already self-hosted in `site/assets/fonts`: headline 64 px, a
  section's heading 44 or 40, the sentence under it 18 to 20, small print 14.
- **Pictures follow the visitor's theme**, and the last one, under the download, is the app in the
  other theme.
- **Almost nothing moves.** No reveal on scroll and no parallax; a button answers in 120 ms as in
  the app; the theme switches at once; pictures are not links, so the lightbox goes.
- **The script draws nine pictures**, each in two themes and two crops: the board, the note, the
  Graph, the ERD, the quiz, the tasks, the week, the sequence diagram and the window again.

#### L5.1 The Graph sits on an accent field

**Decided.** In *Connect* the Graph is drawn in white on a field of the accent, edge to edge
(L4.2). The field is Paper's accent, `#235EDF`, in both themes: white measures 5.62 on it and the
sentence under the heading, at 90% white, 4.83. Paper Dark's own accent is too light to carry white
words.

**Why.** The maintainer's choice, against the recommendation: the page's one large moment should
also be its one field of colour.

**Rejected.** *The dark theme's ground in both themes* (recommended): light on dark, and a showing
of the second theme, at the cost of one section that does not follow the visitor's theme. *The
page's ground*: consistent, and in Paper the palest picture on the page.

**Accepted cost.** It is the one place on the page where the accent is a ground and not an action,
an exception to decision 7.1 that holds on the landing page only. The Graph on it does not show its
kinds; a hub is told by size. The script draws this picture with a palette no theme has (the ground
is the accent, the marks are white), so it is not a plain capture of the app.

#### L5.2 The Graph settles once

**Decided.** When the section comes into view the Graph plays a few seconds of itself coming to
rest, recorded from the app by the script, and then stops for good. With reduced motion, or with
scripting off, it is the still.

**Why.** Movement is the one thing a graph has that a picture of one does not, and coming to rest
is what the app does: at rest nothing runs.

**Rejected.** *A still*: nothing to load, and a pattern of dots. *Live*, the app's own Graph on the
page: the most persuasive, and it puts a built piece of the app, its data and a WebGL scene on a
page that has no build.

**Accepted cost.** A short recording to make, carry and redraw with the pictures.

#### L5.3 The headings are in Inter

**Decided.** Inter sets everything, at weight 700 for headings.

**Why.** The page then looks like the app it shows, the brush-pen mark stays the only flourish and
no font is added.

**Rejected.** *Bricolage Grotesque for headings*: more voice, and a second identity beside the
app's. *Literata for headings*: bookish, which suits the learner more than the builder, and the look
a notes app is expected to have.

### L6: the split into issues

**Agreed 4 December 2026**, as proposed in [`landing/SPLIT.md`](landing/SPLIT.md).

**Decided.** #259 is rewritten to the agreed design and becomes the page itself. Four issues are
filed beside it: #705 the two showcase vaults, #706 the script that draws the pictures, #707 the
button that fetches the file, and #709 the README. The order is #705, #706, #259, #709; #707 stands
alone.

**Why.** The vaults, the script and the page are three pieces of work with three reviews, and the
page cannot be judged until its pictures can be drawn.

**Rejected.** *One issue for everything*: too large to review, and the vaults would be judged as an
afterthought of the page.

**Accepted cost.** Two things #259 asked for are gone from it: four or more persona showcases, which
the two vaults replace (L1.1), and a vault to download as a template, which is not on the agreed
page. Where the page is hosted has no issue: `anydag.com` does not resolve and the choice of host is
the maintainer's.

## The task module

Started on 4 December 2026, after the app's depths, the landing page and the monochrome theme. The
maintainer's brief: after notes, tasks matter most, because they keep the work on track, and today's
module does not feel right; something like GitHub Issues or Linear; from scratch, with nothing kept
for compatibility; a task, a note and an event convert into each other. The standing rules hold:
grey until the last depth, real content, no app code until the depths are agreed.

| Depth | Subject | State |
|---|---|---|
| T1 | Brief and audit | **Agreed** 4 December 2026 |
| T2 | The task: number, states, history, links between tasks | **Agreed** 4 December 2026 |
| T3 | Time, projects and kinds: the week, projects, converting | **Agreed** 4 December 2026 |
| T4 | The places | **Agreed** 4 December 2026 |
| T5 | The screens in grey | **Agreed** 4 December 2026 |
| T6 | Interaction | **Agreed** 4 December 2026 |
| T7 | Colour, and the split into issues | **Agreed** 4 December 2026 |

The model was one depth when T1 was presented. It is two, because it holds seven decisions.

### T1: brief and audit

**Agreed 4 December 2026.** Presented as [`tasks/01-brief/BRIEF.md`](tasks/01-brief/BRIEF.md) and
[`tasks/01-brief/brief.html`](tasks/01-brief/brief.html), with nine findings on tasks as they ship.

#### T1.0 What is settled with no fork

- **One item, three kinds.** A note, a task and an event are the same file. Converting changes its
  kind and keeps its text, links, number and history, and any kind becomes any other in one step.
- **Nothing is kept for its own sake.** The file's lines, the statuses and the pages can all change.
  Old task files are converted by a command a person runs, never by opening the vault.
- **What stays**: a task is a plain Markdown file; the keys; the rules of Filter, Order and Display;
  two writers, with every action also an MCP tool.
- **It lives in the agreed shell** (depths 2 to 7), drawn in grey until the last depth.

#### T1.1 The module is a tracker with a week

**Decided.** Every task is an issue: a number, states from backlog to cancelled, a description and
a history, with views that are kept. On top of it sits the week: tasks are pulled into it, today's
come first, what is done stays in view, and what is left when the week ends carries over and says
so.

**Why.** The brief asks for a tracker and for something that keeps the work on track. A tracker
alone says what exists; the week says what was promised.

**Rejected.** *A tracker with no week*: one concept fewer, and the plan is rebuilt each morning
from the active list. *A planner* in the manner of Things: light and good for the day, with no
numbers, states or history, and the furthest from the brief.

**Accepted cost.** One more concept, and a short habit of planning the week. Skipped, the module
is the plain tracker with an empty week.

#### T1.2 A task belongs to me, or to an agent I hand it to

**Decided.** A task has a *who*. Handed to an agent, it is worked through the Assistant or MCP,
what the agent did lands in the task's history, and it comes back waiting for me.

**Why.** It joins the product's two halves, and it is what a tracker now does.

**Rejected.** *Me only*: the simplest model; an agent could still make and change tasks, and a task
would never be its job.

**Accepted cost.** A state for work that has come back, and a surface for the hand-off, designed
at T6.

#### T1.3 All four kinds of problem weigh

**Decided.** Asked which of today's problems hurt most, the maintainer chose all four: no plan for
now; tasks are just files (no number, history, sub-tasks or real projects); too rigid to organise
(three statuses, a filter that is forgotten); and how the screens feel (opening a task leaves the
list, controls come first, a task's page is a note with a panel). No depth is skipped or thinned.

### T2: what a task is

**Agreed 4 December 2026.** Presented as [`tasks/02-task/TASK.md`](tasks/02-task/TASK.md) and
[`tasks/02-task/task.html`](tasks/02-task/task.html), which show a task's file with every decision
below in it.

#### T2.0 What is settled with no fork

- **A line says the kind**: `kind: task`. The kind can then change and everything else stays.
- **Priority stays four words**: urgent, high, medium, low, or none (#311).
- **Labels are tags.** A task carries the vault's tags like any document.
- **Who is me, unless it says so.** No line means mine; `who:` names an agent.
- **One click still finishes**, with the Undo where the click was. Cancelling is in the menu, and a
  finished task reopened goes to Todo.
- **The description is a note**, with the whole editor. Check items stay for the small steps.
- **Left out**: estimates, recurring tasks, reminders, other people, fields of your own and time
  tracking, each for the reason in `TASK.md`.

#### T2.1 A task has a number in the vault

**Decided.** `#31`: one count for the whole vault, never reused, minted when something first
becomes a task and kept through every conversion. Typed in a note it links to the task; typed in
find and run it opens it.

**Why.** It is short, it can be said, and it does not change when a task moves project.

**Rejected.** *A key for each project* (`LAU-31`): the name says where a task belongs, at the cost
of letters for every project, some for tasks with none, and a rename on every move. *No number*:
nothing to keep, and a task cannot be named by anything shorter than its title.

**Accepted cost.** The number says nothing about the project. The count has to be kept right with
two writers.

#### T2.2 Seven states, fixed

**Decided.** Waiting: **Inbox** (captured, not yet decided), **Backlog** (worth doing, not now),
**Todo** (next). Under way: **In progress**, **In review** (the work is back and waits for me).
Finished: **Done**, **Cancelled**.

**Why.** Each answers a finding: Inbox for capture, Backlog for *not yet*, Cancelled for *decided
not to*, In review for an agent's returned work. Fixed words are ones the file, the app and an
agent all know.

**Rejected.** *Yours, in three groups*: fits any way of working, and costs a settings page, a list
every reader must look up and columns that differ between vaults. *Five, fixed*: fewer words, with
Inbox and review as marks beside the state.

**Accepted cost.** A state cannot be renamed or added.

#### T2.3 A task keeps a log, in its file

**Decided.** The last section of the file is its log. The app adds a line when the state, the week,
the project or the owner changes, and the person adds lines of their own.

**Why.** A task then explains itself months later, and an agent's work has a place to be reported.
In the file, it is carried by sync and readable in any editor.

**Rejected.** *Dates only* (made, started, finished): almost nothing is written, and why a task
slipped has nowhere to go. *Nothing*: finding 4 stands.

**Accepted cost.** Every change of state is a line written to the file, which shows in git and in
sync.

#### T2.4 Sub-tasks are tasks, and a task can be blocked

**Decided.** A sub-task is a task with a `parent:`, so it has its own number, state and week, and
its parent shows how many are done. `blocked-by:` names a task that must finish first, and a list
says so. Check items stay for steps too small to track.

**Why.** It answers finding 8 with the two relations a person working alone uses. *Related* is
already a link in the text.

**Rejected.** *Sub-tasks only*: waiting on another task would be said in words. *Check items only*:
a step has no state or date of its own.

**Accepted cost.** Two more lines to keep true.

### T3: time, projects and kinds

**Agreed 4 December 2026.** Presented as [`tasks/03-time/TIME.md`](tasks/03-time/TIME.md) and
[`tasks/03-time/time.html`](tasks/03-time/time.html). The maintainer took the recommendation in all
four decisions.

#### T3.0 Settled with no fork

- **The week is the calendar's.** It starts on the day *Weeks start on* says in Settings. A task
  planned for a week carries `week: 2026-W49`, and a sub-task has a week of its own.
- **Due is a deadline, and rare.** `due:` is a date something outside the person sets, not a plan.
  Overdue is said in words.
- **A task has a day, not an hour.** It shows on the calendar on its day. A thing with an hour is
  an event, and a task that needs one becomes an event.
- **Converting is one step from any kind to any other**: *Turn into*, in the page's More menu, in a
  row's menu and in find and run. A note made a task gains a number and lands in Inbox, or in Todo
  and this week when it was made by dropping it there. A task made an event starts on its day, else
  its due date, else today, at the next whole hour for an hour. An event made a task takes the day
  the event starts. A task that grew becomes a project: its sub-tasks become the project's tasks.

#### T3.1 The week holds a day the person picks

**Decided.** Inside the week, the person picks what today holds, one key on a row. A pick is
`day: 2026-12-04`. What is not finished goes back to *Left this week* the next morning.

**Why.** It gives two sizes of promise, the week and today, which is what finding 1 lacks. A day is
never given to a task that is not being done yet.

**Rejected.** *A week in the person's order* (Linear's cycle as it is): nothing separates what
today holds from the rest of the week. *Every task on a date* (Things): every task needs a date to
be planned at all, and a date that passes is a small failure each time.

**Accepted cost.** One more line in the file and one more key.

#### T3.2 What is unfinished is carried over, and says so

**Decided.** When a week ends, its unfinished tasks stay at the top of the new week under their own
heading, each saying how long it has been carried, until the person keeps it, sends it to Backlog
or cancels it. The log gets a line.

**Why.** The promise stays visible, and the second week of carrying a task is the moment to drop
it.

**Rejected.** *Back to Todo*: nothing shows that the same task has been pulled four weeks running.
*Rolled over* (Linear's default): no decision is asked, and a week only grows.

**Accepted cost.** It asks for a decision on Monday.

#### T3.3 A project is a thing of its own kind

**Decided.** `kind: project`: a goal in words, a state (planned, active, paused, done, cancelled),
a target date, and milestones that group its tasks. How far along it is comes from its tasks. A
task joins by a line, `project: Launch`, and names a milestone with `milestone:`; its file can be
anywhere, and joining moves nothing.

**Why.** It answers finding 7: a project today is a folder with three counts. Membership by a line
lets a task be in a project and stay where it is.

**Rejected.** *A folder, with a goal and a date*: joining still moves the file, and there are no
milestones. *A view over a tag*: no goal, no date, no state and no sense of being finished.

**Accepted cost.** A renamed project rewrites that line in each of its tasks, as a renamed tag does
today. The folder no longer means membership, so the projects in a vault today need the same
conversion command as its tasks (T1.0).

#### T3.4 A conversion removes only the kind

**Decided.** Turning a task into a note, or into an event, removes or changes the `kind` line and
nothing else. The state, the priority, the week and the day stay in the file, unread, so turning it
back restores it exactly as it was.

**Why.** Converting is then safe to try and to undo at any distance in time, which is what the
maintainer asked of the three kinds and what finding 9 lacks.

**Rejected.** *The old kind's lines go*: the file says only what is true now, and converting back
is a fresh start in Inbox.

**Accepted cost.** A note can carry lines that mean nothing while it is a note.

### T4: the places

**Agreed 4 December 2026.** Presented as [`tasks/04-places/PLACES.md`](tasks/04-places/PLACES.md)
and [`tasks/04-places/places.html`](tasks/04-places/places.html). The maintainer took the
recommendation in all four decisions.

#### T4.0 Settled with no fork

- **The module has five kinds of place.** *Inbox*: the tasks in state Inbox, each to be sent to
  Todo, to Backlog or cancelled. *This week*: the plan (Today, Left this week, Carried over, Done
  this week), where the module opens. *All tasks*: every task grouped by state, with Filter, Order
  and Display; Backlog is one of its bands. *Projects*: every project with its state, target date
  and progress, each opening as a page. *A kept view* (T4.3).
- **A task lands where it was made.** From anywhere, in Inbox. In This week, in Todo and in this
  week. In a project, in that project's Backlog.
- **A task is still a file.** A new one is made in one folder, `Tasks/` unless the vault says
  otherwise, named after its title as a note is. Moving it changes nothing.
- **Home and the calendar read the plan.** Home's Today is today's picks and today's events, then
  how many are left this week. The calendar draws a task on its day and a deadline on its due date.

#### T4.1 The places sit in the sidebar, under Tasks

**Decided.** The Tasks row opens like a folder: Inbox, This week, All tasks and Projects, then
whatever the person pinned, a project or a kept view. Closed, it is one row.

**Why.** The week is one click from anywhere and the Inbox count is always in view, which is what
keeps a plan in front of the person.

**Rejected.** *In the page's header* (a switch, as depth 4 drew *Open, Done, All*): every place is
two clicks from a note, and a pinned project has nowhere to be. *The sidebar follows the place*:
a mode in which the files are gone while tasks are open.

**Accepted cost.** Four to eight more rows above the files. **This amends 2.1**: the sidebar is
still five places then the files, and one of the five has places inside it. It also replaces the
header switch that 4.0 drew for Tasks.

#### T4.2 A task opens beside the list

**Decided.** The page splits. The list narrows to marks, numbers and titles, and the task takes the
rest at reading width. J and K walk the list and the task follows. Enter opens it as a page in its
own tab. When the page is under about 900 px, a working number, the task opens as a page instead.

**Why.** It answers finding 5: a task is read with the list still in view. The split is inside the
page, so the side panel stays Details or the Assistant (3.1).

**Rejected.** *A sheet over the list* (Linear's peek): it covers the facts of every row and is a
third thing at the right edge. *A page of its own* (as today): finding 5 stands.

**Accepted cost.** The list loses its facts while a task is open.

#### T4.3 A view is kept by name, in the vault

**Decided.** Every place remembers its own Filter, Order and Display. *Keep view* gives the current
one a name; it is found in find and run and can be pinned under Tasks. The names are kept in the
vault's settings folder beside the tags, so they sync and an agent can list them.

**Why.** It answers finding 6 with the least new machinery, and a view an agent can read is a view
it can work from.

**Rejected.** *Remembered, not named*: one filter per place. *A view is a file* (Obsidian's Bases):
a new kind of file to parse, edit and give to an agent; nothing here prevents it later.

**Accepted cost.** A list of views to look after.

#### T4.4 A list can be drawn as a board

**Decided.** Display offers *List* or *Board* in All tasks, in a project and in a kept view. A
board's columns are the states, a card is a task, and dragging a card changes its state. Empty
columns fold to their heading. This week stays a list, because its bands are days.

**Why.** How work is spread across the states is seen at once, and a board is what the maintainer
knows from Linear and GitHub.

**Rejected.** *A list only*: a state is changed by a key or a menu, never by a drag. *A list, a
board and a timeline*: one person's vault has few dated projects, and the calendar already shows a
target date.

**Accepted cost.** A second layout to draw, to key and to keep in step with the list.

### T5: the screens in grey

**Agreed 4 December 2026.** Presented as [`tasks/05-screens/SCREENS.md`](tasks/05-screens/SCREENS.md)
and [`tasks/05-screens/screens.html`](tasks/05-screens/screens.html). The maintainer took the
recommendation in all four decisions.

#### T5.0 The screens, as drawn

**Decided.** This week, a task beside the list, All tasks as a list and as a board, a project,
Inbox and Projects are the agreed model and places inside the agreed shell, as drawn. In
particular:

- **This week** is Today, Left this week with *Pull from Todo* as its last row, then Done this
  week, each done row saying the day it was finished. A done row keeps its place and loses its
  weight.
- **A task** is its title with the number after it, the property line of 5.3 with the state mark in
  front, the description with its check items, the sub-tasks as rows, then the log with a field to
  add a line.
- **All tasks** puts what needs the person first: In review, In progress, Todo with the overdue
  task first, Backlog, then Done and Cancelled folded to a heading.
- **The seven states are seven marks**, told apart by shape: dotted for Inbox, dashed for Backlog,
  open for Todo, half for In progress, three quarters for In review, full for Done, struck for
  Cancelled.
- **Heavy means needs you**: *Overdue* and *Waiting for you*, and nothing else in a list.
- **A board's card** is the number, the title and one line of facts; a column folded is its mark
  and its count; a long column ends with how many more it holds.
- **Inbox** offers the four answers on the row in hand: this week, Todo, Backlog, cancel.

#### T5.1 A row's facts sit in slots that keep their place

**Decided.** Project, priority and date each have a fixed slot at the right of a row, filled or
empty. Under 720 px a row keeps the date and drops the other two.

**Why.** The eye runs down a column, so what is due is found without reading every row. It refines
the one list row of 4.0, which said only that the facts are quiet and at the right.

**Rejected.** *A run of words* (as depth 4 drew it): dates do not line up. *Two lines* (GitHub
Issues): a third fewer tasks in view, and a second row size beside the one 5.1 agreed.

**Accepted cost.** Empty slots leave gaps in a sparse list.

#### T5.2 A task is one column, in the file's order

**Decided.** The description, the sub-tasks, then the log, top to bottom, as the file has them.

**Why.** One scroll and nothing hidden, and what an agent did is read where the task is read.

**Rejected.** *The log behind a switch*: a count has to say something happened. *The log in
Details*: it shows only while the panel is open, and never beside the Assistant (3.1).

**Accepted cost.** A long log makes a long page.

#### T5.3 A project is one page

**Decided.** A project's page is the reading column: its title, a property line with its state,
target date and progress, its goal, then its tasks under their milestones. The text is the
project's file; the rows are drawn by the app from the tasks that name the project. Display offers
the board, as for any list (T4.4).

**Why.** The goal and the work are read together, which is what finding 7 lacked.

**Rejected.** *Overview and Tasks* (Linear's project): the goal and the work are never seen
together. *The list, with the goal in Details*: a project has no page of its own.

**Accepted cost.** A project of forty tasks is a long page; Display can fold finished milestones.

#### T5.4 The week says how it is going with a count and a bar

**Decided.** The header of This week says how many of the week's tasks are done, beside a bar.

**Why.** Quiet, one line and no new control.

**Rejected.** *The seven days* (a strip to drop a task on): 36 px more before the first row, and a
second way to pick a day. *Nothing*: how much of the promise is kept is a sum to do by eye.

**Accepted cost.** It says how much, not when.

### T6: interaction

**Agreed 4 December 2026.** Presented as
[`tasks/06-interaction/INTERACTION.md`](tasks/06-interaction/INTERACTION.md) and
[`tasks/06-interaction/interaction.html`](tasks/06-interaction/interaction.html). The maintainer
took the recommendation in all three decisions. Motion is depth 6's and was not reopened.

#### T6.0 Settled with no fork

- **The keys**, while a row or a card has the focus, bare and answered only when nothing is being
  typed into. As now: `J` `K`, `Ctrl/⌘ Enter` to finish or reopen, `S` (with `1` to `7`), `P`, `D`,
  `M`, `X`, `N`, `Esc`. Changed: `Enter` opens the task beside the list and, pressed again, as a
  page in its own tab; `M` no longer moves the file. New, as proposals to check against the page's
  own keys when built: `W` into this week or out, `T` picked for today or put back, `L` add a line
  to the log. With a selection, every key acts on it. Inbox has no keys of its own. Every command
  is also a row in find and run.
- **The pointer.** The state mark is the control that finishes, with an Undo where the row was; a
  finished mark reopens in Todo. A slot in a row and a word in the property line open that fact's
  menu. A row's menu holds *Turn into*, *Hand to*, *Make a sub-task of*, *Blocked by*, *Copy the
  link* and *Move to trash*.
- **Drag.** A row or a card onto This week, a project or a calendar day; a row between Today and
  Left this week; a card between a board's columns; a note from the files onto Inbox or This week;
  a row onto another task to make it a sub-task. A list keeps the order its Order says. Every drag
  has a key or a menu that does the same.

#### T6.1 A task is made from anywhere in find and run

**Decided.** `Ctrl/⌘ K`, the task's title, `Ctrl/⌘ Enter`: the task is made, in Inbox, and the
field closes. *New task* is also a row in the field's list. In a place, `N` still makes a row to
type in.

**Why.** The field is already everywhere (2.2, 6.2), so there is nothing new to learn and no chord
to find that the browser does not own.

**Rejected.** *A field of its own* (Things' Quick Entry): a second chord and a second field that
looks like the first. *A dialog* (Linear's new issue): it asks for decisions at the moment a
thought should only be caught.

**Accepted cost.** The field does two jobs, told apart by the key that ends it.

#### T6.2 A task is handed over from the task, to the Assistant

**Decided.** *Hand to* is a word in the property line and a row in the menu. The task's text is the
brief. The Assistant works it in a chat tied to the task and writes what it did to the log; the
task comes back In review and its row says *Waiting for you*. The person finishes it, or sends it
back with a line. While it is worked the state mark turns. The `who:` line is in the file, so an
agent outside the app takes a task through MCP the same way.

**Why.** It is the surface T1.2 left open, with nothing added to the sidebar: handed work is
already first in All tasks, under In review.

**Rejected.** *A place for handed work* as well: one more row for what In review shows. *A line and
nothing else*: nothing happens unless an outside agent is watching.

**Accepted cost.** The Assistant gains a way to be started from a task and to end by writing to it.

#### T6.3 The week is planned in place

**Decided.** No mode. A carried-over row offers its three answers (keep, Backlog, cancel) as an
Inbox row offers its four. *Pull from Todo* opens Todo beside the week, and `W` on a row brings it
in.

**Why.** Nothing to start or to finish, so it is done in half a minute or left.

**Rejected.** *A step on Monday* (a three-step sheet): a dialog between the person and the list,
needing a Skip that is not a failure. *Nothing of its own*: the carried band only says and never
asks.

**Accepted cost.** It does not remind the person to plan.

### T7: colour, and the split into issues

**Agreed 4 December 2026.** Presented as [`tasks/07-colour/COLOUR.md`](tasks/07-colour/COLOUR.md),
[`tasks/07-colour/colour.html`](tasks/07-colour/colour.html) and [`tasks/SPLIT.md`](tasks/SPLIT.md).
The maintainer took the recommendation in all three decisions. No hue was invented and no role was
added: the grey screens of T5 take the roles depth 7 agreed, on the four themes depth 8 leaves.

#### T7.0 Settled with no fork: from grey to role

- **Surfaces.** The page is `paper`; a card on a board and a field are `card`; a band, a board's
  column and the sidebar are `paper100`.
- **Rows.** Under the pointer `paper100`. Open beside the list `paper200` and heavy: current is
  grey and weight (7.1). Selected, or a band or a column a task is dragged onto: `accentSoft` with
  an `accent` outline, and the tick. The row the keys are on: the `accent` ring.
- **Marks and words.** The seven state marks and the week's bar are `slate`, told by shape and
  length. A title is `ink`; a fact, a number and the app's lines in a log are `slate`. *Waiting for
  you* and *Blocked by* are `ink` and heavy: they need the person, and nothing failed. A finished
  row is `slate` words with the mark filled.
- ***New task*** is `accent` with `card` text, the one strong shape on the page.

#### T7.1 Only what is overdue has a hue

**Decided.** On a task screen the accent says what can be acted on and `dangerText` says *Overdue*.
States, priorities and progress are ink, slate and shape.

**Why.** It is depth 7 as agreed (7.0, 7.1), and the page reads the same in Neutral and Neutral
Dark, where the accent is ink.

**Rejected.** *Done is green* (the done mark and the week's bar take `success`): it amends 7.0,
which keeps `success` for a toast and the sync line, and the reward is lost in Neutral. *States and
priorities have hues* (Linear's marks): three more hues on every list, what 7.1 rejected for kinds
and states, and they turn to greys in Neutral.

**Accepted cost.** A finished week is no brighter than an unfinished one.

**Amended 9 December 2026 (#1152): states and priorities have hues.** The maintainer reverses this
decision for the marks and takes the option it rejected, *States and priorities have hues*
(Linear's marks): the task screens read flat, and a state was told by the shape of a small mark alone.
The accent and *Overdue* are as they were, and **the project stays colourless** (T7.2).

- **The seven state marks each have a hue.** Inbox, Backlog and Cancelled stay a quiet grey; Todo is
  ink; In progress is amber; In review is blue; Done is green and filled. The shapes of T5.0 are
  unchanged, so the marks still read in greyscale: the hue is a second cue.
- **Urgent is red and High is orange.** Medium and Low stay slate; how many bars are filled still says
  the level.
- **They are nine new role tokens in every theme** (`stateInbox`, `stateBacklog`, `stateTodo`,
  `stateInProgress`, `stateInReview`, `stateDone`, `stateCancelled`, `priorityUrgent`,
  `priorityHigh`), added to Paper, Paper Dark, Neutral and Neutral Dark. Roles of their own rather
  than reads of `success`, `warning` and `danger`, so a theme tunes a mark without moving a toast.
  No existing colour moved, and `check:theme` holds each to **3:1 against `paper` and `paper100`**.
- **The marks follow everywhere** they are drawn (the calendar, a note's task line, Projects, a tab, a
  menu), because one component draws them. **The bars stay slate**: the week's bar, the check items'
  and a project's are told by length, and T7.2's colourless project is untouched.

**Why.** A list is scanned by colour before it is read, and the grey marks gave the eye nothing to
find. The Neutral themes already carry green, amber and red for success, warning and danger, so their
marks are hued too rather than turned to greys.

**Cost.** It amends 7.0 and 7.1 for the marks: nine tokens a theme must now supply, and a page that is
no longer the same grey in the two Neutrals, state for state.

#### T7.2 A project is its name

**Decided.** A project has no colour. It is told by its word: in a row's slot, in the sidebar and
on its page. The conversion command (T1.0, T3.3) drops the colours projects have today.

**Why.** T3.3 made the project a file with no folder to wear a hue, and one thing fewer is chosen
when a project is made.

**Rejected.** *A project keeps a dot* before its name wherever the name is: a colour to pick for
each project, and one more dot on every row beside a tag's.

**Accepted cost.** Two projects are not told apart down a column without reading.

#### T7.3 The split is filed

**Decided.** The task module is nineteen implementation issues in three waves (the model, the
places, working it), filed at `status: triage` for the maintainer to mark ready, and a comment on
each of the six issues of the first split that the module changes (#664, #668, #670, #674, #675,
#679). The list, its order and what each issue builds are in [`tasks/SPLIT.md`](tasks/SPLIT.md).
Filed the same day as #716 to #734, and the six comments posted.

**Why.** The app has to work after every issue: the model lands first under today's page, then the
places replace the page, then the ways of working it.

**Rejected.** *Agreeing the cut and filing later*, and *changing the cut first*: neither was asked
for.

**Accepted cost.** The issues point at drawings on `design/652-refresh`, which is not yet pushed.

## The calendar

Started on 4 December 2026, after the task module. The maintainer's brief: most of the app is
redesigned, so it is the calendar's turn, to be imagined again as the task module was. The standing
rules hold: grey until the last depth, real content, no app code until the depths are agreed.

| Depth | Subject | State |
|---|---|---|
| C1 | Brief and audit | **Agreed** 4 December 2026 |
| C2 | What is on it: the event, a task's dates, notes, projects | **Agreed** 4 December 2026 |
| C3 | The ranges and layouts | **Agreed** 4 December 2026 |
| C4 | The screens in grey | **Agreed** 4 December 2026 |
| C5 | Interaction | **Agreed** 4 December 2026 |
| C6 | Colour, and the split into issues | **Agreed** 4 December 2026 |

### C1: brief and audit

**Agreed 4 December 2026.** Presented as [`calendar/01-brief/BRIEF.md`](calendar/01-brief/BRIEF.md)
and [`calendar/01-brief/brief.html`](calendar/01-brief/brief.html), with ten findings on the
calendar as it ships. The maintainer took the recommendation in both decisions.

#### C1.0 What is settled with no fork

- **It lives in the agreed shell** (depths 2 to 7): one page header with the range, the views,
  Display, *New event* and More; one side panel; find and run. Calendar stays one of the five places.
- **It reads the agreed task model** (T3, T4.0): `kind: event`; a task has a day, not an hour, and
  one that needs an hour becomes an event; a task is drawn on its day and a deadline on its due
  date; the week is the one *Weeks start on* says; kinds convert in one step.
- **No hue of its own.** A project is its name (T7.2), so an event is not coloured by its project.
  Only what is overdue has a hue. The drawings are grey until the last depth.
- **Nothing is kept for its own sake**: the four views, the strip, the card and the event's lines
  can all change.
- **What stays**: an event is a plain Markdown file; the arithmetic of `src/calendar/model.ts` and
  the time zone rule; the gestures (a drag makes, a drag moves, the last pixels pull an end, Enter
  makes at once); two writers, with every action also an MCP tool; the phone's month with a day's
  list under it.

#### C1.1 The calendar is the week's plan, in time

**Decided.** The calendar is the other face of *This week*. A day is a list: what is fixed, its
events with their times, then what is promised, the tasks picked for it. The week's tasks with no
day yet wait at the side, to be given one. A deadline is a mark on its day. The hours are a layout
for when overlap matters, not the first thing drawn.

**Why.** It is what tasks were redesigned for, staying on track, seen in time: one picture of what
the week holds and how it is going. For one person the hour grid is mostly empty, and a list can
always show a name.

**Rejected.** *Every date in the vault* (what it is today, in the agreed shell): nothing new to
learn, and it says nothing about the plan. *Your calendar* (a full calendar, hours first, repeats,
other calendars written to, a task given hours): the most to build, measured against the calendar
people already have, and it reopens T3.0.

**Accepted cost.** The week is shown in two places, a list in Tasks and days here. They are one
plan in two layouts and must never be two plans. A person with ten meetings a day will want the
hours first.

#### C1.2 Other calendars are read, by address

**Decided.** A calendar the person already has is added by the address it publishes, or from a
file. Its events are drawn among the vault's, quieter, and cannot be changed here. *Keep in the
vault* makes one a file of its own.

**Why.** The fixed points of a day are part of its plan, and an empty Friday should mean a free
one. Reading asks for no account.

**Rejected.** *Not here* (as today): the day is planned in two places. *Both ways* (signing in to
Google or Microsoft and writing back): an account and two writers on a server the app does not own.

**Accepted cost.** The app asks another host for something, only at addresses the person added.
Those events are not files: they are a copy the app can rebuild, kept outside the vault. Repeats
have to be read, though not written.

#### C1.3 All four kinds of problem weigh

**Decided.** Asked which of today's problems hurt most, the maintainer chose all four: it does not
show the plan; it is hard to read; an event is thin and alone; and how it feels. No depth is
skipped or thinned.

### C2: what is on the calendar

**Agreed 4 December 2026.** Presented as [`calendar/02-model/MODEL.md`](calendar/02-model/MODEL.md)
and [`calendar/02-model/model.html`](calendar/02-model/model.html). The maintainer took the
recommendation in all four decisions.

#### C2.0 Settled with no fork

- **A day holds marks, events, then tasks.** Its marks first: a deadline, a project's milestone or
  target, an event that lasts all day. Then its events in the order of their times. Then the tasks
  picked for it. A finished task stays on the day it was finished.
- **An event is its own kind**: `kind: event`, with `start:` and `end:` as today. A date is all
  day; a time is a time and carries its offset. An event that spans days is one mark across them.
- **A place is a line.** `where:` holds an address or a link, and a link opens.
- **A task is here three ways** (T3): on its day; beside the days when it has a week and no day; as
  a mark on its due date, which says *Overdue* once passed. It is never given an hour.
- **A project is its marks.** Each milestone and the target date are marks on their days, saying
  the project's name. Moving a mark changes the date in the project's file.
- **An outside calendar is a name and an address** (C1.2). The address is a secret, kept in the
  app's home on this machine, never in the vault and never synced. It is read when the calendar
  opens and on asking. Offline, the last copy is drawn and says when it was read. A calendar file
  dropped on the page is read the same way, once.
- **An outside event is not a file.** It says which calendar it is from, is told from the vault's
  own by its shape, cannot be moved or renamed, and is not counted in what the week has done.
- **Left out**: guests and invitations, a colour for each event, busy and free, an hour on a task,
  repeating tasks, and writing to an outside calendar, each for the reason in `MODEL.md`.

#### C2.1 An event repeats by a line, in a few words

**Decided.** `repeat:` says daily, weekdays, weekly, every 2 weeks, monthly or yearly, and `until:`
when it stops. One file is the series. Moving one occurrence asks *this one* or *all*: this one
becomes a file of its own, and the series skips that date (`skip:`). An outside calendar's repeats
are read whatever their rule.

**Why.** It answers finding 7 with a file a person can read and write by hand.

**Rejected.** *No repeats* (as today): a weekly review is a file a week. *The calendar standard's
rules* (`rrule:`): it says anything, and nobody reads or writes it by hand, so the page would need
a builder.

**Accepted cost.** It cannot say *the third Thursday*, and every move of a repeating event asks a
question.

#### C2.2 A reminder is on an event, while the app is open

**Decided.** `remind: 30m` on an event. The desktop app shows the system's notification; in a
browser the page asks for permission once. Nothing else in the app notifies. This closes what T2.0
left open for the whole app.

**Why.** Enough for a call in half an hour, with one line and no service running behind the app.

**Rejected.** *None* (as today): an event typed only here is easy to miss. *Events, deadlines and
the morning*: three more things that can interrupt, and a morning line is unwelcome on a day off.

**Accepted cost.** It is silent when the app is closed, and Settings has to say so plainly.

#### C2.3 Notes are a count on the day

**Decided.** A day says how many notes were made on it, and the count opens their list. No note is
a row among the plans.

**Why.** It answers finding 3 and keeps the memory: what was written on a day is still one click
from that day.

**Rejected.** *Plans only*: the answer to *what did I write last Tuesday* moves elsewhere. *A note
for each day* (the daily note of Obsidian and Craft): a new habit and a folder of dated files;
nothing here prevents it later.

**Accepted cost.** One more small thing on every day that has notes.

#### C2.4 A kept outside event is a note tied to it

**Decided.** *Keep in the vault* makes a `kind: event` file that names the calendar (`from:`) and
carries the outside event's own id (`uid:`). One row is drawn, not two. When the outside event
moves, the row shows the new time and offers to update the file; when it is gone, the file stays
and says so. Where that calendar is not added, the file is a plain event at the time it holds.

**Why.** Notes on a meeting survive the meeting moving, and a refresh never writes to the vault.

**Rejected.** *A copy that goes its own way*: when the meeting moves outside, the copy is wrong and
nothing says so. *Not kept*: the meeting and what was said in it are never one thing.

**Accepted cost.** The file can be a step behind the outside calendar until the person says yes.

### C3: the ranges and the layouts

**Agreed 4 December 2026.** Presented as [`calendar/03-layouts/LAYOUTS.md`](calendar/03-layouts/LAYOUTS.md)
and [`calendar/03-layouts/layouts.html`](calendar/03-layouts/layouts.html). The maintainer took the
recommendation in all three decisions.

#### C3.0 Settled with no fork

- **Three ranges: Day, Week, Month.** The switch names how much time is shown. *Rows* and *Days*,
  with its number from 1 to 14, go. The header's title is the range, *Fri 4 Dec*,
  *30 Nov to 6 Dec*, *December 2026*, with Today and two arrows beside it.
- **It opens on the week**, this week. The range last used is this browser's, as now.
- **The side holds the plan, not a small month**: *This week, no day yet*, then *Pull from Todo*.
  The small month goes; the header's title opens one, to jump to a date.
- **Display holds what is shown**: tasks, the notes' count, each outside calendar by its name, a
  project and a tag. And the layout, where there is one to choose.
- **A day's heading opens the day**, in a week and in a month. *3 more* in a month opens that day.
- **On a phone** a week is its days down the page, today first. A month keeps its dots and the
  chosen day's list. The plan's side is a sheet opened from the header.

#### C3.1 A week of lists is seven columns, and days down the page when narrow

**Decided.** Seven columns side by side; a row takes the lines its name needs. When a column would
be narrower than about 120 px, a working number, the week becomes its days down the page, each a
band across the full width: a window near 1100 px, and every phone.

**Why.** It reads as a calendar, and days are compared at a glance.

**Rejected.** *Down the page, always* (Things' Upcoming): one shape at every width and no name
ever cut, but it reads as a list, and a full week runs past the window.

**Accepted cost.** Names wrap to two or three lines, a full day is a tall column beside empty
ones, and one week has two shapes to build.

#### C3.2 The hours are a second layout, for a week and for a day

**Decided.** Display offers *List* or *Hours*, as it offers List or Board for tasks (T4.4), and
each range remembers its own. In Hours a day's marks and tasks sit in a strip above its events,
and the plan's side stays. A month has one layout.

**Why.** The person whose week is meetings has the week they know, which pays back the cost C1.1
accepted.

**Rejected.** *Only a day is in hours*: one shape for each range, but a free afternoon is found
one day at a time. *No hours*: the least to build, but free time is never seen, and pulling an
event's end has nowhere to happen.

**Accepted cost.** Five screens to draw and keep in step: a day and a week in two layouts each,
and the month. Hours across a week are narrow again below about 1100 px.

#### C3.3 In a month, days hold what is fixed and a week says what it holds

**Decided.** A day holds its marks and its events, three lines and then *3 more*. Each week's row
begins with the week itself: how many tasks are planned for it, or how it is going. That cell
opens the week, and a task dropped on it is planned for that week.

**Why.** A task has a day only inside the week being worked (T3), so this is the one month that
says the truth about every week.

**Rejected.** *Everything on its day*: this week is crowded and every other week looks empty,
which says the wrong thing about them. *A list of weeks*: the shape of a month is gone, and with
it the one place a date is found by eye.

**Accepted cost.** A task picked for today is not on today in the month; it is in the week's
count.

### C4: the screens in grey

**Agreed 4 December 2026.** Presented as [`calendar/04-screens/SCREENS.md`](calendar/04-screens/SCREENS.md)
and [`calendar/04-screens/screens.html`](calendar/04-screens/screens.html). The maintainer took the
recommendation in all three decisions.

#### C4.0 The screens, as drawn

**Decided.** A week as a list and in hours, a day in hours and as a list, a month, the narrow
week, an event's page and Display are the agreed ranges and layouts inside the agreed shell, as
drawn. In particular:

- **A row in a column** leads with its time or its state mark, and the name wraps under it. A
  hairline parts a day's events from its tasks; the notes' count is the day's last line.
- **Told by shape**: a mark is outlined, an event from another calendar is dashed and quiet, a
  task carries its state mark, and *Overdue* is the only heavy word.
- **The header** is the range with two arrows and Today, how the week is going (T5.4), then Day,
  Week and Month, Display and New event. On a phone the range is a menu and the plan's side is a
  sheet.
- **Today is a filled disc** on its number, in every range; the line of now is on today only.
- **In hours**, a strip above holds each day's marks and tasks. Two events that overlap are drawn
  one over the other, the later one set in, so both names stay readable. In a day, the side adds
  what was picked for the day, and an event shows its place when it has the room.
- **A day as a list** is the reading column: the time, the name, and one fact at the right.
- **In a month**, an event that spans days is one band across them. On a phone a dot is an event
  and a square is a mark; under the grid sits the chosen day, then its week in one line.
- **Narrow**, the week's days run down the page and open at today, with the earlier days above.
- **An event's page** is its title, one line of quiet words that are each a control (when, where,
  how it repeats, its reminder), then its text. More holds *Turn into* (T3). An event from another
  calendar is a card where it was pressed, with *Keep in the vault* (C2.4).
- **Display** holds the layout of each range, what is shown, and each outside calendar by its
  name and when it was last read.

#### C4.1 The days already past stay, and go quiet

**Decided.** An event that is over loses its weight, as a finished task does. A past day keeps
its column and its width.

**Why.** The week still shows what it held, and the eye lands on what is left.

**Rejected.** *They stay as they were* (as it ships): the eye has to find today before it reads
anything. *They fold*: names fit on one line, but a day changes place and width through the week,
and dropping a thing back on Tuesday means unfolding it.

**Accepted cost.** Late in the week, most of the columns hold little that is still to come.

#### C4.2 The hours drawn are the hours the range needs

**Decided.** In Hours the grid runs from the first event in the range to the last, never less
than 09:00 to 18:00, fitted to the window. It does not scroll and has no setting.

**Why.** It answers finding 1: nothing drawn is empty for the sake of the clock, and nothing is
below the window.

**Rejected.** *All twenty-four* (as it ships): most of it is empty, and an evening event is out of
sight until it is scrolled to. *A working day, the rest folded*: an evening is never a block, and
an event cannot be pulled past the fold.

**Accepted cost.** An hour is not the same height every week, and one late dinner makes every
hour shorter.

#### C4.3 What is coming is next week, at the foot of the side

**Decided.** The plan's side ends with what next week already holds: its count of tasks and its
marks. It opens next week. This settles the *list of what is coming* that C1 named for C3.

**Why.** A few lines, where the plan is read, answer what Friday afternoon asks.

**Rejected.** *Nothing more*: next Wednesday's milestone is a press away, not in view. *A fourth
range, Coming* (Things' Upcoming): a fourth entry in the switch, and on a phone it is nearly the
week.

**Accepted cost.** It says what is fixed next week, not the whole week.

### C5: interaction

**Agreed 4 December 2026.** Presented as
[`calendar/05-interaction/INTERACTION.md`](calendar/05-interaction/INTERACTION.md) and
[`calendar/05-interaction/interaction.html`](calendar/05-interaction/interaction.html). The
maintainer took the recommendation in both decisions. Motion is depth 6's and was not reopened.

#### C5.0 Settled with no fork

- **The keys.** One day and one row are in hand. Bare keys, answered only when nothing is being
  typed into, and proposals to check against the page's own keys when built: `←` `→` the day
  before or after, the range following past its edge; `↑` `↓` or `J` `K` a day's rows; `Enter`
  opens what is in hand, and a day from its heading; `N` a new event on the day in hand;
  `Shift ←` `Shift →` move what is in hand a day earlier or later; in Hours `Shift ↑` `Shift ↓`
  a quarter of an hour, with `Alt` its end; `1` `2` `3` Day, Week, Month; `H` List or Hours;
  `[` `]` the range before or after; `.` today; `Esc`. On a task, every key of T6.0 means what
  it means in Tasks, which is why the ranges are digits. Every command is also a row in find and
  run.
- **The pointer.** A press takes a thing in hand and opens it. A task's state mark finishes it.
  In an event's line, *when* opens the app's date menu with a time to type, in the clock Settings
  says: one clock everywhere. An event's menu holds *Open in a new tab*, *Duplicate*, *Turn into*,
  *Copy the link* and *Move to trash*; an event from another calendar has *Keep in the vault* and
  nothing else.
- **Drag.** An event to another day, taking the hour it is dropped on in Hours, to the quarter;
  its lower edge, in Hours, for its end. A task from the side to a day, between days, or back to
  the side; onto *Next week* or a week's cell in a month, to be planned for that week. A deadline
  to another day changes the due date; a milestone or a target changes the date in the project's
  file. A drag over empty hours makes an event. A task dropped on an hour takes the day and no
  hour. A repeating event asks *this one* or *all*. An event from another calendar does not move.
  Every drag has a key or a menu that does the same, and a move can be undone.
- **A reminder's notification** opens the calendar on its event. **Another calendar** is added
  from Display, and listed, read again and removed in Settings under This computer. **A new
  event** with a time and no end lasts an hour, a working number; with no time it is all day.

#### C5.1 A thing opens as a card, where it was pressed

**Decided.** A press, or `Enter`, opens a card by the thing: its title, the line of words that
are each a control, the start of its text, and *Open*. `Enter` again opens it as a page in its own
tab. It holds for an event, a task and a mark; an event from another calendar already opens this
way (C4.0).

**Why.** It answers finding 6 without taking the week's shape: at 1440 px a split or a side panel
leaves too little room for seven columns.

**Rejected.** *Beside the days* (T4.2's split): one rule for the whole app, but the week becomes
a list down the page for as long as a thing is open. *In Details*: the text is not there, the
panel takes the Assistant's place, and the week is again a list.

**Accepted cost.** A third way for a thing to open, after the page and the split, and a long note
needs the second step.

#### C5.2 An event is made as a row to type in

**Decided.** `N`, or a press on the empty part of a day, makes a row in that day. A time typed
first is its time; `Enter` makes it. *New event* is also a row in find and run, as *New task* is
(T6.1). In Hours, a drag over the hours still makes one.

**Why.** An event is made the way a task is (T6.0), in the time it takes to type it.

**Rejected.** *A card of fields* (as it ships): seven fields between a thought and its event. *In
words, in find and run* (Fantastical, Todoist): a reader of dates to build and to be wrong, in
every language the app is used in.

**Accepted cost.** One rule to learn, that the time goes first; where, repeat and reminder are
set after, on the card.

### C6: colour, and the split into issues

**Agreed 4 December 2026.** Presented as [`calendar/06-colour/COLOUR.md`](calendar/06-colour/COLOUR.md),
[`calendar/06-colour/colour.html`](calendar/06-colour/colour.html) and
[`calendar/SPLIT.md`](calendar/SPLIT.md). The maintainer took the recommendation in both
decisions. No hue was invented and no role was added: the grey screens of C4 take the roles depth
7 agreed, on the four themes depth 8 leaves.

#### C6.0 Settled with no fork: from grey to role

- **Surfaces.** The page is `paper`. The plan's side, a week's cell in a month and today's column
  are `paper100`. The card a thing opens as is `card` with an `outline` border and a menu's shadow.
- **Events.** An event of the vault, in Hours, is `paper200` with a `slate` edge and `ink` words;
  across days it is a `paper200` band. One that is over is `paper100` with `slate` words. One from
  another calendar is `paper` with a dashed `outline` and `slate` words: told by shape.
- **Marks and words.** A deadline, a milestone and a target have an `outline` border and `ink`
  words. *Overdue* is `dangerText` and heavy. A task's state mark and the week's bar are `slate`,
  shape and length only (T7.0).
- **Where you are.** Today's disc and the line of now are `ink` with `paper` figures: grey and
  weight, as 7.1 says of what is current. The thing whose card is open is `paper200` and heavy.
- **What can be acted on.** The row the keys are on and a row being typed have the `accent` ring.
  A day, or a week's cell, that a thing is dragged onto is `accentSoft` with an `accent` outline.
  *New event* is `accent` with `card` text, the one strong shape on the page.

#### C6.1 Only what is overdue has a hue

**Decided.** On the calendar the accent says what can be acted on and `dangerText` says *Overdue*.
Today, now, an event and the calendar it came from are ink, slate and shape.

**Why.** It is depth 7 and T7.1 as agreed, and the page reads the same in Neutral and Neutral
Dark, where the accent is ink.

**Rejected.** *Now is the accent* (today's disc and the line of now): most calendars do it and now
is found at a glance, but it amends 7.1, since the accent would say where you are as well as what
can be acted on, and in Neutral it is ink again. *Each calendar has a hue* (Notion Calendar,
Google Calendar, from memory): a hue on every event, a colour to pick for each calendar, greys in
Neutral, and what C2.0 left out.

**Accepted cost.** Now is found by its weight, not by a colour, and two calendars are not told
apart without reading.

#### C6.2 The split is filed

**Decided.** The calendar is fourteen implementation issues in three waves (the model, the
screens, working it), filed at `status: triage` for the maintainer to mark ready, and a comment on
each of six issues already filed that the calendar changes (#668, #678, #679, #720, #721, #729).
The list, its order and what each issue builds are in [`calendar/SPLIT.md`](calendar/SPLIT.md).
Filed the same day as #735 to #748, and the six comments posted.

**Why.** The app has to work after every issue: the event's file and the range's answer land
first under today's calendar, then the screens replace it, then the ways of working it.

**Rejected.** *Agreeing the cut and filing later*, and *changing the cut first*: neither was asked
for.

**Accepted cost.** The issues point at drawings on `design/652-refresh`, which is not yet pushed.
Six questions are left open in the issues that own them, listed at the foot of `calendar/SPLIT.md`;
one of them corrects C5.0, which named a clock setting the app does not have.
