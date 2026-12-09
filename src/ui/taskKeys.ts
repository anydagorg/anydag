/**
 * The keys a task answers while its row or its card has the focus (#729, decision T6.0 of the design
 * refresh), as data: what the shortcuts sheet, the tooltips and find and run print, and what
 * `DESIGN.md` is held to (`npm run check:design`), so a key moved here moves everywhere and none is
 * typed twice. The list's handler is `useListKeys` (`taskList.tsx`).
 *
 * **Bare keys, answered only when nothing is being typed into**: not in a field, not in the editor, not
 * in find and run or any dialog or menu, and not after the leader (`space`), which is the board's.
 */
export const TASK_KEYS = {
  walk: { cap: "J K", label: "The task after or before; with Shift, select as you go" },
  across: { cap: "← →", label: "On a board, the card in the next column" },
  open: { cap: "Enter", label: "Open the task beside the list; again, as a page in its own tab" },
  check: { cap: "Ctrl+Enter", label: "Finish the task, or reopen it" },
  state: { cap: "S", label: "Its state, then 1 to 7" },
  week: { cap: "W", label: "Into this week, or out of it" },
  today: { cap: "T", label: "Picked for today, or put back" },
  priority: { cap: "P", label: "Its priority, then 1 to 4, or 0" },
  due: { cap: "D", label: "Its due date" },
  project: { cap: "M", label: "Its project: a line in the file, which stays where it is" },
  log: { cap: "L", label: "Add a line to its log" },
  select: { cap: "X", label: "Select it; every key then acts on the selection" },
  new: { cap: "N", label: "A new task in this place, as a row to type in; on a board, in the column the keys are in" },
  dialog: { cap: "C", label: "A new task, with a description" },
  escape: { cap: "Esc", label: "Let go of the selection, then the filter; then close the task beside the list" },
} as const;

export type TaskKey = keyof typeof TASK_KEYS;

/** How a tooltip or a menu says a key after a control's words: *Keep (W)*. */
export const withKey = (words: string, key: TaskKey): string => `${words} (${TASK_KEYS[key].cap})`;
