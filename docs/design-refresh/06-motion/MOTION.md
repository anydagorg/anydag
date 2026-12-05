# Depth 6: motion and interaction detail

What moves, for how long, and what the keys do. The drawing is [`motion.html`](motion.html), opened
in a browser as it is; its three stages play on a press. `build.py` beside it writes that file from
`motion.css` and depth 5's `components.css`.

`DESIGN.md` already has two durations (120 ms for a hover, a fade or a small move; 160 ms for
something arriving), one easing, and the rule that motion says something arrived or answered.
Reduced motion turns all of it off. Nothing here adds a duration.

Three things are forks. The rest is drawn once.

## 1. How much moves

| | A. Arrivals only (recommended) | B. Still | C. Everything eases |
|---|---|---|---|
| What moves | what comes from outside the page: the side panel, a drawer, a sheet, the dock's tray, a menu, a toast | nothing, except a bar that is counting work | everything: panels at 320 ms, a page fades and rises on a tab change, rows glide when a list is sorted |
| What is instant | what the person did to their own content: changing tab, page or view, selecting, typing, a list after a sort | everything | nothing |
| Optimises for | knowing where a thing came from, with nothing between a press and its result | the fastest feel; nothing to tune | softness and continuity |
| Costs | the plainest to look at | a panel or a toast that simply appears is easy to miss | a quarter of a second between a press and the page, a third duration, a choreography per list |
| Who does it | Linear; the rule `DESIGN.md` already states | Obsidian, VS Code | Things, Craft |

## 2. The chord that opens find and run

Depth 2 agreed one field opened by one chord everywhere. Today the way in is the leader chord
`space O`, which cannot work in a note, where space types a space. In a note `Ctrl+K` already makes
a link from the selection.

- **A. `Ctrl/⌘+K` (recommended).** Opens the field everywhere. In a note with text selected it makes
  the selection a link, as now; with nothing selected it opens the field. Notion, Linear and Slack
  split the chord the same way. In a browser the page takes it. Cost: one chord with two meanings
  in a note, told apart by whether text is selected.
- **B. `Ctrl/⌘+P`.** VS Code's key for files; Obsidian uses it for commands and `Ctrl+O` for files.
  `Ctrl+K` keeps linking. In a browser the page must take the browser's Print.
- **C. The leader only, as now.** Nothing new to learn or to take from the browser; no chord at all
  while writing.

In every direction `space O` keeps working on a board, and the sidebar's field shows the chord.

## 3. How far the leader key reaches

On a board, space then a letter runs a command, and holding it lists them. The refresh adds places
made of rows and buttons, where space already means *press this*.

- **A. The board's, as now (recommended).** The leader stays the board's vocabulary for making and
  arranging. Everything that is the app's has a chord with a modifier that works on every page, and
  find and run lists every command with its chord. Figma keeps its single-letter tools on the
  canvas the same way. Cost: two vocabularies, with a clear line between them.
- **B. Every page not typed in.** One vocabulary. Space must stop ticking a focused task and
  pressing a focused button on those pages, and it still cannot work in a note.
- **C. Retire it.** One system. It throws away a learnt vocabulary and the overlay that teaches it,
  and about fifteen chords would need modifiers that do not collide with the browser's.

## 4. Drawn once, with no fork

**Timings**, on direction A.

| What | How long |
|---|---|
| Changing tab, page or view; selecting; typing; a list after a sort | instant |
| A fill under the pointer, a tooltip or a menu appearing | 120 ms, the existing fast token |
| The side panel, a drawer, a sheet, the dock's tray, a toast | 160 ms, the existing base token; it leaves by the edge it came from |
| The beat before a loading line (decision 5.4) | 400 ms, the delay a tooltip already waits |
| A refusal | one shake, as now |
| Work in flight | the only thing that loops |

The page under a panel does not animate its own width: the panel moves and the page is redrawn at
its new size once, so a board is laid out once and not on every frame.

**The keys every page shares.** `Ctrl/⌘+K` find and run (decision 2). `Ctrl/⌘+\` the sidebar, as
now. `Ctrl/⌘+Shift+\` Details, new. `Ctrl/⌘+J` the Assistant, new (Notion's key for its AI).
`Ctrl/⌘+,` Settings and the tab keys, as now. `F6` and `Shift+F6` the next region and the one
before, new.

**Escape** closes one thing at a time, innermost first: a menu, popover or tooltip; find and run or
a dialog; the dock's tray; the side panel when it is a drawer; then what is selected. A docked side
panel is not closed by Escape.

**F6** walks the regions in reading order: sidebar, window row, page header, page, side panel. The
focus lands on the region's current thing; a closed region is skipped.

**Small rules.** Nothing opens under the pointer but a tooltip. Shown on hover means shown on focus,
and always drawn where there is no pointer. Details follows what is selected and never opens by
itself. A thing leaves the way it came. The focus goes back to what opened the thing that closed.
Reduced motion turns movement off, as now.

## 5. What this leaves

Depth 7: colour, onto Paper, Paper Dark and Neutral. Once this depth is agreed, its issues (the
keys, the timings) are proposed the way depth 5's were.
