/**
 * A day as a list, and a week as seven of them (#742; decisions C3.1, C4.0 and C4.1): what each row
 * of a day leads with, what it says, whether it is over, and the shape a week takes in the width it
 * has. Worked out from the range answer's day (`range.ts`, #740) — its marks, its events by time,
 * the tasks picked for it and the notes made on it, in that order — so the page, the route and an
 * agent say one day; nothing is placed or sorted again here.
 *
 * **What is past goes quiet** (C4.1): an event that is over, a finished task, and a mark whose day or
 * span is gone. A deadline that has passed unfinished is not quiet: it says *Overdue*, the only heavy
 * word on the page. An event is over at its end moment, so `now` is handed in and a day is compared
 * as a day.
 *
 * No browser, no React: plain arithmetic, held by `test/calendar-list.test.ts`.
 */
import { finished, numberText, type TaskState } from "../note/task";
import { dayItem, eventItem, markItem } from "./bridge";
import { isOver, MARK_WORD, type Kept } from "./hours";
import { calendarDate, clock, repeatWords, type CalItem, type CalKind } from "./model";
import type { DayHolds, Mark, PlanTask, RangeEvent } from "./range";

/**
 * The narrowest a week's column is drawn, in pixels — a working number (C3.1). A week with less
 * room than seven of these is its days down the page.
 */
export const WEEK_COLUMN_MIN = 120;

/** A week side by side, or its days down the page. */
export type WeekShape = "columns" | "bands";

/** The shape a week takes in `width` pixels. */
export const weekShape = (width: number): WeekShape => (width >= 7 * WEEK_COLUMN_MIN ? "columns" : "bands");

/** What a row opens: a task's note, an event's, a project's, a note — or nothing, an outside event. */
type EntryKind = CalKind | "project";

/** One row of a day. */
export interface Entry {
  key: string;
  kind: EntryKind;
  /** What a press opens, and what the item's menu acts on. */
  item: CalItem;
  /** Whether it offers the item's menu: not a project's mark, which would offer to trash the project. */
  menu: boolean;
  /** A mark's word before its name — *Due*, *Starts*, *Milestone*, *Target*, *All day* — which is outlined. */
  word?: string;
  /** What an event leads with: its time. */
  time?: string;
  /** The state mark a task leads with, and a finished task's deadline carries. */
  state?: TaskState;
  /** A task's number, `#31`. */
  number?: string;
  /** A project's milestone, when this is one: which of the project's dates it is (#747). */
  milestone?: string;
  name: string;
  /** The one fact at the right of a day as a list: how long, where, which calendar, which project. */
  fact?: string;
  /** What a kept event says of the outside event it was kept from, when they differ (#739). */
  said?: string;
  /** A deadline passed and unfinished: *Overdue*, in the fact's place, and the only heavy word. */
  overdue: boolean;
  /** Over, finished, or gone by. */
  quiet: boolean;
}

/** A day as its rows, in the order it holds them (C2.0). */
export interface DayList {
  day: string;
  marks: Entry[];
  events: Entry[];
  tasks: Entry[];
  /** The notes made on it, behind their count (C2.3). */
  notes: Entry[];
}

/**
 * What a day is listed against: what Display keeps — the kinds, its project and its tag, the hours'
 * own (`Kept`) — today and the moment, and a note's project.
 */
export interface ListAsk extends Kept {
  today: string;
  /** Milliseconds: an event whose end is at or before this is over. */
  now: number;
  /** The title of the project a note is in, when it is in one. */
  projectOf(name: string): string | undefined;
}

const WEEKDAY = new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "UTC" });
const MONTH = new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" });

/** A day beside the one it is said on: *Fri 11*, and with its month when that is another: *Fri 1 Jan*. */
function near(day: string, from: string): string {
  const words = `${WEEKDAY.format(calendarDate(day))} ${Number(day.slice(8, 10))}`;
  return day.slice(0, 7) === from.slice(0, 7) ? words : `${words} ${MONTH.format(calendarDate(day))}`;
}

/** The days a mark covers, as its fact says them on `day`: *Wed 9 to Fri 11*; nothing for one day. */
const spanWords = (first: string, last: string, day: string): string | undefined =>
  first === last ? undefined : `${near(first, day)} to ${near(last, day)}`;

/** An event's time as its row leads with it: its start, or on the day it runs into, when it ends. */
function leadTime(e: RangeEvent, day: string): string {
  return day > e.first ? `to ${clock(e.at!.end)}` : clock(e.at!.start);
}

/** How long a timed event is, or when it ends when that says more: *30 min*, *1 h*, *to 21:00*. */
function lengthWords(e: RangeEvent, day: string): string {
  const { start, end } = e.at!;
  if (day > e.first) return `from ${clock(start)}`;
  if (e.last > e.first) return `to ${near(e.last, day)}, ${clock(end)}`;
  const minutes = Math.round((end - start) / 60_000);
  if (minutes < 60) return `${minutes} min`;
  return minutes === 60 ? "1 h" : `to ${clock(end)}`;
}

/** What a kept event says when it and its outside event differ (#739). */
function keptSaid(e: RangeEvent): string | undefined {
  if (e.kept?.state === "moved") return "Moved";
  return e.kept?.state === "gone" ? `Gone from ${e.kept.calendar}` : undefined;
}

/** The one fact an event says at the right: which calendar, where, that it repeats, or how long. */
function eventFact(e: RangeEvent, day: string): string | undefined {
  if (e.outside) return e.outside.calendar;
  if (e.kept?.state === "same") return `${e.kept.calendar}, kept`;
  if (e.event.where) return e.event.where;
  if (e.series?.repeat) return repeatWords({ ...e.series, until: undefined });
  return e.at && !e.allDay ? lengthWords(e, day) : spanWords(e.first, e.last, day);
}

function eventEntry(e: RangeEvent, day: string, ask: ListAsk, word?: string): Entry {
  const said = keptSaid(e);
  const item = eventItem(e);
  return {
    key: `event:${e.name}:${e.occurrence ?? e.event.start}`,
    kind: "event",
    item,
    menu: true,
    ...(word ? { word } : { time: leadTime(e, day) }),
    name: e.title,
    ...(said ? { said, fact: said } : { fact: eventFact(e, day) }),
    overdue: false,
    quiet: isOver(item, ask.today, ask.now),
  };
}

/** A deadline's or a start's row: on the days before its due date it says when that is. */
function taskMark(m: Extract<Mark, { kind: "deadline" | "start" }>, day: string, ask: ListAsk): Entry {
  const done = finished(m.task.state);
  const deadline = m.kind === "deadline";
  const due = deadline && day === m.due;
  const overdue = due && m.overdue;
  return {
    key: `${m.kind}:${m.name}`,
    kind: "task",
    /* A deadline and a start are always an item of the calendar's own (`bridge.ts`). */
    item: markItem(m)![1],
    menu: true,
    word: !deadline || due ? MARK_WORD[m.kind] : `${MARK_WORD[m.kind]} ${near(m.due, day)}`,
    ...(done ? { state: m.task.state } : {}),
    ...(m.task.number ? { number: numberText(m.task.number) } : {}),
    name: m.title,
    fact: overdue ? "Overdue" : ask.projectOf(m.name),
    overdue,
    quiet: done || (!deadline && m.first < ask.today),
  };
}

/** A project's milestone or target date, which opens the project. */
function projectMark(m: Extract<Mark, { kind: "milestone" | "target" }>, ask: ListAsk): Entry {
  const milestone = m.kind === "milestone";
  return {
    key: `${m.kind}:${m.name}:${milestone ? m.milestone : ""}`,
    kind: "project",
    item: { kind: "note", name: m.name, title: m.title, first: m.first, last: m.last, allDay: true },
    menu: false,
    word: MARK_WORD[m.kind],
    name: milestone ? m.milestone : m.title,
    ...(milestone ? { fact: m.title, milestone: m.milestone } : {}),
    overdue: false,
    quiet: m.first < ask.today,
  };
}

function assertNever(x: never): never {
  throw new Error(`not a mark: ${JSON.stringify(x)}`);
}

/** A mark's row, or nothing when its kind is off or the filters leave it out. */
function markEntry(m: Mark, day: string, ask: ListAsk): Entry | undefined {
  switch (m.kind) {
    case "deadline":
    case "start":
      return ask.shown.has("task") && ask.inScope(m.name) ? taskMark(m, day, ask) : undefined;
    case "milestone":
    case "target":
      /* A project's date is neither a task nor an event: no kind switches it off. */
      return ask.project(m.name) ? projectMark(m, ask) : undefined;
    case "event":
      return ask.shown.has("event") && ask.inScope(m.name) ? eventEntry(m.item, day, ask, "All day") : undefined;
    default:
      return assertNever(m);
  }
}

/** A task picked for the day: its state mark, its number and title, and *Overdue* or its project. */
function taskEntry(t: PlanTask, day: string, ask: ListAsk): Entry {
  const done = finished(t.task.state);
  const overdue = !done && !!t.task.due && t.task.due < ask.today;
  return {
    key: `day:${t.name}`,
    kind: "task",
    item: dayItem(t, day),
    menu: true,
    state: t.task.state,
    ...(t.task.number ? { number: numberText(t.task.number) } : {}),
    name: t.title,
    fact: overdue ? "Overdue" : ask.projectOf(t.name),
    overdue,
    quiet: done,
  };
}

/** One day of the range answer as its rows. */
export function dayList(d: DayHolds, ask: ListAsk): DayList {
  const marks = d.marks.map((m) => markEntry(m, d.day, ask)).filter((e): e is Entry => !!e);
  const events = ask.shown.has("event") ? d.events.filter((e) => ask.inScope(e.name)).map((e) => eventEntry(e, d.day, ask)) : [];
  const tasks = ask.shown.has("task") ? d.tasks.filter((t) => ask.inScope(t.name)).map((t) => taskEntry(t, d.day, ask)) : [];
  const notes: Entry[] = ask.shown.has("note")
    ? d.notes.list
        .filter((n) => ask.inScope(n.name))
        .map((n) => ({
          key: `note:${n.name}`,
          kind: "note",
          item: { kind: "note", name: n.name, title: n.title, first: d.day, last: d.day, allDay: true },
          menu: true,
          name: n.title,
          overdue: false,
          quiet: true,
        }))
    : [];
  return { day: d.day, marks, events, tasks, notes };
}

/** The notes' count, a day's last line (C2.3). */
export const notesWords = (count: number): string => `${count} ${count === 1 ? "note" : "notes"} made`;

/** What an empty day says: *Nothing yet* from today on, *Nothing* once it has gone. */
export const emptyWords = (day: string, today: string): string => (day < today ? "Nothing" : "Nothing yet");
