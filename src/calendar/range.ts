/**
 * What a day, a week or a month holds (#740; decisions C1.1, C2.0, C2.3, C3.3 and C4.3) — **one
 * answer, worked out from the index, and drawn nowhere.** `GET /__board/calendar`, the MCP tool
 * `calendar_range` and the Calendar page all call these functions over the same listing, so the
 * calendar, an agent and *This week* in Tasks (#726, through {@link weekPlan}) never count a week two
 * ways.
 *
 * A day holds, in this order (C2.0):
 *
 * - **its marks** — a task's deadline (`due:`), which says it is overdue once the day has passed and
 *   the task is not finished; a project's milestone or target date, saying the project's name; an
 *   event that lasts all day, or a day or more. A mark that covers several days (an event across
 *   days, a task from its `start:` to its `due:`) is one mark, listed on each of its days with its
 *   `first` and `last`;
 * - **its events**, by the time they start, each saying where it is from — the vault, or another
 *   calendar (#738). A series (#736) is its occurrences over the days asked, through `occurrences()`,
 *   never a walk of the series;
 * - **its tasks**: those picked for it (`day:`). A finished task stays on its day; one that is not
 *   finished stays while its day is today or later, and once that day has passed it goes back to its
 *   week's side, as *Left this week* (T3.1) or carried (T3.2);
 * - **a count of the notes made on it**, with their list (C2.3). A note is never a row among the plans.
 *
 * Beside the days: **the week's side** — its tasks with no day yet, how many of its tasks are done, and
 * how many wait in Todo — and **what next week already holds** (C4.3). A month holds **no picked task
 * on any day** (C3.3): each of its weeks says how many tasks are planned for it, and for this week and
 * the weeks before, how many of them are done.
 *
 * **Every day is a calendar square in the zone the caller names** — the vault's on the server, the
 * viewer's on the page, which is the vault's unless the person chose another (*The time zone*) — and
 * every step is on the calendar (`src/note/week.ts`), never twenty-four hours added to a moment. Which
 * days a week holds is *Weeks start on*, passed in: a snapshot reads no preference.
 *
 * No browser, no React, no `@/` aliases: the server bundles this.
 */
import { collation } from "../locale";
import { EVENT_LENGTH_MS, hasOffset, isDay, type NoteEvent } from "../note/event";
import { type PlanNow, planOf, todayIn, weekTasks, type WeekTask } from "../note/plan";
import type { Project } from "../note/project";
import { occurrences } from "../note/series";
import { finished, stateRank, type Task } from "../note/task";
import { inTemplates } from "../note/template";
import { inWeek, plusDays, plusWeeks, weekDays, weekHolding, weeksBetween } from "../note/week";
import { instantOf } from "../note/zone";
import { type KeptRow, matchKept, movedTo, type Tie } from "./kept";

/** The three ranges an answer is asked for. */
export const RANGES = ["day", "week", "month"] as const;
export type RangeKind = (typeof RANGES)[number];

/** What an answer is measured against: today and the week's first day (`PlanNow`), and the zone a day is read in. */
export interface RangeNow extends PlanNow {
  zone: string;
}

/** An occurrence of an event from another calendar (#738), as the page and the server both hold one. */
export interface OutsideIn {
  /** Its calendar's id and the event's own `UID`: with its start, a key no file can have. */
  id: string;
  uid: string;
  title: string;
  /** Its calendar's name, and when its copy was read. */
  calendar: string;
  read: string | null;
  where?: string;
  event: NoteEvent;
}

/** The key an outside event goes by, where a vault event goes by its file. */
export const outsideKey = (o: Pick<OutsideIn, "id" | "uid" | "event">): string => `outside:${o.id}:${o.uid}:${o.event.start}`;

/** The index, as `/__board/list` answers it: what an answer is worked out from. No file is read. */
export interface RangeIndex {
  notes: readonly string[];
  titles?: Readonly<Record<string, string>>;
  tasks?: Readonly<Record<string, Task>>;
  events?: Readonly<Record<string, NoteEvent>>;
  projects?: Readonly<Record<string, Project>>;
  created?: Readonly<Record<string, string>>;
  /** The templates folder: what is in it is on no day, whatever its frontmatter says. */
  templates?: string | null;
  /** The other calendars' occurrences over the days asked, and a day either side. */
  outside?: readonly OutsideIn[];
  /**
   * How the outside events the kept files name stand (#739), by `tieKey`: a kept file and the outside
   * event it was kept from are one row, not two (`matchKept`). Absent, every kept file is a plain event.
   */
  ties?: ReadonlyMap<string, Tie>;
}

/** A task as the plan reads it: its note, its title, the task and what its plan says today. */
export interface PlanTask extends WeekTask {
  title: string;
}

/** An event on the days asked: one occurrence of a series, or the event itself. */
export interface RangeEvent {
  /** Its file — a series' file for an occurrence — or {@link outsideKey} for an outside one. */
  name: string;
  title: string;
  /** Its times, and its place: an occurrence's own. */
  event: NoteEvent;
  /** The first and the last day it touches, in the zone asked. */
  first: string;
  last: string;
  /** A date, or a time that lasts a day or more: a mark, not an event at a time. */
  allDay: boolean;
  /** A time's start and end, in milliseconds. */
  at?: { start: number; end: number };
  /** The day the series puts this occurrence on, and the series' own lines (#736). */
  occurrence?: string;
  series?: NoteEvent;
  /** From another calendar (#738): not a file — its calendar's name and id, and the event's `UID`. Absent, from the vault. */
  outside?: { calendar: string; read: string | null; id: string; uid: string };
  /**
   * A file kept from another calendar's event, whose calendar is here (#739): `same`, `moved` — drawn at
   * the outside event's time now, the file keeping its own until the person says yes — or `gone`.
   */
  kept?: KeptRow;
}

/** What a mark is. */
type MarkKind = "milestone" | "target" | "event" | "deadline" | "start";

interface MarkBase {
  /** The note it opens: the task's, the project's, the event's — or an outside event's key. */
  name: string;
  /** What it says: the task's, the event's or the project's title. */
  title: string;
  /** The days it covers: one, or several for an event across days or a task from its start. */
  first: string;
  last: string;
}

/**
 * A mark on a day: what is fixed. A **deadline** is a task's `due:` — from its `start:` when it has
 * one, which is the span the calendar has always drawn — and `overdue` once today is after it and the
 * task is not finished. A **start** is a task's `start:` with no `due:`. A **milestone** and a
 * **target** are a project's dates, saying its name. An **event** is one that lasts all day.
 */
export type Mark =
  | (MarkBase & { kind: "deadline"; due: string; overdue: boolean; task: Task })
  | (MarkBase & { kind: "start"; task: Task })
  | (MarkBase & { kind: "milestone"; milestone: string })
  | (MarkBase & { kind: "target" })
  | (MarkBase & { kind: "event"; item: RangeEvent });

/** A note made on a day: its name and its title. */
interface NoteMade {
  name: string;
  title: string;
}

/** What one day holds. */
export interface DayHolds {
  day: string;
  marks: Mark[];
  events: RangeEvent[];
  tasks: PlanTask[];
  notes: { count: number; list: NoteMade[] };
}

/**
 * One week's plan (#720, T3.1, T5.4): what *This week* in Tasks shows and the calendar's side holds.
 * **#726 builds *This week* on this**, so the two layouts are one plan.
 */
export interface WeekPlan {
  week: string;
  /** The days it holds, by *Weeks start on*. */
  first: string;
  last: string;
  /** Every task of the week, in `weekTasks`' order: carried first, then by day, then by state. */
  tasks: PlanTask[];
  /**
   * Its tasks on no day of it yet: those with no pick, those carried into it, and those whose pick is
   * a day already past and are not finished (*Left this week*).
   */
  noDay: PlanTask[];
  /** How many of its tasks are planned — all but the cancelled — and how many of those are done. */
  planned: number;
  done: number;
}

/** The side of a day or a week: its week's plan, and how many tasks wait in Todo for a week. */
interface WeekSide extends Omit<WeekPlan, "tasks"> {
  waiting: number;
}

/** What next week already holds (C4.3): how many tasks are planned for it, and its marks. */
interface NextWeek {
  week: string;
  first: string;
  last: string;
  tasks: number;
  marks: Mark[];
}

/** A month's week (C3.3): how many tasks are planned for it — and for this week and the past, how many are done. */
export interface MonthWeek {
  week: string;
  first: string;
  last: string;
  when: "past" | "this" | "coming";
  planned: number;
  done?: number;
}

/** The answer for a day, a week or a month. */
export interface RangeAnswer {
  range: RangeKind;
  /** The day asked about, and the days the answer holds: a month is its whole weeks. */
  date: string;
  first: string;
  last: string;
  today: string;
  weekStart: number;
  zone: string;
  days: DayHolds[];
  /** A day's and a week's side. */
  week?: WeekSide;
  next?: NextWeek;
  /** A month's weeks. */
  weeks?: MonthWeek[];
}

/** What {@link calendarDays} answers: each day from the first asked to the last, and each week that holds one. */
export interface DaysAnswer {
  days: DayHolds[];
  weeks: WeekPlan[];
}

/* -- days and moments ------------------------------------------------------------------------- */

const DAY_MS = 86_400_000;

/** An instant written as the index writes `created`: its UTC day first. */
const UTC_DAY = /^\d{4}-\d{2}-\d{2}T/;

/** A time as a moment, in `zone` when it carries no offset; a date is its midnight there. */
function momentIn(when: string, zone: string): number {
  if (isDay(when))
    return instantOf({ year: Number(when.slice(0, 4)), month: Number(when.slice(5, 7)), day: Number(when.slice(8, 10)) }, zone);
  if (hasOffset(when)) return Date.parse(when);
  const [date, clock] = when.split("T") as [string, string];
  const [h, m, sec] = clock.split(":").map(Number) as [number, number, number | undefined];
  return instantOf(
    {
      year: Number(date.slice(0, 4)),
      month: Number(date.slice(5, 7)),
      day: Number(date.slice(8, 10)),
      hour: h,
      minute: m,
      second: sec ?? 0,
    },
    zone,
  );
}

/**
 * Where an event is, in `zone`: its days and, timed, its moments. An end before the start is none; a
 * timed event with no end lasts an hour (`EVENT_LENGTH_MS`). The calendar's `placeEvent` is this in
 * the zone the page shows.
 */
export function placed(event: NoteEvent, zone: string): Pick<RangeEvent, "first" | "last" | "allDay" | "at"> {
  if (isDay(event.start)) {
    const last = event.end && isDay(event.end) && event.end >= event.start ? event.end : event.start;
    return { first: event.start, last, allDay: true };
  }
  const start = momentIn(event.start, zone);
  const said = event.end ? momentIn(event.end, zone) : Number.NaN;
  const end = said > start ? said : start + EVENT_LENGTH_MS;
  return { first: todayIn(zone, start), last: todayIn(zone, end - 1), allDay: end - start >= DAY_MS, at: { start, end } };
}

/** Every day from `first` to `last`, inclusive. */
function daysFrom(first: string, last: string): string[] {
  const out: string[] = [];
  for (let d = first; d <= last; d = plusDays(d, 1)) out.push(d);
  return out;
}

/** The days a range holds around `date`: the day; its week; or its month's whole weeks. */
export function rangeDays(range: RangeKind, date: string, weekStart: number): { first: string; last: string } {
  switch (range) {
    case "day":
      return { first: date, last: date };
    case "week":
      return weekDays(weekHolding(date, weekStart), weekStart);
    case "month": {
      const firstOfMonth = `${date.slice(0, 8)}01`;
      const lastOfMonth = plusDays(`${plusDays(firstOfMonth, 32).slice(0, 8)}01`, -1);
      return {
        first: weekDays(weekHolding(firstOfMonth, weekStart), weekStart).first,
        last: weekDays(weekHolding(lastOfMonth, weekStart), weekStart).last,
      };
    }
    default:
      return assertNever(range);
  }
}

function assertNever(x: never): never {
  throw new Error(`not a range: ${String(x)}`);
}

/* -- the week ----------------------------------------------------------------------------------- */

/** Whether a task picked for a day stays on it on `today`: finished, or its day not yet past. */
function staysOnDay(task: Task, today: string): boolean {
  return !!task.day && (finished(task.state) || task.day >= today);
}

const titleOf = (index: Pick<RangeIndex, "titles">, name: string): string =>
  index.titles?.[name] ?? name.slice(name.lastIndexOf("/") + 1);

/**
 * One week's plan: its tasks (`weekTasks`: planned for it, and for this week every task carried
 * into it), those on no day of it yet, and its counts. **The function *This week* in Tasks calls
 * (#726)**, and the calendar's side and a month's week cell are this — one plan in two layouts.
 */
export function weekPlan(index: Pick<RangeIndex, "tasks" | "titles" | "templates">, week: string, now: PlanNow): WeekPlan {
  const listed = weekTasks(index.tasks ?? {}, week, now, (name) => inTemplates(name, index.templates));
  const tasks = listed.map((t) => ({ ...t, title: titleOf(index, t.name) }));
  const onItsDay = (t: PlanTask) => !t.plan.carried && staysOnDay(t.task, now.today) && inWeek(t.task.day!, week, now.weekStart);
  return {
    week,
    ...weekDays(week, now.weekStart),
    tasks,
    noDay: tasks.filter((t) => !onItsDay(t)),
    planned: tasks.filter((t) => t.task.state !== "cancelled").length,
    done: tasks.filter((t) => t.task.state === "done").length,
  };
}

/** The tasks that wait in Todo, by name: in Todo and planned for no week (*Pull from Todo*). */
export function waitingInTodo(index: Pick<RangeIndex, "tasks" | "templates">): string[] {
  return Object.entries(index.tasks ?? {})
    .filter(([name, task]) => task.state === "todo" && !task.week && !task.day && !inTemplates(name, index.templates))
    .map(([name]) => name);
}

/* -- the days ----------------------------------------------------------------------------------- */

const MARK_RANK: Readonly<Record<MarkKind, number>> = { milestone: 0, target: 1, event: 2, deadline: 3, start: 4 };

const byTitle = (a: { title: string }, b: { title: string }): number => collation({ numeric: true }).compare(a.title, b.title);

/** A task's mark: its deadline, from its start when it has one; or its start alone. */
function taskMark(name: string, title: string, task: Task, today: string): Mark | undefined {
  if (task.due) {
    const first = task.start && task.start <= task.due ? task.start : task.due;
    const overdue = task.due < today && !finished(task.state);
    return { kind: "deadline", name, title, first, last: task.due, due: task.due, overdue, task };
  }
  if (task.start) return { kind: "start", name, title, first: task.start, last: task.start, task };
  return undefined;
}

/**
 * Whether an event that does not repeat is, by its days as written, more than a day from `near` — so
 * on none of its days in any zone. Placing one reads it in the zone, which is the cost of a range.
 */
function writtenFar(event: NoteEvent, near: { from: string; to: string }): boolean {
  const start = event.start.slice(0, 10);
  const end = event.end && event.end.slice(0, 10) > start ? event.end.slice(0, 10) : start;
  return start > near.to || plusDays(end, 1) < near.from;
}

/** Where a vault event is around `first` to `last`: itself, or each occurrence of a series (#736) a day either side. */
export function eventPlaces(
  name: string,
  title: string,
  series: NoteEvent,
  first: string,
  last: string,
  zone: string,
): RangeEvent[] {
  if (!series.repeat) return [{ name, title, event: series, ...placed(series, zone) }];
  return occurrences(series, plusDays(first, -1), plusDays(last, 1), zone).map((o) => {
    const event: NoteEvent = {
      start: o.start,
      ...(o.end ? { end: o.end } : {}),
      ...(series.where ? { where: series.where } : {}),
    };
    return { name, title, event, ...placed(event, zone), occurrence: o.date, series };
  });
}

/** An outside occurrence, placed as a vault event is. */
function outsidePlace(o: OutsideIn, zone: string): RangeEvent {
  const event = o.where ? { ...o.event, where: o.where } : o.event;
  const outside = { calendar: o.calendar, read: o.read, id: o.id, uid: o.uid };
  return { name: outsideKey(o), title: o.title, event, ...placed(event, zone), outside };
}

/** The days being filled: each by its date, the first and the last, and what is left out (templates). */
interface Filling {
  days: Map<string, DayHolds>;
  first: string;
  last: string;
  /** Days `first` and `last` and the one either side: a written day is within one of the zone's. */
  near: { from: string; to: string };
  skip(name: string): boolean;
}

/** Put a thing over several days on each of them that is asked about. */
function onDays(f: Filling, from: string, to: string, put: (d: DayHolds) => void): void {
  for (let d = from < f.first ? f.first : from; d <= to && d <= f.last; d = plusDays(d, 1)) put(f.days.get(d)!);
}

/** Each task's mark — its deadline, or its start — and its pick, on the day it stays on. */
function putTasks(f: Filling, index: RangeIndex, now: RangeNow): void {
  for (const [name, task] of Object.entries(index.tasks ?? {})) {
    if (f.skip(name)) continue;
    const title = titleOf(index, name);
    const mark = taskMark(name, title, task, now.today);
    if (mark) onDays(f, mark.first, mark.last, (d) => d.marks.push(mark));
    const on = task.day && staysOnDay(task, now.today) ? f.days.get(task.day) : undefined;
    if (on) on.tasks.push({ name, title, task, plan: planOf(task, now) });
  }
}

/** Each project's milestones and target, as marks saying its name. */
function putProjects(f: Filling, index: RangeIndex): void {
  for (const [name, project] of Object.entries(index.projects ?? {})) {
    if (f.skip(name)) continue;
    const title = titleOf(index, name);
    for (const m of project.milestones ?? [])
      if (m.date)
        f.days.get(m.date)?.marks.push({ kind: "milestone", name, title, first: m.date, last: m.date, milestone: m.name });
    const target = project.target;
    if (target) f.days.get(target)?.marks.push({ kind: "target", name, title, first: target, last: target });
  }
}

/**
 * The vault's events and the other calendars': all day as a mark, timed as an event, on each day it
 * touches. An event whose days as written are further than a day from the range is not placed. A kept
 * file stands for the outside occurrences it was kept from, which are left out (#739, `matchKept`), and
 * one whose outside event moved is placed at that event's time now.
 */
function putEvents(f: Filling, index: RangeIndex, now: RangeNow): void {
  const outside = index.outside ?? [];
  const ones = outside.map((o) => ({ calendar: o.calendar, uid: o.uid, ...o.event, key: outsideKey(o) }));
  const { rows, hidden } = index.ties ? matchKept(index.events ?? {}, ones, index.ties) : { rows: undefined, hidden: undefined };
  const placedEvents: RangeEvent[] = [];
  for (const [name, written] of Object.entries(index.events ?? {})) {
    const kept = rows?.get(name);
    const event = kept?.state === "moved" ? movedTo(written, kept.now) : written;
    if (index.tasks?.[name] || f.skip(name) || (!event.repeat && writtenFar(event, f.near))) continue;
    const places = eventPlaces(name, titleOf(index, name), event, f.first, f.last, now.zone);
    placedEvents.push(...(kept ? places.map((p) => ({ ...p, kept })) : places));
  }
  for (const o of outside) if (!hidden?.has(outsideKey(o))) placedEvents.push(outsidePlace(o, now.zone));
  for (const item of placedEvents) {
    if (!item.allDay) onDays(f, item.first, item.last, (d) => d.events.push(item));
    else {
      const mark: Mark = { kind: "event", name: item.name, title: item.title, first: item.first, last: item.last, item };
      onDays(f, item.first, item.last, (d) => d.marks.push(mark));
    }
  }
}

/** Whether an instant the index wrote, `created`, is more than a day from the range: on none of its days. */
const madeFar = (made: string, near: { from: string; to: string }): boolean =>
  UTC_DAY.test(made) && (made.slice(0, 10) < near.from || made.slice(0, 10) > near.to);

/**
 * Each note made on a day, by the index's `created` read in the zone: every note but a task and an
 * event. Only the few near the range are read in the zone — on 50,000 notes that is the whole cost.
 */
function putNotes(f: Filling, index: RangeIndex, now: RangeNow): void {
  for (const name of index.notes) {
    const made = index.created?.[name];
    if (!made || madeFar(made, f.near) || index.tasks?.[name] || index.events?.[name] || f.skip(name)) continue;
    const at = Date.parse(made);
    if (!Number.isNaN(at)) f.days.get(todayIn(now.zone, at))?.notes.list.push({ name, title: titleOf(index, name) });
  }
}

/** A day's order: marks by kind, events by time, tasks by state, notes by title. */
function sortDay(d: DayHolds): void {
  d.marks.sort((a, b) => MARK_RANK[a.kind] - MARK_RANK[b.kind] || a.first.localeCompare(b.first) || byTitle(a, b));
  d.events.sort((a, b) => a.at!.start - b.at!.start || a.at!.end - b.at!.end || byTitle(a, b));
  d.tasks.sort((a, b) => stateRank(a.task.state) - stateRank(b.task.state) || byTitle(a, b));
  d.notes.list.sort(byTitle);
  d.notes.count = d.notes.list.length;
}

/**
 * Each day from `first` to `last` and what it holds, and the plan of each week that holds one of
 * them. The page's calendar draws its views from this; {@link calendarRange} shapes it into a day,
 * a week or a month. One pass over the index: nothing is read but the listing.
 */
export function calendarDays(index: RangeIndex, first: string, last: string, now: RangeNow): DaysAnswer {
  const days = new Map<string, DayHolds>();
  for (const day of daysFrom(first, last))
    days.set(day, { day, marks: [], events: [], tasks: [], notes: { count: 0, list: [] } });
  const f: Filling = {
    days,
    first,
    last,
    near: { from: plusDays(first, -1), to: plusDays(last, 1) },
    skip: (name) => inTemplates(name, index.templates),
  };
  putTasks(f, index, now);
  putProjects(f, index);
  putEvents(f, index, now);
  putNotes(f, index, now);
  for (const d of days.values()) sortDay(d);
  const weeks: WeekPlan[] = [];
  for (let w = weekHolding(first, now.weekStart); w <= weekHolding(last, now.weekStart); w = plusWeeks(w, 1))
    weeks.push(weekPlan(index, w, now));
  return { days: [...days.values()], weeks };
}

/* -- a range ------------------------------------------------------------------------------------ */

/** The marks of some days, each once: a mark across days is listed on each of them. */
function marksOnce(days: readonly DayHolds[]): Mark[] {
  const seen = new Set<string>();
  const out: Mark[] = [];
  for (const d of days)
    for (const m of d.marks) {
      const key = `${m.kind}\u0000${m.name}\u0000${m.first}\u0000${m.kind === "milestone" ? m.milestone : ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(m);
    }
  return out;
}

/** What next week already holds: how many tasks are planned for it, and its marks (C4.3). */
function nextWeek(index: RangeIndex, week: string, now: RangeNow): NextWeek {
  const next = plusWeeks(week, 1);
  const { first, last } = weekDays(next, now.weekStart);
  const { days, weeks } = calendarDays(index, first, last, now);
  return { week: next, first, last, tasks: weeks[0]!.planned, marks: marksOnce(days) };
}

/**
 * A month's week from its plan (C3.3): how many tasks are planned for it, whether it is past, this
 * week or to come, and — except for one to come — how many are done. The route's month and the
 * page's are both this.
 */
export function monthWeek(w: WeekPlan, now: PlanNow): MonthWeek {
  const behind = weeksBetween(w.week, weekHolding(now.today, now.weekStart));
  const when = behind > 0 ? "past" : behind === 0 ? "this" : "coming";
  return {
    week: w.week,
    first: w.first,
    last: w.last,
    when,
    planned: w.planned,
    ...(when === "coming" ? {} : { done: w.done }),
  };
}

/**
 * What a day, a week or a month around `date` holds (#740). A day and a week carry their week's side
 * and what next week holds; a month carries each week's count instead, and none of its days holds a
 * picked task (C3.3).
 */
export function calendarRange(index: RangeIndex, ask: { range: RangeKind; date: string }, now: RangeNow): RangeAnswer {
  const { first, last } = rangeDays(ask.range, ask.date, now.weekStart);
  const { days, weeks } = calendarDays(index, first, last, now);
  const base = { range: ask.range, date: ask.date, first, last, today: now.today, weekStart: now.weekStart, zone: now.zone };
  switch (ask.range) {
    case "day":
    case "week": {
      const { tasks: _all, ...plan } = weeks[0]!;
      return { ...base, days, week: { ...plan, waiting: waitingInTodo(index).length }, next: nextWeek(index, plan.week, now) };
    }
    case "month":
      return { ...base, days: days.map((d) => ({ ...d, tasks: [] })), weeks: weeks.map((w) => monthWeek(w, now)) };
    default:
      return assertNever(ask.range);
  }
}
