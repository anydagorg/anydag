import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";

import type { Spot } from "@/calendar/menu";
import { landingOf, today } from "@/note/task";

import type { Into, TaskBoard, TaskBoardHandle } from "./TaskBoard";
import { boardColumns, type ColumnFolds } from "./taskColumns";
import type { TasksLayout } from "./taskLayout";
import {
  placed,
  propertyMenus,
  taskAt,
  useListKeys,
  useRowSelection,
  type PropertyMenu,
  type Row,
  type RowList,
  type TaskWrites,
  type useRowFocus,
} from "./taskList";
import { rememberOrder } from "./taskModel";
import { compareRows, type OrderSpec } from "./taskView";

/**
 * What a page that offers *List* or *Board* holds for both (#732), the same on All tasks and on a
 * project's page: the board's columns, the selection and the keys across whichever layout is drawn,
 * the focus that follows a card the keys moved, and the task that had it given it back when the
 * layout changes. What a page draws — its list, its menus, its header — stays the page's.
 */

/** A property menu that knows who opened it: where the focus goes back, and which card to follow. */
export type FollowedMenu = PropertyMenu & { from?: HTMLElement; follow?: string };

export function useTaskBoard(p: {
  layout: TasksLayout;
  onLayout(next: TasksLayout): void;
  folds: ColumnFolds;
  onFolds(next: ColumnFolds): void;
  locked: boolean;
  /** Every task the page shows: the board's cards. */
  rows: readonly Row[];
  /** The list's: what its keys select from, the order J and K walk, and every row in the order drawn. */
  listRows: readonly Row[];
  listWalk: readonly string[];
  listOrder: readonly string[];
  byName: ReadonlyMap<string, Row>;
  /** The order inside a column. */
  order: OrderSpec;
  tie: OrderSpec | null;
  writes: TaskWrites;
  focus: ReturnType<typeof useRowFocus>;
  /** The list's rows as drawn, for one asked for before it is. */
  lists(): readonly RowList[];
  /** Open the list's folded group holding `name`; whether one was. */
  unfold(name: string): boolean;
  /** Escape with nothing selected: what else the page lets go of; whether there was anything. */
  letGoOf?(): boolean;
  /** The project a task typed with no card in hand is made in, and so where it lands. */
  project: string | null;
  into: Into;
  fresh: string | null;
  onOpen(name: string): void;
  /** A row's or a card's own menu. */
  openMenu(row: Row, at: Spot, of?: "status" | "priority"): void;
  showMenu(menu: FollowedMenu): void;
  /** Shut the Display menu. */
  shutMenu(): void;
  /** The page is kept behind another tab: its order is not the one to remember. */
  hidden?: boolean;
}) {
  const { layout, locked, rows, byName, focus, writes, order, tie } = p;
  const onBoard = layout === "board";
  /* The board, which knows what it draws; the task that had the focus last, in either layout; and
     the one to give it back to once the other layout is drawn. */
  const board = useRef<TaskBoardHandle>(null);
  const lastTask = useRef<string | null>(null);
  const returnTo = useRef<string | null>(null);
  const onFocusTask = useCallback(
    (name: string | null) => {
      if (name) lastTask.current = name;
      focus.setFocused(name);
    },
    [focus.setFocused],
  );
  /* Each state's tasks in the page's order. Worked out only on the board: a long list pays nothing. */
  const now = today();
  const columns = useMemo(
    () =>
      onBoard
        ? boardColumns(rows.map(placed), compareRows(order, tie), now).map((c) => ({ ...c, rows: c.rows.map((r) => r.row) }))
        : [],
    [onBoard, rows, order, tie, now],
  );
  /* The rows the keys walk: on the board its open columns', which only it knows when a key is pressed. */
  const walk = useCallback(() => (onBoard ? (board.current?.walk() ?? []) : p.listWalk), [onBoard, p.listWalk]);
  const selection = useRowSelection(onBoard ? rows : p.listRows, walk, byName, locked);
  /* A menu opened by a key gives the focus back to its task on Escape, and on the board follows the
     card to wherever the pick moved it, so the keys go on from there. */
  const menuFor = (of: PropertyMenu["of"], targets: Row[], el: Element | null, key?: string) => {
    const from = key ? (document.activeElement as HTMLElement) : undefined;
    propertyMenus(locked, (m) => p.showMenu({ ...m, from, follow: key }))(of, targets, el);
  };
  const follow = (name: string | undefined) => {
    if (name && onBoard) board.current?.focus(name);
  };
  const focusRow = (name: string | undefined) => {
    if (!onBoard) focus.focusRow(name, p.lists());
    else if (name) board.current?.focus(name);
  };
  /* Escape: the selection first, then what the page holds. */
  const letGo = (): boolean => {
    if (!selection.selected.size) return p.letGoOf?.() ?? false;
    selection.clear();
    return true;
  };
  const across = onBoard ? (at: string, by: 1 | -1) => board.current?.across(at, by) : undefined;
  const onKeyDown = useListKeys({ walk, across, locked, selection, writes, focus: focusRow, letGo, menuFor });
  /* `N` on the board types into the column the keys are in, else where a new task lands (T4.0). */
  const addInColumn = (loose: boolean) => {
    const here = lastTask.current && !loose ? byName.get(lastTask.current)?.place.state : undefined;
    board.current?.add(here ?? landingOf(p.project ? { project: p.project } : {}).state);
  };
  /* The order the tasks are drawn in, which a task's page steps through ("2 of 13"). */
  useEffect(() => {
    if (!p.hidden) rememberOrder(onBoard ? columns.flatMap((c) => c.rows.map((r) => r.name)) : p.listOrder);
  }, [p.hidden, onBoard, columns, p.listOrder]);
  /* Display's List or Board: the menu shuts, and the task that had the focus has it again in the
     other layout, the filters as they were. With no such task the focus goes back to Display. */
  const switchLayout = (next: TasksLayout, opener: HTMLElement | undefined) => {
    const had = lastTask.current;
    returnTo.current = had && rows.some((r) => r.name === had) ? had : null;
    p.shutMenu();
    p.onLayout(next);
    if (!returnTo.current) requestAnimationFrame(() => opener?.focus());
  };
  /* One step a draw until the task can be focused: on the list its folded group is opened first. */
  useLayoutEffect(() => {
    const name = returnTo.current;
    if (!name) return;
    const row = byName.get(name);
    if (row && !onBoard && p.unfold(name)) return;
    returnTo.current = null;
    if (row) focusRow(name);
  });

  /* `S` and a number on one card is a drop's twin: the card is in its column at once, with an Undo. */
  const setState = onBoard
    ? (picked: Row[], state: Row["task"]["state"]) =>
        picked.length === 1 ? writes.onCheck(picked[0]!, state, true) : void writes.changeAll(picked, { state })
    : undefined;

  return {
    selection,
    setState,
    menuFor,
    follow,
    focusRow,
    letGo,
    walk,
    switchLayout,
    /** The list's key and focus handlers: the board hears its own. */
    listProps: {
      onKeyDown,
      onFocus: (e: { target: EventTarget }) => onFocusTask(taskAt(e.target)),
      onBlur: focus.within.onBlur,
    },
    /** `N` on the board; absent on a list, and while read only. */
    add: onBoard && !locked ? addInColumn : undefined,
    /** Everything the board is drawn with but each card's project. */
    boardProps: {
      ref: board,
      columns,
      folds: p.folds,
      onFolds: p.onFolds,
      selected: selection.selected,
      fresh: p.fresh,
      focused: focus.focused,
      onFocusTask,
      onKeyDown,
      onOpen: p.onOpen,
      onMove: locked ? undefined : (row: Row, to: Row["task"]["state"]) => writes.onCheck(row, to, true),
      onMenu: locked ? undefined : p.openMenu,
      onPick: locked ? undefined : selection.pick,
      into: p.into,
      locked,
    } satisfies Omit<Parameters<typeof TaskBoard>[0], "chip">,
  };
}
