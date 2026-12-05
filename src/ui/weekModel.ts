/**
 * *This week* as data (#726, decisions T5.x of the design refresh): which band each task of the week
 * is read in, what waits in Todo, and the words a finished row and the header say. The week itself —
 * what it holds and how much of it is done — is `weekPlan`'s (`src/calendar/range.ts`), the one
 * answer the calendar gives too, so the two never count a week two ways. No DOM, no React.
 */
import { waitingInTodo, weekPlan } from "@/calendar/range";
import { locale } from "@/locale";
import type { PlanNow } from "@/note/plan";
import { overdue, type Task } from "@/note/task";
import { inWeek, weekHolding } from "@/note/week";

/** The four bands, in the order the page reads. */
export const BANDS = ["carried", "today", "left", "done"] as const;
export type Band = (typeof BANDS)[number];

export const BAND_LABEL: Readonly<Record<Band, string>> = {
  carried: "Carried over",
  today: "Today",
  left: "Left this week",
  done: "Done this week",
};

/** A row as the bands read it: its name, and the task as it is placed (a row just checked stays put). */
export interface Bandable {
  name: string;
  place: Task;
}

type Order<R> = (a: R, b: R) => number;
type Templates = string | null | undefined;

const tasksOf = (rows: readonly Bandable[]): Record<string, Task> => Object.fromEntries(rows.map((r) => [r.name, r.place]));

const lateFirst = (a: Bandable, b: Bandable, today: string): number =>
  Number(overdue(b.place, today)) - Number(overdue(a.place, today));

/** The most recently finished first; a task whose log says no day comes after those that say one. */
const latestFirst = (a: Bandable, b: Bandable): number => (b.place.doneOn ?? "").localeCompare(a.place.doneOn ?? "");

function bandOf(task: Task, plan: { carried?: number; today?: true }): Band | null {
  if (task.state === "cancelled") return null;
  if (task.state === "done") return "done";
  if (plan.carried) return "carried";
  return plan.today ? "today" : "left";
}

/**
 * The week of today, band by band. *Carried over* reads the longest carried first, *Left this week*
 * the overdue first, *Done this week* the latest finished first; within those, `order`. A cancelled
 * task is in no band.
 */
export function weekBands<R extends Bandable>(
  rows: readonly R[],
  now: PlanNow,
  templates: Templates,
  order: Order<R>,
): Record<Band, R[]> {
  const week = weekHolding(now.today, now.weekStart);
  const listed = weekPlan({ tasks: tasksOf(rows), titles: {}, templates }, week, now).tasks;
  const byName = new Map(rows.map((r) => [r.name, r]));
  const out: Record<Band, R[]> = { carried: [], today: [], left: [], done: [] };
  const weeks = new Map<string, number>();
  for (const { name, task, plan } of listed) {
    const band = bandOf(task, plan);
    if (!band) continue;
    out[band].push(byName.get(name)!);
    weeks.set(name, plan.carried ?? 0);
  }
  out.carried.sort((a, b) => weeks.get(b.name)! - weeks.get(a.name)! || order(a, b));
  out.today.sort(order);
  out.left.sort((a, b) => lateFirst(a, b, now.today) || order(a, b));
  out.done.sort((a, b) => latestFirst(a, b) || order(a, b));
  return out;
}

/** What *Pull from Todo* opens: the tasks in Todo planned for no week, the overdue first. */
export function todoWaiting<R extends Bandable>(rows: readonly R[], now: PlanNow, templates: Templates, order: Order<R>): R[] {
  const waiting = new Set(waitingInTodo({ tasks: tasksOf(rows), templates }));
  return rows.filter((r) => waiting.has(r.name)).sort((a, b) => lateFirst(a, b, now.today) || order(a, b));
}

/** How much of this week is done: of the tasks it holds, a cancelled one counted in neither. */
export function weekDone(
  tasks: Readonly<Record<string, Task>>,
  now: PlanNow,
  templates: Templates,
): { done: number; planned: number } {
  const { done, planned } = weekPlan({ tasks, titles: {}, templates }, weekHolding(now.today, now.weekStart), now);
  return { done, planned };
}

/** How the week is going, in the words this page's header and the calendar's both say: *5 of 9* and *done*. */
export function goingWords({ done, planned }: { done: number; planned: number }): { count: string; done: string } {
  return planned ? { count: `${done} of ${planned}`, done: " done" } : { count: "Nothing planned", done: "" };
}

const formats = new Map<string, Intl.DateTimeFormat>();
function formatted(day: string, options: Intl.DateTimeFormatOptions): string {
  const key = `${locale() ?? ""} ${JSON.stringify(options)}`;
  let f = formats.get(key);
  if (!f) formats.set(key, (f = new Intl.DateTimeFormat(locale(), { ...options, timeZone: "UTC" })));
  return f.format(new Date(`${day}T12:00:00Z`));
}

/**
 * The day a finished row says, where its date was: the weekday for a day of this week (*Thu*), the
 * date for an earlier one, and `long` is the whole of it for the title and a screen reader.
 */
export function finishedWords(day: string, now: PlanNow): { short: string; long: string } {
  const thisWeek = inWeek(day, weekHolding(now.today, now.weekStart), now.weekStart);
  return {
    short: formatted(day, thisWeek ? { weekday: "short" } : { day: "numeric", month: "short" }),
    long: `Finished ${formatted(day, { weekday: "long", day: "numeric", month: "long" })}`,
  };
}
