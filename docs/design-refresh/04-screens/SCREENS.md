# Depth 4: the key screens

Each screen drawn inside the skeleton agreed at depth 3, in greyscale and to scale in width: 1440 px,
1024 px, and 390 px for the board, a note and Tasks. The drawings are [`screens.html`](screens.html),
opened in a browser as it is; `build.py` beside it writes that file from one definition per screen
and `screens.css`. The content is the audit's vault throughout. Components, exact sizes and every
state are depth 5.

## 1. What every screen shares

| Rule | What it means on the page |
|---|---|
| One reading column | Text pages (a note, a task, Home, a Settings pane) share one column, 650 px wide, centred in what the page has. It is the same column at 1440, 1024 and 390 px. |
| One list row | Tasks, Search, Home and Details use one row: a mark, a name, quiet facts at the right. A group heading is a filled band with a count. |
| State without hue | Current is a fill and weight. Overdue is its word, its weight and first place. Today is a filled disc. A main action is the one filled button in the header. |
| A page says what it is | Under a file's title, one quiet line carries its key properties. Details holds all of them. |

## 2. Screens that apply the skeleton with no fork

| Screen | What changes from today |
|---|---|
| **Board** | Details shows the selection's properties and, under them, the board's own (Layout, tags, backlinks, lock). The library is a tray above the dock. Pages are plain words at the foot. |
| **Note** | The title, one line of properties (tags, links out), then the text in the reading column. Details and the Assistant are closed by default. |
| **Tasks** | Three rows of chrome become the one header: the switch *Open, Done, All*, then *Filter*, *Display*, *New task*. A row carries its facts as quiet words; overdue is said, not coloured. |
| **Calendar** | One header in place of a top bar and a second titled row: the switch *Month, Week, Rows, Days*, the month with its two steps, *Today*, *Display*, *New event*. |
| **Graph** | The floating panel becomes *Display*, a popover from the header. The floating search becomes the header's field. The hint line goes; the zoom cluster stays. |
| **Search** | Find and run is the field, over whatever is open. Search is the page its last row opens: every passage grouped by file, a switch by kind, in a tab. |
| **First run, no vault** | Today's words and two buttons in the reading column. The logs question is a line at the foot, not a dialog over the first screen. |

## 3. Decision 1: Home

| | A. One column (recommended) | B. Two columns | C. Find first |
|---|---|---|---|
| What it is | the reading column: the date, then Today, Continue, Practise, Start | work on the left (Continue, Start), the day on the right (Today, Practise) | the find-and-run field grown large over the recent files; the day is one line |
| Optimises for | one reading path and one layout at every width; an empty section costs nothing | more in view on a wide window; work and day side by side | the new-tab moment, when a person wants to go somewhere |
| Costs | wide margins on a wide window; a long Continue list pushes Practise down | two reading paths; a vault with no day needs a second layout anyway; stacks at 1024 px | repeats the sidebar's field; the day shrinks to a count, the learner paying for the builder |
| Like | Things' Today, Craft's daily page | Notion's Home, Linear's dashboards | a browser's new tab, Raycast |

In a vault of boards and nothing else, A is Continue and Start, and nothing else moves.

## 4. Decision 2: where a file's properties show

Details is the one home for properties (depth 3). The question is what is in view without opening it.

| | A. Details opens by itself | B. A line under the title (recommended) | C. In the header |
|---|---|---|---|
| What it is | opening a task, a project or an event opens Details | every file has one quiet line under its title with its key properties, each a control | key properties are chips in the page header |
| Optimises for | every field in view for the files that are mostly fields | the page says what it is at every width; no region moves by itself | no height used |
| Costs | the panel opens and closes between tabs; on a laptop the sidebar steps aside each time; nothing on a phone | a line of height on every file with properties | no room at 1024 px beside the path and the stepper; far from the title |
| Like | today's task column | Linear's issue page, Notion's properties under a title | |

## 5. Decision 3: Settings, a page or a dialog

| | A. A page in a tab (recommended) | B. A dialog, as now |
|---|---|---|
| What it is | Settings opens like a place, in a tab, with its list of panes inside the page; the vault's menu opens it at *This vault* | the same panes in today's dialog, over whatever is open |
| Optimises for | long sittings (providers, sync, agent access); a link straight to a pane; one rule, everything opens in a tab; works at 1024 and 390 px with no second design | a quick change and a quick return; the most consistent screen in the app today |
| Costs | Settings is no longer over the work: a person returns by a tab or Back | a modal for a task that needs neither interruption nor protected focus; does not fit a half-screen; cannot sit beside the thing being set |
| Like | Linear, Notion, VS Code | Obsidian, Things, Craft |

## 6. Decision 4: the empty vault

| | A. Home, with Start grown (recommended) | B. Example files | C. A checklist |
|---|---|---|---|
| What it is | Home with one section: each kind of file is a row that says in a line what it is for; nothing is written until the person makes something | a button adds six linked example files, or the person starts empty | four steps on Home that tick off, then leave |
| Optimises for | honest and quiet; the same page a person keeps using; files an agent puts in the folder appear | every place has something in it from the first minute | a path through the product |
| Costs | each kind is learnt by making one; nothing shows a finished board | the app writes files the person did not make into a folder that is theirs | state to keep outside the vault; a tour's tone; steps for places a person may never want |
| Like | | Notion's Getting started, Obsidian's sandbox vault | Linear's and Notion's onboarding lists |

## 7. What this leaves for depth 5

Components and their states: the list row, the header's controls and how they fold at 1024 px, the
chip, the switch, Details' fields, the popover and the palette; the density and type scales; and
every empty, loading, error and focus state, including the pages not drawn here (Quizzes, a quiz, a
table, a project, an event, Trash, the Assistant's full page).
