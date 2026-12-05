# Depth 5: components, density, type and states

The parts the agreed screens are made of, drawn at their real size and still in greyscale, in
[`components.html`](components.html), opened in a browser as it is. `build.py` beside it writes that
file from `components.css`. The content is the audit's vault throughout.

Every size is one `DESIGN.md` already has: text 11, 12, 13, 14, 16, 20 and 26 px in two weights,
space 4, 8, 12, 16 and 24, corners 9, 12 and 16, controls 24, 30 and 44. The one size missing from
that list is a row: each list sets its own today (a task is 39 px in `Tasks.tsx`, the sidebar's rows
are set in its stylesheet).

Four things are forks. The rest is drawn once.

## 1. Density: how tall a row is

Two rows carry most of the app: the list row agreed at depth 4 (a task, a result, a file on Home, a
line in the Trash) and the sidebar row (a place, a file in the tree, a menu item).

| | A. Regular (recommended) | B. Compact | C. Roomy |
|---|---|---|---|
| List row, sidebar row, text | 36, 30, 13 px | 30, 26, 12 px | 44, 34, 14 px |
| In 640 px of height | 17 tasks, 21 files | 21 tasks, 24 files | 14 tasks, 18 files |
| Optimises for | both audiences; the sidebar row is the size a button already has | the most in view for a vault of hundreds of files | calm, and the row touch needs anyway |
| Costs | a task loses 3 px on today's 39 | 12 px text is under what the chrome reads at today; a 26 px pointer target | a third fewer rows than Compact on a laptop |
| Who does it | Notion, Linear | Obsidian, VS Code | Things, Craft |

In every direction the existing Text size setting (Small 0.9, Default 1, Large 1.15) stays the only
scale and scales the rows with the text, and under 720 px rows and controls are 44 px with 15 px
text, as now. A second setting for density is not proposed: with three text sizes it would make
nine combinations to keep right.

## 2. Type: how the steps are told apart

The audit's F9: a section's label, a place and a file are all 12 to 13 px at nearly one weight, so
the sidebar reads as one list of twenty rows. Both directions use only the sizes and weights that
exist, and neither uses capitals.

- **A. Weight and tone (recommended).** Four voices with one job each. A title once per page (20 px,
  and 26 px for a file's own title). A label for a section: 11 px, heavy, quiet, with 12 px of space
  above it. A row: 13 px. A fact beside it: 12 px, quiet. Heavy weight inside a list means one thing:
  current, or needs you. Linear and Notion. It keeps the most rows in view and lets the sidebar's
  sections separate without lines; it asks that nothing else be heavy.
- **B. Size steps.** The same jobs told apart by size: a 26 px title on every page, places included,
  section headings at 14 px in full ink, rows at 14 px. Things and Craft. Friendlier at first sight;
  about 60 px of every page before the first row, a place says its name twice, and the sidebar gains
  nothing because its rows cannot grow.

## 3. The property line: its form

Depth 4 agreed a line of key properties under a file's title, each a control.

- **A. Quiet words (recommended).** Words at 12 px with a dot between them and the status mark in
  front. Each takes a fill under the pointer and opens its menu on a press. A property that needs
  you is heavy. Things. One line in the reading column, wrapping like a sentence where there is
  less room. It says less clearly that it can be pressed.
- **B. Chips.** Each property in a bordered pill. Linear's issue header. Plainly pressable; five
  outlines between the title and the text, two lines at 390 px, and a tag is already a pill, so a
  status and a tag look the same.
- **C. Label and value.** A small table of names and values. Notion and Obsidian's Properties.
  Nothing to guess; five lines before the text starts, and it repeats what Details shows.

## 4. Loading

The files are on this computer, so most things arrive before a placeholder could be read. What
takes time is a large vault's first index, an export, a sync and a model's answer.

- **A. Quiet, then a line (recommended).** The page's frame is drawn at once and its body stays
  blank for a beat; if the wait goes on, one quiet line says what is being read. Work with a length
  shows a count and a bar where it was asked for. Things and Obsidian.
- **B. Skeleton rows.** Grey bars in the shape of the rows to come. Linear and Notion, which wait on
  a network. Here they would show for a few frames and read as a flicker, and every list needs its
  own skeleton kept in step.
- **C. A spinner.** The least to build; it says nothing about what or how long.

In all three a working control says so in its own words and holds its width (*Sending…*). How long
a beat is belongs to depth 6.

## 5. Drawn once, with no fork

| Part | What is proposed |
|---|---|
| A row's states | Five things can be true and each has its own means, so two can show together and none is told by hue. Under the pointer: the lightest fill. Current: a darker fill and the heavy weight. Selected as one of several: a fill, an outline and a tick. Focus: the one ring, inside the row. Needs you: said in words, and heavy. Done: the mark filled and the name quiet, no line through it. Refused: dimmed, with the reason in words. Depth 7 adds a hue to each and replaces none. |
| Controls | The existing set. Primary is the one filled shape on a surface. Secondary is an outline. Quiet is words only, for a header. Busy holds its width and says what it is doing. Danger is told by its words and a question before it acts; its hue is depth 7. A switch is an outline when off and filled when on, and its knob moves. A field with focus has a heavier border; a refused one says why under it, in the words of its hint. |
| The two rows | Window row and page header, 40 px each. A header never wraps; it gives things up in order: the main action shortens to its verb, then the page's other view controls move into Display, then a file's folder drops from its path. Under 720 px the tabs fold into the title, the views take a row of their own, and the rest is in More. |
| The foot | A document's pages as plain words, 32 px; the current one heavy with a rule under it. A document with one page draws no foot. |
| Details | The selected thing first, then the file. A property is one 32 px line: its name quiet on the left, its value on the right. |
| Over the page | A menu's rows are sidebar rows on a raised card. Find and run divides files, commands and passages with labels, and its last row opens Search as a page. A toast is one line and its actions; a failure leads with what did not happen. A tooltip is a name, then the chord. |
| Empty, failed, refused | One form: a heading that says the state, one sentence, at most two actions, set at the top of the reading column where content would begin. No picture and no centred card. A failed file is a page, not a dialog, and keeps its tab. Read only is a badge beside the name with the way out beside it. |

## 6. Settings as a dialog

Decision 4.3 left three things to draw.

- **Wide.** 900 by 680 as it ships, the list of panes on the left. The pane is the reading column.
- **A narrow window** (820 px, half of a laptop's screen): the same dialog, the window less 24 px a
  side. The list stays down to 720 px.
- **A phone.** The whole window: the list, then one pane with a way back. As it ships.
- **A long task.** Steps in the pane, in words, with a count. A moment of work (saving a key,
  pairing a device) holds the dialog as now. Work that outlasts a few seconds (the first upload, a
  download into the vault) lets go of it: it carries on when Settings closes, the sidebar's sync
  status shows it, and a toast says when it ends or fails.

## 7. The pages not drawn at depth 4

Quizzes, a quiz, a practice run, a table, a project, an event, an attachment, the Trash and the
Assistant as a page are listed in the drawing with their header, body and empty state. Each is made
of the parts above and the four shared rules, with nothing new, and is drawn in full when its issue
is built.

## 8. What this leaves

Depth 6: how long a beat is, what moves and how, the chords. Depth 7: colour, onto the three themes.
After this depth is agreed, the split into implementation issues is proposed before any is filed.
