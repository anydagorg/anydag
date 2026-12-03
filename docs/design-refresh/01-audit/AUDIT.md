# Depth 1: the audit

What AnyDag's chrome is today, surface by surface, and what its skeleton gets wrong. Colour is not
the subject and the diagram surface is out of scope (#652). The pictures are from the running app
(`npm run dev`, 3 December 2026, version 0.10.0) over a vault holding the dev vault's boards plus a
note, a table, a quiz, a project and its tasks and events. `capture.js` beside this file takes them
again.

Three window sizes: **wide** 1440 × 900, **laptop** 1024 × 700, **phone** 390 × 844.

## 1. The skeleton as it ships

```
┌──────────┬───────────────────────────────────────────────────────┬───────────┐
│ toggle · │ document tabs (drawn from two tabs)                   │           │
│ wordmark ├───────────────────────────────────────────────────────┤ Assistant │
│ vault ▾  │ top bar: ← →  folder / title      page's own controls │ panel     │
│          ├───────────────────────────────────┬─────────┬─────────┤ 380       │
│ 6 places │                                   │inspector│ library │           │
│          │ the page                          │ 400     │ 272     │ (any page)│
│ Files    │                                   │ (board) │ (board) │           │
│ tree     │        ┌ dock ┐         ┌ zoom ┐  │         │         │           │
│          ├────────┴──────┴─────────┴──────┴──┴─────────┴─────────┤           │
│ 3 foot   │ page tabs (a board from two pages; a table's tabs)    │           │
└──────────┴───────────────────────────────────────────────────────┴───────────┘
  272 (232 to 640)
```

| Region | What it is | Belongs to | When it is drawn |
|---|---|---|---|
| Sidebar | toggle, wordmark (goes Home), vault switcher, six places, Files tree, three foot rows | the app | docked from 720 px, a full-window sheet under it; `Ctrl+\` puts it away |
| Document tabs | the window's open documents and places | the window | only from two tabs |
| Top bar | back, forward, folder and title, then whatever the page adds | the page | every page except a snapshot |
| Page | the document or the place | the page | always |
| Dock, zoom cluster | the board's tools; pan and zoom | the board | a board; the Graph borrows the zoom cluster |
| Selection bar | actions on the selected item | the board | a selection |
| Inspector | the selected item's properties, 400 px, resizable | the board | on Enter or Edit |
| Library | components to place, 272 px | the board | `space L` |
| Page tabs | a board's pages, a table's tabs | the document | a board from two pages; a table always |
| Properties column | a task's fields | the note | a task note |
| Assistant panel | the chat, 380 px, resizable, full height | the app | the top bar's sparkle, on any page |
| Dialogs | Search, Settings, Shortcuts, New task, Templates, Feedback, What's sent | the app | on request |
| Toasts | one line and its actions, bottom centre | the app | on an event |

## 2. Every surface

Pictures are in [`screens/`](screens/). W, L and P say which sizes were captured.

### Places

| Surface | How you get there | Picture | Its own chrome |
|---|---|---|---|
| Home | the wordmark, a new tab, nothing open | [home](screens/home.webp) W, [phone](screens/phone-home.webp) | a card in the middle of an empty canvas: five tiles, Recent, Due soon |
| Home, empty vault | a vault with no files | [home-empty-vault](screens/home-empty-vault.webp) W | the same card, six tiles |
| Search | sidebar row, `space O`, a board's title | [search](screens/search.webp), [no query](screens/search-empty-query.webp) W, [phone](screens/phone-search.webp) | a dialog; with nothing typed it lists the whole vault as a tree |
| Tasks | sidebar row | [tasks](screens/tasks.webp) W, [laptop](screens/laptop-tasks.webp), [phone](screens/phone-tasks.webp), [a task open](screens/tasks-panel.webp), [new task](screens/tasks-new.webp) | three rows before the first task: scope tabs and view switch, filter row, new-task row |
| Calendar | sidebar row | [month](screens/calendar-month.webp), [week](screens/calendar-week.webp) W, [laptop](screens/laptop-calendar.webp), [phone](screens/phone-calendar.webp) | its own heading and controls row under the top bar; a mini month beside the week |
| Graph | sidebar row | [graph](screens/graph.webp) W, [phone](screens/phone-graph.webp) | a floating panel on the right, a floating search on the left, a hint line at the foot |
| Quizzes | sidebar row | [quizzes](screens/quizzes.webp) W | cards, one filter field |
| Assistant | sidebar row (a page), top bar sparkle (a panel) | [page](screens/assistant.webp), [panel](screens/board-assistant-panel.webp) W | the page has its own chat list column |
| Trash | sidebar foot | [trash](screens/trash.webp) W | a filter field and Empty trash |
| Settings | sidebar foot, `Ctrl+,`, the vault switcher | [appearance](screens/settings-appearance.webp), [AI](screens/settings-ai.webp), [providers](screens/settings-providers.webp), [vault](screens/settings-vault-general.webp), [files](screens/settings-vault-files.webp), [agent access](screens/settings-agent-access.webp), [board layout](screens/settings-board-layout.webp), [shortcuts](screens/settings-shortcuts.webp), [about](screens/settings-about.webp) W, [phone](screens/phone-settings.webp) | a dialog: fifteen tabs under four scopes and a foot |

### Documents

| Surface | Picture | Its own chrome |
|---|---|---|
| Board | [board](screens/board.webp), [sidebar away](screens/board-no-sidebar.webp), [selected](screens/board-selected.webp), [inspector](screens/board-inspector.webp), [library](screens/board-library.webp), [every panel](screens/board-all-panels.webp) W, [laptop](screens/laptop-board-all-panels.webp), [phone](screens/phone-board.webp) | dock, zoom cluster, selection bar, inspector, library, page tabs, problems dock, which-key strip |
| Note | [note](screens/note.webp) W, [laptop](screens/laptop-note.webp), [phone](screens/phone-note.webp) | title, a tags row, the editor |
| Task (a note) | [task-note](screens/task-note.webp) W | a properties column on the right, "3 of 4" stepping in the top bar |
| Project (a note) | [project-note](screens/project-note.webp) W | a properties block under the title instead of a column |
| Event (a note) | in [doc-tabs-overflow](screens/doc-tabs-overflow.webp) | a properties block under the title |
| Table | [table](screens/table.webp) W | Sort, Filter, a grid, tabs along the foot |
| Quiz | [quiz](screens/quiz.webp) W | Practice in the top bar, a question list |

### Menus and overlays

| Surface | Picture | Holds |
|---|---|---|
| Vault switcher | [vault-switcher](screens/vault-switcher.webp) | vaults, Open folder, Create vault, Close vault, Vault settings |
| New menu | [new-menu](screens/new-menu.webp) | where it lands, seven kinds, Folder, Upload files |
| A row's menu | [row-menu](screens/row-menu.webp) | eleven actions |
| Files filter | [tree-filter](screens/tree-filter.webp) | eight kinds, Show everything |
| Top bar `⋯` | [board](screens/board-page-more.webp), [note](screens/note-page-more.webp) | Board settings, Copy link, Rename, Tags, Lock |
| Dock `⋯` | [board-dock-more](screens/board-dock-more.webp) | Links, Keep as component, Import, Shortcuts |
| Shortcuts | [board-shortcuts](screens/board-shortcuts.webp) | a sheet, and again as a Settings tab |
| Templates | [templates](screens/templates.webp) | a title and a template |
| Document tabs | [four tabs](screens/doc-tabs.webp), [ten tabs](screens/doc-tabs-overflow.webp) | scroll sideways when they do not fit |
| Sidebar sheet | [phone-sidebar](screens/phone-sidebar.webp) | the sidebar, full window, with a Home row |

Not captured, because each needs a state the dev server does not reach on its own: the logs question,
Feedback, the update button, the file-problem and server-lost pages, the read-only lock's notice, the
problems dock, a toast, the purge confirmation, an attachment's page, a quiz run and the flashcards.
They are in the suite's baselines (`e2e/surfaces.spec.ts-snapshots/`) and are in scope for depth 5's
states.

## 3. What the skeleton gets wrong

Each finding is a statement about structure, with the picture that shows it. They are ordered by how
much of the app they touch.

### F1. The right edge has five tenants and no landlord

The inspector, the library, the Assistant panel, a task's properties and the Graph's panel each
claim the right side, each with its own width, header, close button and rule for when it opens.
Nothing says which gives way. They are added side by side:

- At 1440 px with all three board panels open, the canvas is **116 px** wide (272 + 400 + 272 + 380
  taken). The board zooms to 10% and the selection bar folds into a column
  ([board-all-panels](screens/board-all-panels.webp)).
- At 1024 px the inspector and the library alone leave **96 px**, and the dock is drawn over the
  inspector's foot ([laptop](screens/laptop-board-all-panels.webp)).

A task's properties are a right column, a project's and an event's are a block under the title, an
item's are the inspector, and a file's (tags, backlinks) are in the top bar and its `⋯`. "The
properties of the thing I am looking at" has four homes.

### F2. Every page builds its own header, so the same job sits in a different place each time

The top bar is back, forward and a title, and then each page adds what it likes, often in more rows
under it. Before the first row of content there is one row on a board, two on the Calendar (with a
second, larger title: *Calendar* and *December 2026*), three on Tasks, and one more on all of them
once two tabs are open ([tasks](screens/tasks.webp), [calendar-month](screens/calendar-month.webp)).

- **View options have four names**: *Display* (Tasks), *Show* (Calendar), *Colour and filter* (Graph),
  a filter glyph (Files).
- **The title is said up to four times**: the sidebar row, the tab, the top bar and the page's own
  heading ([doc-tabs-overflow](screens/doc-tabs-overflow.webp)).
- **Global and local are mixed in one cluster**: Export and `⋯` act on this file; the sparkle beside
  them opens the app's Assistant.
- **The document tabs appear at the second tab**, so the whole page moves down a row the moment a
  second document opens.

### F3. The sidebar lists three kinds of thing as one kind

Search opens a dialog. Tasks, Calendar, Graph and Quizzes are pages. The Assistant is a page from the
sidebar and a panel from the top bar. Trash is a page, Send feedback a dialog, Settings a dialog. All
nine are the same row. Home has no row on a desktop (the wordmark is Home, and nothing says so), but
has one on a phone. Favourites and Recent, the two lists a returning person wants, are a section
that exists only once something is starred and five rows on Home's card.

### F4. There are two tab strips that look alike and mean different things

Document tabs run along the top and are the window's. Page tabs run along the bottom and are the
document's: a board's pages, a table's tabs. They share a shape, a close button and a `+`
([board-all-panels](screens/board-all-panels.webp)). On a board with pages and two documents open, a
person has two rows of tabs and must know which `+` makes a page and which opens Home.

### F5. Commands live in seven places and there is no one way to reach them

The dock, the dock's `⋯`, the top bar's `⋯`, the sidebar's New menu, a row's menu, the leader chords
and Settings each hold some of the commands. There is no command palette. Search is a dialog opened
by `space O`, a chord that cannot work while typing in a note, and with nothing typed it shows the
whole vault as a second file tree ([search-empty-query](screens/search-empty-query.webp)). There is no
`Ctrl/⌘+K` or `+P`.

### F6. Home is a dialog-shaped card, not a place

Home is a 520 px card floating in an empty canvas, with four fifths of the window blank
([home](screens/home.webp)). It is the first thing a new person sees and the page a returning person
gets on every new tab, and it has the least structure of any screen. Recent is capped at five rows
and sits with Due soon inside a card that cannot grow.

### F7. The shell has one breakpoint

Under 720 px the sidebar becomes a sheet and controls grow to 44 px. Between 720 and about 1200 px,
where a laptop or half a monitor lives, nothing changes: the sidebar keeps 232 to 272 px, panels
stack beside it, and the page takes what is left ([laptop-note](screens/laptop-note.webp) is fine;
[laptop-board-all-panels](screens/laptop-board-all-panels.webp) is not). On a phone the board keeps
only undo, redo and zoom, the title is cut to "AnyDag — f…", and every move between places is
"open the sheet, then choose" ([phone-board](screens/phone-board.webp)).

### F8. Settings mixes four owners behind one door, and some settings are properties

The scope headings (*You*, *This computer*, *This vault*, *This board*) are honest, and the modal is
the most consistent screen in the app. But it holds fifteen tabs, the vault's are also reached from
the vault switcher, *This board → Layout* is a property of a document shown inside app preferences,
and Keyboard shortcuts exists twice (a tab here, a sheet on the board).

### F9. What is quiet is not always what matters least

Read in greyscale, the chrome mostly holds: the current row and the current tab are a fill and a
heavier weight, today is a ring. Three things lean on hue alone: an **overdue date** (red, otherwise
identical to any date), the **accent New task button** as the only strong shape on Tasks, and task
status marks in a calendar cell. Type hierarchy is flat: *Files*, a place's row and a file's row are
all 12 to 13 px at nearly one weight, so the sidebar reads as one list of twenty rows.

## 4. What works and should survive

- **The sidebar's tree**: virtual, keyboard-complete, drag and multi-select, and it is the app's.
- **One toggle that never moves**, top left.
- **Make, then name**: a new file opens at once and is named where its title is drawn.
- **Scoped settings** with the save tick, and facts drawn as facts.
- **Toasts and the one dialog frame**, with focus handled.
- **The board's floating dock and zoom cluster**, which keep the canvas whole.
- **History as the window's**, with Back walking across tabs.
- **Token discipline**: `ui.*` sizes, one focus ring, two weights, five spaces.

## 5. What depths 2 and 3 have to answer

1. What are the places, and how do they differ from files and from tools? (F3, F6)
2. What is the one way to find and to run anything? (F5)
3. What is the right edge for, and who gives way when the window narrows? (F1, F7)
4. What does every page's header promise, and where do the document's own tabs go? (F2, F4)
5. Which settings are preferences, and which are properties of a vault or a document? (F8)
