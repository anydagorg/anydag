import { useEffect, useMemo, useRef, useState, type RefObject } from "react";

import { addDays, step, type CalLayout, type CalView, type LayoutRange } from "@/calendar/model";
import type { PlanNow } from "@/note/plan";
import { refuseLocked } from "@/settings/lock";

import { CAL_KEYS } from "./calendarKeys";
import {
  calKey,
  calToggle,
  isMove,
  nameOf,
  titleOf,
  taskIn,
  type CalChange,
  type CalHeld,
  type CalVerdict,
  type MoveKey,
} from "./calendarMoves";
import { useCommands, type RunCommand } from "./commands";
import { escapeFor } from "./escape";
import { useTabActive } from "./tabs/keep";
import { TASK_KEYS } from "./taskKeys";
import { askLog, finishOrReopen, isTyping, leaderTakes, type PropertyMenu, type Row, type TaskWrites } from "./taskList";
import { under } from "./TasksMenu";
import type { CalendarMoves } from "./useCalendarMoves";

/**
 * **The calendar's keys** (#747, decision C5.0), from the table in `calendarKeys.ts`: one day and one
 * row in hand, walked with the arrows; `Shift` with an arrow moves what is in hand; `1` `2` `3`, `H`,
 * `[` `]` `.` change the range. Bare keys, answered only when nothing is being typed into, aimed at
 * no menu or dialog, and not after the leader. On a task every key of `TASK_KEYS` means what it means
 * in Tasks: `W` `T` `S` `P` `D` `M` `L` and `Ctrl/⌘ Enter`, which is why the ranges are digits.
 *
 * What a key *does* to the thing in hand is `calendarMoves.ts`'s — the same answer its drag gets —
 * and every command is also a row of find and run, for the thing that last had the focus.
 *
 * The day and the row in hand are the focus itself: a day is its heading's button (`data-dag-cal-day-open`)
 * or, where it has none, the element that stands for it (`data-dag-cal-anchor`); a row is anything
 * that says what it is in `data-dag-cal-hand`.
 */

const HAND = "[data-dag-cal-hand]";
const SIDE = "[data-dag-cal-side]";
/** What is a menu, a dialog or a field: a key aimed at one is its own. */
const OTHERS = '[role="menu"],[role="dialog"],[role="listbox"],[role="tooltip"],[data-dag-dialog],[aria-modal="true"]';
/** The page's own header: its controls are the keyboard's for arrows, and the page's for the rest. */
const HEADER = "[data-dag-pageheader]";

/** What the keys are heard against. */
export interface CalendarKeys {
  main: RefObject<HTMLElement | null>;
  view: CalView;
  /** The day the range is around. */
  day: string;
  first: string;
  last: string;
  layout: CalLayout | undefined;
  now: PlanNow;
  held: ReadonlyMap<string, CalHeld>;
  locked: boolean;
  /** The plan's side, when one is drawn: its week and the first day of it. */
  side?: { week: string; first: string };
  onGo(next: { view?: CalView; day?: string | null }): void;
  onLayout(range: LayoutRange, layout: CalLayout): void;
  moves: CalendarMoves;
  /** The tasks of the page as Tasks holds them, and the writes and menus of a task's keys. */
  byName: ReadonlyMap<string, Row>;
  writes: TaskWrites;
  menuFor(of: PropertyMenu["of"], targets: Row[], el: Element | null): void;
}

/** The day an element is drawn in: a cell, a list's day, an hour's column. */
const dayOfEl = (el: Element | null): string | undefined => {
  const at = el?.closest<HTMLElement>("[data-dag-cal-day],[data-dag-cal-hrs-column],[data-dag-cal-hrs-cell]");
  return at?.dataset.dagCalDay ?? at?.dataset.dagCalHrsColumn ?? at?.dataset.dagCalHrsCell;
};

const handKey = (el: Element | null): string | undefined => el?.closest<HTMLElement>(HAND)?.dataset.dagCalHand;

/**
 * Call `find` each frame until it answers, a second at most, and give what it found the focus. A
 * thing that has only just moved is drawn a frame or two after the write: `last` is where the focus
 * goes when it is not, rather than at once.
 */
function focusSoon(find: () => HTMLElement | null | undefined, tries = 60, last?: () => HTMLElement | null | undefined): void {
  const go = (left: number) => {
    const el = find() ?? (left === 0 ? last?.() : undefined);
    if (el?.isConnected) return el.focus();
    if (left > 0) requestAnimationFrame(() => go(left - 1));
  };
  requestAnimationFrame(() => go(tries));
}

/** The keys of a move, by what is pressed with the arrows. */
const MOVE: Readonly<Record<string, MoveKey>> = {
  ArrowLeft: "earlier",
  ArrowRight: "later",
  ArrowUp: "quarterEarlier",
  ArrowDown: "quarterLater",
};
const END: Readonly<Record<string, MoveKey>> = { ArrowUp: "endEarlier", ArrowDown: "endLater" };

/** The day a change leaves a thing on, or `side` when it goes back there, or none when it stays where it is. */
function whereAfter(change: CalChange, day: string, by: number): string | "side" | null {
  switch (change.kind) {
    case "plan":
      return change.change.day ?? (change.change.day === null ? "side" : null);
    case "project":
      return change.to;
    case "event":
    case "dates":
      return by ? addDays(day, by) : day;
  }
}

/** The answer's own words when a key cannot do what it asks. */
const whyNot = (v: CalVerdict): string | undefined => (v && !isMove(v) ? v.refused : undefined);

export function useCalendarKeys(k: CalendarKeys): void {
  const live = useTabActive();
  const latest = useRef(k);
  latest.current = k;
  /* The thing that last had the focus, for find and run, which takes it. */
  const [hand, setHand] = useState<string | null>(null);
  const [lastDay, setLastDay] = useState<string | null>(null);
  const walked = useRef<string | null>(null);

  /* -- where things are on the page ------------------------------------------------------------ */

  const q = () => {
    const main = latest.current.main.current;
    const all = (sel: string) => (main ? [...main.querySelectorAll<HTMLElement>(sel)] : []);
    const rowsOf = (day: string) =>
      all(HAND).filter((el) => {
        if (el.closest(SIDE)) return false;
        const d = dayOfEl(el);
        if (d) return d === day;
        const { dagCalFirst: a, dagCalLast: b } = el.dataset;
        return !!a && !!b && a <= day && day <= b;
      });
    const sideRows = () => all(`${SIDE} ${HAND}`);
    const anchorOf = (day: string) =>
      main?.querySelector<HTMLElement>(`[data-dag-cal-day-open="${day}"],[data-dag-cal-anchor="${day}"]`) ?? null;
    return { all, rowsOf, sideRows, anchorOf, main };
  };

  /** What has the focus in the calendar: its row, its day, or the side. */
  const here = () => {
    const { main } = q();
    const el = document.activeElement;
    if (!main || !el || !main.contains(el)) return null;
    const row = el.closest<HTMLElement>(HAND);
    const day = dayOfEl(el) ?? (el as HTMLElement).dataset.dagCalDayOpen ?? (el as HTMLElement).dataset.dagCalAnchor;
    return { el, row, side: !!el.closest(SIDE), day: day ?? row?.dataset.dagCalFirst };
  };

  /** The day a walk goes on from: where the focus is, else where the last walk was, else the range's own. */
  const dayNow = (): string => {
    const c = latest.current;
    const at = here()?.day;
    if (at && at >= c.first && at <= c.last) return at;
    if (walked.current && walked.current >= c.first && walked.current <= c.last) return walked.current;
    return c.day >= c.first && c.day <= c.last ? c.day : c.first;
  };

  /* -- walking --------------------------------------------------------------------------------- */

  const goDay = (day: string, index: number | null) => {
    const c = latest.current;
    walked.current = day;
    setLastDay(day);
    const find = () => {
      const { rowsOf, anchorOf } = q();
      const rows = index === null ? [] : rowsOf(day);
      return (index !== null && rows[Math.min(index, rows.length - 1)]) || anchorOf(day);
    };
    if (day < c.first || day > c.last || (c.view === "day" && day !== c.day)) c.onGo({ day });
    else if (c.view === "week" && c.layout === "hours" && !q().anchorOf(day)) c.onGo({ day });
    focusSoon(find);
  };

  const across = (by: -1 | 1) => {
    const c = latest.current;
    const at = here();
    const { sideRows, rowsOf } = q();
    if (at?.side) {
      /* From the side, → is the first day and ← the range before. */
      if (by > 0) return goDay(c.view === "day" ? c.day : c.first, null);
      return goDay(addDays(c.first, -1), null);
    }
    const day = dayNow();
    const index = at?.row ? Math.max(0, rowsOf(day).indexOf(at.row)) : null;
    /* From the first day, ← goes to the side, when it has something. */
    if (by < 0 && day === c.first && sideRows().length && c.side) return sideRows()[0]!.focus();
    goDay(addDays(day, by), index);
  };

  const along = (by: -1 | 1) => {
    const at = here();
    const { sideRows, rowsOf, anchorOf } = q();
    if (at?.side) {
      const rows = sideRows();
      const i = at.row ? rows.indexOf(at.row) : -1;
      return void rows[Math.max(0, Math.min(rows.length - 1, i + by))]?.focus();
    }
    const day = dayNow();
    const rows = rowsOf(day);
    const i = at?.row ? rows.indexOf(at.row) : -1;
    walked.current = day;
    if (i < 0) return void (by > 0 ? rows[0] : anchorOf(day))?.focus();
    const to = i + by;
    return void (to < 0 ? anchorOf(day) : rows[Math.min(to, rows.length - 1)])?.focus();
  };

  /* -- what is in hand ------------------------------------------------------------------------- */

  /** The thing the focus is on, as the page draws it, and the element that has it. */
  const inHand = (): { held: CalHeld; el: HTMLElement; day: string } | null => {
    const c = latest.current;
    const row = here()?.row;
    const held = row ? c.held.get(row.dataset.dagCalHand!) : undefined;
    return row && held ? { held, el: row, day: dayNow() } : null;
  };

  const keyAsk = (day: string) => {
    const c = latest.current;
    return { now: c.now, day, hours: c.layout === "hours" && c.view !== "month", first: c.first, last: c.last, sideWeek: c.side };
  };

  /** Make a move at the thing in hand, and go where it went. */
  const moveHand = (target: { held: CalHeld; el: HTMLElement; day: string }, verdict: CalVerdict, by: number) => {
    const c = latest.current;
    if (!verdict) return;
    if (!isMove(verdict)) return c.moves.say(verdict.refused);
    const at = under(target.el);
    c.moves.run(verdict, { at });
    const to = whereAfter(verdict.change, target.day, by);
    const name = nameOf(target.held);
    if (to && to !== "side" && (to < c.first || to > c.last)) c.onGo({ day: to });
    focusSoon(
      () => {
        const { rowsOf, sideRows } = q();
        const ours = (el: HTMLElement) => {
          const h = latest.current.held.get(el.dataset.dagCalHand!);
          return !!h && nameOf(h) === name;
        };
        if (to === "side") return sideRows().find(ours);
        if (to) return rowsOf(to).find(ours);
        return q().all(HAND).find(ours);
      },
      60,
      () => (to && to !== "side" ? q().anchorOf(to) : undefined),
    );
  };

  const moveKey = (key: MoveKey): boolean => {
    const at = inHand();
    if (!at) return false;
    const verdict = calKey(at.held, key, keyAsk(at.day));
    if (!verdict) return false;
    moveHand(at, verdict, key === "earlier" ? -1 : key === "later" ? 1 : 0);
    return true;
  };

  const toggleKey = (key: "week" | "today"): boolean => {
    const at = inHand();
    if (!at || !taskIn(at.held)) return false;
    const verdict = calToggle(at.held, key, latest.current.now);
    if (!verdict) return false;
    moveHand(at, verdict, 0);
    return true;
  };

  /** The task in hand as the page's tasks hold it, or `undefined` when what is in hand is none. */
  const taskRow = (): { row: Row; el: HTMLElement } | undefined => {
    const at = inHand();
    const task = at && taskIn(at.held);
    const row = task && latest.current.byName.get(task.name);
    return at && row ? { row, el: at.el } : undefined;
  };

  /** `Ctrl/⌘ Enter`, `S` `P` `D` `M` and `L` on the task in hand: Tasks' own. */
  const taskKey = (key: string): boolean => {
    const c = latest.current;
    const at = taskRow();
    if (!at) return false;
    if (c.locked) return (refuseLocked(), true);
    if (key === "Enter") return (finishOrReopen(c.writes, [at.row]), true);
    if (key === "l") return (askLog(c.writes, c.locked, [at.row], at.el), true);
    const of = { s: "status", p: "priority", d: "due", m: "project" }[key] as PropertyMenu["of"] | undefined;
    if (!of) return false;
    c.menuFor(of, [at.row], at.el);
    return true;
  };

  /* -- the range ------------------------------------------------------------------------------- */

  /** A key that changes the range, and the day the focus goes back to when it had one. */
  const goTo = (next: { view?: CalView; day?: string | null }, day: string) => {
    const c = latest.current;
    const had = !!here();
    c.onGo(next);
    walked.current = day;
    if (had) focusSoon(() => q().anchorOf(day));
  };

  const layoutKey = () => {
    const c = latest.current;
    if (c.view === "month" || !c.layout) return;
    c.onLayout(c.view, c.layout === "hours" ? "list" : "hours");
  };

  /* -- the key --------------------------------------------------------------------------------- */

  /** `Ctrl/⌘ Z` takes the last move back; `Ctrl/⌘ Enter` checks the task in hand. Says whether it was one. */
  const modKey = (key: string, e: KeyboardEvent): boolean => {
    if (e.altKey || e.shiftKey) return false;
    if (key === "z") return latest.current.moves.can && (latest.current.moves.undo(), true);
    return key === "Enter" && taskKey("Enter");
  };

  /** `Shift` with an arrow moves what is in hand, and `Alt` with it, its end. */
  const shiftKey = (key: string, e: KeyboardEvent): boolean => {
    const asked = e.altKey ? END[key] : MOVE[key];
    return !!asked && moveKey(asked);
  };

  /** The keys that walk: the days with the arrows, the rows of a day with the arrows and `J` `K`. */
  const walkKey = (key: string): boolean => {
    if (key === "ArrowLeft" || key === "ArrowRight") return (across(key === "ArrowLeft" ? -1 : 1), true);
    if (!["ArrowUp", "ArrowDown", "j", "k"].includes(key)) return false;
    return (along(key === "ArrowUp" || key === "k" ? -1 : 1), true);
  };

  /** The keys that change the range: `1` `2` `3`, `H`, `[` `]` and `.`. */
  const rangeKey = (key: string, e: KeyboardEvent): boolean => {
    const c = latest.current;
    if (key === "1" || key === "2" || key === "3") {
      if (e.repeat) return false;
      return (goTo({ view: (["day", "week", "month"] as const)[Number(key) - 1]! }, dayNow()), true);
    }
    if (key === "h") return (layoutKey(), true);
    if (key === "[" || key === "]") {
      const day = step(c.view, dayNow(), key === "[" ? -1 : 1);
      return (goTo({ day }, day), true);
    }
    return key === "." && (goTo({ day: null }, c.now.today), true);
  };

  /** `W` `T` and Tasks' `S` `P` `D` `M` `L`, on the task in hand. */
  const taskLetter = (key: string, e: KeyboardEvent): boolean => {
    if (e.repeat) return false;
    if (key === "w" || key === "t") return toggleKey(key === "w" ? "week" : "today");
    return "spdml".includes(key) && taskKey(key);
  };

  /** Esc lets go of what is in hand — only when the press is for it: a menu or a dialog has it first (`ui/escape.ts`). */
  const escapeKey = (e: KeyboardEvent): boolean => {
    if (!here()?.row || !escapeFor(e, "selection")) return false;
    (document.activeElement as HTMLElement).blur();
    return true;
  };

  /** What a key does, when the calendar is the one it is for. Says whether it did anything. */
  const bare = (key: string, e: KeyboardEvent): boolean => {
    if (e.altKey && !(e.shiftKey && (key === "ArrowUp" || key === "ArrowDown"))) return false;
    if (e.shiftKey) return key.startsWith("Arrow") && shiftKey(key, e);
    if (key === "Escape") return escapeKey(e);
    return walkKey(key) || rangeKey(key, e) || taskLetter(key, e);
  };

  const leader = useRef(false);

  /** Whether a key press is aimed at the calendar: not at a field, a menu or a dialog, nor at the header's own arrows. */
  const aimedHere = (e: KeyboardEvent): boolean => {
    const main = latest.current.main.current;
    const target = e.target as Element | null;
    if (e.defaultPrevented || !main || !target) return false;
    if (isTyping(target) || target.closest?.(OTHERS)) return (leader.current = false);
    const loose = target === document.body || target === document.documentElement;
    const header = !!target.closest?.(HEADER);
    if (!loose && !main.contains(target) && !header) return false;
    /* The header's own controls — the range switch — keep their arrows. */
    return !(header && e.key.startsWith("Arrow"));
  };

  /** A key press: what it does when it is the calendar's, and whether it did. */
  const heard = (e: KeyboardEvent): boolean => {
    if (!aimedHere(e)) return false;
    if (!e.altKey && leaderTakes(e.key, leader)) return false;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    return e.ctrlKey || e.metaKey ? modKey(key, e) : bare(key, e);
  };

  useEffect(() => {
    if (!live) return;
    const onKey = (e: KeyboardEvent) => {
      if (heard(e)) e.preventDefault();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
    /* Everything it reads is `latest`'s. */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);

  /* -- the thing that last had the focus: what find and run is about --------------------------- */

  useEffect(() => {
    if (!live) return;
    const heard = (e: FocusEvent) => {
      const key = handKey(e.target as Element);
      if (key) setHand(key);
      const day = dayOfEl(e.target as Element) ?? (e.target as HTMLElement | null)?.dataset?.dagCalDayOpen;
      if (day) setLastDay(day);
    };
    document.addEventListener("focusin", heard);
    return () => document.removeEventListener("focusin", heard);
  }, [live]);

  const list = useMemo(
    () => commandsFor(k, hand, lastDay, { across, along, moveKey, toggleKey, taskRow, taskKey, goTo, layoutKey, q, inHand }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k.view, k.day, k.first, k.last, k.layout, k.now, k.held, k.locked, k.moves.can, k.byName, hand, lastDay],
  );
  useCommands(list, 0, live);
}

/** What the keys do, handed to the rows of find and run so a row and its key are one function. */
interface Doing {
  across(by: -1 | 1): void;
  along(by: -1 | 1): void;
  moveKey(key: MoveKey): boolean;
  toggleKey(key: "week" | "today"): boolean;
  taskRow(): { row: Row; el: HTMLElement } | undefined;
  taskKey(key: string): boolean;
  goTo(next: { view?: CalView; day?: string | null }, day: string): void;
  layoutKey(): void;
  q(): { all(sel: string): HTMLElement[] };
  inHand(): { held: CalHeld; el: HTMLElement; day: string } | null;
}

/** Find and run takes the focus: what runs does so with the thing that had it in hand again. */
const afterFind = (hand: string | null, run: () => void) => () =>
  void requestAnimationFrame(() => {
    const el = hand ? document.querySelector<HTMLElement>(`[data-dag-cal-hand="${CSS.escape(hand)}"]`) : null;
    el?.focus();
    run();
  });

/** Every command a key of the calendar runs, as a row of find and run, for what last had the focus. */
function commandsFor(c: CalendarKeys, hand: string | null, lastDay: string | null, d: Doing): RunCommand[] {
  const held = hand ? c.held.get(hand) : undefined;
  const what = held ? titleOf(held) : "the thing in hand";
  const none = held ? undefined : "Nothing in hand: press an arrow key to walk the days";
  const locked = c.locked ? "Read only" : undefined;
  const day = lastDay && lastDay >= c.first && lastDay <= c.last ? lastDay : c.day;
  const ask = {
    now: c.now,
    day,
    hours: c.layout === "hours" && c.view !== "month",
    first: c.first,
    last: c.last,
    sideWeek: c.side,
  };
  const row = (id: string, label: string, keys: string | undefined, run: () => void, refused?: string): RunCommand => ({
    id: `calendar:${id}`,
    label,
    ...(keys ? { keys } : {}),
    ...(refused ? { refused } : {}),
    run: afterFind(hand, run),
  });
  const moving = (id: string, label: string, key: MoveKey, keys: string): RunCommand => {
    const verdict = held ? calKey(held, key, ask) : null;
    const refused = locked ?? none ?? whyNot(verdict) ?? (verdict ? undefined : `${what} has no hour: it is moved by the day`);
    return row(id, label, keys, () => void d.moveKey(key), refused);
  };
  const toggling = (id: "week" | "today"): RunCommand => {
    const verdict = held && taskIn(held) ? calToggle(held, id, c.now) : null;
    const refused = locked ?? none ?? (held && !taskIn(held) ? `${what} is not a task` : whyNot(verdict));
    const said =
      verdict && isMove(verdict) ? verdict.hint : id === "week" ? "Into or out of this week" : "Picked for today or put back";
    return row(id, `${said}: ${what}`, TASK_KEYS[id].cap, () => void d.toggleKey(id), refused);
  };
  const tasks = held ? taskIn(held) : undefined;
  const aTask = locked ?? none ?? (tasks ? undefined : `${what} is not a task`);
  const finished = tasks ? c.byName.get(tasks.name)?.task.state : undefined;
  const reopen = finished === "done" || finished === "cancelled";
  const menu = (id: string, label: string, key: keyof typeof TASK_KEYS, of: PropertyMenu["of"]): RunCommand =>
    row(
      id,
      `${label} ${what}…`,
      TASK_KEYS[key].cap,
      () => {
        const at = d.taskRow();
        if (at) c.menuFor(of, [at.row], at.el);
      },
      aTask,
    );
  const view = (v: CalView, label: string, keys: string): RunCommand =>
    row(`view-${v}`, label, keys, () => d.goTo({ view: v }, day), c.view === v ? "Already shown" : undefined);
  const range = (id: string, label: string, keys: string, by: -1 | 1): RunCommand =>
    row(id, label, keys, () => {
      const to = step(c.view, day, by);
      d.goTo({ day: to }, to);
    });
  const layoutRefused = c.view === "month" || !c.layout ? "A month has one layout" : undefined;
  return [
    row("before", "Show the day before", "←", () => d.across(-1)),
    row("after", "Show the day after", "→", () => d.across(1)),
    row("row-after", "Walk to the next row of the day", "↓", () => d.along(1)),
    row("row-before", "Walk to the previous row of the day", "↑", () => d.along(-1)),
    row("open", `Open ${what}`, CAL_KEYS.open.cap, () => d.inHand()?.el.click(), none),
    moving("earlier", `Move ${what} a day earlier`, "earlier", "Shift+←"),
    moving("later", `Move ${what} a day later`, "later", "Shift+→"),
    moving("quarter-earlier", `Move ${what} a quarter of an hour earlier`, "quarterEarlier", "Shift+↑"),
    moving("quarter-later", `Move ${what} a quarter of an hour later`, "quarterLater", "Shift+↓"),
    moving("end-earlier", `End ${what} a quarter of an hour earlier`, "endEarlier", "Alt+Shift+↑"),
    moving("end-later", `End ${what} a quarter of an hour later`, "endLater", "Alt+Shift+↓"),
    view("day", "Show a day", "1"),
    view("week", "Show a week", "2"),
    view("month", "Show a month", "3"),
    row(
      "layout",
      c.layout === "hours" ? "Show the days as a list" : "Show the days in hours",
      CAL_KEYS.layout.cap,
      d.layoutKey,
      layoutRefused,
    ),
    range("range-before", "Show the range before", "[", -1),
    range("range-after", "Show the range after", "]", 1),
    row("today", "Go to today", CAL_KEYS.today.cap, () => d.goTo({ day: null }, c.now.today)),
    row("undo", "Undo the last move", CAL_KEYS.undo.cap, c.moves.undo, c.moves.can ? undefined : "Nothing to undo"),
    row("let-go", `Let go of ${what}`, CAL_KEYS.escape.cap, () => (document.activeElement as HTMLElement | null)?.blur(), none),
    row("check", `${reopen ? "Reopen" : "Finish"} ${what}`, TASK_KEYS.check.cap, () => void d.taskKey("Enter"), aTask),
    menu("state", "State of", "state", "status"),
    toggling("week"),
    toggling("today"),
    menu("priority", "Priority of", "priority", "priority"),
    menu("due", "Due date of", "due", "due"),
    menu("project", "Project of", "project", "project"),
    row("log", `Add a line to the log of ${what}…`, TASK_KEYS.log.cap, () => void d.taskKey("l"), aTask),
  ];
}
