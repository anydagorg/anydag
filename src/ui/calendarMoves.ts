import {
  addDays,
  asTimed,
  clockOf,
  DAY_MINUTES,
  daysBetween,
  dayWords,
  fieldsOf,
  shiftEvent,
  shiftTask,
  taskEdge,
  withEdge,
  type CalItem,
} from "@/calendar/model";
import { eventOf, isDay, withEvent, type NoteEvent } from "@/note/event";
import { withLogEntry } from "@/note/log";
import { planChangeFor, type PlanNow } from "@/note/plan";
import { nameKey, projectOf, withProject } from "@/note/project";
import { withSeries } from "@/note/repeat";
import { seriesMoved } from "@/note/series";
import { taskOf, withTask, type Task, type TaskChange } from "@/note/task";
import { taskLogWords } from "@/note/tasklog";
import { weekHolding } from "@/note/week";

import { dayToggle, dropOf, isRefused, weekToggle, type Held, type PlanWrite, type Target, type Verdict } from "./taskMoves";

/**
 * What every drag of the calendar and every key that moves something **means** (#747, decision C5.0
 * of the design refresh), with no pointer, no key and no network in it: given the thing in hand and
 * where it was let go — or the key pressed — the change to its file and the words to say, or why it
 * is refused. `useCalendarDrag.ts` finds the target under the pointer, `useCalendarKeys.ts` hears the
 * keys, and `calendarWrite.ts` writes what is answered here, so a key and its drag cannot drift.
 *
 * **A change is applied to the file's own text** ({@link applyChange}), under the sha1 it was read
 * with: a file that no longer says what was drawn is refused, and the move's Undo is the version
 * before it.
 */

/** A task in hand: its note, what it is called and what it says. */
type HeldTask = Pick<Held, "name" | "title" | "task">;

/** What is in hand: what the person pressed on, or the keys walked to. */
export type CalHeld =
  /** An event, a vault's or another calendar's. */
  | { is: "event"; item: CalItem }
  /** A task on the day it is picked for. */
  | ({ is: "pick"; day: string } & HeldTask)
  /** A task of the plan's side, in `week` on no day of it. */
  | ({ is: "side"; week: string } & HeldTask)
  /** A task's deadline, its start, or the span between. */
  | { is: "dates"; item: CalItem }
  /** A project's milestone, or its target when `milestone` is absent, on `day`. */
  | { is: "project"; name: string; title: string; milestone?: string; day: string }
  /** A note, on the day it was made. */
  | { is: "note"; name: string; title: string };

/** Where it was let go. */
export type CalTarget =
  | { at: "day"; day: string }
  /** A day's hours, at a minute of the day. */
  | { at: "time"; day: string; minute: number }
  /** An end of an item, pulled to a day — and, in Hours, a minute of it. */
  | { at: "pull"; edge: "start" | "end"; day: string; minute?: number }
  /** The plan's side, whose week it is. */
  | { at: "side"; week: string }
  /** *Next week* in the side, or a week's cell in a month. */
  | { at: "week"; week: string };

/** What a move is measured against. */
export interface MoveAsk {
  now: PlanNow;
  /** The day it was picked up on. */
  from: string;
  /** The minute of the day the pointer picked it up at, in Hours. */
  fromMinute?: number;
}

/** A change to one file: the lines it asks for, and what the file said when it was drawn. */
export type CalChange =
  /** An event's times: a series' occurrence when `item` has one, which then asks *this one* or *all*. */
  | { kind: "event"; item: CalItem; lines: { start: string; end: string | null } }
  | { kind: "dates"; name: string; was: Task; dates: Pick<TaskChange, "start" | "due"> }
  | { kind: "plan"; name: string; was: Task; change: PlanWrite }
  | { kind: "project"; name: string; milestone?: string; from: string; to: string };

export interface CalMove {
  change: CalChange;
  /** What the file is called, for a refusal and the Undo's words. */
  title: string;
  /** What it would do, said while it is held over a target. */
  hint: string;
  /** What it did, said beside the Undo. */
  said: string;
}

/** A move, why there is none, or `null` when letting go there changes nothing and nothing is said. */
export type CalVerdict = CalMove | { refused: string } | null;

export const isMove = (v: CalVerdict): v is CalMove => !!v && "change" in v;

/** The quarter hour everything in Hours lands on. */
const QUARTER = 15;

export const nameOf = (held: CalHeld): string => (held.is === "event" || held.is === "dates" ? held.item.name : held.name);
export const titleOf = (held: CalHeld): string => (held.is === "event" || held.is === "dates" ? held.item.title : held.title);

/** The task in hand, when what is in hand is one: what every key of Tasks acts on. */
export function taskIn(held: CalHeld): HeldTask | undefined {
  if (held.is === "pick" || held.is === "side") return { name: held.name, title: held.title, task: held.task };
  if (held.is === "dates" && held.item.task) return { name: held.item.name, title: held.item.title, task: held.item.task };
  return undefined;
}

/** Why an item's time cannot be changed here, or `null`. */
function whyFixed(held: CalHeld): string | null {
  if (held.is === "note") return `${held.title} is a note, on the day it was made: it does not move.`;
  if (held.is !== "event") return null;
  const { item } = held;
  if (item.outside) return `${item.title} is from ${item.outside.calendar}: it is not moved here.`;
  if (item.kept && item.kept.state !== "gone")
    return `${item.title} is kept from ${item.kept.calendar}: it moves when that calendar moves it.`;
  return null;
}

const said = (day: string, now: PlanNow): string => dayWords(day, now.today.slice(0, 4));

/** Minutes since midnight of `HH:MM`. */
const minutes = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

const quarter = (minute: number): number => Math.round(minute / QUARTER) * QUARTER;

const sameLines = (a: { start: string; end?: string | null }, b: { start: string; end?: string | null }): boolean =>
  a.start === b.start && (a.end ?? null) === (b.end ?? null);

/** An event's new lines as a move, said with where it now starts; nothing when they are its own. */
function eventMove(item: CalItem, lines: { start: string; end: string | null }, now: PlanNow, what: "start" | "end"): CalVerdict {
  const event = item.event!;
  if (sameLines(lines, event)) return null;
  const at = fieldsOf(lines.end ? { start: lines.start, end: lines.end } : { start: lines.start });
  const day = what === "start" ? at.startDay : at.endDay;
  const time = what === "start" ? at.startTime : at.endTime;
  const where = time ? `${said(day, now)}, ${time}` : said(day, now);
  return {
    change: { kind: "event", item, lines },
    title: item.title,
    hint: what === "start" ? `Move to ${where}` : `End at ${where}`,
    said: what === "start" ? `Moved ${item.title} to ${where}` : `${item.title} now ends ${where}`,
  };
}

/**
 * An event dropped in a day's hours: an all-day one is an hour from the quarter it was dropped on;
 * a timed one takes the days and the quarters it was carried, from where it was held.
 */
function eventAtTime(item: CalItem, target: CalTarget & { at: "time" }, ask: MoveAsk): CalVerdict {
  const event = item.event!;
  if (isDay(event.start)) {
    const time = clockOf(Math.min(DAY_MINUTES - QUARTER, Math.max(0, Math.floor(target.minute / QUARTER) * QUARTER)));
    return eventMove(item, asTimed(event, target.day, time), ask.now, "start");
  }
  const days = daysBetween(ask.from, target.day);
  const carried = ask.fromMinute === undefined ? 0 : quarter(target.minute - ask.fromMinute);
  /* Carried along the day, it lands on the quarter; only across days, it keeps its time to the minute. */
  const lines = carried ? shiftEvent(event, days, target.minute - ask.fromMinute!, QUARTER) : shiftEvent(event, days);
  return eventMove(item, lines, ask.now, "start");
}

/** An event's end or start pulled: in Hours to the quarter, in a month by days, never past the other. */
function eventPulled(item: CalItem, target: CalTarget & { at: "pull" }, now: PlanNow): CalVerdict {
  const time = target.minute === undefined ? undefined : clockOf(Math.max(0, Math.min(DAY_MINUTES, quarter(target.minute))));
  const lines = withEdge(item.event!, target.edge, target.day, time, QUARTER);
  return eventMove(item, lines, now, target.edge);
}

function eventDrop(item: CalItem, target: CalTarget, ask: MoveAsk): CalVerdict {
  switch (target.at) {
    case "day": {
      const days = daysBetween(ask.from, target.day);
      return days ? eventMove(item, shiftEvent(item.event!, days), ask.now, "start") : null;
    }
    case "time":
      return eventAtTime(item, target, ask);
    case "pull":
      return eventPulled(item, target, ask.now);
    case "side":
    case "week":
      return { refused: "An event is on a day, not planned for a week: drop it on one." };
  }
}

/** A task's one plan write out of Tasks' own verdict, so a day and a week mean here what they mean there. */
function asPlan(held: HeldTask, verdict: Verdict | null): CalVerdict {
  if (!verdict || isRefused(verdict)) return verdict;
  const write = verdict.writes[0];
  if (write?.kind !== "plan") return null;
  return {
    change: { kind: "plan", name: held.name, was: held.task, change: write.change },
    title: held.title,
    hint: verdict.hint,
    said: verdict.said,
  };
}

const planDrop = (held: HeldTask, target: Target, now: PlanNow): CalVerdict => asPlan(held, dropOf([held], target, now, {}));

/** A task's pick, or a task of the side, dropped: on a day it is picked for it; on a week it has no day. */
function pickDrop(held: CalHeld & { is: "pick" | "side" }, target: CalTarget, ask: MoveAsk): CalVerdict {
  const task: HeldTask = { name: held.name, title: held.title, task: held.task };
  switch (target.at) {
    case "day":
    case "time":
      /* A task dropped on an hour takes the day and no hour: a thing with an hour is an event. */
      return held.is === "pick" && target.day === held.day ? null : planDrop(task, { kind: "day", day: target.day }, ask.now);
    case "side": {
      if (held.is === "side") return null;
      /* Back to the side, it loses its day and keeps its week. */
      return planDrop(task, { kind: "noday", week: held.task.week ?? weekHolding(held.day, ask.now.weekStart) }, ask.now);
    }
    case "week":
      return planDrop(task, { kind: "noday", week: target.week }, ask.now);
    case "pull":
      return null;
  }
}

/** A task's dates changed, said with the one that moved: its due date, else its start. */
function datesMove(item: CalItem, dates: Pick<TaskChange, "start" | "due">, now: PlanNow): CalVerdict {
  const task = item.task!;
  const start = "start" in dates ? (dates.start ?? undefined) : task.start;
  const due = "due" in dates ? (dates.due ?? undefined) : task.due;
  if (start === task.start && due === task.due) return null;
  const words = due !== task.due ? `due ${said(due!, now)}` : start ? `starts ${said(start, now)}` : "no start date";
  return {
    change: { kind: "dates", name: item.name, was: task, dates },
    title: item.title,
    hint: `${words[0]!.toUpperCase()}${words.slice(1)}`,
    said: `${item.title}: ${words}`,
  };
}

/** A deadline or a start dropped: its dates move by the days it was carried, keeping the span between. */
function datesDrop(item: CalItem, target: CalTarget, ask: MoveAsk): CalVerdict {
  const task: HeldTask = { name: item.name, title: item.title, task: item.task! };
  switch (target.at) {
    case "day":
    case "time": {
      const days = daysBetween(ask.from, target.day);
      return days ? datesMove(item, shiftTask(item.task!, days), ask.now) : null;
    }
    case "pull":
      return datesMove(item, taskEdge(item.task!, target.edge, target.day), ask.now);
    case "side":
    case "week":
      return planDrop(task, { kind: "noday", week: target.week }, ask.now);
  }
}

function projectDrop(held: CalHeld & { is: "project" }, target: CalTarget, ask: MoveAsk): CalVerdict {
  if (target.at === "side" || target.at === "week") return { refused: "A project’s date is a day: drop it on one." };
  if (target.at === "pull" || target.day === held.day) return null;
  const what = held.milestone ?? `the target of ${held.title}`;
  const to = said(target.day, ask.now);
  return {
    change: { kind: "project", name: held.name, milestone: held.milestone, from: held.day, to: target.day },
    title: held.title,
    hint: `Move ${what} to ${to}`,
    said: `Moved ${what} to ${to}`,
  };
}

/** What letting `held` go on `target` does. */
export function calDrop(held: CalHeld, target: CalTarget, ask: MoveAsk): CalVerdict {
  const fixed = whyFixed(held);
  if (fixed) return { refused: fixed };
  switch (held.is) {
    case "event":
      return eventDrop(held.item, target, ask);
    case "pick":
    case "side":
      return pickDrop(held, target, ask);
    case "dates":
      return datesDrop(held.item, target, ask);
    case "project":
      return projectDrop(held, target, ask);
    case "note":
      return null;
  }
}

/* -- by key ----------------------------------------------------------------------------------- */

/** The keys that move what is in hand: a day, a quarter hour, or its end by a quarter. */
export type MoveKey = "earlier" | "later" | "quarterEarlier" | "quarterLater" | "endEarlier" | "endLater";

/** What a key is heard against. */
export interface KeyAsk {
  now: PlanNow;
  /** The day it was walked to. */
  day: string;
  /** Whether the range is drawn in Hours, the one place an hour is moved. */
  hours: boolean;
  /** The days on the page, and the week its side holds. */
  first: string;
  last: string;
  sideWeek?: { week: string; first: string };
}

/** `Shift ←` and `Shift →` on a task picked for a day: the day beside, and before today its week with none. */
function pickByDay(held: CalHeld & { is: "pick" }, by: number, ask: KeyAsk): CalVerdict {
  const day = addDays(held.day, by);
  const target: CalTarget = day < ask.now.today ? { at: "side", week: "" } : { at: "day", day };
  return pickDrop(held, target, { now: ask.now, from: held.day });
}

/** On a task of the side: `Shift →` gives it the week's first day that has not gone. */
function sideByDay(held: CalHeld & { is: "side" }, by: number, ask: KeyAsk): CalVerdict {
  if (by < 0) return { refused: `${held.title} has no day yet: Shift+→ gives it one.` };
  const first = ask.sideWeek?.first ?? ask.first;
  const day = first > ask.now.today ? first : ask.now.today;
  return pickDrop(held, { at: "day", day }, { now: ask.now, from: day });
}

function byDay(held: CalHeld, by: number, ask: KeyAsk): CalVerdict {
  const at = { now: ask.now, from: ask.day };
  switch (held.is) {
    case "pick":
      return pickByDay(held, by, ask);
    case "side":
      return sideByDay(held, by, ask);
    case "project":
      return projectDrop(held, { at: "day", day: addDays(held.day, by) }, at);
    case "event":
      return eventDrop(held.item, { at: "day", day: addDays(ask.day, by) }, at);
    case "dates":
      return datesDrop(held.item, { at: "day", day: addDays(ask.day, by) }, at);
    case "note":
      return null;
  }
}

/** An event's end a quarter earlier or later, never less than a quarter after its start. */
function endByQuarter(item: CalItem, by: number, now: PlanNow): CalVerdict {
  const f = fieldsOf(item.event!);
  let minute = minutes(f.endTime) + by;
  let day = f.endDay;
  if (minute < 0) [day, minute] = [addDays(day, -1), minute + DAY_MINUTES];
  else if (minute >= DAY_MINUTES) [day, minute] = [addDays(day, 1), minute - DAY_MINUTES];
  const lines = withEdge(item.event!, "end", day, clockOf(minute), QUARTER);
  const got = eventMove(item, lines, now, "end");
  return got && !shorter(item.event!, lines, by) ? got : { refused: "An event lasts at least a quarter of an hour." };
}

/** Whether a pull that asked for later made it shorter instead: the event was under the least length. */
function shorter(was: NoteEvent, lines: { start: string; end: string | null }, by: number): boolean {
  if (by > 0 || !lines.end) return false;
  const f = fieldsOf(was);
  const g = fieldsOf({ start: lines.start, end: lines.end });
  return g.endDay === f.endDay && g.endTime === f.endTime;
}

/**
 * `Shift ↑` and `Shift ↓`: a quarter of an hour, in Hours, on an event at a time; with `Alt` its end.
 * A task has no hour, and these are `null` on one: in Tasks `Shift` with an arrow selects, and the
 * calendar has no selection.
 */
function byQuarter(held: CalHeld, by: number, end: boolean, ask: KeyAsk): CalVerdict {
  if (held.is !== "event") return null;
  const event = held.item.event!;
  if (isDay(event.start)) return { refused: "An all-day event has no hour: Shift+← and Shift+→ move its day." };
  if (!ask.hours) return { refused: "A quarter of an hour is moved in Hours: H." };
  if (end) return endByQuarter(held.item, by, ask.now);
  return eventMove(held.item, shiftEvent(event, 0, by, QUARTER), ask.now, "start");
}

/** What a key that moves does to the thing in hand. */
export function calKey(held: CalHeld, key: MoveKey, ask: KeyAsk): CalVerdict {
  const fixed = whyFixed(held);
  if (fixed) return { refused: fixed };
  switch (key) {
    case "earlier":
      return byDay(held, -1, ask);
    case "later":
      return byDay(held, 1, ask);
    case "quarterEarlier":
      return byQuarter(held, -QUARTER, false, ask);
    case "quarterLater":
      return byQuarter(held, QUARTER, false, ask);
    case "endEarlier":
      return byQuarter(held, -QUARTER, true, ask);
    case "endLater":
      return byQuarter(held, QUARTER, true, ask);
  }
}

/** `W` and `T` on a task of the calendar: Tasks' own (`weekToggle`, `dayToggle`). */
export function calToggle(held: CalHeld, key: "week" | "today", now: PlanNow): CalVerdict {
  const task = taskIn(held);
  if (!task) return null;
  return asPlan(task, key === "week" ? weekToggle([task], now) : dayToggle([task], now));
}

/* -- in the file ------------------------------------------------------------------------------ */

/** How the words of a task's log are stamped, and how a series keeps its clock. */
export interface ApplyAsk {
  weekStart: number;
  /** The moment, as a log entry writes it (`logStamp`). */
  stamp: string;
  zone: string;
}

const saysEvent = (text: string, was: NoteEvent | undefined): boolean => {
  const now = eventOf(text);
  return !!now && !!was && sameLines(now, was) && (now.repeat ?? null) === (was.repeat ?? null);
};

/** A plan write as `POST /__board/task/plan` makes it: the day kept inside its week, and the log's lines. */
function applyPlan(text: string, change: CalChange & { kind: "plan" }, ask: ApplyAsk): string | null {
  const was = taskOf(text);
  const drawn = change.was;
  if (!was || was.state !== drawn.state || was.week !== drawn.week || was.day !== drawn.day) return null;
  const { state, ...plan } = change.change;
  const next = withTask(text, { ...planChangeFor(was, plan, ask.weekStart), ...(state ? { state } : {}) });
  return taskLogWords(was, taskOf(next)).reduce((t, words) => withLogEntry(t, { at: ask.stamp, text: words }) ?? t, next);
}

function applyDates(text: string, change: CalChange & { kind: "dates" }): string | null {
  const was = taskOf(text);
  if (!was || was.start !== change.was.start || was.due !== change.was.due) return null;
  return withTask(text, change.dates);
}

/** A milestone's date or the target, in the project's note; every other line as it was. */
function applyProject(text: string, change: CalChange & { kind: "project" }): string | null {
  const project = projectOf(text);
  if (!project) return null;
  if (change.milestone === undefined) return project.target === change.from ? withProject(text, { target: change.to }) : null;
  const key = nameKey(change.milestone);
  const list = project.milestones ?? [];
  if (!list.some((m) => nameKey(m.name) === key && m.date === change.from)) return null;
  return withProject(text, { milestones: list.map((m) => (nameKey(m.name) === key ? { ...m, date: change.to } : m)) });
}

/** *All* of a series: its own lines moved as the occurrence was, with its `until:` and `skip:` (#736). */
function applySeries(text: string, item: CalItem, lines: { start: string; end: string | null }, zone: string): string | null {
  if (!saysEvent(text, item.series)) return null;
  const moved = seriesMoved(item.series!, item.occurrence!, lines, zone);
  return withSeries(withEvent(text, { start: moved.start, end: moved.end }), {
    ...(moved.until ? { until: moved.until } : {}),
    ...(moved.skip ? { skip: moved.skip } : {}),
  });
}

/**
 * The file's text with a change made — a series' occurrence as *All* — or `null` when the file no
 * longer says what was drawn, and nothing is to be written.
 */
export function applyChange(text: string, change: CalChange, ask: ApplyAsk): string | null {
  switch (change.kind) {
    case "event": {
      if (change.item.occurrence) return applySeries(text, change.item, change.lines, ask.zone);
      return saysEvent(text, change.item.event) ? withEvent(text, change.lines) : null;
    }
    case "dates":
      return applyDates(text, change);
    case "plan":
      return applyPlan(text, change, ask);
    case "project":
      return applyProject(text, change);
  }
}
