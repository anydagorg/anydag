/**
 * What a month draws, and where (#744; decisions C3.3 and C4.0): **a day holds what is fixed** — its
 * marks and its events — **three lines of it and then how many more**, an event across days is one
 * band, and each week says what it holds. No task is drawn on the day it is picked for.
 *
 * Plain arithmetic over the items the page already places and the range answer's days and weeks
 * (`range.ts`): no DOM, no React, no clock read — today and now are passed in. The drawing is
 * `src/ui/CalendarMonth.tsx`'s.
 */
import { collation } from "../locale";
import { finished } from "../note/task";
import { type Bar, type CalItem, lanes } from "./model";
import type { DayHolds, Mark, MonthWeek } from "./range";

/** How many lines a day shows before the rest are *N more*. */
export const MONTH_LINES = 3;

/** How many signs a day wears on a phone: as many as a desktop day has lines. */
const DAY_SIGNS = MONTH_LINES;

/** A project's milestone or its target date, as the range answer marks it. */
export type ProjectMark = Extract<Mark, { kind: "milestone" | "target" }>;

/** One thing a month draws: an item of the calendar's, or a project's mark, which no item is. */
export type MonthThing = { key: string; first: string; last: string } & (
  | { is: "item"; item: CalItem }
  | { is: "project"; mark: ProjectMark }
);

/** Whether a thing is a **mark** — outlined, a square on a phone — rather than an event: a task's date, or a project's. */
export const isMark = (t: MonthThing): boolean => t.is === "project" || t.item.kind === "task";

/**
 * The order a day reads its lines in (C2.0): the marks — a milestone, a target, an event that lasts
 * all day, a deadline, a start — then the events by their times.
 */
function rank(t: MonthThing): number {
  if (t.is === "project") return t.mark.kind === "milestone" ? 0 : 1;
  if (t.item.kind === "task") return t.item.as === "deadline" ? 3 : 4;
  return t.item.allDay ? 2 : 5;
}

/** What a project's mark says, with the project's name (C2.0): *Beta closes, Launch*, *Target, Launch*. */
export const projectWords = (mark: ProjectMark): string =>
  `${mark.kind === "milestone" ? mark.milestone : "Target"}, ${mark.title}`;

const wordsOf = (t: MonthThing): string => (t.is === "project" ? projectWords(t.mark) : t.item.title);

const startOf = (t: MonthThing): number => (t.is === "item" ? (t.item.at?.start ?? 0) : 0);

const inDayOrder = (a: MonthThing, b: MonthThing): number =>
  rank(a) - rank(b) || startOf(a) - startOf(b) || collation({ numeric: true }).compare(wordsOf(a), wordsOf(b));

/** A project's marks on `days`, each once, of the projects `keep` keeps (Display's project and tag). */
function projectMarks(days: readonly DayHolds[], keep: (name: string) => boolean): MonthThing[] {
  const out = new Map<string, MonthThing>();
  for (const day of days)
    for (const mark of day.marks) {
      if ((mark.kind !== "milestone" && mark.kind !== "target") || !keep(mark.name)) continue;
      const key = `${mark.kind}:${mark.name}:${mark.first}:${mark.kind === "milestone" ? mark.milestone : ""}`;
      out.set(key, { is: "project", key, first: mark.first, last: mark.last, mark });
    }
  return [...out.values()];
}

/**
 * Everything a month draws, in a day's order: the events and the tasks' dates among `items`, and the
 * projects' marks among the answer's `days`. **No task on the day it is picked for** (C3.3) — it is in
 * its week's count — and no note, which is never a row among the plans (C2.3).
 */
export function monthThings(
  items: readonly CalItem[],
  days: readonly DayHolds[],
  keepProject: (name: string) => boolean = () => true,
): MonthThing[] {
  const fixed: MonthThing[] = items
    .filter((item) => item.kind !== "note" && item.as !== "day")
    .map((item) => ({
      is: "item",
      key: `${item.kind}:${item.name}${item.occurrence ? `@${item.occurrence}` : ""}`,
      first: item.first,
      last: item.last,
      item,
    }));
  return [...fixed, ...projectMarks(days, keepProject)].sort(inDayOrder);
}

/** A week's row: what is drawn in it, in the order a keyboard walks it, and how many each day holds past that. */
export interface MonthRow {
  drawn: Bar<MonthThing>[];
  more: number[];
}

/**
 * The bands and lines of one week. A thing that covers more than one day is **one band**, cut at the
 * week's ends and marked as going on (`before`, `after`), so it continues in the next row; bands are
 * placed first, the earlier start and then the longer on top, so a band keeps one line across its
 * days. What covers one day fills the lines left free, in the day's order. Past `lines`, a thing is
 * not drawn and each day it covers counts it.
 */
export function placeWeek(things: readonly MonthThing[], days: readonly string[], lines = MONTH_LINES): MonthRow {
  const across = (t: MonthThing) => t.first !== t.last;
  const bands = things.filter(across).sort((a, b) => a.first.localeCompare(b.first) || b.last.localeCompare(a.last));
  const placed = lanes([...bands, ...things.filter((t) => !across(t))], days);
  return {
    drawn: placed.filter((b) => b.lane < lines).sort((a, b) => a.col - b.col || a.lane - b.lane),
    more: days.map((_, i) => placed.filter((b) => b.lane >= lines && b.col <= i && i < b.col + b.span).length),
  };
}

/** What covers `day`, in a day's order: a phone's chosen day. */
export const thingsOn = (things: readonly MonthThing[], day: string): MonthThing[] =>
  things.filter((t) => t.first <= day && day <= t.last);

/** A phone's signs under a day's number: a dot for each event and a square for each mark, the first few. */
export const daySigns = (things: readonly MonthThing[], day: string): ("event" | "mark")[] =>
  thingsOn(things, day)
    .slice(0, DAY_SIGNS)
    .map((t) => (isMark(t) ? "mark" : "event"));

/** The word before a task's date, which tells it from an event without a hue. *Overdue* once it has passed. */
export function dateWord(item: CalItem, today: string): "Due" | "Overdue" | "Starts" | null {
  const task = item.task;
  if (item.kind !== "task" || !task) return null;
  if (item.as !== "deadline") return "Starts";
  return task.due! < today && !finished(task.state) ? "Overdue" : "Due";
}

/** Whether an event is over (C4.1), and so drawn quiet: its time has ended, or its last day has passed. */
export function isOver(item: CalItem, today: string, now: number): boolean {
  if (item.kind !== "event") return false;
  return item.at && !item.allDay ? item.at.end <= now : item.last < today;
}

/**
 * What a week holds, in words (C3.3): how it is going for this week and the past ones, how many tasks
 * are planned for one to come.
 */
export function weekHolds(week: Pick<MonthWeek, "when" | "planned" | "done">): string {
  if (!week.planned) return { past: "No tasks", this: "Nothing planned", coming: "No tasks yet" }[week.when];
  if (week.when === "coming") return `${week.planned} ${week.planned === 1 ? "task" : "tasks"}`;
  return `${week.done} of ${week.planned} done`;
}
