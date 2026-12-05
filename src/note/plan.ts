/**
 * What a task's week, day and due date say today (#720, T3.1, T3.2) — **worked out, never stored.**
 *
 * - **Carried over**: a task planned for a week that has ended, not finished and not in Backlog,
 *   reads as carried, with how many weeks, until the person keeps it in this week, sends it to Backlog or cancels it.
 *   Nothing is written to its file until they answer: the count comes from the `week:` line and
 *   today, every time it is read.
 * - **Left this week**: a pick, `day:`, from an earlier day of this week that is not finished reads
 *   as left this week, with no write. A pick from a week that has ended is carried over instead.
 * - **Overdue**: a `due:` before today on a task that is not finished.
 *
 * "Today" is a day in the vault's time zone (*The time zone*), which the caller says: the page
 * reads it in the chosen zone ({@link todayIn}), the server in `zoneOf(s)`'s. Weeks start on the
 * person's *Weeks start on* (`src/note/week.ts`).
 *
 * No browser, no React, no `@/` aliases: the server and the CLI bundle this.
 */
import { dueOf, finished, stateRank, type Task, type TaskChange } from "./task";
import { inWeek, weekHolding, weekOf, weeksBetween } from "./week";
import { wallOf } from "./zone";

/** Today, and how the weeks are cut: what a reading of the plan is measured against. */
export interface PlanNow {
  /** Today, `YYYY-MM-DD`, in the vault's zone. */
  today: string;
  /** The day a week starts on, `0` Sunday to `6` Saturday. */
  weekStart: number;
}

/** What a task's plan says today. Each is absent when there is nothing to say. */
export interface Plan {
  /** How many weeks ago the week it was planned for ended: `1` from last week. */
  carried?: number;
  /** Its pick is an earlier day of this week, and it is not finished. */
  left?: true;
  /** Its pick is today. */
  today?: true;
  /** Its due date has passed and it is not finished. */
  overdue?: true;
}

const pad = (n: number, w = 2) => String(n).padStart(w, "0");

/** Today in `zone`, as a day is written — the zone's wall clock, never the machine's. */
export function todayIn(zone: string, at: number = Date.now()): string {
  const w = wallOf(at, zone);
  return `${pad(w.year, 4)}-${pad(w.month)}-${pad(w.day)}`;
}

/**
 * The week a task is planned for: its `week:`, or — a pick written by hand with no week — the week
 * that holds its day. `undefined` for a task with neither.
 */
function plannedWeek(task: Pick<Task, "week" | "day">, weekStart: number): string | undefined {
  return task.week ?? (task.day ? weekHolding(task.day, weekStart) : undefined);
}

/** Whether an ended week's task still asks for an answer: Backlog is one, whoever wrote it (#726). */
const waits = (task: Pick<Task, "state">): boolean => !finished(task.state) && task.state !== "backlog";

/** What `task`'s week, day and due date say on `now.today`. */
export function planOf(task: Task, now: PlanNow): Plan {
  if (finished(task.state)) return {};
  const out: Plan = {};
  const week = plannedWeek(task, now.weekStart);
  const thisWeek = weekHolding(now.today, now.weekStart);
  const behind = week ? weeksBetween(week, thisWeek) : 0;
  if (behind > 0) {
    if (waits(task)) out.carried = behind;
  } else if (task.day && task.day < now.today) out.left = true;
  else if (task.day === now.today) out.today = true;
  if (task.due && task.due < now.today) out.overdue = true;
  return out;
}

/** How long a task has been carried, in words: *Carried from last week*, *Carried 3 weeks*. */
export function carriedWords(weeks: number): string {
  return weeks === 1 ? "Carried from last week" : `Carried ${weeks} weeks`;
}

/** What a plan says, in words — what a row or a task's page draws. `""` for nothing. */
export function planWords(plan: Plan): string {
  if (plan.carried) return carriedWords(plan.carried);
  if (plan.left) return "Left this week";
  if (plan.today) return "Today";
  return "";
}

/** A week a write asked for, as the file writes it; throws naming what to send instead. */
function weekAsked(raw: string): string {
  const week = weekOf(raw);
  if (!week) throw new Error(`\`${raw}\` is not a week: write it like 2026-W49`);
  return week;
}

/** A day a write asked for; throws naming what to send instead. */
function dayAsked(raw: string): string {
  const day = dueOf(raw);
  if (!day) throw new Error(`\`${raw}\` is not a date: write it YYYY-MM-DD`);
  return day;
}

/** What a write asks of a task's week and day: a key left out stays, `null` takes its line out. */
export interface PlanChange {
  week?: string | null;
  day?: string | null;
}

/**
 * The lines a plan change writes, with the rule that keeps a day inside its week (T3.1):
 *
 * - **A day picks its week too**: the week becomes the one that holds the day.
 * - **A week moved away from the day** takes the day off — a pick is for today, inside the week.
 * - **No week, no day**: taking the week off takes the pick off with it.
 *
 * `was` is the task as it is now. Throws a message naming what to send when a value does not read.
 */
export function planChangeFor(
  was: Pick<Task, "week" | "day">,
  change: PlanChange,
  weekStart: number,
): Pick<TaskChange, "week" | "day"> {
  const out: Pick<TaskChange, "week" | "day"> = {};
  if (change.week !== undefined) out.week = change.week === null ? null : weekAsked(change.week);
  if (change.day !== undefined) {
    if (change.day === null) out.day = null;
    else {
      const day = dayAsked(change.day);
      const holding = weekHolding(day, weekStart);
      if (out.week && out.week !== holding) throw new Error(`${day} is not in ${out.week}: a day is a pick inside its week`);
      out.day = day;
      out.week = holding;
    }
  }
  if (out.week === null) out.day = null;
  else if (out.week && !("day" in out) && was.day && !inWeek(was.day, out.week, weekStart)) out.day = null;
  return out;
}

/** One task of a week's list: its name, the task and what its plan says today. */
export interface WeekTask {
  name: string;
  task: Task;
  plan: Plan;
}

/**
 * Whether a task planned for a week before `week` belongs to it: only to this week, and only while it
 * is carried into it — not finished, not in Backlog — or once it has been finished during it (#726): a carried task
 * marked done stays in the week that finished it, counted as done, and never drops out of the week's
 * numbers. The day it was finished is the log's ({@link Task.doneOn}); nothing is written.
 */
function carriedInto(task: Task, planned: string, week: string, now: PlanNow): boolean {
  if (planned >= week || week !== weekHolding(now.today, now.weekStart)) return false;
  if (!finished(task.state)) return waits(task);
  return task.state === "done" && !!task.doneOn && inWeek(task.doneOn, week, now.weekStart);
}

/**
 * The tasks a week holds, `week:` by `week:` — and when `week` is this week, every task carried into
 * it from a week that has ended, finished since or not ({@link carriedInto}) — in the order a week
 * reads: what is carried first (the longest first), then the picks by their day, then the rest of the
 * week by state (`stateRank`). `tasks` is the listing's, by note name; a name `skip` says to leave out
 * (a template) is left out.
 */
export function weekTasks(
  tasks: Readonly<Record<string, Task>>,
  week: string,
  now: PlanNow,
  skip: (name: string) => boolean = () => false,
): WeekTask[] {
  const out: WeekTask[] = [];
  for (const [name, task] of Object.entries(tasks)) {
    if (skip(name)) continue;
    const planned = plannedWeek(task, now.weekStart);
    if (!planned) continue;
    if (planned !== week && !carriedInto(task, planned, week, now)) continue;
    out.push({ name, task, plan: planOf(task, now) });
  }
  return out.sort(
    (a, b) =>
      (b.plan.carried ?? 0) - (a.plan.carried ?? 0) ||
      (a.task.day ?? "9999-99-99").localeCompare(b.task.day ?? "9999-99-99") ||
      stateRank(a.task.state) - stateRank(b.task.state) ||
      a.name.localeCompare(b.name),
  );
}
