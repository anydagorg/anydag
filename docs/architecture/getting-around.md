# Getting around

> Pan, zoom and the pan modifier; the keys every page shares, F6 and Escape's order.

## Getting around

Navigation is draw.io's and Excalidraw's. **The wheel moves the paper; ctrl (or cmd) and the wheel
zoom about the pointer.** The earlier code had it the other way round — defensible
on a canvas holding one graph sized to fit, wrong on a plane you travel across.

| Gesture | Does |
|---|---|
| wheel, or a two-finger swipe | move |
| shift + wheel | move sideways, for a mouse whose wheel has one axis |
| ctrl/cmd + wheel, or a trackpad pinch | zoom about the pointer |
| drag the paper | select what the rectangle crosses (`space V`); move, under the hand tool (`space H`) |
| **hold space or ctrl/cmd** and drag anything | move — items included |
| middle-drag | move, over an item, without a modifier |
| arrows · `F` · `+` `-` · `0` | move · fit · zoom · 100% — arrows nudge the selection instead when there is one |

**The Graph page is the exception: its wheel zooms**, about the pointer, and a drag on the paper
moves it (*The Graph page* in [`graph.md`](graph.md)). A graph is one picture sized to fit, the
case the earlier code was right about: there is no up and down to travel through, and a person
looking at one reaches for the wheel to look closer. Its `F`, `+` `-` and `0` are the board's.

The pan modifier is load-bearing rather than a convenience: a press on an item *moves the item*, so
on a full board there is no paper left to grab and the view could only be reached with the wheel.
`Viewport` paints `data-pan` on `.dag-viewport` while one is held and `Item` reads it back off the
nearest one — the same channel as `data-zoom`, for the same reason. As React state it would
re-render every item on the board twice per gesture, and `Item` is memoised, so it would have had to
become a prop threaded through `App` to be seen at all.

`data-pan` is the *cursor's* copy of that answer, not the authority. A modifier already held when
the window takes focus delivers no keydown, so `Item` reads `ctrlKey`/`metaKey` off the press as
well, and the press is what decides. Space has no equivalent — a `PointerEvent` does not report it —
which is the whole reason both mechanisms exist rather than one.

**The view a board opens with never magnifies past 100%.** Fitting answers "show me everything on
the board", and on a small one that meant blowing it up until it filled the glass: a new board's
prompt card opened at 215%, which reads as too much zoom rather than as a fitted board. So the
automatic fit (`firstFit()` in `canvas/geometry.ts`, called from `Viewport`'s two effects) shrinks a
large board and leaves a small one at 100%, with the paper around it. The explicit Fit action — `F`,
Home, the button — still calls `fitTo()` at its full range, because a person asking to frame one
small card means to look at it closely; `0` and the zoom figure remain 100% rather than a fit.

**The board is drawn again at every zoom, and `.dag-layer` carries no `will-change`** (#1204).
`Viewport` writes `translate() scale()` on that one layer. With `will-change: transform` on it,
Chromium kept the bitmap it had drawn at the first scale and stretched it to the next, so a board
zoomed to 400% stayed blurry until a click repainted it. A pan or a zoom that stutters on a large
board is a cost to find in what the board paints, not a reason to bring the hint back.
`e2e/navigate.spec.ts` holds it.

### The dock's tooltip

Both bars float at the foot of the drawing: the dock centred on it, the zoom cluster in its
bottom-right corner. The dock is up to 327px wide and the cluster 156, so the pair needs about
690px of canvas to sit side by side — and a canvas can be narrower than that without the window
being narrow: the editor panel takes a few hundred pixels of it, the docked sidebar another 233. So
the cluster is measured against the dock's own box and lifted above it when the two would meet
(`src/ui/bottomBars.ts`, #395). The same hook publishes how far up the higher bar reaches, as
`--bars-top`, which is where the library's tray stands (*The library*, `library.md`). The dock and
the zoom cluster are icon-only, so a control's name and chord live in a tooltip rather than on its
face. Both are `role="toolbar"` with a label, and both sit inside the board's `<main>`
beside `.dag-viewport`; the page's top bar is a `<header>` inside that main, so a board has one main
landmark and no second banner. The browser's `title` was that tooltip until macOS stopped showing it in the
desktop app — at least not within the time a person waits — so `src/ui/Tooltip.tsx` draws it instead,
and the `title` is gone from those controls. `src/ui/tooltipPlace.ts` holds the placement arithmetic:
400 ms after hover or keyboard focus, above the control (upward from the dock) unless there is no
room, and clamped inside the window on both axes.

It is a portal at the body, `position: fixed`, so no ancestor's overflow or stacking context can clip
it; it is `pointer-events: none`, so it cannot take the press it describes; and it goes on pointer
leave, blur, Escape and press. The wrapper adds no drawing of its own — it only measures the control
and carries the handlers. The control keeps its `aria-label`, because the bubble is a visual name
for a pointer or keyboard user, not the accessible name.

Since #207 every `IconButton` in the chrome wears it, saying its label (*Design rules*,
`design-and-layout.md`), so the dock and the zoom bar no longer wrap their buttons by hand.

## The keys every page shares

**The board keeps its leader; everything that is the app's is a chord with a modifier** (#681,
decisions 6.0, 6.2 and 6.3). `space` then a letter (`edit/bindings.ts`) is unchanged and still the
board's alone, and `space O` still opens find and run there. A chord is not a character, so it works
while the caret is in a note — where `space` types a space — and on a row or a button, where `space`
presses it.

| Chord | Does |
|---|---|
| `Ctrl/⌘+K` | find and run; in a note **with text selected** it makes the selection a link, as it always did |
| `Ctrl/⌘+Enter` | **inside find and run only**: a task in Inbox from what is typed (#730) |
| `Ctrl/⌘+Shift+\` | shows or hides Details |
| `Ctrl/⌘+J` | shows or hides the Assistant (nothing while it is switched off, and nothing on its own page) |
| `Ctrl/⌘+\` · `Ctrl/⌘+,` | the sidebar · Settings, with the handlers they already had |
| `F6` · `Shift+F6` | the next region of the window · the one before |

**One table, `APP_CHORDS` in `src/ui/appKeys.ts`.** `useAppKeys` (`src/ui/useAppKeys.ts`, called by
`Shell`, so on every page but a snapshot) matches it — all but `newTask`, which find and run asks for
by name (`isAppChord`), since elsewhere the same keys finish a task's row or leave a source — and
every place that prints a chord reads it: the sidebar head's *Find and run* tooltip, find and run's shell commands
(`shellCommands.ts`) and its *New task* row, the window row's tooltips, the sidebar toggle's title and
the shortcut list's *Anywhere*. `chordName` writes `Ctrl+K`, or `⌘K` on macOS; the list writes every
key with `⌃`, as it always has. `check:design` holds `DESIGN.md`'s table to it.

- **The handler is on the window, in the capture phase**, so it hears a chord before a note's
  editor, a board or a field does, and `preventDefault`s what the browser would otherwise do with it.
  Measured: Chrome gives up `Ctrl+K` (nothing), `Ctrl+J` (downloads) and `F6` (the address bar) to a
  page that has the focus, and Firefox `Ctrl+K` (its search bar), `Ctrl+J` and `F6`. Neither can be
  taken while the focus is in the browser's own chrome, which is the browser's. Safari keeps `⌘⇧\`
  for its tab overview. The desktop app sets no menu of its own (Electron's default has none of
  these accelerators), and `before-input-event` only takes `Ctrl/⌘+W`, so the page hears all four.
- **`Ctrl/⌘+K` in a note is two things, told apart by the selection.** BlockNote's link button
  listens for it on the editor, and only exists while its formatting toolbar does — while text is
  selected. With a non-empty selection inside an editable `.bn-editor` the window's handler lets the
  key go by; anywhere else it opens the field. When the field closes with the focus on nothing, the
  focus goes back to where the chord was pressed.
- **While a dialog is up the chords do nothing** (the dialog owns its keys, and a panel opening under
  its scrim would be a change nobody sees), and `F6` is left to the browser.
- **A side panel closed by its chord or by Escape gives the focus back** to where the chord that
  opened it was pressed, or else to its button in the window row — so the next Escape reaches the
  board's selection rather than a button.

### F6, the regions

`F6` and `Shift+F6` walk the window's regions in reading order — sidebar, window row, the page's
controls (wherever its `place` draws them: a bar, a corner, a head or the Graph's one button, #1150),
page, side panel (`REGIONS`, `src/ui/regions.ts`) — and wrap. Each region is found by what the window
already marks it with (`[data-dag-sidebar]`, `[data-dag-windowrow]`, the front tab's
`[data-dag-pageheader]` and `.dag-docs__page`, the side panel when it is not `hidden`); none was given
an attribute for this. The focus lands on the region's **current thing** — the open file's row
(`aria-current`), the tab in front, the board's `.dag-viewport`, a note's text, the Assistant's field
— or its first control, and the ring is the control's own `:focus-visible`, which a focus moved by a
key shows. A closed region is skipped; a sheet over the window (the side panel under 720px, the
sidebar on a phone) is the only region while it is up, because nothing under it can be seen.
`nextRegion` is the pure walk, tested in `test/app-keys.test.ts`.

### Escape, one thing at a time

**Escape closes one thing per press, innermost first: a menu, popover or tooltip; find and run or a
dialog; the dock's tray; the side panel when it is a drawer; then what is selected.** A docked side
panel is never closed by Escape. The order is `ESCAPE_ORDER` in `src/ui/escape.ts`, with the selector
that says each layer is open.

Each thing still closes itself where it is — a menu takes the key in the capture phase and stops it,
a dialog closes on the key aimed at it, the board's chain lets go of the pick and the selection. What
went wrong was the things further out answering the same press. So **every handler for a layer
further out than a menu asks `escapeLayer(e)`** which layer the press is for, and lets it go by unless
it is its own: the board's chain (`escapeOver` in `useEditor`), the library's tray, the drawer
(`useAppKeys`), the selection of Tasks and This week (`taskList.tsx`) and of the Graph page. The answer is worked out once per
press, by `installEscape` — the window's first key listener, installed in `main.tsx` before the first
render — from the document as the key found it, so a handler that closes something cannot change
what the next handler is told. That listener also puts a tooltip away itself and stops the press:
nothing else would hear it first, and a tooltip stands over a control that may have a menu under it.

Every Escape handler in `src/`, and where it sits in the order:

| Layer | Handlers |
|---|---|
| a menu, popover or tooltip | `Tooltip` (through `installEscape`); `menuCard.ts` (the page's `⋯` in `PageMore`, the quiz form's menus in `quiz/Menu.tsx`); the dock's `⋯` and the selection bar's menus; `TasksMenu`; `HeaderPopover`; `TagPopover`, `TagChip`, `TagFilter`, `TagEditor`; `Palette`; `ModelPicker`; the Assistant's scope and mentions (`Composer`); `IconPicker`; the sidebar's New, filter and row menus; `Vaults`; `CalendarFrame`'s jump; `Backlinks`; the table's option lists (`Grid`); the graph's matches (`graph/Find.tsx`) |
| find and run or a dialog | `Dialog` (find and run, Settings, feedback, the logs question), with what their fields take first — `FindRun` empties its words, then shuts; `Settings` and its panes (`Ai`, `Files`, `Sync`, `Tags`); `FeedbackCard`; *What's sent* (`telemetry/Prompt`); `Export`; `RewriteDialog`; `GenerateCards` |
| the dock's tray | `Library` (its search empties first) and the board's chain (`onTrayEscape`) |
| the side panel, as a drawer | under 720px a sheet over the window, from wherever the focus is: `useAppKeys` (`closeDrawer`); the drawer over the page's edge (#671, *What gives way* in `sidebar.md`), from inside it only, after its own controls: `SidePanel` |
| what is selected | the board's chain in `useEditor` (the pick, the selection, a picked link, then the pen); Tasks and This week, through `useListKeys` and `usePageKeys` (`taskList.tsx`) — on This week the selection, then the Todo column it pulled out; `GraphPage`; the sidebar's chosen rows; a table's active cell (`Grid`) |
| not in the order: a gesture or a field let go | a drag in flight (`useEditor`, `trayDrag`, `Calendar`); a rename or an edit in place (`Rename`, the page's title in `Toolbar`, `NoteTitle`, `PlaceRow`, `PageFoot`, `EventBar`, `NewTask`, the Tasks filter's words, `SearchPage`'s field, `CardText`, `PromptItem`, `callout`, `math`, `RichField`, `FieldEditor`, the sidebar's rename); the Inspector's source, which hands the focus back to the board and leaves the panel open (`editor.leave`) |

**Before #681 the board's chain closed the editor panel** between the pick and the selection, and the
Inspector's source closed it on Escape. Docked, the panel now stays: `Ctrl/⌘+Shift+\`, its button or
Ctrl/⌘+Enter in the source close it; as a sheet the window does, and as a drawer Escape from inside it.

## Back and forward

**The window keeps the browser's history, and the address is the entry.** Opening a file from a
sidebar row, the search or a reference is a `pushState` of the address the app already has
(`?board=`, `?note=`, `?quiz=`, `?table=`, `?file=`); Tasks, Calendar, Quizzes, Trash, the Assistant
and Search are their own keys, and a board's own page is `?page=`. A theme, a table's tab, a quiz's
run, a calendar's view and a rename of the file already open are `replaceState`, because they are
the same place under another coat. So in `anydag serve` the browser's own Back, Forward, Alt+Left,
⌘[ and mouse buttons work with no help from the page, and a reload lands on the page the address
names.

| Gesture | Does |
|---|---|
| Alt+Left · Alt+Right | back · forward (Linux and Windows) |
| ⌘[ · ⌘] | back · forward (macOS, where Option+Left belongs to the text) |
| mouse button 3 · 4 | back · forward |
| the two arrows at the left of the window row | back · forward, disabled at either end |

**The desktop app has no browser chrome, so it hears them itself** (`src/ui/history.ts`). Alt/⌘
are taken in the capture phase and stopped, so a selected item on a board does not also nudge and a
note does not read the pair as a word. A mouse button is a `mouseup` with button 3 or 4 on macOS,
and an `app-command` the shell forwards on Windows and Linux (`desktop/main.ts`,
`desktop/preload.ts`); the two reports of one gesture share a short cooldown. A browser already
answers all four, so the page listens for none of them there.

**The position is the page's, not `history.length`'s.** Every entry carries `{ at, top }` in
`history.state`; Back is disabled at `at === 0`, Forward at `at === top`, and `top` is kept on the
entry so a reload still knows what is ahead. The initial about:blank is not ours and cannot move
the arrows.

**An entry names a file, and carries its id.** The address has the name a person can read; the
state has the id the listing minted, so an entry whose file was renamed is followed to the name it
has now. A file that has gone to the trash is skipped — the pop handler checks before it adopts the
query, so the page never draws a 404 on the way. At the end of a history of dead entries, home is
what stands. Going back is a read: it writes no file. **The entry is its address, and only a place
the address names is written to its state**: a pop moves the address before the handler adopts it,
so an effect from the page being left that finishes in that window must not mark its own place on
the entry the pop made current — otherwise Back right after a rename reads the page it left (#500).
An editor with unsaved typing is left exactly as the sidebar leaves it — its unmount flushes the
save the debounce was holding.

**With document tabs, the history is still the window's** (*The document tabs*, `sidebar.md`).
Each entry also names the tab it was made in, and switching tabs is an entry of its own, so Back
walks across tabs in the order they were visited: popping to an entry brings its tab to the front
with that place, and an entry whose tab has since been closed goes to the tab in front. Back never
makes a tab, and closing the tab in front replaces its entry rather than leaving one behind.

The two arrows are the window's, so they are in the window row (`WindowRow`, #667), not in a page's
header: one pair for the window, on every page.

Names claimed, grepped first: `dag-windowrow__history`, `data-dag-history-back` and
`data-dag-history-forward`; the diagram owns none of them. The state key is `dagHistory`, which is
not a `data-dag-*` attribute and belongs to the page alone.
