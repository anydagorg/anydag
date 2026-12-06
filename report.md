# The whole-app visual review, 6 December 2026

Run for #830 on `develop` at `cd328046`, judged with the branch's `critique.md` (PR #842: section 8, the
design refresh's decisions 1 to 8, each rule marked *must fix* or *should fix*).

## What was looked at

- `node scripts/visual-review.mjs --all`: 109 pictures, every top-level surface and Settings pane, in Paper
  and Paper Dark, at the specs' own width (1280 px). None failed.
- Because that run holds one width and two themes, the same surfaces were also taken again from the running
  app: 33 surfaces (Home, empty Home, a board with Details, the Assistant panel and the library, a note, a
  task, a project, an event, a table, a quiz, Quizzes, Tasks in four places, the Calendar's month and week,
  the Graph, the Assistant page, Search, Trash, a failed file, find and run, the vault and New menus, three
  Settings panes and the phone sidebar sheet) at **1440, 1024 and 390 px in Paper, Paper Dark, Neutral and
  Neutral Dark**. 396 pictures, all looked at (in groups of the four themes).
- A page script measured what a picture cannot: the two rows' heights, the reading column's width, row
  heights, the controls under 44 px at 390 px, capitals, which sidebar row is current, which words in a
  list are heavy, and every hue in the two Neutral themes.

## The verdict

The refreshed shell holds. The two rows are 40 px (52 under 720 px) on every page and at every width; the
side panel is one column at 360 px; the sidebar steps aside at 1024 px with a panel open, the panel becomes
a drawer and then a sheet, as decided; the reading column is 650 px at 1440, 1024 and 390 px; list rows are
36 and 44 px and sidebar rows 30 px; there is no text in capitals; **in Neutral and Neutral Dark the only
hues in the window are *Overdue*'s**, and the accent is ink; Home draws a section only when it has a row;
an empty vault is Home with *Start* grown; Settings is the 900 × 680 dialog and the whole window under
720 px; a document's pages are plain words at the foot. What was found is detail, plus one real layout
fault on a short window.

## What was filed

*Must fix* (the decision's structure, numbers or roles):

| Issue | Journey | Severity | Rule | What |
|---|---|---|---|---|
| #854 | J-SHELL | major | 3.4, 5.1, 5.2 | the phone sidebar sheet runs past the window (Settings at 852 px in an 844 px window) and the file tree is 12 px; 46 px at 1024 × 700 |
| #855 | J-HOME | minor | 4.0, 5.0, 7.0 | Home's *Overdue* is a quiet fact, not heavy and not `dangerText` |
| #856 | J-TASKS | minor | 5.0 | a task's *Due* line in Details wraps its clear button onto a second line |
| #857 | J-SHELL | minor | 3.4, 5.1 | at 390 px the header's main action and the capture row are 24 px, not 44 |
| #858 | J-SEARCH | minor | 2.0, 7.1 | the Search page marks Home as the current place |

*Should fix* (the decision kept in the large and missed in a detail):

| Issue | Journey | Severity | Rule | What |
|---|---|---|---|---|
| #859 | J-PROJECTS | cosmetic | 7.0, T7.1 | *Overdue* on Projects and on a milestone has no danger hue |
| #860 | J-SHELL | cosmetic | 3.2, 5.0 | a failed file's page header is a blank bar |
| #861 | J-FILES | cosmetic | 4.0, 5.0 | the Trash page's first line sits outside the reading column |
| #862 | J-SHELL | cosmetic | 2.0, Icons | a task, project or event tab wears the note's mark |
| #863 | J-ASSIST | cosmetic | 5.0 | the Assistant panel's composer shows the model as one letter |

Already filed, seen again and not duplicated: #841 (the sidebar's place rows do not take the whole width,
visible on Home in every picture) and #825 (*3 open* beside a page title at 390 px).

## Looked at and left alone

- Two filled buttons on *This week* when it is empty (the header's *New task* and the state's *Pull from
  Todo*): `DESIGN.md` says the state's first action is filled and the header's main action is the one
  filled button, so the two rules meet. For the maintainer, not an issue.
- The Settings dialog's tab list is cut at its foot at 1440 × 900 (*Agent access* is under the edge) and
  scrolls; that is a list that scrolls, not a fault.
- *Carried from last week* is heavy on This week's carried row; `DESIGN.md` says the carried row asks.

## What a picture could not show

Motion and its timings (6.0, 6.1), the keys and Escape and F6 (6.2, 6.3), hover and focus on most
controls, the first-run logs question at full width, the Graph's own drawing, and Settings panes beyond
Appearance, General and Sync. Those belong to the e2e suite and to the next pass.
