import { useEffect, useMemo, useState, type RefObject } from "react";

import type { PlanNow } from "@/note/plan";
import { finished, numberText } from "@/note/task";

import { useCommands, type RunCommand } from "./commands";
import type { Split } from "./TaskBeside";
import { TASK_KEYS } from "./taskKeys";
import {
  askLog,
  finishOrReopen,
  type ListKeys,
  type Row,
  type RowSelection,
  type TaskWrites,
  type useTaskPickers,
} from "./taskList";
import { dayToggle, isRefused, weekToggle, type Verdict } from "./taskMoves";
import { usePlanNow } from "./TaskPlan";
import { useTabActive } from "./tabs/keep";

/**
 * **A task's keys, as rows of find and run** (#729, decision T6.0): every command a key of
 * `TASK_KEYS` runs, on the selection, or else on the task that last had the focus, or else on the one
 * open beside the list. The field takes the focus when it opens, so *the task in hand* is remembered
 * rather than asked of the document; each row says which it is for, and a row that cannot run says
 * why. Published by the task page that is the tab in front, ahead of the app's own rows.
 */

/** A task's row, or its card on the board of columns. */
const IN_HAND = "[data-dag-task-row],[data-dag-task-card]";

/** The task that last had the focus on a page, by its note's name. */
function useHand(live: boolean): string | null {
  const [hand, setHand] = useState<string | null>(null);
  useEffect(() => {
    if (!live) return;
    const heard = (e: FocusEvent) => {
      const at = (e.target as Element | null)?.closest?.(IN_HAND);
      const name = at?.getAttribute("data-dag-task-row") ?? at?.getAttribute("data-dag-task-card");
      if (name) setHand(name);
    };
    document.addEventListener("focusin", heard);
    return () => document.removeEventListener("focusin", heard);
  }, [live]);
  return hand;
}

/** The task's title in a list, or its card: what takes the focus, and what a menu stands under. */
const drawn = (name: string) =>
  document.querySelector<HTMLElement>(`[data-dag-task-open="${CSS.escape(name)}"],[data-dag-task-card="${CSS.escape(name)}"]`);

/** What runs once find and run has gone: the task's row has the focus again, and is what a menu stands under. */
const onTheRow = (name: string | undefined, run: (el: HTMLElement | null) => void) => () =>
  void requestAnimationFrame(() => {
    const el = name ? drawn(name) : null;
    el?.focus();
    run(el ?? document.querySelector<HTMLElement>("[data-dag-tasks-scroller]"));
  });

/** `#31`, a title for a task with no number, or how many. */
const calledBy = (targets: readonly Row[]): string => {
  const [one, ...more] = targets;
  if (!one) return "the task in hand";
  if (more.length) return `${targets.length} tasks`;
  return one.task.number === undefined ? `“${one.title}”` : numberText(one.task.number);
};

interface Context {
  targets: Row[];
  locked: boolean;
  now: PlanNow;
  selection: RowSelection;
  writes: TaskWrites;
  menuFor: ListKeys["menuFor"];
  relate: ReturnType<typeof useTaskPickers>["relate"];
  split?: Split;
}

/** The rows that open the task in hand, or let go of the one beside. */
function openingRows(c: Context): RunCommand[] {
  const { targets, split } = c;
  const one = targets.length === 1 ? targets[0]! : null;
  const what = calledBy(targets);
  const only = one ? undefined : targets.length ? "One task at a time" : "No task in hand";
  const rows: RunCommand[] = [
    {
      id: "task:open",
      label: `Open ${what} beside the list`,
      keys: TASK_KEYS.open.cap,
      refused: only,
      run: onTheRow(one?.name, (el) => el?.click()),
    },
  ];
  if (split) {
    rows.push({ id: "task:page", label: `Open ${what} as a page`, refused: only, run: () => split.onPage(one!.name) });
    if (split.beside)
      rows.push({ id: "task:close", label: "Close the task beside the list", keys: TASK_KEYS.escape.cap, run: split.onClose });
  }
  return rows;
}

/** `W` or `T`: the words its drag would say, or why it cannot. */
function toggleRow(c: Context, id: "week" | "today", toggle: typeof weekToggle, either: string): RunCommand {
  const verdict: Verdict | null = c.targets.length ? toggle(c.targets, c.now) : null;
  const what = calledBy(c.targets);
  const refused = !verdict ? "No task in hand" : isRefused(verdict) ? verdict.refused : undefined;
  return {
    id: `task:${id}`,
    label: `${verdict && !isRefused(verdict) ? verdict.hint : either}: ${what}`,
    keys: TASK_KEYS[id].cap,
    refused: c.locked ? "Read only" : refused,
    run: onTheRow(c.targets[0]?.name, () => void c.writes.move(verdict, c.targets)),
  };
}

/** The rows that change the task in hand, or every task of the selection. */
function changingRows(c: Context): RunCommand[] {
  const { targets, writes, menuFor } = c;
  const what = calledBy(targets);
  const refused = c.locked ? "Read only" : targets.length ? undefined : "No task in hand";
  const at = targets[0]?.name;
  const row = (id: string, label: string, key: keyof typeof TASK_KEYS, run: (el: HTMLElement | null) => void): RunCommand => ({
    id: `task:${id}`,
    label,
    keys: TASK_KEYS[key].cap,
    refused,
    run: onTheRow(at, run),
  });
  const reopen = targets.length > 0 && targets.every((r) => finished(r.task.state));
  return [
    row("check", `${reopen ? "Reopen" : "Finish"} ${what}`, "check", () => finishOrReopen(writes, targets)),
    row("state", `State of ${what}…`, "state", (el) => menuFor("status", targets, el)),
    toggleRow(c, "week", weekToggle, "Into or out of this week"),
    toggleRow(c, "today", dayToggle, "Picked for today or put back"),
    row("priority", `Priority of ${what}…`, "priority", (el) => menuFor("priority", targets, el)),
    row("due", `Due date of ${what}…`, "due", (el) => menuFor("due", targets, el)),
    row("project", `Project of ${what}…`, "project", (el) => menuFor("project", targets, el)),
    row("log", `Add a line to the log of ${what}…`, "log", (el) => askLog(writes, c.locked, targets, el)),
  ];
}

/** Selecting, and the two lines that name another task. */
function otherRows(c: Context): RunCommand[] {
  const { targets, selection, relate } = c;
  const one = targets.length === 1 ? targets[0]! : null;
  const what = calledBy(targets);
  const only = c.locked ? "Read only" : one ? undefined : targets.length ? "One task at a time" : "No task in hand";
  const chosen = selection.selected.size;
  const rows: RunCommand[] = [
    {
      id: "task:select",
      label: one && selection.selected.has(one.name) ? `Take ${what} out of the selection` : `Select ${what}`,
      keys: TASK_KEYS.select.cap,
      refused: only,
      run: onTheRow(one?.name, () => selection.pick(one!.name, false)),
    },
    {
      id: "task:sub",
      label: targets.length > 1 ? `Make ${what} sub-tasks of…` : `Make ${what} a sub-task of…`,
      refused: c.locked ? "Read only" : targets.length ? undefined : "No task in hand",
      run: onTheRow(targets[0]?.name, () => relate({ relation: "parent", row: targets[0]!, rows: targets })),
    },
    {
      id: "task:blocked",
      label: `${what} is blocked by…`,
      refused: only,
      run: onTheRow(one?.name, () => relate({ relation: "blockedBy", row: one! })),
    },
  ];
  if (chosen) rows.push({ id: "task:clear", label: "Clear the selection", keys: TASK_KEYS.escape.cap, run: selection.clear });
  return rows;
}

export function useTaskCommands(
  { byName, ...on }: Omit<Context, "targets" | "now"> & { byName: ReadonlyMap<string, Row> },
  /** A page that publishes its own rows for a task's keys: the calendar (#747). */
  quiet = false,
): void {
  const live = useTabActive() && !quiet;
  const now = usePlanNow();
  const hand = useHand(live);
  const { selection, locked, writes, menuFor, relate, split } = on;
  const beside = split?.beside ?? null;
  const list = useMemo(() => {
    const at = [hand, beside].find((n) => n && byName.has(n)) ?? null;
    const c: Context = { targets: selection.targetsFor(at), now, locked, selection, writes, menuFor, relate, split };
    return [...openingRows(c), ...changingRows(c), ...otherRows(c)];
  }, [byName, hand, beside, now, locked, selection, writes, menuFor, relate, split]);
  useCommands(list, 0, live);
}

/**
 * `N` and `C`, as rows: a new task in this place, and one with a description. None on a page whose two
 * keys make something else (`makes`), as on Projects.
 */
export function useNewTaskCommand(
  page: RefObject<{ field?: RefObject<HTMLInputElement | null>; ask(): void; makes?: "project" }>,
): void {
  const active = useTabActive();
  const live = active && !page.current.makes;
  const list = useMemo<RunCommand[]>(
    () => [
      {
        id: "task:new",
        label: "New task in this place",
        keys: TASK_KEYS.new.cap,
        run: () =>
          void requestAnimationFrame(() => {
            const p = page.current;
            if (p.field?.current) p.field.current.focus();
            else p.ask();
          }),
      },
      { id: "task:dialog", label: "New task with a description…", keys: TASK_KEYS.dialog.cap, run: () => page.current.ask() },
    ],
    [page],
  );
  useCommands(list, 0, live);
}
