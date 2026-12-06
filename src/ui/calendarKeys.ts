/**
 * The keys the calendar answers (#747, decision C5.0 of the design refresh), as data: what the
 * shortcuts sheet, the tooltips and find and run print, and what `DESIGN.md` is held to
 * (`npm run check:design`), so a key moved here moves everywhere and none is typed twice. The handler
 * is `useCalendarKeys.ts`.
 *
 * **Bare keys, answered only when nothing is being typed into**: not in a field, not in find and run
 * or any dialog or menu, and not after the leader (`space`), which is the board's.
 *
 * **On a task, every key of `TASK_KEYS` means what it means in Tasks** (`taskKeys.ts`): they are not
 * said again here, which is why the ranges are digits and today is `.`.
 */
export const CAL_KEYS = {
  days: { cap: "← →", label: "The day before or after; past the edge, the range follows" },
  rows: { cap: "↑ ↓ J K", label: "Walk a day's rows" },
  open: { cap: "Enter", label: "Open what is in hand; on a day's heading, the day" },
  move: { cap: "Shift+← →", label: "Move what is in hand a day earlier or later" },
  quarter: { cap: "Shift+↑ ↓", label: "In Hours: an event a quarter of an hour earlier or later" },
  end: { cap: "Alt+Shift+↑ ↓", label: "In Hours: its end a quarter of an hour earlier or later" },
  views: { cap: "1 2 3", label: "Day, Week, Month" },
  layout: { cap: "H", label: "List or Hours" },
  range: { cap: "[ ]", label: "The range before or after" },
  today: { cap: ".", label: "Today" },
  undo: { cap: "Ctrl+Z", label: "Undo the last move" },
  escape: { cap: "Esc", label: "Close what is open, then let go of what is in hand" },
} as const;
