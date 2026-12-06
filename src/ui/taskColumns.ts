import { today, STATES, type TaskState } from "@/note/task";

import { groupRows, type ViewRow } from "./taskView";

/**
 * The Tasks board's rules with no drawing in them (#732, decisions T4.4 and T5.0 of the design
 * refresh): which columns there are, which of them are folded, how many cards a long one draws and
 * where the arrows go. `test/task-board.test.ts` holds them; `TaskBoard.tsx` draws them.
 */

/** One column: a state, and its tasks already in the order they are drawn. */
export interface BoardColumn<R extends ViewRow> {
  state: TaskState;
  rows: R[];
}

/**
 * The seven columns, **in the order the marks fill** — Inbox, Backlog, Todo, In progress, In review,
 * Done, Cancelled — which is `STATES`, and the order `S` and a number picks them. A column holds what
 * the list's group of that state holds, in the same order: the Order under Display, with the overdue
 * task first whatever it says (`groupRows`).
 */
export function boardColumns<R extends ViewRow>(
  rows: readonly R[],
  compare: (a: R, b: R) => number,
  now: string = today(),
): BoardColumn<R>[] {
  const groups = new Map(groupRows(rows, "status", compare, now).map((g) => [g.key, g.rows]));
  return STATES.map((state) => ({ state, rows: groups.get(state) ?? [] }));
}

/**
 * The two columns that start folded with tasks in them, as drawn: Inbox, which is what is not yet
 * decided and has a place of its own, and Cancelled, which only grows — the list folds it too.
 */
const FOLDED_FIRST: readonly TaskState[] = ["inbox", "cancelled"];

/** What a person folded or opened by hand, against what a column does by itself. */
export type ColumnFolds = Partial<Record<TaskState, boolean>>;

/** Whether a column holding `count` is folded when nobody has said: an empty one, and the two above. */
export const foldsByItself = (state: TaskState, count: number): boolean => count === 0 || FOLDED_FIRST.includes(state);

export const isFolded = (state: TaskState, count: number, folds: ColumnFolds): boolean =>
  folds[state] ?? foldsByItself(state, count);

/**
 * The folds with one column folded or opened by hand. A choice that says what the column would do by
 * itself is no choice, and is dropped, so a column folded and opened again goes back to following
 * how many it holds.
 */
export function withFold(folds: ColumnFolds, state: TaskState, folded: boolean, count: number): ColumnFolds {
  const next = { ...folds };
  if (folded === foldsByItself(state, count)) delete next[state];
  else next[state] = folded;
  return next;
}

/** How many cards a column draws before it says how many more it holds, and how many each press adds. */
export const COLUMN_CAP = 50;

/** The cards a column draws: its first `limit`, and any of `keep` past them; and how many are left. */
export function drawnCards<R extends { name: string }>(
  rows: readonly R[],
  limit: number,
  keep: ReadonlySet<string>,
): { cards: R[]; more: number } {
  const cards = rows.filter((r, i) => i < limit || keep.has(r.name));
  return { cards, more: rows.length - cards.length };
}

/** The limit that draws the card at `index`: whole presses of the cap. */
export const limitFor = (index: number): number => (Math.floor(index / COLUMN_CAP) + 1) * COLUMN_CAP;

/**
 * The card beside `at`: at the same height in the next column that way that has cards, or its last
 * when it is shorter. `columns` are the open ones, each its cards' names. Nothing at either edge.
 */
export function across(columns: readonly (readonly string[])[], at: string, dir: 1 | -1): string | undefined {
  const from = columns.findIndex((c) => c.includes(at));
  if (from < 0) return undefined;
  const height = columns[from]!.indexOf(at);
  for (let i = from + dir; i >= 0 && i < columns.length; i += dir) {
    const column = columns[i]!;
    if (column.length) return column[Math.min(height, column.length - 1)];
  }
  return undefined;
}
