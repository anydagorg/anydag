import { useEffect, useRef } from "react";

import type { BoardTree } from "@/board/useBoard";
import type { PlanNow } from "@/note/plan";
import { refuseLocked } from "@/settings/lock";

import { startDrag } from "./pointerDrag";
import { useTabActive } from "./tabs/keep";
import { markDrop, placeUnder, taskChip, type Chip, type ProjectCalled, type Spot } from "./taskDropDom";
import type { Row, RowSelection, TaskWrites } from "./taskList";
import { dropOf, type Verdict } from "./taskMoves";
import { usePlanNow } from "./TaskPlan";

/**
 * **A task dragged** (#729, decision T6.0): a row onto *This week* or a project in the sidebar, onto
 * another task to be its sub-task, between *Today* and *Left this week*; a card of the board of
 * columns onto the sidebar. A selected row carries the whole selection. While it is held, the chip by
 * the pointer says what letting go would do or why it will not, and the target is marked; letting go
 * makes the same writes `W`, `T` and the row's menus make, with one Undo.
 *
 * A mouse or a pen only: a finger on a row scrolls the page, and every drag has a key or a menu that
 * does the same. Pointer events, never the browser's own drag. Heard on the document by the task page
 * that is the tab in front, so no row carries a handler of its own.
 */

const SOURCE = "[data-dag-task-row],[data-dag-task-card]";
/** How close to the page's top or bottom the pointer scrolls it, and how fast at most. */
const EDGE = 40;
const SPEED = 12;

interface Drag {
  list: BoardTree;
  byName: ReadonlyMap<string, Row>;
  selection: RowSelection;
  writes: TaskWrites;
  locked: boolean;
  now: PlanNow;
}

/** The task a press is on: a row, or a card. A press on one of a row's own controls is that control's. */
function pressed(e: PointerEvent): { el: HTMLElement; name: string; card: boolean } | null {
  if (e.button !== 0 || e.pointerType === "touch" || e.ctrlKey || e.metaKey || e.shiftKey) return null;
  const on = e.target as Element | null;
  const el = on?.closest<HTMLElement>(SOURCE);
  if (!el) return null;
  const control = on!.closest("button, a, input, select, textarea, [role=menu]");
  if (control && el.contains(control) && !control.matches("[data-dag-task-open]")) return null;
  const card = el.getAttribute("data-dag-task-card");
  const name = card ?? el.getAttribute("data-dag-task-row");
  return name ? { el, name, card: card !== null } : null;
}

/** A band of This week, or its Todo column, an element is in. */
const bandOf = (el: Element | null): { el: HTMLElement; band: "carried" | "today" | "left" | "done" | "todo" } | null => {
  const todo = el?.closest<HTMLElement>("[data-dag-week-todo]");
  if (todo) return { el: todo, band: "todo" };
  const at = el?.closest<HTMLElement>("[data-dag-week-band]");
  const band = at?.getAttribute("data-dag-week-band");
  return at && (band === "carried" || band === "today" || band === "left" || band === "done") ? { el: at, band } : null;
};

/**
 * A target on the page itself, for a row: another band of This week, else another task's row — which
 * the task held would become a sub-task of.
 */
function onPage(hit: Element | null, from: HTMLElement, held: ReadonlySet<string>, byName: Drag["byName"]): Spot | null {
  const band = bandOf(hit);
  if (band && band.el !== bandOf(from)?.el) return { el: band.el, target: { kind: "band", band: band.band } };
  const el = hit?.closest<HTMLElement>("[data-dag-task-row]");
  const name = el?.getAttribute("data-dag-task-row");
  const row = name && !held.has(name) ? byName.get(name) : undefined;
  return el && row ? { el, target: { kind: "task", name: row.name, title: row.title, task: row.task } } : null;
}

/** Scroll the page a drag began on while the pointer is near its top or bottom. Says whether it moved. */
function glide(scroller: HTMLElement | null, x: number, y: number): boolean {
  if (!scroller) return false;
  const r = scroller.getBoundingClientRect();
  if (x < r.left || x > r.right || y < r.top || y > r.bottom) return false;
  const near = (gap: number) => Math.ceil(SPEED * Math.min(1, 1 - gap / EDGE));
  const step = y - r.top < EDGE ? -near(y - r.top) : r.bottom - y < EDGE ? near(r.bottom - y) : 0;
  if (!step) return false;
  const was = scroller.scrollTop;
  scroller.scrollTop = was + step;
  return scroller.scrollTop !== was;
}

/** The click a drag ends with is not a press on what it was let go on. */
function swallowClick(): void {
  const stop = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
  };
  addEventListener("click", stop, { capture: true, once: true });
  setTimeout(() => removeEventListener("click", stop, { capture: true }), 0);
}

/** What a held thing asks of {@link holdDrag}: its words, what it paints and what letting go does. */
export interface Hold {
  /** The page it scrolls while the pointer is near its edge. */
  scroller: HTMLElement | null;
  /** What the chip by the pointer calls it. */
  words: string;
  /** The drag began: paint what is held. */
  begin(): void;
  /** The pointer is at `at`: mark what it is over, say it on the chip, and take the last marks off. */
  aim(at: { x: number; y: number }, chip: Chip): void;
  /** It is let go at `at`, and was not put down with Escape. */
  drop(at: { x: number; y: number }): void;
  /** It is over, let go or put down: take every mark off. May be called twice. */
  end(): void;
}

/**
 * One thing held until it is let go — Tasks' and the calendar's alike: a chip by the pointer, the page
 * gliding at its edge, Escape putting it down, and the click the release would send swallowed. What
 * is held, what it is over and what letting go does are the caller's (`Hold`).
 */
export function holdDrag(e: PointerEvent, h: Hold): void {
  let chip: Chip | null = null;
  let at = { x: e.clientX, y: e.clientY };
  let frame = 0;
  let cancelled = false;
  const scroll = () => {
    frame = 0;
    if (cancelled || !chip || !glide(h.scroller, at.x, at.y)) return;
    h.aim(at, chip);
    frame = requestAnimationFrame(scroll);
  };
  const stop = () => {
    cancelled = true;
    cancelAnimationFrame(frame);
    chip?.remove();
    chip = null;
    h.end();
    removeEventListener("keydown", onKey, true);
  };
  /* Escape puts it down where it came from. */
  const onKey = (k: KeyboardEvent) => {
    if (k.key !== "Escape") return;
    k.preventDefault();
    k.stopImmediatePropagation();
    stop();
  };
  startDrag(e, {
    onMove(ev, started) {
      if (cancelled) return;
      at = { x: ev.clientX, y: ev.clientY };
      if (started) {
        chip = taskChip(h.words);
        h.begin();
        addEventListener("keydown", onKey, true);
      }
      chip!.at(at.x, at.y);
      h.aim(at, chip!);
      if (!frame) frame = requestAnimationFrame(scroll);
    },
    onDrop() {
      if (!cancelled) h.drop(at);
    },
    onEnd() {
      /* Dropped, or put down with Escape: the release is still the drag's. */
      if (cancelled || chip) swallowClick();
      stop();
    },
  });
}

/** One press on a task, followed until it is let go. */
function follow(e: PointerEvent, source: NonNullable<ReturnType<typeof pressed>>, state: () => Drag): void {
  const first = state();
  const row = first.byName.get(source.name);
  if (!row) return;
  const rows = first.selection.selected.has(row.name) ? first.selection.targetsFor(null) : [row];
  const held = new Set(rows.map((r) => r.name));
  const scroller = source.el.closest<HTMLElement>("[data-dag-tasks-scroller]");
  let verdict: Verdict | null = null;
  let unmark = () => undefined as void;
  const mark = (name: string, held: boolean) => {
    const el = document.querySelector(`[data-dag-task-row="${CSS.escape(name)}"]`);
    if (held) el?.setAttribute("data-dag-taskheld", "");
    else el?.removeAttribute("data-dag-taskheld");
  };

  holdDrag(e, {
    scroller,
    words: rows.length === 1 ? row.title : `${rows.length} tasks`,
    begin() {
      for (const name of held) mark(name, true);
    },
    aim(at, chip) {
      unmark();
      const d = state();
      const called: ProjectCalled = (name) => (d.list.projects[name] ? (d.list.titles[name] ?? name) : null);
      const hit = document.elementFromPoint(at.x, at.y);
      /* A card moved over its board is the board's own drag (a column is a state): only the sidebar is ours. */
      const spot = placeUnder(hit, called, !source.card) ?? (source.card ? null : onPage(hit, source.el, held, d.byName));
      verdict = spot ? dropOf(rows, spot.target, d.now, d.list.tasks) : null;
      unmark = spot ? markDrop(spot.el, verdict) : () => undefined;
      chip.say(verdict);
    },
    drop() {
      const done = verdict;
      if (!done) return;
      const d = state();
      if (d.locked) return void refuseLocked();
      void d.writes.move(done, rows);
    },
    end() {
      unmark();
      verdict = null;
      for (const name of held) mark(name, false);
    },
  });
}

export function useTaskDrag(on: Omit<Drag, "now">, quiet = false): void {
  const live = useTabActive() && !quiet;
  const now = usePlanNow();
  const state = useRef<Drag>({ ...on, now });
  state.current = { ...on, now };
  useEffect(() => {
    if (!live) return;
    const down = (e: PointerEvent) => {
      const source = pressed(e);
      if (source) follow(e, source, () => state.current);
    };
    document.addEventListener("pointerdown", down);
    return () => document.removeEventListener("pointerdown", down);
  }, [live]);
}
