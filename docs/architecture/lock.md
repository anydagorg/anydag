# The lock

> Read-only mode, in two layers, and what it keeps.

## The lock

Read only, so nothing changes by accident: `ctrl+shift+L`, or the switch in the top bar's `⋯`, and
locked, **one** *Read only* pill in the bar with **Unlock** beside it. It is the only place the
lock is shown; a refusal shakes that pill rather than opening a second notice.

| Where | Holds |
|---|---|
| `src/settings/lock.ts` | `dag:locked` (`writeLocal`, never `PREF_KEYS`), `isLocked`, `setLocked`, `toggleLock`, `useLocked`, `beforeLock` and `useBeforeLock`, `refuseLocked`, `mayEdit`, `LOCK_HINT`, `lockedAffordance`, and the events `dag:lock` and `dag:lock-refused` |
| `src/ui/Lock.tsx` | `LockButton` (the pill and its Unlock, at the end of the window row, `WindowRow`, since #1150), `useLockKey` and `useLockedRoot` (in `Shell`), which paints `html[data-dag-locked]` |
| `src/ui/Dock.tsx` | the *Locked* chip and the writing controls it greys while locked |

The things that are load-bearing:

- **Two layers, and both are needed.** Each page draws its read-only half — a dock whose writing
  controls are greyed, no handles, an editor not `editable`, a grid `readOnly`, a quiz drawn as its
  sheet, the sidebar's menus without the rows that write, a Trash page with nothing to restore or
  delete — and each write asks `isLocked()` again where it happens: `useEditor`'s `commit`,
  `put`, every `/create` and the paste's `/asset`, the methods on `ctl` (wrapped by `held`), the
  note's title and bars, the table's `write` and `restore`, the Shell's `files` (wrapped the same
  way, `trash` among them), the sidebar's bulk moves, the Vault pane's delete and sweep, and the
  trash's restore, delete for good and empty (`post` in `src/ui/trashApi.ts`, which the trash
  notice's Undo goes through too), and a task page's writes (`useTaskWrites` in
  `src/ui/taskList.tsx`, the hand-over's `useHand`, the New task dialog and the log's `L` line):
  a menu, a dialog or a toast opened before the lock keeps its closures, so asking when it was
  opened is not enough (#624). The New task dialog covers the pill, so it says it is read only too. The drawing is what a
  person sees; the floor is what holds when a key, a menu or a test reaches a write anyway.
- **The lock is shown once, and a refusal draws attention to it.** `refuseLocked()` is the call, and
  it returns `false` so a write that answers with whether it landed can return it. It shakes the
  top bar's *Read only* pill for 0.32 s — no motion under `prefers-reduced-motion`, where the
  hidden `role="status"` line beside it is the whole answer — rather than opening a banner under the
  bar that repeats the pill's words. The pill cannot be missed by the person who pressed something
  elsewhere: it is the one lock display, in the top bar of every page, and its **Unlock** is beside
  it. The dock's *Locked* chip and the `Nothing open` card's Unlock are the same `setLocked(false)`:
  nothing reloads, and every control comes back because each page draws from `useLocked()`.
- **A control that writes looks read-only before it is pressed.** `lockedAffordance(locked)` gives it
  `aria-disabled`, the `data-dag-readonly-blocked` hook that `chrome.css` dims, and the one hover
  sentence `LOCK_HINT` — *Read only — unlock (Ctrl+Shift+L)*. It keeps its click, because the pill
  shakes to answer it; the point is that it no longer *looks* like a button that will work. A locked
  board keeps its dock, so its tools do not vanish without a reason: the pen and the make and
  history controls wear that state, the select and hand tools still read, and the *Locked* chip
  unlocks in place. `Home` and
  `EmptyBoard` take `locked` as a prop, say the app is read-only, keep New board/New note/A note/the
  library/describe visibly unavailable, and offer Unlock in place; the empty-board card is no longer
  hidden when locked, which used to leave an empty page with no explanation at all. The Tasks
  quick-add, the calendar's *New event* button, the note's title and the Trash's restore/delete/empty
  controls wear the same hook and sentence (#74 and #80 own their own layouts and only use this).
- **It is this browser's.** The point is a phone locked against a finger brushing a board while a
  laptop edits. `writeLocal`, and every other tab follows through the `storage` event — so
  `useLocked` subscribes to both `dag:lock` and `storage`. A snapshot reads none of it, as it reads no
  preference.
- **What was being typed when the lock arrives is written, not dropped** (#848). A card's text, a
  panel field, a table cell, a quiz field and a sidebar name close or turn read-only on the lock, and
  each used to drop what it held: its write came after the page had redrawn locked, and the floor
  refused it. Now each registers how to finish with `useBeforeLock` (`beforeLock` in
  `src/settings/lock.ts`), and the lock calls them **before any page hears it**, with `isLocked()`
  still `false` — so the write goes the way leaving the field would have sent it, through the same
  code: `CardText` flushes, the panel writes its draft and blurs the field with the caret, the grid's
  cell ends with its draft, a quiz field hands on the letters its editor had not taken yet, and the
  name box puts the name Enter would have. A note needed nothing: its save asks no lock. The order
  is the module's, not each editor's own listener: a lock from another tab is a `storage` event,
  and the browser renders React between two of its listeners, so every listener in `lock.ts`
  (`useLocked`'s included) calls `heard()` first, and whichever runs first finishes the typing, once.
  Only a lock turning on finishes anything; an editor opened while locked is never asked. A field
  that writes only on Enter is not finished by the lock: the New task dialog and the log's line keep
  what was typed, and a task page's *Add a line* and *Add a sub-task* stay drawn, read-only, while
  they hold words.
- **A lock is heard past `Item`'s memo by a hook, and by a prop where the page draws.** The board page
  passes `locked` to `useEditor` and `Item` (in its comparator), and draws no selection bar; a task card on a board
  sits inside a memoised item and reads `useLocked()` itself, which a URL test like `mayWrite()` could
  not do on a switch.
- **A locked board keeps what reads.** A click selects and returns before a drag is armed; a finger
  always pans; the arrows pan rather than nudge; select all, copy, Escape, the search, help, Settings,
  the select and hand tools and the corner's Export, of the board or of what is selected, all stay. The chords that make something are
  refused (`READS` in `useEditor` is the four that may run), and a drop is still cancelled — or the
  browser would open the file in place of the app.
- **A locked quiz is practised, and records only what has an id.** Starting a run stamps ids into a
  quiz that lacks them, which is a write; locked, the stamp is skipped, so such a question is asked
  and not recorded.
- **The key is ctrl+shift+L, in the capture phase and stopped**, so it works with the caret in a note
  and with the table's grid focused, which stops every key it handles. Nothing in BlockNote or TipTap
  binds it; Obsidian's own ctrl+E is the note editor's inline code.

Names claimed, grepped first: `dag-readonly*` (not `dag-lock*`: the logo owns `dag-lockup`),
`data-dag-readonly`, `data-dag-readonly-pill`, `data-dag-readonly-shake`,
`data-dag-readonly-unlock`, `data-dag-readonly-blocked`, `dag-dock__locked`, `data-dag-dock-locked`,
`data-dag-locked`, `data-dag-welcome-locked`,
`data-dag-welcome-unlock`, `data-dag-empty-board-unlock`, `data-dag-trash-unlock`, `dag-sidebar__menu-locked`,
`data-dag-sidebar-menu-locked`, `data-dag-quiz-locked`, `data-dag-trash-locked`, the storage key
`dag:locked`, and the events `dag:lock` and `dag:lock-refused` (in `test/prefs.test.ts`'s list).

**Out, and why:** a lock that follows the vault (it would lock every machine that opens the
folder); a lock per document (a property of the file, which every writer would have to honour); a
refusal in the api (an agent over MCP or the CLI is a deliberate writer, not an accident); and
practice records, which are not files.
