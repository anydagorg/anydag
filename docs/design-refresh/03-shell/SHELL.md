# Depth 3: the shell skeleton

Which regions the window has, what each one holds, and what gives way as the window narrows.
Greyscale, drawn to scale in width at 1440, 1024 and 390 px in [`shell.html`](shell.html), opened in
a browser as it is. What goes inside each page is depth 4.

This depth answers F1, F2, F4 and F7 of [the audit](../01-audit/AUDIT.md), and builds on depth 2:
places and files are two lists, find and run is one field, the Assistant is a tool beside the page,
and a file's properties live with the file.

## 1. The regions

| Region | Holds | Belongs to | Working size |
|---|---|---|---|
| Sidebar | the vault's menu, find and run, the places, the files, Trash; its toggle stays top left | the window | 272 px, 232 to 640, as now |
| Window row | back, forward, the tabs, the two side-panel buttons; the desktop app's title bar | the window | 40 px |
| Page header | where you are, the page's views, then Display, the main action, More | the page | 40 px |
| Page | the file or the place | the file | a floor of 560 px |
| Dock, tray, zoom, selection bar | the board's tools, floating over the canvas | the board | as now |
| Foot | the document's own pages (a board's pages, a table's tabs) | the document | 32 px |
| Side panel | Details, or the Assistant | the window | 360 px |

Sizes are working numbers; depth 5 fixes them.

## 2. What holds in every option

- **The library becomes a tray that rises from the dock.** It is something to take from, not
  something to read, so it floats as the dock does and stops being a tenant of the right edge.
- **Details is the one home for properties**: the selected item's, else the file's (tags, backlinks,
  a board's layout, a task's fields). Today these have four homes.
- **Display is the one name for view options**, in place of Display, Show, Colour and filter, and a
  glyph. The Graph's floating panel becomes its Display.
- **Split screen, later**: two pages side by side under one window row, each with its own header and
  foot; Details follows the page in focus. Not built now; nothing here blocks it.

## 3. Decision 1: the right side

With the library moved to the dock and view options to the header, two tenants are left: Details and
the Assistant.

| | A. One side panel (recommended) | B. Two columns | C. Nothing docks |
|---|---|---|---|
| What it is | one region, one width, one tenant at a time, switched from two buttons that never move | Details inside the page's frame, the Assistant outside it; both can be open | Details floats by the selection, the Assistant floats at the corner |
| Page at 1440 | 808 | 468 with both open | 1168, part of it under a card |
| Page at 1024 | 664, sidebar aside | 448, and the Assistant must float over | 768, part of it under a card |
| Optimises for | the page always knows how much it has; one rule | seeing a selection's properties while talking about it | a whole canvas, no reflow |
| Costs | Details and the Assistant are never side by side | two widths, two closes, a rule for when they do not both fit; a split would need a Details per page | cards cover what they describe; twelve fields do not fit a card |
| Like | Notion, Linear, Figma, Obsidian's right column | VS Code with both side bars | Miro, Whimsical, Notion AI's corner window |

## 4. Decision 2: the rows above the page

Rows before the first row of content:

| | Board | Note | Calendar | Tasks | When a second tab opens |
|---|---|---|---|---|---|
| Today | 1 or 2 | 1 or 2 | 2 or 3 | 3 or 4 | the whole page moves down a row |
| A. Window row and page header (recommended) | 2 | 2 | 2 | 2 | nothing moves |
| B. One row | 1 | 1 | 1 or 2 | 2 | nothing, but controls wrap when tabs crowd them |
| C. As now, tidied | 1 or 2 | 1 or 2 | 2 or 3 | 2 or 3 | the whole page moves down a row |

**A** is two rows on every page at any number of tabs. The window row holds only the window's
things; the page header only the page's, always in one order. On Tasks that is *Tasks*, the switch
*Open 4, Done 1, All*, then *Filter*, *Display*, *New task*; on the Calendar, *Calendar, December
2026*, the switch *Month, Week, Rows, Days*, then *Today*, *Display*, *New event*. It costs 40 px of
a board's canvas when one tab is open, and Tasks' permanent filter field becomes a button. Linear and
Notion do this. **B** puts the page's controls at the right of the tab row (Arc, Things): 40 px
back, no room for where a file lives, and the row count is not fixed at 1024 px. **C** keeps today's
rows with the names and order made the same; the page still jumps at the second tab.

## 5. Decision 3: where a document's own pages go

The header takes the *ways of looking* at a page (Open, Done, All; Month, Week). This is about the
*parts of a document*, which are written in its file.

| | A. At the foot, redrawn (recommended) | B. In the header | C. In the path |
|---|---|---|---|
| What it is | plain words along the foot, the current one marked by weight and a rule, no close button, "Add page" in words | the header's switch holds the pages | the page is the last step of the path; a menu lists the others |
| Optimises for | sheets where sheets are; cannot be mistaken for the window's tabs | one place to look on every page | no row at all |
| Costs | a row at the foot of a board with pages, as now | eight pages crowd a header at 1024 px; two tab-like rows one above the other | other pages out of sight; two presses to move; a table's tabs suffer most |
| Like | Excel, Google Sheets | Notion's database views | Figma's page menu |

## 6. Decision 4: what gives way when the window narrows

Pixels of the page left in view with the side panel open:

| Window | A. The page is protected (recommended) | B. The panel overlays | C. A rail |
|---|---|---|---|
| 1440 | 808 | 808 | 808 |
| 1200 | 568 | 568 of 928, under a drawer | 792 |
| 1024 | 664, sidebar aside | 408 of 768, under a drawer | 616 |
| 800 | 440 of 800, under a drawer | 208 of 568, under a drawer | 392 |

**A.** The page has a floor of 560 px. When the window cannot give it that, regions give way in a
fixed order and come back in the reverse order: first the sidebar steps aside while a panel is open
(under 1192 px at the working sizes); then the panel becomes a drawer over the page (under 920 px);
last, under 720 px, both are sheets, the tabs fold into the title, and controls grow to 44 px as
now. The widths come from the floor and the regions' own widths, so a sidebar dragged wider is
honoured. It costs the sidebar moving without being asked, once, when a panel opens on a laptop.
VS Code and Linear fold the navigation first. **B** overlays the panel under 1280 px and reflows
nothing; the drawer covers the canvas being edited. **C** shrinks the sidebar to a 48 px rail of
place marks under 1280 px; a third sidebar state, and the unlabelled marks depth 2 turned down.

## 7. What this leaves for depth 4

Each screen drawn inside this skeleton at 1440 and 1024 px (and the board, a note and Tasks at
390 px): what Details shows for a task and whether it opens by itself, Home's composition, Settings,
the empty vault and the first run.
