import { useEffect, useRef, type RefObject } from "react";

import { clock, placeEvent, placeTask } from "@/calendar/model";
import { dayOf, type NoteEvent } from "@/note/event";
import type { PlanNow } from "@/note/plan";
import { weekHolding } from "@/note/week";
import { refuseLocked } from "@/settings/lock";

import {
  calDrop,
  isMove,
  nameOf,
  titleOf,
  type CalChange,
  type CalHeld,
  type CalMove,
  type CalTarget,
  type CalVerdict,
} from "./calendarMoves";
import type { FileText } from "./calendarWrite";
import { readNote } from "./calendarWrite";
import { useTabActive } from "./tabs/keep";
import { markDrop } from "./taskDropDom";
import { holdDrag } from "./useTaskDrag";

/**
 * **What is dragged on the calendar** (#747, decision C5.0): an event along the days and, in Hours,
 * to the quarter, its foot for its end; a task of the side to a day, between days and back; a task,
 * a deadline, a milestone. This file only finds what is held and what it is over, in the attributes
 * the drawings already carry; **what letting go does is `calendarMoves.ts`'s**, which a key asks
 * too, and what is written is `calendarWrite.ts`'s.
 *
 * While it is held, the chip by the pointer says what letting go would do or why it will not, and
 * the target wears the mark of a task's drag (`data-dag-taskdrop`): `accentSoft` inside a solid
 * `accent` ring when it would take it, a dashed `slate` ring when it would not. Nothing is told by
 * hue alone. A mouse or a pen only — a finger scrolls — and Escape puts it down.
 */

/** What a drag is heard against. */
export interface CalendarDrag {
  held: ReadonlyMap<string, CalHeld>;
  now: PlanNow;
  locked: boolean;
  /** The week the plan's side holds, when a side is drawn. */
  sideWeek?: string;
  /** Write what it was let go on. */
  run(held: CalHeld, move: CalMove, how: { from: Promise<FileText | null>; at: { x: number; y: number } }): void;
}

/** A target the pointer is over: the element that says it, and what it is. */
interface Spot {
  el: HTMLElement;
  target: CalTarget;
}

/** How far the page glides while a drag is held near its edge: `glide`'s own numbers. */
const HOLD = "data-dag-taskheld";

/** The minute of a day's hours the pointer is at: down the column, over the hours it draws. */
function minuteAt(column: HTMLElement, y: number): number {
  const grid = column.closest<HTMLElement>("[data-dag-cal-hrs]");
  const from = Number(grid?.dataset.dagCalHrsFrom ?? 0);
  const to = Number(grid?.dataset.dagCalHrsTo ?? 24);
  const r = column.getBoundingClientRect();
  if (!(r.height > 0)) return from * 60;
  return (from + Math.max(0, Math.min(1, (y - r.top) / r.height)) * (to - from)) * 60;
}

/** What each thing a pointer can be over is, in the order the page stacks them: its selector, and the target it is. */
const SPOTS: readonly [string, (el: HTMLElement, y: number, state: CalendarDrag) => CalTarget | null][] = [
  ["[data-dag-cal-side-next]", (el, _y, d) => ({ at: "week", week: weekHolding(el.dataset.dagCalSideNext!, d.now.weekStart) })],
  ["[data-dag-cal-side-day]", (el) => ({ at: "day", day: el.dataset.dagCalSideDay! })],
  ["[data-dag-cal-side]", (_el, _y, d) => (d.sideWeek ? { at: "side", week: d.sideWeek } : null)],
  ["[data-dag-cal-week]", (el, _y, d) => ({ at: "week", week: weekHolding(el.dataset.dagCalWeek!, d.now.weekStart) })],
  ["[data-dag-cal-hrs-column]", (el, y) => ({ at: "time", day: el.dataset.dagCalHrsColumn!, minute: minuteAt(el, y) })],
  ["[data-dag-cal-hrs-cell]", (el) => ({ at: "day", day: el.dataset.dagCalHrsCell! })],
  ["[data-dag-cal-day]", (el) => ({ at: "day", day: el.dataset.dagCalDay! })],
  ["[data-dag-cal-day-open]", (el) => ({ at: "day", day: el.dataset.dagCalDayOpen! })],
];

/** The target at a point of the page: the first of what is under it that is one, in the order the page stacks them. */
function targetAt(host: HTMLElement, x: number, y: number, state: CalendarDrag): Spot | null {
  for (const hit of document.elementsFromPoint(x, y)) {
    if (!(hit instanceof HTMLElement) || !host.contains(hit)) continue;
    for (const [selector, aim] of SPOTS) {
      const el = hit.closest<HTMLElement>(selector);
      const target = el && aim(el, y, state);
      if (el && target) return { el, target };
    }
  }
  return null;
}

/** The day a held thing stands on when the pointer is not over one. */
function heldDay(held: CalHeld): string {
  switch (held.is) {
    case "event":
    case "dates":
      return held.item.first;
    case "pick":
    case "project":
      return held.day;
    case "side":
    case "note":
      return "";
  }
}

/** The thing a press is on, and the end of it that was pressed: nothing for a press that is no drag. */
function pressed(e: PointerEvent, host: HTMLElement, state: CalendarDrag) {
  if (e.button !== 0 || e.pointerType === "touch" || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return null;
  const on = e.target as Element | null;
  /* A task's state mark is a control of its own: it finishes. */
  if (!on || !host.contains(on) || on.closest("[data-dag-cal-finish]")) return null;
  const el = on.closest<HTMLElement>("[data-dag-cal-hand]");
  const held = el ? state.held.get(el.dataset.dagCalHand!) : undefined;
  if (!el || !held || held.is === "note") return null;
  const grip = on.closest<HTMLElement>("[data-dag-cal-edge]");
  const edge = grip?.dataset.dagCalEdge as "start" | "end" | undefined;
  return {
    el,
    held,
    edge: held.is === "event" || held.is === "dates" ? edge : undefined,
    /* The foot of a block in Hours is pulled up and down, an end of a bar along the days. */
    foot: !!grip?.classList.contains("dag-calendar__foot"),
  };
}

/** The days a change would cover, for the cells to be marked as drawing a range marks them. */
function coveredBy(change: CalChange): { first: string; last: string } | undefined {
  if (change.kind === "event") {
    const e: NoteEvent = { start: change.lines.start, ...(change.lines.end ? { end: change.lines.end } : {}) };
    return placeEvent(e);
  }
  if (change.kind === "dates") return placeTask({ ...change.was, ...stripNulls(change.dates) });
  return undefined;
}

/** A change's dates with a `null` taken out, as the task would say them. */
function stripNulls(dates: { start?: string | null; due?: string | null }): { start?: string; due?: string } {
  const out: { start?: string; due?: string } = {};
  for (const k of ["start", "due"] as const) if (dates[k]) out[k] = dates[k]!;
  return out;
}

const minutes = (hhmm: string): number => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** The block an event moved in Hours would be, drawn in the column it lands in. */
function ghostIn(host: HTMLElement, change: CalChange): () => void {
  if (change.kind !== "event") return () => undefined;
  const placed = placeEvent({ start: change.lines.start, ...(change.lines.end ? { end: change.lines.end } : {}) });
  if (!placed.at) return () => undefined;
  const day = dayOf(placed.at.start);
  const column = host.querySelector<HTMLElement>(`[data-dag-cal-hrs-column="${day}"]`);
  const grid = column?.closest<HTMLElement>("[data-dag-cal-hrs]");
  if (!column || !grid) return () => undefined;
  const from = Number(grid.dataset.dagCalHrsFrom) * 60;
  const total = (Number(grid.dataset.dagCalHrsTo) - Number(grid.dataset.dagCalHrsFrom)) * 60;
  const start = minutes(clock(placed.at.start));
  const length = Math.min((placed.at.end - placed.at.start) / 60_000, 1440 - start);
  const ghost = document.createElement("div");
  ghost.className = "dag-cal-hrs__ghost";
  ghost.dataset.dagCalGhost = "";
  ghost.style.setProperty("--top", String(((start - from) / total) * 100));
  ghost.style.setProperty("--len", String((length / total) * 100));
  ghost.textContent = `${clock(placed.at.start)} – ${clock(placed.at.end)}`;
  column.append(ghost);
  return () => ghost.remove();
}

/** The cells a change covers, marked as drawing a range marks them. */
function paintDays(host: HTMLElement, covered: { first: string; last: string } | undefined): void {
  for (const cell of host.querySelectorAll<HTMLElement>("[data-dag-cal-day]")) {
    const d = cell.dataset.dagCalDay!;
    if (covered && d >= covered.first && d <= covered.last) cell.dataset.dagCalPicked = "";
    else delete cell.dataset.dagCalPicked;
  }
}

/** What a held thing is called on its chip, with the day it stands on said. */
const chipWords = (held: CalHeld): string => titleOf(held);

/** One press on something that moves, followed until it is let go. */
function follow(
  e: PointerEvent,
  host: HTMLElement,
  source: NonNullable<ReturnType<typeof pressed>>,
  state: () => CalendarDrag,
): void {
  const { held, el, edge, foot } = source;
  const first = targetAt(host, e.clientX, e.clientY, state());
  const from = first && (first.target.at === "day" || first.target.at === "time") ? first.target.day : heldDay(held);
  const fromMinute = first?.target.at === "time" ? first.target.minute : undefined;
  let verdict: CalVerdict = null;
  let read: Promise<FileText | null> = Promise.resolve(null);
  let unmark = () => undefined as void;
  let unghost = () => undefined as void;

  /* An end pulled: the day under the pointer — in Hours, the event's own, since a foot is pulled along one day. */
  const aimed = (spot: Spot | null): CalTarget | null => {
    if (!spot) return null;
    if (!edge) return spot.target;
    const { target } = spot;
    if (target.at === "time")
      return { at: "pull", edge, day: held.is === "event" ? held.item.last : target.day, minute: target.minute };
    return target.at === "day" ? { at: "pull", edge, day: target.day } : null;
  };

  holdDrag(e, {
    scroller: el.closest<HTMLElement>(".dag-cal-list"),
    words: chipWords(held),
    begin() {
      el.setAttribute(HOLD, "");
      el.dataset.dagCalMoving = edge ?? "";
      /* The file is read as it is picked up: one changed after that is refused when it is let go. */
      if (!(held.is === "event" && held.item.outside)) read = readNote(nameOf(held));
      /* The resize cursor for as long as an end is held, wherever the pointer goes. */
      if (edge) document.documentElement.dataset.dagCalPulling = foot ? "foot" : "";
    },
    aim(at, chip) {
      unmark();
      unghost();
      const d = state();
      const spot = targetAt(host, at.x, at.y, d);
      const target = aimed(spot);
      verdict = target ? calDrop(held, target, { now: d.now, from, ...(fromMinute === undefined ? {} : { fromMinute }) }) : null;
      unmark = spot ? markDrop(spot.el, verdict) : () => undefined;
      if (isMove(verdict)) {
        paintDays(host, coveredBy(verdict.change));
        unghost = ghostIn(host, verdict.change);
      } else paintDays(host, undefined);
      chip.say(verdict);
    },
    drop(at) {
      const done = verdict;
      if (!isMove(done)) return;
      if (state().locked) return void refuseLocked();
      state().run(held, done, { from: read, at });
    },
    end() {
      unmark();
      unghost();
      paintDays(host, undefined);
      verdict = null;
      el.removeAttribute(HOLD);
      delete el.dataset.dagCalMoving;
      delete document.documentElement.dataset.dagCalPulling;
    },
  });
}

/**
 * Heard on the calendar that is the tab in front: a press on a thing that moves, anywhere in `host`,
 * so no row, block or bar carries a handler of its own.
 */
export function useCalendarDrag(host: RefObject<HTMLElement | null>, on: CalendarDrag): void {
  const live = useTabActive();
  const state = useRef(on);
  state.current = on;
  useEffect(() => {
    const el = host.current;
    if (!live || !el) return;
    const down = (e: PointerEvent) => {
      const source = pressed(e, el, state.current);
      if (!source) return;
      /* No text selected and no link dragged by the browser: the gesture is this one's. */
      e.preventDefault();
      follow(e, el, source, () => state.current);
    };
    el.addEventListener("pointerdown", down, true);
    return () => el.removeEventListener("pointerdown", down, true);
  }, [host, live]);
}
