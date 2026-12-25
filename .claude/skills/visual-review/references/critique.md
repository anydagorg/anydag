# Critique checklist for the chrome

What to look for in a before/after pair, or in one surface of an audit. It is written for AnyDag's
chrome and points at `DESIGN.md`, which is the standard: where this list and `DESIGN.md` differ,
`DESIGN.md` wins. It covers the same ground as a general design critique and audit (hierarchy,
layout, type, colour, states, consistency, accessibility), narrowed to what a screenshot can show.

Look at the **after** picture first, as a person would, before comparing: does anything look wrong
on its own? Then compare with the **before**, using the diff picture to find every place that moved.
A pixel that moved is not a problem; a pixel that moved for no reason the diff explains might be.

## 1. Hierarchy — does the eye land in the right place?

- One thing on the surface is clearly the most important (a title, a primary action), and it is
  not competing with a second thing of the same weight.
- Headings, labels and secondary text are three distinct levels, not two blurred together.
- A primary button is the only filled accent control in its group (*Controls* in `DESIGN.md`).

## 2. Space and alignment

- Spacing comes from a small set of steps. A new gap that matches none of its neighbours, or two
  sibling gaps that differ by a few pixels, is drift (*Space, corners and elevation*).
- Groups read as groups: the gap *between* groups is clearly larger than the gap *within* one.
  When the two get close, separate things read as one — the most common spacing regression.
- Left edges line up: a label, its field and the row below share an edge. Look for 1–4 px offsets.
- Nothing touches the edge of its card or the window; nothing is clipped or overflows.
- A row's content is vertically centred against its control.

## 3. Type

- Every size is one of the chrome's steps (*Type*); a size in between is drift.
- Weight carries hierarchy, not colour alone; a bold run inside body text is rare.
- Long text wraps where it should and truncates with an ellipsis where it should, not mid-glyph.
- No widows of one short word in a heading or a button.

## 4. Colour and contrast

- Every colour is a role from *Colour roles*: text you must read is `ink` or `slate`, never `muted`;
  words in a role colour use its `…Text` token; `accent` on `accentSoft` is forbidden.
- Text sits on the surface the role table expects; a pair under 4.5:1 (see *Contrast, measured*) is
  a regression unless it is large text, a disabled control or decoration.
- The accent is used for one job at a time (primary, focus, current, link). Accent sprinkled on
  decoration dilutes it.

## 5. States

- The current item, the selected item, a hover, a focus ring, a disabled control and an error each
  look different from the resting state and from each other (*Focus*, *Controls*).
- A focus ring is visible and uses the accent, not a tint (*Focus*).
- An empty state says what is empty and what to do; an error says what went wrong in words
  (*Voice*).

## 6. Dark mode

- Compare the light and dark pictures of the same surface: the same structure, the same hierarchy.
- Nothing is light-only: a white card, a hard-coded shadow, an icon drawn for a light ground.
- Elevation in dark is the theme's shadow, not a grey border that appears only in one theme.

## 7. Consistency across surfaces

- The same control looks the same everywhere: a button, a field, a toggle, a menu, a chip.
- Dialogs share their padding, title size, close button and footer layout (*Dialog*).
- Settings panes share the header with its scope badge, the card with its rows, the row's label and
  hint and control on the right.
- Icons are one family, one stroke weight, one size per context (*Icons*).

## 8. The refresh decisions (`docs/design-refresh/DECISIONS.md`, depths 1 to 8)

The design refresh (#652) agreed a structure, a set of components, a colour map and a monochrome
theme. `DESIGN.md` holds what was built; this section lists what a person can **check by eye** in a
picture, each with the decision it comes from, so a finding can say `decision 3.2` and the log can be
opened at it. Where a rule and `DESIGN.md` differ, `DESIGN.md` wins and the rule is out of date.

- **must fix**: the picture breaks a structural decision, a state's means, a colour role or a
  number the decision fixed (a row's height, a column's width). File it as a bug, `severity: major`
  when it is on a whole surface or at every width, `minor` when it is one part.
- **should fix**: the decision is kept in the large and missed in a detail (a gap, a weight, a label's
  wording). File it as `minor` or `cosmetic`.

A rule is checked **at 1440, 1024 and 390 px, in Paper, Paper Dark, Neutral and Neutral Dark**,
unless it names a width or a theme. A rule broken only at one width or in one theme is still broken;
say which. **Not checked here**, because a still picture cannot show it: motion and its timings
(6.0, 6.1), the keys and Escape and F6 (6.0, 6.2, 6.3), the order of focus, and what `check:design`
already holds in the code. Those belong to the e2e suite. Tasks (T1 to T7) and the Calendar (C1 to C6)
have decisions of their own in the log after depth 8 and in `DESIGN.md`; this list is the depths 1 to 8.

### Depth 2: what the app holds (information architecture)

- **2.0 · must fix.** The sidebar is two lists that look like two lists: the four places (Home, Tasks,
  Calendar, Graph) as named rows, then the files. The places are the
  column's first rows, under no heading and with no row of buttons above them; Files has its heading right
  above the tree (9.1). A place drawn like a file, a file among the places, or a place with no name (a
  bare mark) breaks F3.
- **2.0 · must fix.** Tools (hide the sidebar, find and run, New) are controls in the window row (9.1),
  never a row in the list of places; on a phone find and run and New are the open sheet's first line. The
  vault's switcher, Settings, Trash, Send feedback and sync are the foot, set off by space with no
  visible label.
- **2.1 · must fix.** Home's sections (Today, Continue, Practise, Start) are each drawn only when they
  have a row: an empty section with its heading, or a heading with a line under it, is wrong.
- **2.2 · should fix.** Find and run is an icon in the window row whose tooltip shows its chord
  beside its name (6.2), and it lists files and places, commands and passages under their own labels (5.0).
- **2.3 · must fix.** Settings has three groups, in this order: *You* (Appearance, AI, Calendar,
  Keyboard shortcuts), *This computer*, *This vault*; each pane's header says its group in
  a badge. A pane for one document's properties (a board's Layout) or a second list of shortcuts is wrong.
- **2.4 · must fix.** The Assistant has no sidebar row. Its one control is on the window row's end, it
  opens as the side panel, and with AI off none of it is drawn (no button, no panel, no row).

### Depth 3: the skeleton (regions)

- **3.0 · must fix.** The window has these regions and no others: sidebar, window row, page header,
  page, the board's floating dock, tray and zoom, the foot, the side panel. A sixth bar, a floating
  card pinned to a corner of a page that is not a board, or a library as a column at the right is wrong.
- **3.1 · must fix.** One side panel, one tenant: Details or the Assistant, never both side by side,
  never two columns at the right. Docked, it is 360 px by default; switching tenant does not move the page.
- **3.2 · must fix.** Exactly two rows above every page, 40 px each (52 px under 720 px): the window
  row (hide the sidebar, find and run, New, back, forward, tabs, the two panel buttons) and the page header. The tabs are drawn with one tab
  open, so the page does not jump at the second. A page that draws a third bar of its own (a filter
  row, a title row, a bar of view options) is wrong, on any page.
- **3.2 · must fix.** The page header holds, in this order: where you are, the page's views, then
  Display, the main action and More. The window row holds nothing of the page's, the page header
  nothing of the window's. A header never wraps onto a second line at any width.
- **3.2 · must fix.** *Display* is the one name for view options on every page. *Show*, *Colour by*,
  *View*, *Options*, a bare mark or a floating panel of options is wrong.
- **3.2 · should fix.** The main action is the one filled button in the header, and shortens to its
  verb before anything else gives way (5.0).
- **3.3 · must fix.** A document's own pages (a board's pages, a table's tabs) are a 32 px foot of
  plain words: the current one heavy with a 2 px rule, the others regular and quiet, *Add page* in
  words, no box, no border, no fill, no close button. Anything that looks like a second strip of tabs
  is wrong (F4). A document with one page draws no foot.
- **3.3 · must fix.** Ways of looking at a page (Open, Done, All; Month, Week) are a switch in the
  header and never the foot.
- **3.4 · must fix.** The page keeps 560 px. At 1024 px with the side panel open the sidebar has
  stepped aside (its toggle and the window row's slot for it remain); under 920 px the panel is a
  drawer over the page; under 720 px the sidebar and the panel are sheets over the whole window, the
  tabs are folded into the title of the front tab and a count, and controls are 44 px. A canvas squeezed
  below the floor, two columns docked at 1024 px, or a control under 44 px at 390 px is wrong.

### Depth 4: the screens

- **4.0 · must fix.** One reading column, 650 px, centred, the same at 1440, 1024 and 390 px, for the
  text pages (a note, a task, a project, an event, Home, an attachment,
  the Assistant as a page, a state). A page with its own text width, or a column that widens with the
  window, is wrong. A table, a board, a graph and a calendar are not text pages.
- **4.0 · must fix.** One list row: a mark, a name, quiet facts at the right, and at the end a date
  or a state. The same row on Home, Tasks, the Trash and in Search. A group heading is a
  filled band with a count.
- **4.0 · must fix.** State without hue: current is a fill and weight; overdue is its word, heavy and
  first; today in a calendar is a filled disc; the main action is the one filled button in the header.
  Take the colour out in your mind: if two states can no longer be told apart, it is wrong.
- **4.0 · should fix.** The Graph's panel is Display, a popover from the header, and its search is
  the header's field. The first-run logs question is a line at the foot of the first-run screen,
  not a dialog over it.
- **4.1 · must fix.** Home is the date as its title, then Today, Continue, Practise, Start, top to
  bottom, in that order, one column at every width, no second column, no card.
- **4.2 · must fix.** A file that has properties draws one quiet line of them under its title (a
  task's status, priority, project, due date, tags; a note's tags), whether Details is open or not.
  A note with nothing to say draws none.
- **4.3 · must fix.** Settings is a dialog over the page: 900 by 680 px, the window less 24 px a side
  where narrower, the whole window under 720 px, where the list of tabs and one tab take turns. It is
  not a page, has no tab in the window row.
- **4.4 · must fix.** An empty vault is Home with *Start* grown: a heading that says the vault is
  empty, then every kind of file as a row with one line on what it is for, then the two ways a vault
  fills (another folder, an agent). No example files, no checklist, and the tree says nothing of its own.

### Depth 5: components, density and type

- **5.0 · must fix.** A row's states each have their own means, so none is told by hue alone: under
  the pointer the lightest fill; current a darker fill and heavy; selected a tint, a 1 px outline and
  a tick in a 20 px gutter; focus one ring inside the row; needs you said in words and heavy; done a
  filled mark and a quiet name **with no line through it**; refused dimmed with the reason in words.
  A struck-through name, a heavy name that is neither current nor needs you, or a state told by colour
  alone is wrong.
- **5.0 · must fix.** Controls are the existing set: one primary on a surface; a switch is an outline
  when off and filled when on; a field with focus has a heavier border; a refused one says why under it.
  A second filled accent control beside the primary, or a control drawn two ways, is wrong.
- **5.0 · must fix.** Empty, failed and refused are one form: a heading that says the state, one
  sentence, at most two actions, at the top of the reading column where content would begin. A picture,
  a centred card, a modal for a failed file, or a state with three actions is wrong. A failed file
  keeps its tab.
- **5.0 · should fix.** A menu's rows are sidebar rows (30 px, 13 px text). A toast is one line and
  its actions, and a failure leads with what did not happen; it never wraps.
- **5.0 · should fix.** Details: the selected thing first, then the file; a property is one 32 px line,
  its name quiet on the left, its value on the right.
- **5.1 · must fix.** A list row is 36 px and a sidebar or menu row 30 px at 13 px text (the sizes
  scale with the Text size setting); under 720 px every row and control is 44 px with 15 px text. Rows
  of a different height on two lists of the same kind (a task row against a Trash row) are wrong.
- **5.2 · must fix.** Four voices, one job each. A title once per page, 20 px and 26 px for a file's
  own title; a section's label 11 px, heavy, quiet, with 12 px above it and no rule; a row 13 px; a
  fact beside it 12 px, quiet. A page that says its name twice at title size, a label in capitals, or
  a section divided by a line where the label and space should do, is wrong.
- **5.2 · must fix.** Heavy weight inside a list means current or needs you, and nothing else: not a
  count, not a match, not a date that has not passed, not a name in the sidebar's foot.
- **5.3 · must fix.** The line under a file's title is quiet words at 12 px with a dot between them
  and the status mark in front; a property that needs you is heavy. Chips, pills or a label-and-value
  table in that place are wrong (a pill means a tag).
- **5.4 · must fix.** Loading is quiet, then one line saying what is being read. A spinner in the
  middle of a page, skeleton rows, or a blank page for ever with no line is wrong.

### Depth 6: motion and the keys, as far as a picture shows

- **6.0 · should fix.** A tooltip is a name, then what it does, then the chord, and is always drawn
  where there is no pointer (a shown-on-hover control has the same words on focus).
- **6.0 · must fix.** One focus ring, drawn in the accent: 2 px, with a 2 px gap in `card`; inside the
  box for a row, a tab or a menu item. A control with no ring on focus, the browser's own outline, or a
  ring clipped by its parent is wrong.
- **6.2 · should fix.** The chord for find and run is in the tooltip of its button in the window row, in the
  platform's words (`Ctrl+K`, `⌘K`).

### Depth 7: colour, onto the roles

- **7.0 · must fix.** Every surface reads its role: the page is `paper`; a strip (the sidebar, the
  window row, a list's section band) is `paper100`; a menu, dialog, toast, field, the side panel and
  the current row on a strip are `card`; a row under the pointer on a strip is one step deeper. A strip
  and the page that are the same colour, or a field the same colour as the strip it sits on, is wrong.
- **7.1 · must fix.** The accent means *act*: the primary action, the focus ring, a selected row, a drop
  target and a link, and nothing else. **Where you are is grey and weight**, not accent: the current
  sidebar row is `card` and heavy, the current tab is `paper`, the switch's choice is deeper grey. A
  current row, tab or page in an accent tint, an accent on decoration, or more than one or two accent
  shapes on a page, is wrong.
- **7.0 · must fix.** Hue is for what needs you: an overdue date, a failure's words and the button that
  empties the trash are `danger`; saved, synced and a caution are `success` and `warning`, in a toast
  and the sidebar's status line only. A success or warning hue anywhere else, or a failure in `ink`,
  is wrong.
- **7.1 · should fix.** Text you must read is `ink` or `slate`, never `muted`; a link inside a row
  under the pointer is still legible (7.2).
- **7.3 · should fix.** A dialog's scrim is the same dim over the page in all four themes, and the
  dialog stands out from it by its raised surface and shadow.

### Depth 8: Neutral and Neutral Dark (the monochrome themes)

- **8.0 · must fix.** In Neutral and Neutral Dark the chrome is grey: no blue, indigo or other hue in a
  button, a link, a selection, a focus ring or a mark. **Danger, warning and success are the only hues
  in the window**, and only where 7.0 puts them. A diagram's kinds are told by shade, size and label.
- **8.2 · must fix.** In both, the accent is ink: the primary action is the darkest shape on the page
  in light and the lightest in dark, with `card` text; the focus ring, a selected row's outline and
  tick, and a link's underline are ink. A link told by colour alone (no underline) is wrong.
- **8.2 · must fix.** Selected differs from current by its outline and tick, not by a tint of colour,
  and the two are still told apart in these themes.
- **8.1 · should fix.** Settings lists four themes, *Light*, *Dark*, *Neutral* and *Neutral Dark*. The
  neutral pair is in the system's typeface; Paper and Paper Dark are in Inter.
- **8.0 · should fix.** Every contrast pair `DESIGN.md` lists holds; `muted` is not text. A pair under
  4.5:1 that is not large text, a disabled control or decoration is wrong in every theme.

## How to write it down

- One finding per problem, with every picture that shows it (light and dark together).
- **Where** (surface and part), **what** (what you see, in px or a ratio), **why it matters**, and
  **the rule** (`DESIGN.md › <section>`, and for a refresh rule its decision: `decision 3.2`,
  `critique.md › 8`). Say whether it is a *must fix* or a *should fix*, and name the journey
  (`J-SHELL`, `J-HOME`, `J-TASKS`, `J-SETTINGS`, …) from `qa/workflows.md`.
- Name the **width and the theme** it was seen at. A problem on one width or one theme is a finding
  about that one.
- `regression` only when this pull request made it worse. Something that was already so is a
  `note` with `"preexisting": true`.
- If nothing is wrong, say so plainly. A review that finds nothing is a useful review.
