# Design refresh: the split into implementation issues

Issue [#652](https://github.com/mouhcineToumi/anydag/issues/652). Proposed after depth 5 was
agreed, agreed by the maintainer as proposed, and filed. Numbers in the *Builds* column are entries in
[`DECISIONS.md`](DECISIONS.md).

**Status: agreed and filed on 3 December 2026** as #663 to #680, with #681 to #684 added the same day
for depths 6 and 7, each at `status: triage` for the
maintainer to mark ready. The first column is the issue's number on GitHub; *Needs* names the issues
that land first.

## What every issue carries

- The decisions it builds, by number, and the drawing that shows them.
- An acceptance list a reviewer can check in the running app at 1440, 1024 and 390 px.
- **`DESIGN.md` extended in the same pull request**, so `npm run check:design` holds the new rule
  from the day it lands, and the area's file under `docs/architecture/` updated with it.
- Screenshot baselines regenerated in the Docker image, read, and committed on their own.
- **Today's colours.** Structure ships on the three themes as they are. Where a state leaned on hue
  alone (an overdue date), the issue adds the means agreed at depth 5 and keeps the hue. Colour is
  depth 7 and gets its own issues then.
- Labels: `type: feature`, `area: design`, a `size:` and a suggested `agent:`. Each was filed at
  `status: triage` for the maintainer to mark ready.

## The issues

### Wave 1: the parts (each lands alone, nothing moves yet)

| # | Issue | Builds | Size | Needs |
|---|---|---|---|---|
| #663 | **A row is a size, and type has four voices.** Two row sizes join the `ui.*` tokens (list 36, sidebar and menu 30); the title, label, row and fact voices are named and the lists read them. | 5.1, 5.2 | M | |
| #664 | **One list row.** One component with its states told without hue, adopted first by Tasks. Overdue is said in words. | 4.0, 5.0 | L | #663 |
| #665 | **One form for empty, failed, refused and loading.** One component; the welcome card, the file-problem page, the lost-server page and each list's empty state move to it. Loading is quiet, then a line. | 5.0, 5.4 | M | #663 |
| #666 | **Controls say their state without hue.** The switch, a field's focus and refusal, a selected row's outline and tick, a busy button. | 5.0 | M | #663 |

### Wave 2: the shell

| # | Issue | Builds | Size | Needs |
|---|---|---|---|---|
| #667 | **The window row and the page header.** Two rows above every page: back, forward, tabs and the two side-panel buttons; then where you are, views, Display, the main action, More, with the fold order. A board and a note move first. | 3.2, 5.0 | L | #663 |
| #668 | **Every place on the page header.** Tasks, Calendar, Graph, Quizzes and the Trash give up their own bars. Display becomes the one name for view options; the Graph's floating panel becomes its Display. | 3.0, 4.0 | L | #667 |
| #669 | **One side panel.** Details or the Assistant, one at a time, from two fixed buttons. The Assistant leaves the sidebar's rows. | 3.1, 2.4 | L | #667 |
| #670 | **Details is the one home for properties.** The selected item's, else the file's: tags, backlinks, a task's fields, a board's layout (which leaves Settings). | 3.0, 2.3 | L | #669 |
| #671 | **The page is protected.** A floor of 560 px: the sidebar steps aside, then the panel becomes a drawer, then both are sheets. | 3.4 | M | #669 |
| #672 | **A document's pages at the foot, redrawn** as plain words; no foot for one page. | 3.3 | S | #667 |
| #673 | **The library is a tray of the dock.** | 3.0 | M | |

### Wave 3: places and finding

| # | Issue | Builds | Size | Needs |
|---|---|---|---|---|
| #674 | **The sidebar in four kinds.** Places, files, tools and housekeeping, divided by quiet labels; a place can be put away. | 2.0, 2.1, 5.2 | M | #663 |
| #675 | **Home.** One column: Today, Continue, Practise, Start, each drawn only when it has content. The app opens where you left off. An empty vault is Home with Start grown. | 2.1, 4.1, 4.4 | L | #664, #665 |
| #676 | **Find and run.** One field and one chord for files, places, commands and first passages. | 2.2 | L | #664 |
| #677 | **Search is a page in a tab**, opened from the field's last row. | 2.2, 4.0 | M | #676 |
| #678 | **Settings: one door, documents out.** Three groups (You, This computer, This vault); keyboard shortcuts once; long work lets go of the dialog. | 2.3, 4.3, 5.0 | M | #670 |

### Wave 4: files and the remaining pages

| # | Issue | Builds | Size | Needs |
|---|---|---|---|---|
| #679 | **The reading column and the property line.** A note, a task, a project and an event share one 650 px column; a file's key properties are quiet words under its title. | 4.0, 4.2, 5.3 | L | #670 |
| #680 | **The remaining pages adopt the parts**: Quizzes and a quiz, a table, an attachment, the Assistant as a page. Filed as one small issue per page when it is reached. | 5.0 | S each | #664, #665, #668 |

### After depths 6 and 7

| # | Issue | Builds | Size | Needs |
|---|---|---|---|---|
| #681 | **The keys every page shares.** `Ctrl/⌘+K` for find and run (a link when text is selected in a note), `Ctrl/⌘+Shift+\` Details, `Ctrl/⌘+J` the Assistant, `F6` between regions, and the order Escape closes things in. The leader key stays the board's. | 6.0, 6.2, 6.3 | M | #676, #669 |
| #682 | **Arrivals move, and nothing else.** The new surfaces on the two durations that exist; tab, page and view changes instant; the 400 ms beat as one constant. | 6.0, 6.1 | S | #669, #665 |
| #683 | **Colour on the new structure.** The accent means act; where you are is grey and weight; the map from each surface to its role in `DESIGN.md`. | 7.0, 7.1 | M | #664, #666, #667, #674 |
| #684 | **Paper's accent, the scrim's role, the tooltip's layer.** The three open decisions in `DESIGN.md`, closed. | 7.2, 7.3 | S | |

### After depth 8

**Agreed and filed on 4 December 2026**, at `status: triage`.

| # | Issue | Builds | Size | Needs |
|---|---|---|---|---|
| #708 | **Neutral becomes monochrome and gains Neutral Dark.** Neutral's colours move to the agreed values with ink as its accent; `themes/neutral-dark/` is added and Settings lists it; the two are measured into `DESIGN.md`'s contrast tables; `PRODUCT.md` and the README say four themes. Neutral keeps the system's typeface. | 8.0, 8.1, 8.2 | M | #684 |

The landing page has its own split, filed the same day as #705 to #707, #709 and the rewritten
#259: [`landing/SPLIT.md`](landing/SPLIT.md).

## Order

#663 first: everything reads its sizes. Then #664, #665, #666 and #667 can run side by side, and #673
at any time. #667 is the trunk of the shell: #668, #669 and #672 follow it, then #670 and #671. Wave 3
needs only wave 1, apart from Settings (#678), which waits for a board's layout to have its new home
(#670). The app
stays shippable after every one of them: no issue leaves a page half on the old frame.

## Not in this split

- **Split screen**, set aside at depth 3.
- **The diagram surface.**
- **Theme customisation**, which the brief leaves for later.
