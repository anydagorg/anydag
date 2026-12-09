import { Circle, CircleAlert, CircleCheck, Trash2 } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type RefObject,
} from "react";

import { nameMap } from "@/board/nameMap";
import {
  deleteBoard,
  planTask,
  setTask,
  setTaskRelation,
  type BoardTree,
  type RelationRefused,
  type TrashEntry,
} from "@/board/useBoard";
import type { Spot } from "@/calendar/menu";
import { planChangeFor, type PlanChange, type PlanNow } from "@/note/plan";
import { folderOf, memberOf, type Project } from "@/note/project";
import { relationFacts, type Relation, type RelationFacts } from "@/note/relations";
import {
  finished,
  STATE_LABEL,
  today,
  toggledState,
  type Priority,
  type Task,
  type TaskChange,
  type TaskState,
} from "@/note/task";
import { isLocked, mayEdit, refuseLocked, useLocked } from "@/settings/lock";

import { Button } from "./controls";
import { escapeFor } from "./escape";
import { NewTaskDialog, type NewTaskDraft } from "./NewTask";
import { NotDoneToast } from "./NotMade";
import { tagMatches, type TagFilter } from "./tagFilter";
import type { Split } from "./TaskBeside";
import { useNewTaskCommand, useTaskCommands } from "./taskCommands";
import { TaskLogLine } from "./TaskLogLine";
import { leftWords, movedWords, runMove } from "./taskMove";
import { dayToggle, dropOf, isRefused, planBack, weekToggle, type Verdict } from "./taskMoves";
import { dueRows, priorityRows, projectRows, relationRows, showDatePicker, statusRows, turnRows, useProjects } from "./taskMenus";
import { handRows, HandNotice, SendBack, useHand } from "./TaskHand";
import { TaskPicker } from "./TaskPicker";
import { usePlanNow } from "./TaskPlan";
import { turnFile } from "./turn";
import { useTaskDrag } from "./useTaskDrag";
import { BulkBar } from "./TasksBar";
import { TasksMenu, under, type MenuRow } from "./TasksMenu";
import type { ViewRow } from "./taskView";
import { Toast, ToastName, ToastWords } from "./Toast";
import { restoreFromTrash } from "./trashApi";

/**
 * What the two places of the Tasks module share (#726) — *This week* (`ThisWeek.tsx`) and the whole
 * list (`Tasks.tsx`): the rows, the writes and what is shown while one is on its way, the selection,
 * the list's keys, the menus a row's properties open and what stands over the page. What a place
 * reads and how it is laid out is its own.
 */

/** How long a row that was just checked stays where it was, and its toast with it. */
const SETTLE_MS = 5000;

/** A key a task page answers is bare, and never one typed into a field. */
export const isTyping = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

/** The New task row's folder, and the moment a task just made is tinted where it landed. */
export function useNewTaskDraft(
  folder: string | undefined,
  setDraft: (update: (draft: NewTaskDraft) => NewTaskDraft) => void,
  fresh: string | null,
  setFresh: (value: string | null) => void,
): void {
  useEffect(() => setDraft((d) => ({ ...d, folder })), [folder, setDraft]);
  useEffect(() => {
    if (!fresh) return;
    const t = setTimeout(() => setFresh(null), 1600);
    return () => clearTimeout(t);
  }, [fresh, setFresh]);
}

/** A row's `⋯` or a key: the one-task menu a place opens at `at`. Read only, it is refused. */
export function openRowMenu(
  locked: boolean,
  open: (menu: PropertyMenu) => void,
): (row: Row, at: Spot, of?: "status" | "priority") => void {
  return (row, at, of = "status") => {
    if (!locked) open({ of, rows: [row], at });
  };
}

export const leaf = (name: string) => name.slice(name.lastIndexOf("/") + 1);

export interface Row {
  name: string;
  task: Task;
  /** Where the row is placed: the task as it was before a check whose toast is still up. */
  place: Task;
  title: string;
  /** The folder it is in, which is what tells two tasks with one title apart. */
  folder: string;
  /** The project it is in, innermost first: its note's name, status and title. */
  project?: { name: string; project: Project; title: string };
  /** Its frontmatter's tags, drawn as chips. */
  tags: readonly string[];
  /** What the other tasks say of it (#718): its sub-tasks' count, the task it waits on. Never in its file. */
  related: RelationFacts;
}

const NO_RELATIONS: RelationFacts = {};
const NO_TAGS: readonly string[] = [];

/** A row as the order, the groups and the filter read it: where it is placed, not where it is going. */
export type Placed = ViewRow & { row: Row };
export const placed = (r: Row): Placed => ({ name: r.name, title: r.title, project: r.project, task: r.place, row: r });

/* ---- writes ---- */

/** Whether the list says what the page asked for, in the fields the page writes. */
const same = (a: Task | undefined, b: Task) =>
  a?.state === b.state &&
  a.due === b.due &&
  a.priority === b.priority &&
  a.week === b.week &&
  a.day === b.day &&
  a.parent === b.parent &&
  a.blockedBy === b.blockedBy;

/** The listing's tasks with what this page has asked for and the list does not say yet. */
function withPending(tasks: Readonly<Record<string, Task>>, pending: Readonly<Record<string, Task>>): Record<string, Task> {
  const now = nameMap<Record<string, Task>>(tasks);
  for (const [name, task] of Object.entries(pending)) if (now[name]) now[name] = task;
  return now;
}

/**
 * The task as a change will leave it, shown until the list says so. A `null` takes the field out, so
 * it compares equal to the list's; finishing a task says it was finished on `day`, as its log will.
 */
export function changedTask(was: Task, change: TaskChange, day: string): Task {
  const out: Record<string, unknown> = { ...was };
  for (const key of ["state", "due", "priority", "week", "day"] as const) {
    const value = change[key];
    if (value === null) delete out[key];
    else if (value !== undefined) out[key] = value;
  }
  if (change.state && change.state !== was.state) {
    if (change.state === "done") out.doneOn = day;
    else delete out.doneOn;
  }
  return out as unknown as Task;
}

/** A task whose state was just changed by one gesture, until its toast goes. */
interface Settling {
  name: string;
  title: string;
  was: Task;
  to: TaskState;
  /** Dropped on a column (#732): it is already where it went. A row just checked stays where it was. */
  moved?: boolean;
  /** What the toast says it became: *This week* for a task sent there, else the state's name. */
  said?: string;
  /** The answer wrote the state and the week in one plan write, so its Undo puts both back in one. */
  planned?: true;
}

/** The tasks a log line is being typed for (#729), and what had the focus when it was asked. */
export interface Logging {
  rows: readonly Row[];
  from: HTMLElement | null;
}

/** A message at the foot of the window: what a change did, and its Undo. */
interface Notice {
  text: string;
  /** What was done was a move to the trash, which draws the bin. */
  trash?: boolean;
  undo?: () => void;
}

/** A change that did not land: what was not done to which task, why, and the same write again. */
interface Failed {
  lead: string;
  name: string;
  why: string;
  retry(): void;
}

/**
 * Every change these pages make: shown at once, let go of when the list agrees, put back if the write
 * was refused, which the one toast says with *Try again*. A check also holds its row where it was, with
 * an Undo, until its toast goes. **Each write asks the lock here** (#624): a menu, a toast's Undo or a
 * date picker opened before the lock keeps its closures, and the floor is what holds then.
 */
export function useTaskWrites(list: BoardTree) {
  /* What this page has asked for and the list does not say yet, by name. */
  const [pending, setPending] = useState<Record<string, Task>>({});
  const [settling, setSettling] = useState<Settling | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [failed, setFailed] = useState<Failed | null>(null);
  const { weekStart } = usePlanNow();
  /* The tasks as the page has them now, for a move's writes and its Undo made later (#729). */
  const latest = useRef(list);
  latest.current = useMemo(() => ({ ...list, tasks: withPending(list.tasks, pending) }), [list, pending]);
  /* The tasks `L` was pressed on, while their log's line is being typed (#729). */
  const [logging, setLogging] = useState<Logging | null>(null);

  useEffect(() => {
    setPending((had) => {
      const left = Object.entries(had).filter(([name, task]) => !same(list.tasks[name], task));
      return left.length === Object.keys(had).length ? had : Object.fromEntries(left);
    });
  }, [list.tasks]);

  const send = useCallback(async (name: string, want: Task, write: () => Promise<Task | null | undefined>) => {
    if (isLocked()) return refuseLocked() || undefined;
    setPending((had) => ({ ...had, [name]: want }));
    const got = await write();
    setPending((had) => {
      const out = { ...had };
      /* Refused: what the list says is what is true. Accepted: what the server wrote, until the list says so too. */
      if (got) out[name] = got;
      else delete out[name];
      return out;
    });
    return got;
  }, []);
  /* *Try again* of a change that failed: it stays up while the app is locked, which refuses it. */
  const fail = useCallback((lead: string, name: string, why: string, again: () => void) => {
    const retry = () => {
      if (!mayEdit()) return;
      setFailed(null);
      again();
    };
    setFailed({ lead, name, why, retry });
  }, []);
  const write = useCallback(
    (row: Row, next: TaskChange, refused: (said: string) => void) =>
      send(row.name, changedTask(row.task, next, today()), () => setTask(row.name, next, refused)),
    [send],
  );
  const change = useCallback(
    function change(row: Row, next: TaskChange, lead = "Not changed"): Promise<Task | null | undefined> {
      return write(row, next, (why) => fail(lead, row.title, why, () => void change(row, next, lead)));
    },
    [write, fail],
  );
  /* The columns and the groups take a handler that returns nothing; the answer arrives through `pending`. */
  const onChange = useCallback(
    (row: Row, next: TaskChange) => {
      void change(row, next);
    },
    [change],
  );
  /* A week and a day (#720), shown by the rules the server writes them by. */
  const plan = useCallback(
    (row: Row, next: PlanChange) =>
      send(row.name, changedTask(row.task, planChangeFor(row.task, next, weekStart), today()), () => planTask(row.name, next)),
    [send, weekStart],
  );
  /* Out of its week and into Backlog, in one write (#726). */
  const toBacklog = useCallback(
    (row: Row) => {
      const next: TaskChange = { state: "backlog", week: null, day: null };
      return send(row.name, changedTask(row.task, next, today()), () => planTask(row.name, { state: "backlog", week: null }));
    },
    [send],
  );
  /* The Undo of that: the state, the week and the day it had, in one write. */
  const replan = useCallback(
    (name: string, was: Task) => send(name, was, () => planTask(name, planBack(was, weekStart))),
    [send, weekStart],
  );

  /**
   * One of Inbox's four answers (#725): the state and the week in a single plan write, and a row
   * that stays where it was until its toast goes. *This week* sets the week; the other three clear it.
   */
  const answer = useCallback(
    (row: Row, to: TaskState, week: string | null, said?: string) => {
      const next = changedTask(row.task, { state: to, week }, today());
      setSettling((had) => ({
        name: row.name,
        title: row.title,
        was: had?.name === row.name ? had.was : row.task,
        to,
        planned: true,
        ...(said ? { said } : {}),
      }));
      return send(row.name, next, () => planTask(row.name, { state: to, week })).then((got) => {
        if (!got) setSettling((had) => (had?.name === row.name ? null : had));
        return got;
      });
    },
    [send],
  );
  /* A change of state with an Undo: a click on the mark, where the row stays put until the toast
     goes, or a card dropped on a board's column (#732), which is `moved` there at once. */
  const onCheck = useCallback(
    (row: Row, to: TaskState, moved?: boolean) => {
      if (!mayEdit()) return;
      setSettling((had) => ({
        name: row.name,
        title: row.title,
        was: !moved && had?.name === row.name ? had.was : row.task,
        to,
        moved,
      }));
      /* A card that had moved at once goes back, and the toast says where it did not go. */
      void change(row, { state: to }, moved ? `Not moved to ${STATE_LABEL[to]}` : undefined).then((got) => {
        /* Refused: there is nothing to undo, and the task goes back by itself. */
        if (got === undefined) setSettling((had) => (had?.name === row.name ? null : had));
      });
    },
    [change],
  );

  /* One change to several tasks: a write each, and a word at the foot for the ones refused. */
  const changeAll = useCallback(
    async function changeAll(targets: Row[], next: TaskChange): Promise<void> {
      if (!mayEdit()) return;
      if (targets.length === 1) return void change(targets[0]!, next);
      let why = "";
      const got = await Promise.all(targets.map((r) => write(r, next, (said) => (why = said))));
      const left = targets.filter((_, i) => !got[i]);
      if (left.length && why)
        fail("Not changed", `${left.length} of ${targets.length} tasks`, why, () => void changeAll(left, next));
    },
    [change, write, fail],
  );
  /* A project is a line (#719): putting tasks in one writes each one's `project:` line, and no file moves. */
  const moveAll = useCallback(
    async (targets: Row[], project: string | null) => {
      if (!mayEdit()) return;
      const called = project ? (list.titles[project] ?? leaf(project)) : null;
      const moving = targets.filter((r) => (r.project?.name ?? null) !== project);
      const got = await Promise.all(moving.map((r) => setTask(r.name, { project: called, milestone: null })));
      const refused = got.filter((g) => g === undefined).length;
      if (refused) setNotice({ text: `${refused} of ${moving.length} tasks could not be changed. Try again.` });
    },
    [list.titles],
  );
  const trashAll = useCallback(async (targets: Row[], after: () => void) => {
    const got = await Promise.all(targets.map((r) => deleteBoard(r.name, "note")));
    const gone = got.filter((g): g is TrashEntry => !!g);
    after();
    setNotice({
      text:
        gone.length === targets.length
          ? `Moved ${gone.length === 1 ? "1 task" : `${gone.length} tasks`} to the trash`
          : `Moved ${gone.length} of ${targets.length} tasks to the trash; the rest were refused`,
      trash: true,
      undo: gone.length ? () => void Promise.all(gone.map((e) => restoreFromTrash(e.id))) : undefined,
    });
  }, []);
  const landed = useCallback((name: string, task: Task) => setPending((had) => ({ ...had, [name]: task })), []);

  /**
   * A key or a drag that moves tasks (#729): its writes, shown at once, and **one Undo for all of
   * them**, however many. One task of Inbox brought into the week is Inbox's own answer (#725), which
   * keeps its row where it was until the toast goes. A refusal is said at the foot, and writes nothing.
   */
  const move = useCallback(
    async (verdict: Verdict | null, held: readonly Row[] = []): Promise<void> => {
      if (!verdict || !mayEdit()) return;
      setSettling(null);
      if (isRefused(verdict)) return setNotice({ text: verdict.refused });
      const [first, ...rest] = verdict.writes;
      const one = held.find((r) => r.name === first?.name);
      if (!rest.length && one?.task.state === "inbox" && first?.kind === "plan" && first.change.week && !first.change.day)
        return void answer(one, "todo", first.change.week, "This week");
      setNotice(null);
      const moved = await runMove(verdict.writes, {
        weekStart,
        task: (name) => latest.current.tasks[name],
        join: (name) => latest.current.joins[name],
        plan: (name, next) => {
          const was = latest.current.tasks[name]!;
          const shown: TaskChange = { ...planChangeFor(was, next, weekStart), ...(next.state ? { state: next.state } : {}) };
          return send(name, changedTask(was, shown, today()), () => planTask(name, next)).then((got) => got ?? undefined);
        },
        project: async (name, change) => (await setTask(name, change)) !== undefined,
        parent: async (name, parent) => {
          const got = await setTaskRelation(name, "parent", parent);
          if ("error" in got) return got.error;
          landed(name, got.task);
          return null;
        },
      });
      const text = movedWords(verdict.said, moved, verdict.writes.length);
      if (!moved.done) return setNotice({ text });
      const undo = () => void moved.undo().then((left) => left && setNotice({ text: leftWords(left) }));
      setNotice({ text, undo: () => void (mayEdit() && undo()) });
    },
    [answer, send, landed, weekStart],
  );

  return {
    move,
    logging,
    setLogging,
    pending,
    settling,
    setSettling,
    notice,
    setNotice,
    failed,
    setFailed,
    change,
    onChange,
    plan,
    toBacklog,
    replan,
    answer,
    onCheck,
    changeAll,
    moveAll,
    trashAll,
    landed,
  };
}

export type TaskWrites = ReturnType<typeof useTaskWrites>;

/* ---- rows ---- */

/** Every task the page lists and the tag filter keeps, as a row: the listing's, with what is on its way. */
export function useTaskRows(list: BoardTree, writes: TaskWrites, tagFilter: TagFilter) {
  const { pending, settling } = writes;
  /* Every project, and what each is called — the filter's values and the rows' chips. A task is in the
     one its `project:` line names, wherever its file is (#719). */
  const { owners, choices: projects } = useProjects(list.projects, list.titles);
  /* The parents' counts and the blocked rows, from every task as this page has it — what it asked
     for included — whatever the filters show. */
  const related = useMemo(() => relationFacts(withPending(list.tasks, pending)), [list.tasks, pending]);
  const allRows = useMemo(() => {
    const listed = new Set(list.notes);
    return Object.entries(withPending(list.tasks, pending))
      .filter(([name]) => listed.has(name) && tagMatches(tagFilter, list.tags[name]))
      .map(([name, task]): Row => {
        const owner = memberOf(list.joins[name], owners);
        const project =
          owner && list.projects[owner]
            ? { name: owner, project: list.projects[owner]!, title: list.titles[owner] ?? leaf(owner) }
            : undefined;
        const place = settling?.name === name && !settling.moved ? settling.was : task;
        const tags = list.tags[name] ?? NO_TAGS;
        const title = list.titles[name] ?? leaf(name);
        return { name, task, place, title, folder: folderOf(name), project, tags, related: related.get(name) ?? NO_RELATIONS };
      });
  }, [list.notes, list.tasks, list.titles, list.projects, list.joins, list.tags, owners, tagFilter, pending, settling, related]);
  const byName = useMemo(() => new Map(allRows.map((r) => [r.name, r])), [allRows]);
  return { allRows, byName, projects };
}

/* ---- the selection ---- */

/** The order the tasks are drawn in; a board's is only known when it is asked for (#732). */
type Walk = readonly string[] | (() => readonly string[]);
const namesIn = (walk: Walk): readonly string[] => (typeof walk === "function" ? walk() : walk);

/** The selected tasks among `rows`, and what a key or the bar acts on. `walk` is the order the rows are drawn in. */
export function useRowSelection(rows: readonly Row[], walk: Walk, byName: ReadonlyMap<string, Row>, locked: boolean) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  /* The one a Shift-click runs from. */
  const anchor = useRef<string | null>(null);
  /* A task that left the list leaves the selection. */
  useEffect(() => {
    setSelected((had) => {
      const left = [...had].filter((n) => rows.some((r) => r.name === n));
      return left.length === had.size ? had : new Set(left);
    });
  }, [rows]);
  /* What a key or the bar acts on: the selection, or else the row that has the focus. */
  const targetsFor = useCallback(
    (at: string | null): Row[] => {
      const names = selected.size ? [...selected] : at ? [at] : [];
      return names.map((n) => byName.get(n)).filter((r): r is Row => !!r);
    },
    [selected, byName],
  );
  /* Ctrl/Cmd-click adds a row to the selection or takes it out; Shift-click selects the run from the last one. */
  const pick = useCallback(
    (name: string, range: boolean) => {
      if (locked) return;
      const names = namesIn(walk);
      setSelected((had) => {
        const next = new Set(had);
        const from = anchor.current ? names.indexOf(anchor.current) : -1;
        const to = names.indexOf(name);
        if (range && from >= 0 && to >= 0) {
          for (const n of names.slice(Math.min(from, to), Math.max(from, to) + 1)) next.add(n);
        } else if (next.has(name)) next.delete(name);
        else next.add(name);
        return next;
      });
      if (!range) anchor.current = name;
    },
    [locked, walk],
  );
  const clear = useCallback(() => setSelected(new Set()), []);
  return { selected, setSelected, anchor, targetsFor, pick, clear };
}

export type RowSelection = ReturnType<typeof useRowSelection>;

/* ---- the focus ---- */

/** A row of the list, or a card of the board (#732). */
const TASK = "[data-dag-task-row], [data-dag-task-card]";

/** The task a row or a card is about, from anything inside it. */
export const taskAt = (target: EventTarget): string | null => {
  const el = (target as Element).closest?.(TASK);
  return el?.getAttribute("data-dag-task-row") ?? el?.getAttribute("data-dag-task-card") ?? null;
};

/** A drawn list of rows: its `data-dag-tasks-rows` key and its rows' names, in order. */
export interface RowList {
  key: string;
  names: readonly string[];
}

/**
 * Where the focus is among the rows of a page whose long lists draw only what is in view: the row it
 * is on, kept drawn wherever the list is scrolled; one asked for before it was drawn; and a row's
 * height, measured off one that is.
 */
export function useRowFocus() {
  const [focused, setFocused] = useState<string | null>(null);
  const want = useRef<string | null>(null);
  const [height, setHeight] = useState(36);
  const within = {
    onFocus: (e: FocusEvent) => setFocused(taskAt(e.target)),
    onBlur: () => setFocused(null),
  };
  /** Focus a row, drawn or not: one a long list has not drawn is scrolled to, and focused once it is. */
  const focusRow = (name: string | undefined, lists: readonly RowList[]) => {
    if (!name) return;
    const el = document.querySelector<HTMLElement>(`[data-dag-task-open="${CSS.escape(name)}"]`);
    if (el) return el.focus();
    const list = lists.find((l) => l.names.includes(name));
    const box = list && document.querySelector<HTMLElement>(`[data-dag-tasks-rows="${CSS.escape(list.key)}"]`);
    const scroller = box?.closest<HTMLElement>("[data-dag-tasks-scroller]");
    if (!list || !box || !scroller) return;
    want.current = name;
    const row = box.getBoundingClientRect().top - scroller.getBoundingClientRect().top + list.names.indexOf(name) * height;
    scroller.scrollTop += row - scroller.clientHeight / 2;
  };
  return { focused, setFocused, want, height, setHeight, within, focusRow };
}

/* ---- the keys ---- */

export interface ListKeys {
  /** The tasks the keys walk, in the order they are drawn. */
  walk: Walk;
  /** On a board (#732), the card Left or Right goes to; absent on a list. */
  across?(at: string, by: 1 | -1): string | undefined;
  locked: boolean;
  selection: RowSelection;
  writes: TaskWrites;
  focus(name: string | undefined): void;
  /** Escape: lets go of what is held; says whether there was anything. */
  letGo(): boolean;
  /** `at` is the task whose key asked for the menu; absent for the selection's bar. */
  menuFor(of: PropertyMenu["of"], targets: Row[], el: Element | null, at?: string): void;
}

/** Space is the leader's: nothing here hears it or the key after it. */
export function leaderTakes(key: string, leader: { current: boolean }): boolean {
  if (key === " ") {
    leader.current = !leader.current;
    return true;
  }
  const was = leader.current;
  leader.current = false;
  return was;
}

const STEP: Readonly<Record<string, 1 | -1>> = { ArrowDown: 1, j: 1, ArrowUp: -1, k: -1 };
const SIDE: Readonly<Record<string, 1 | -1>> = { ArrowRight: 1, ArrowLeft: -1 };
/** `W` and `T` (#729): the two moves a key makes, which its drag makes too (`taskMoves.ts`). */
const MOVE_KEY: Readonly<Record<string, typeof weekToggle>> = { w: weekToggle, t: dayToggle };
const MENU_KEY: Readonly<Record<string, PropertyMenu["of"]>> = { s: "status", p: "priority", d: "due", m: "project" };

/** Where an arrow, J or K goes from `at`: along the walk, or on a board across its columns. `null` for another key. */
function arrowTo(k: ListKeys, key: string, at: string | null): { to: string | undefined } | null {
  const side = SIDE[key];
  if (side) return k.across && at ? { to: k.across(at, side) } : null;
  const step = STEP[key];
  if (!step) return null;
  const walk = namesIn(k.walk);
  const i = at ? walk.indexOf(at) : -1;
  return { to: walk[i < 0 ? (step > 0 ? 0 : walk.length - 1) : Math.max(0, Math.min(walk.length - 1, i + step))] };
}

/** J, K and the arrows walk the tasks; with Shift they select as they go. */
function moveTo(k: ListKeys, at: string | null, next: string | undefined, extend: boolean) {
  if (extend && next && !k.locked)
    k.selection.setSelected((had) => {
      const out = new Set(had);
      if (at) out.add(at);
      out.add(next);
      return out;
    });
  if (!extend) k.selection.anchor.current = next ?? null;
  k.focus(next);
}

/** Ctrl+Enter: one task is checked, with its Undo; several are all finished, or all reopened. */
function check(k: ListKeys, at: string | null) {
  if (k.locked) return void refuseLocked();
  finishOrReopen(k.writes, k.selection.targetsFor(at));
}

/** Where a menu opened by a key goes: under the row's priority for `P`, its title otherwise, or the whole card. */
function anchorOf(target: EventTarget, of: PropertyMenu["of"]): Element | null {
  const task = (target as Element).closest(TASK);
  if (!task?.matches("[data-dag-task-row]")) return task;
  return task.querySelector(of === "priority" ? "[data-dag-task-priority]" : "[data-dag-task-open]") ?? task;
}

export function finishOrReopen(writes: TaskWrites, targets: Row[]): void {
  if (targets.length === 1) writes.onCheck(targets[0]!, toggledState(targets[0]!.task.state));
  else if (targets.length)
    void writes.changeAll(targets, { state: targets.every((r) => finished(r.task.state)) ? "todo" : "done" });
}

/** A row that moved is a new element, and one that left is gone: the focus stays on it, or goes to the one beside. */
function keepFocus(walk: readonly string[], at: string) {
  const i = walk.indexOf(at);
  const near = [at, ...walk.slice(i + 1), ...walk.slice(0, Math.max(0, i)).reverse()];
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (document.activeElement && document.activeElement !== document.body) return;
      for (const name of near) {
        const el = document.querySelector<HTMLElement>(`[data-dag-task-open="${CSS.escape(name)}"]`);
        if (el) return el.focus();
      }
    }),
  );
}

/** `W` or `T` on the selection, or else on the row in hand (#729). */
function moveKey(k: ListKeys, toggle: typeof weekToggle, at: string | null, now: PlanNow) {
  if (k.locked) return void refuseLocked();
  const targets = k.selection.targetsFor(at);
  if (!targets.length) return;
  void k.writes.move(toggle(targets, now), targets);
  if (at) keepFocus(namesIn(k.walk), at);
}

/** `L`: the log's line, typed for the selection or the row in hand (#729). */
export function askLog(writes: TaskWrites, locked: boolean, targets: readonly Row[], at?: HTMLElement | null): void {
  if (locked) return void refuseLocked();
  const from = at ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
  if (targets.length) writes.setLogging({ rows: targets, from });
}

/** Escape, S, W, T, P, D, M, L and X, bare. */
function bareKey(k: ListKeys, e: KeyboardEvent, key: string, at: string | null, now: PlanNow) {
  if (key === "Escape") {
    /* Only when the press is for the selection: a tooltip, a dialog or a drawer has it first (`ui/escape.ts`). */
    if (escapeFor(e, "selection") && k.letGo()) e.preventDefault();
    return;
  }
  const toggle = MOVE_KEY[key];
  const of = MENU_KEY[key];
  if (toggle) {
    e.preventDefault();
    moveKey(k, toggle, at, now);
  } else if (key === "l") {
    e.preventDefault();
    askLog(k.writes, k.locked, k.selection.targetsFor(at));
  } else if (of) {
    e.preventDefault();
    k.menuFor(of, k.selection.targetsFor(at), anchorOf(e.target, of), at ?? undefined);
  } else if (key === "x" && at) {
    e.preventDefault();
    k.selection.pick(at, false);
  }
}

/**
 * The keys, while a row of a list or a card of a board holds the focus (`TASK_KEYS`): J/K or the
 * arrows walk them (with Shift, selecting as they go), and on a board Left and Right cross to the
 * next column; X selects, Ctrl+Enter checks, S, P, D and M open the status, priority, date and
 * project menus — whose own keys (`1`–`7`, `1`–`4` and `0`) pick — W puts a task into the week or
 * out, T picks it for today or puts it back, L adds a line to its log, and Escape lets go. With a
 * selection each acts on all of it. Enter is the title's own: it opens.
 * Space is the leader's.
 */
export function useListKeys(k: ListKeys) {
  const leader = useRef(false);
  const now = usePlanNow();
  return (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.altKey || e.metaKey || isTyping(e.target) || leaderTakes(e.key, leader)) return;
    const at = taskAt(e.target);
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const arrow = e.ctrlKey ? null : arrowTo(k, key, at);
    if (arrow) {
      e.preventDefault();
      moveTo(k, at, arrow.to, e.shiftKey);
    } else if (key === "Enter" && e.ctrlKey) {
      e.preventDefault();
      check(k, at);
    } else if (!(e.ctrlKey || e.shiftKey || e.repeat)) bareKey(k, e, key, at, now);
  };
}

interface PageKeys {
  /** The New task row's field, where there is one to type into: `N` goes there. */
  field?: RefObject<HTMLInputElement | null>;
  /** `C`, and `N` with nowhere to type: the New task dialog. */
  ask(): void;
  /** `N` on a board, which types into a column (#732); `loose` is from nowhere in particular. */
  add?(loose: boolean): void;
  /** What `ask` makes where it is not a task: find and run offers no *New task in this place* there. */
  makes?: "project";
  /** J or K from nowhere in particular. Absent on a page with no list to walk. */
  first?(): void;
  letGo(): boolean;
  /** The page is kept behind another tab: its keys are not heard. */
  off?: boolean;
}

/** Keys that are not for the page: typed into a field, or aimed at a menu or a dialog. */
const elsewhere = (e: globalThis.KeyboardEvent): boolean =>
  e.defaultPrevented || isTyping(e.target) || !!(e.target as Element | null)?.closest?.("[role=menu], [data-dag-dialog]");

/** `N` makes a place to type in: the New task row, else a board's column, else the dialog. */
function typeNew(p: PageKeys, loose: boolean) {
  if (p.field) p.field.current?.focus();
  else if (p.add) p.add(loose);
  else p.ask();
}

function pageKey(p: PageKeys, e: globalThis.KeyboardEvent) {
  const key = e.key.toLowerCase();
  const loose = e.target === document.body || e.target === document.documentElement;
  if (key === "c" || key === "n") {
    e.preventDefault();
    if (key === "n") typeNew(p, loose);
    else p.ask();
  } else if (loose && (key === "j" || key === "k") && p.first) {
    e.preventDefault();
    p.first();
  } else if (loose && key === "escape" && escapeFor(e, "selection") && p.letGo()) {
    e.preventDefault();
  }
}

/**
 * The page's keys, from anywhere on it: `N` puts the caret in the New task row (on a board, in a
 * column's box), `C` opens the dialog,
 * J or K goes to the first row and Escape lets go — bare keys, never one typed into a field, aimed at
 * a menu or a dialog, or after the leader.
 */
export function usePageKeys(p: PageKeys) {
  const now = useRef(p);
  now.current = p;
  useNewTaskCommand(now);
  /* Listening from the commit, not after the paint: a passive effect can run a frame after the page
     is drawn, and a key pressed on a page already drawn — N the moment a board appears — was lost (#993). */
  useLayoutEffect(() => {
    const leader = { current: false };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (now.current.off) return;
      if (elsewhere(e)) leader.current = false;
      else if (!leaderTakes(e.key, leader) && !(e.ctrlKey || e.metaKey || e.altKey || e.repeat)) pageKey(now.current, e);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);
}

/* ---- what a page's rows are drawn with ---- */

/** How long a task just made is tinted where it landed. */
const FRESH_MS = 1600;

/** The task just made on a page, tinted for a moment, and what making one does: opens it, or tints it. */
export function useMadeTask(onOpen: (name: string) => void) {
  const [fresh, setFresh] = useState<string | null>(null);
  useEffect(() => {
    if (!fresh) return;
    const t = setTimeout(() => setFresh(null), FRESH_MS);
    return () => clearTimeout(t);
  }, [fresh]);
  const onMade = (name: string, open: boolean) => (open ? onOpen(name) : setFresh(name));
  return { fresh, onMade };
}

/** A row's own menu, asked for from the row: its state's, or its priority's. None while read only. */
export const rowMenu =
  (locked: boolean, open: (menu: { of: "status" | "priority"; rows: Row[]; at: Spot }) => void) =>
  (row: Row, at: Spot, of: "status" | "priority" = "status") => {
    if (!locked) open({ of, rows: [row], at });
  };

/** What every row of a page of tasks is drawn with, beside what that page adds to its own. */
export const pageRow = (
  row: Row,
  page: {
    locked: boolean;
    writes: TaskWrites;
    selection: ReturnType<typeof useRowSelection>;
    fresh: string | null;
    onOpen(name: string): void;
    onMenu(row: Row, at: Spot, of?: "status" | "priority"): void;
  },
) => ({
  row,
  onOpen: page.onOpen,
  onCheck: page.locked ? undefined : page.writes.onCheck,
  onMenu: page.onMenu,
  onPick: page.locked ? undefined : page.selection.pick,
  selected: page.selection.selected.has(row.name),
  fresh: page.fresh === row.name,
  moreTip: "More",
});

/* ---- menus ---- */

/** A menu over one property of some tasks. */
export interface PropertyMenu {
  of: "status" | "priority" | "due" | "project";
  rows: Row[];
  at: Spot;
}

interface PropertyContext {
  writes: TaskWrites;
  projects: ReturnType<typeof useProjects>["choices"];
  /** *Make a sub-task of…* or *Blocked by…* (#718). */
  relate(r: { relation: Relation; row: Row }): void;
  /** *Pick a date…*: the browser's own picker. */
  pickDate(rows: Row[]): void;
  /** What a state picked does, where the place has more to say than the write. */
  setState?(rows: Row[], state: TaskState): void;
  /** After a pick has been written: a board follows the card it moved (#732). */
  picked?(): void;
  /** *Hand to*, *Take back*, *Send back…* for one task (#733), `useTaskPickers`' `handing`. */
  hand?(row: Row): MenuRow[];
}

function stateRows(rows: Row[], c: PropertyContext): MenuRow[] {
  const one = rows.length === 1 ? rows[0]! : null;
  const states = statusRows(one?.task.state ?? null, (state) => {
    const targets = rows.filter((r) => r.task.state !== state);
    if (targets.length) {
      if (c.setState) c.setState(targets, state);
      else void c.writes.changeAll(targets, { state });
    }
    c.picked?.();
  });
  /* One task's menu also says how it stands to the others (#718). */
  if (!one) return states;
  /* *Turn into* (#721), under the relations of one task's menu. */
  return [
    ...states,
    ...relationRows((relation) => c.relate({ relation, row: one })),
    ...turnRows((to) => void turnFile(one.name, to)),
    ...(c.hand?.(one) ?? []),
  ];
}

export function propertyRows(m: PropertyMenu, c: PropertyContext): MenuRow[] {
  const one = m.rows.length === 1 ? m.rows[0]! : null;
  switch (m.of) {
    case "status":
      return stateRows(m.rows, c);
    case "priority":
      return priorityRows(one ? (one.task.priority ?? null) : ("\u0000" as Priority), (priority) => {
        const targets = m.rows.filter((r) => (r.task.priority ?? null) !== priority);
        if (targets.length) void c.writes.changeAll(targets, { priority });
        c.picked?.();
      });
    case "due":
      return dueRows(
        one?.task.due ?? null,
        (due) => {
          void c.writes.changeAll(m.rows, { due });
          c.picked?.();
        },
        () => c.pickDate(m.rows),
      );
    case "project":
      return projectRows(c.projects, one ? (one.project?.name ?? null) : "\u0000", (name) => {
        void c.writes.moveAll(m.rows, name);
        c.picked?.();
      });
  }
}

const PROPERTY_WORD: Readonly<Record<PropertyMenu["of"], string>> = {
  status: "status",
  priority: "priority",
  due: "due date",
  project: "project",
};

export const propertyLabel = (m: PropertyMenu): string =>
  m.rows.length === 1 ? `${m.rows[0]!.title}: ${PROPERTY_WORD[m.of]}` : `${m.rows.length} tasks: ${PROPERTY_WORD[m.of]}`;

/** What the relation picker is up for: one row's line, or several tasks put under one (#729). */
interface Relating {
  relation: Relation;
  row: Row;
  /** More than one: every one is made a sub-task of the one picked, with one Undo. */
  rows?: readonly Row[];
}

/** *Make a sub-task of…* or *Blocked by…*: the picker, and its write (#718). */
function RelationPicker({
  relating: { relation, row, rows },
  list,
  writes,
  onClose,
}: {
  relating: Relating;
  list: BoardTree;
  writes: TaskWrites;
  onClose(): void;
}) {
  const now = usePlanNow();
  const held = rows && rows.length > 1 ? rows : null;
  const choices = useMemo(
    () =>
      Object.entries(list.tasks)
        .filter(([name]) => !held?.some((h) => h.name === name))
        .map(([name, task]) => ({ name, task, title: list.titles[name] ?? leaf(name) })),
    [list.tasks, list.titles, held],
  );
  /* Several: what dropping them on that task would do, writes and refusals alike. */
  const under = async (other: number | null): Promise<RelationRefused | null> => {
    const parent = choices.find((c) => c.task.number === other);
    const verdict = parent ? dropOf(held!, { kind: "task", ...parent }, now, list.tasks) : null;
    if (verdict && isRefused(verdict)) return { error: verdict.refused, choice: true };
    void writes.move(verdict, held!);
    return null;
  };
  return (
    <TaskPicker
      relation={relation}
      of={held ? { name: row.name, title: `${held.length} tasks` } : row}
      now={held ? null : (row.task[relation] ?? null)}
      choices={choices}
      onPick={
        held
          ? under
          : async (other) => {
              const got = await setTaskRelation(row.name, relation, other);
              if ("error" in got) return got;
              writes.landed(row.name, got.task);
              return null;
            }
      }
      onClose={onClose}
    />
  );
}

/** The toast at the foot: a check with its Undo, else what the last change to several tasks did. */
function TaskToasts({ writes, byName }: { writes: TaskWrites; byName: ReadonlyMap<string, Row> }) {
  const { settling, setSettling, notice, setNotice } = writes;
  const undo = () => {
    if (!settling) return;
    const row = byName.get(settling.name);
    setSettling(null);
    if (!row) return;
    if (settling.planned) void writes.replan(settling.name, settling.was);
    else writes.onChange(row, { state: settling.was.state });
  };
  if (settling)
    return (
      <Toast
        icon={settling.to === "done" ? CircleCheck : Circle}
        timeout={SETTLE_MS}
        renew={settling}
        onTimeout={() => setSettling(null)}
        onDismiss={() => setSettling(null)}
        title={`${settling.said ?? STATE_LABEL[settling.to]}: ${settling.title}`}
        data-dag-task-toast={settling.name}
        actions={
          <Button size="sm" data-dag-task-undo="" onClick={undo}>
            Undo
          </Button>
        }
      >
        <ToastWords>{`${settling.said ?? STATE_LABEL[settling.to]}: `}</ToastWords>
        <ToastName text={settling.title} />
      </Toast>
    );
  if (!notice) return null;
  return (
    <Toast
      icon={notice.trash ? Trash2 : notice.undo ? CircleCheck : CircleAlert}
      timeout={SETTLE_MS}
      renew={notice}
      onTimeout={() => setNotice(null)}
      onDismiss={() => setNotice(null)}
      title={notice.text}
      data-dag-tasks-notice=""
      actions={
        notice.undo ? (
          <Button
            size="sm"
            data-dag-tasks-notice-undo=""
            onClick={() => {
              notice.undo?.();
              setNotice(null);
            }}
          >
            Undo
          </Button>
        ) : undefined
      }
    >
      <ToastWords>{notice.text}</ToastWords>
    </Toast>
  );
}

/** The date picker and the relation picker a task menu leads to, and what opens each. */
export function useTaskPickers(writes: TaskWrites) {
  const date = useRef<HTMLInputElement>(null);
  const [dating, setDating] = useState<Row[]>([]);
  const [relating, setRelating] = useState<Relating | null>(null);
  const pickDate = (rows: Row[]) => {
    setDating(rows);
    showDatePicker(date.current);
  };
  const dated = (due: string) => {
    if (due && dating.length) void writes.changeAll(dating, { due });
    setDating([]);
  };
  /* Handing a task over (#733): its menu's rows, the line *Send back…* asks for, and what was refused. */
  const hand = useHand();
  const [sending, setSending] = useState<Row | null>(null);
  const [handSaid, setHandSaid] = useState<string | null>(null);
  const handing = (row: Row): MenuRow[] =>
    handRows(row.task, {
      assistant: hand.assistant,
      ready: hand.ready,
      hand: () => void hand.hand(row.name).then(setHandSaid),
      takeBack: () => void hand.takeBack(row.name).then(setHandSaid),
      sendBack: () => setSending(row),
      showChat: () => void hand.showChat(row.name).then(setHandSaid),
    });
  return {
    date,
    dated,
    pickDate,
    relating,
    relate: setRelating,
    handing,
    sending,
    send: setSending,
    sendBack: hand.sendBack,
    handSaid,
    setHandSaid,
  };
}

/** A menu a task page holds up: where it is, and — over a task's property — the rows it is for. */
interface UpMenu {
  of: string;
  at: Spot;
  rows?: readonly Row[];
  from?: HTMLElement;
}

/** What stands over a task page: the selection's bar, the menu that is up, the pickers, the New task dialog and the toast. */
export function TaskLayers<M extends UpMenu>({
  list,
  writes,
  byName,
  projects,
  selection,
  bulk,
  menu,
  menuRows,
  menuLabel,
  onMenuClose,
  pickers,
  menuFor,
  dialog,
  onMade,
  split,
  quiet = false,
}: {
  list: BoardTree;
  writes: TaskWrites;
  byName: ReadonlyMap<string, Row>;
  projects: ReturnType<typeof useProjects>["choices"];
  selection: RowSelection;
  /** Whether the selection's bar may be drawn: a list, not read only. */
  bulk: boolean;
  /** The menu that is up, as the page holds it, and how it is drawn. */
  menu: M | null;
  menuRows(m: M): MenuRow[];
  menuLabel(m: M): string;
  onMenuClose(): void;
  pickers: ReturnType<typeof useTaskPickers>;
  menuFor: ListKeys["menuFor"];
  /** The New task dialog, while it is up. */
  dialog: { draft: NewTaskDraft; onClose(): void } | null;
  onMade(name: string, open: boolean): void;
  /** The page's split (#727), for find and run's rows that open a task as a page or close it. */
  split?: Split;
  /** The calendar (#747): what stands over a task, without a task page's own rows and drag. */
  quiet?: boolean;
}) {
  const locked = useLocked();
  useTaskCommands({ byName, selection, writes, locked, menuFor, relate: pickers.relate, split }, quiet);
  useTaskDrag({ list, byName, selection, writes, locked }, quiet);
  return (
    <>
      {selection.selected.size && bulk ? (
        <BulkBar
          count={selection.selected.size}
          onClear={selection.clear}
          onAction={(a, el) => {
            const targets = selection.targetsFor(null);
            if (a === "trash") void writes.trashAll(targets, selection.clear);
            else menuFor(a, targets, el);
          }}
        />
      ) : null}
      {menu ? (
        <TasksMenu
          at={menu.at}
          label={menuLabel(menu)}
          data={{ "data-dag-task-menu": menu.rows?.length === 1 ? menu.rows[0]!.name : menu.of }}
          onClose={onMenuClose}
          opener={menu.from}
          rows={menuRows(menu)}
        />
      ) : null}
      {pickers.relating ? (
        <RelationPicker relating={pickers.relating} list={list} writes={writes} onClose={() => pickers.relate(null)} />
      ) : null}
      {pickers.sending ? (
        <SendBack
          title={pickers.sending.title}
          onSend={(line) => pickers.sendBack(pickers.sending!.name, line)}
          onClose={() => pickers.send(null)}
        />
      ) : null}
      {pickers.handSaid ? <HandNotice text={pickers.handSaid} onDone={() => pickers.setHandSaid(null)} /> : null}
      <input
        ref={pickers.date}
        type="date"
        className="dag-tasks-pills__date"
        tabIndex={-1}
        aria-hidden="true"
        value=""
        onChange={(e) => pickers.dated(e.target.value)}
      />
      {dialog ? (
        <NewTaskDialog initial={{ ...dialog.draft, title: "" }} projects={projects} onClose={dialog.onClose} onMade={onMade} />
      ) : null}
      {writes.logging ? <TaskLogLine writes={writes} /> : null}
      {writes.failed ? (
        <NotDoneToast
          icon={CircleAlert}
          lead={writes.failed.lead}
          name={writes.failed.name}
          why={writes.failed.why}
          data={{ "data-dag-task-refused": "" }}
          retryData={{ "data-dag-task-retry": "" }}
          onRetry={writes.failed.retry}
          onDismiss={() => writes.setFailed(null)}
        />
      ) : null}
      <TaskToasts writes={writes} byName={byName} />
    </>
  );
}

/** The menu a property's key or bar button opens, anchored under what asked. Read only: said, not opened. */
export const propertyMenus =
  (locked: boolean, open: (m: PropertyMenu) => void): ListKeys["menuFor"] =>
  (of, targets, el) => {
    if (locked) return void refuseLocked();
    if (targets.length && el) open({ of, rows: targets, at: under(el) });
  };
