# The sidebar, sectioned

Issue [#995](https://github.com/mouhcineToumi/anydag/issues/995). It amends decisions 2.0, 3.0, 5.2
and T4.1 of [`DECISIONS.md`](../DECISIONS.md), so it goes the refresh's way: directions in grey, one
decision, then the build.

[`sidebar.html`](sidebar.html) draws it. `python3 docs/design-refresh/09-sidebar/build.py` writes the
page from depth 5's stylesheet and `sidebar.css`; the icons are the app's own, written into
`icons.json` by `node docs/design-refresh/09-sidebar/icons.js`. Every column is 272 px wide and
800 px tall, 1 px to 1 px. The content is the audit's vault: the dev vault's boards and the audit's
tasks, with two favourites. `today.webp` is the sidebar as it ships, taken from `npm run dev`.

## As it ships

On an 800 px window the tree gets **132 px, four rows**. The lockup takes 72 px, Tools 69 and the
foot 155: 224 px, 28% of the window, for Search, New, the vault, Trash, Send feedback and Settings.
The Favourites label sits under the Files label, so it reads as part of Files; the tree has no name
where it starts; Tasks' four places are the only rows with no icon.

## Common to all three

| Part | What it becomes |
|---|---|
| Find and run, New | Two 28 px icon buttons at the right of the sidebar's head, each with a name and a tooltip (*Find and run Ctrl K*, *New*). The Tools label and rows go |
| Favourites | Its own section and label, above the Files label rather than under it |
| Files | The label right above the tree, with the filter as now |
| Every row has an icon | Inbox a tray, This week a week, All tasks a list with ticks, Projects a board of folders; a pinned project its project mark, a kept view a stack |
| Putting a place away | As it ships (2.1) |
| Keyboard and F6 | F6 lands on the sidebar as one region; Tab walks it top to bottom: the head's buttons, then each section |

## The decision: the direction

| | What it is | Tree rows at 800 px | Buys | Costs |
|---|---|---|---|---|
| **A. Folding labels, housekeeping in the vault's menu** (recommended) | The head is the vault's menu, find and run and New. The vault switcher, Trash, Send feedback, Settings and sync go into the vault's menu; there is no foot (an *Update* waiting is still a row there). Every section label folds its section and keeps a count | 11, and 17 folded | The most room that does not move by itself. Linear's shape, in AnyDag's words | Trash and Settings are one press further (Settings keeps Ctrl+,; both are in find and run). The lockup leaves the head |
| B. Fixed labels, Favourites in a well, a foot of icons | The head keeps the lockup and gains the two icons. Favourites sit in a raised well. The foot is one row: the vault's name, then Trash, Send feedback and Settings as icons | 9 | The least change: housekeeping stays where 2.0 put it, the brand stays at the top | Three unlabelled icons at the foot; a second way to set a section apart; 40 px of foot |
| C. One scroll, the column follows the place | A's head. The places lose their label. Tasks' places are drawn only while one is open. Everything under the head is one scroll with sticky labels | 16, and 24 scrolled | The most rows; the scroll always says which part it is in | Rows appear and go by themselves, the places scroll out of view, and the Inbox count is in view only while Tasks is open |

## What each amends

| | A | B | C |
|---|---|---|---|
| 2.0 | Housekeeping behind the vault's menu only; Tools are the head's two icons | Tools are the head's two icons; housekeeping stays at the foot as one row | As A |
| 3.0 | The sidebar holds the vault's menu, find and run and New, the places, Favourites, the files. Trash leaves it | The lockup, find and run and New, the places, Favourites, the files, a foot of housekeeping | As A |
| 5.2 | A section's label also folds it | A section may be set apart by a fill as well as space (Favourites) | The places have no label; the others stick |
| T4.1 | Tasks' places carry icons | As A | Tasks' places carry icons and are drawn only while one is open |
| 2.1 | Unchanged | Unchanged | The places lose their label and their fixed place above the files |

A part of one direction can be taken into another: B's well would sit in A, for one. Linear's
sidebar is from the maintainer's description and from memory, not re-read.
