# Depth 2: information architecture

What kinds of thing AnyDag holds, which belong to the window and which to a file, and how a person
moves between them. Greyscale and structure only: where regions sit and how wide they are is depth 3.
The drawings are in [`ia.html`](ia.html), opened in a browser as it is; every name, task and sentence
in them is from the audit's vault.

This depth answers F3, F5 and F8 of [the audit](../01-audit/AUDIT.md), and half of F6. It works
inside what depth 1 agreed: neither audience leads, and the skeleton is restructured, not tidied and
not rebuilt as panes.

## 1. What holds in every direction

### Four kinds of thing

Today the sidebar holds nine rows that look the same and do three different things (F3).

| Kind | What is in it | What it is | How it is drawn |
|---|---|---|---|
| **Places** | Home, Tasks, Calendar, Quizzes, Graph | a view over the whole vault, not a file | a named row in the sidebar; opens in a tab, as a file does |
| **Files** | notes, tasks, projects, events, boards, quizzes, tables, attachments, folders | what is in the folder | the tree, where they live; a tab holds one open |
| **Tools** | find and run, New, the Assistant | acts on whatever is in front; never somewhere you go | a control, not a row in a list of places |
| **Housekeeping** | the vault switcher, Settings, Trash, Send feedback, the lock, sync | the vault's and the app's own business | behind the vault's menu and the sidebar's foot |

### What belongs to the window, and what to a file

The window's things sit on the shell's edges and never change when the file does. A file's things sit
inside the page's frame and go with it into a tab or, later, a split. Depth 3 turns this into regions.

| Belongs to | What | Today |
|---|---|---|
| The window | the vault, the places, find and run, the tabs, back and forward, the Assistant, Settings | the Assistant's button sits in the file's own cluster, beside Export |
| A file | its title and folder, its own pages (a board's pages, a table's tabs), its view options, its properties (status, due, tags, layout), its tools (dock, inspector, library), its backlinks, export, rename, lock | properties have four homes; a board's layout is in Settings |
| A place | its view options, its filters, its New | view options have four names |

### Five ways to move, one job each

| Way | Its job | Changes at this depth |
|---|---|---|
| The sidebar | see what there is and where you are | places and files told apart; tools and housekeeping leave the list |
| Tabs | keep several things open | none: a tab holds a file or a place, as now |
| Find and run | get anywhere, or do anything, by typing | new: one chord that works everywhere, including while typing in a note |
| Links | follow a thought: wikilinks, backlinks, references, the Graph | backlinks become one of the file's properties, in one home |
| History | go back | none: one history for the window, as now |

## 2. Decision 1: what the app is centred on

The question depth 1 left open: does a person open AnyDag to a place in their folder, or to their day?

| | A. The folder | B. The day | C. Home and files (recommended) |
|---|---|---|---|
| The sidebar | the tree and nothing else; the places are a strip of seven marks at its foot | Today, Upcoming, Practise, Graph, then Projects by name; Files is a section below | five named places, then Files as a second, different list |
| The first screen | the last file | Today: overdue, due, on, to practise | where you left off; Home on a new tab |
| Optimises for | the tree gets the whole column; nothing between a person and their folder | the returning learner: plan, do, revise; the app has a pulse | both audiences, by depth 1's rule; answers F3 and F6 together; keeps the tree, the tabs and the toggle |
| Costs | the places become marks to learn; what is due and what to practise is never shown unless asked; F6 half answered | a vault with no tasks opens on an empty Today (the dev vault is fifteen boards and no task); the tree is below the fold; the builder pays for what only the learner uses | Home is the hardest page to design well; it is seen on a new tab more than at launch; five rows take about 150 px from the tree |
| Who does this | Obsidian, VS Code | Things, Linear's My issues, Craft's daily note | Notion (Search, Home, Inbox, then pages), Linear (Inbox, My issues, then teams), Craft's Home |

**Why C.** B breaks the rule depth 1 set for having no lead audience: a person who keeps no tasks
opens on an empty page every day. A keeps the rule by showing nobody anything. C gives Home sections
(Continue, Start, Today, Practise) that are each drawn only when the vault has something to put in
them, so a vault of boards gets Continue and Start and no hole, and a person can put a place away
from the sidebar while find and run still reaches it.

**Considered and not drawn:** sorting the sidebar by kind of object (Notes, Boards, Quizzes), as
Capacities and Anytype do. It hides where a file lives, against "the file is the truth".

## 3. Decision 2: finding and running

There is no command palette today, and search is `space O`, which cannot be pressed while typing in
a note (F5). Every option adds a chord that works everywhere; they differ in how many doors there are.

| | Two doors | One field | One field with a deep end (recommended) |
|---|---|---|---|
| What it is | one popover for names and commands, another surface for text | one popover: files, places, commands and passages in one list | the one popover shows the first passages, and its last row opens Search as a page in a tab, with every passage and filters by kind |
| Optimises for | two pure lists; people who know which they want | one thing to learn | one door, and a real page for a long search that stays open while its results are walked |
| Costs | a choice before the first letter; two chords | a popover is a poor place to read forty passages, and the list is gone once one is opened | two surfaces to build; Search becomes a sixth place, with no sidebar row |
| Who does this | Obsidian (three: switcher, palette, search), VS Code | Linear, Craft, Things' Quick Find | Notion, VS Code's search editor |

In every option `space O` keeps working on a board, and the field opens with the recent files before
anything is typed. In a note, Ctrl+K with text selected stays "make a link"; the chords are depth 6.

## 4. Decision 3: who owns a setting

Settings holds fifteen tabs for four owners, and one owner is a document (F8). The rule: a
**preference** is how the app behaves for this person on this computer; a **property** is a fact
about a vault or a file.

| | One door, documents out (recommended) | A door for each owner | As now |
|---|---|---|---|
| Settings holds | You (Appearance, AI, Calendar, Quizzes, Keyboard shortcuts); This computer (Providers, Privacy, About); This vault (General, Files, Tags, Export, Sync, Agent access) | You and This computer only: eight tabs | fifteen tabs, four owners and a foot |
| The vault's | the same door, opened at *This vault* from the vault's menu | its own surface, from the vault's menu: six tabs | in Settings, and from the switcher |
| A board's Layout | with the board's other properties, in the file | the same | in Settings |
| Costs | fourteen tabs still | a second surface; a person looking for Sync has to know it is the vault's | F8 stands |
| Who does this | Notion, Linear, Craft | VS Code's user and workspace settings | |

## 5. Decision 4: the Assistant, a tool or a place

Today it is both: a sidebar row opens it as a page, a button in the file's header opens it as a
panel. With AI turned off, none of it is drawn, in every option.

| | A tool beside the page (recommended) | A place | Both, as now |
|---|---|---|---|
| What it is | one Assistant, a panel beside whatever is open, from one fixed control on the window's edge and from find and run; it can grow to fill the page; past chats are inside it | a sixth row among the places, a page with its list of chats, no panel | a row and a panel |
| Costs | the full-page chat is one step further away | leaving the file to ask about the file | F3 stands for this row; depth 3 inherits a right-edge tenant with two forms |
| Who does this | Notion AI, Craft, an editor's chat panel | a chat app | |

## 6. What this leaves for depth 3

Where each of these sits and how wide it is; the one right-side region and who gives way (F1); the
header every page shares (F2); the two tab strips (F4); the breakpoints (F7).
