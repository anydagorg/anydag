import { assertNever, everyFile, type BoardTree, type FileKind } from "@/board/useBoard";
import { calendarDate, clock, itemsOf, type CalItem } from "@/calendar/model";
import { collation, locale } from "@/locale";
import { finished, type Task } from "@/note/task";
import { inTemplates } from "@/note/template";

import { RECENT_LIMIT, type RecentFile } from "./recents";
import { leaf } from "./tree";

/**
 * What Home shows, worked out from what the page already has (#675, decisions 2.1, 4.1 and 4.4 of
 * the design refresh): the sidebar's own listing, which the change feed keeps current, the files
 * this browser opened last, and the practice record. **Nothing here asks the server for anything
 * or writes anything**, so Home is the same answer the Tasks page, the calendar and the Quizzes page
 * draw, and opening a vault still writes no byte of it.
 *
 * Each section is a list, and **a section with nothing in it is not drawn**: a vault of boards and
 * nothing else is Continue and Start, with no heading over an empty space.
 */

/** One row of Today: a task that is due or overdue, or an event on today. */
export type TodayRow = TodayTask | { kind: "event"; name: string; title: string; item: CalItem };

/** A task on Today, and whether its date has passed. */
interface TodayTask {
  kind: "task";
  name: string;
  title: string;
  task: Task & { due: string };
  late: boolean;
}

const titleOf = (list: Pick<BoardTree, "titles">, name: string): string => list.titles[name] ?? leaf(name);

const byTitle = (a: { title: string }, b: { title: string }): number => collation({ numeric: true }).compare(a.title, b.title);

/**
 * Today on `day` (`YYYY-MM-DD`, the day it is in the vault's time zone — *The time zone*): every
 * task not finished whose `due:` is today or before, the oldest first, then today's events in the
 * order the calendar's day reads them — a repeating one by its occurrence today.
 *
 * **#720's *picked for today* joins here.** A task picked for the day (its `day:` line) is a third
 * source for this list, read off the same listing; until that line exists, what is due is what Today
 * says.
 */
export function todayOf(list: BoardTree, day: string): TodayRow[] {
  const tasks: TodayTask[] = [];
  for (const [name, task] of Object.entries(list.tasks)) {
    const due = task.due;
    if (finished(task.state) || due === undefined || due > day || inTemplates(name, list.templates)) continue;
    tasks.push({ kind: "task", name, title: titleOf(list, name), task: { ...task, due }, late: due < day });
  }
  tasks.sort((a, b) => a.task.due.localeCompare(b.task.due) || byTitle(a, b));
  const events: TodayRow[] = itemsOf(list, new Set(["event"]), day, day).map((item) => ({
    kind: "event",
    name: item.name,
    title: item.title,
    item,
  }));
  return [...tasks, ...events];
}

/** One row of Continue: a file, and whether this browser opened it or it was made since. */
export interface ContinueRow {
  kind: FileKind;
  name: string;
  title: string;
  /** Opened in this browser (`recents.ts`), rather than made — by the person, an agent or another program. */
  opened: boolean;
}

/**
 * Continue: the files this browser opened last in this vault, newest first, and — while there are
 * fewer than five — the files made most recently that were not, newest first.
 *
 * **The second half is what makes a file another program writes show up** (decision 4.4): an agent
 * writing into the folder, or a vault that was empty a moment ago, has files nobody here opened yet,
 * and Home is where they appear. A name the listing no longer has is not a row; neither is a
 * template, which is a note to copy rather than work to go back to. A file already on Today (`shown`)
 * is not offered a second time as merely new; one this browser opened is, since that is the work.
 */
export function continueOf(
  list: BoardTree,
  recent: readonly RecentFile[],
  limit: number = RECENT_LIMIT,
  shown: ReadonlySet<string> = new Set(),
): ContinueRow[] {
  const files = everyFile(list);
  const known = new Set(files.map((f) => `${f.kind}:${f.name}`));
  const rows: ContinueRow[] = recent
    .filter((f) => known.has(`${f.kind}:${f.name}`))
    .slice(0, limit)
    .map((f) => ({ ...f, title: titleOf(list, f.name), opened: true }));
  if (rows.length >= limit) return rows;
  const taken = new Set([...shown, ...rows.map((r) => r.name)]);
  const made = files
    .filter((f) => !taken.has(f.name) && list.created[f.name] && !inTemplates(f.name, list.templates))
    .sort((a, b) => (list.created[b.name] ?? "").localeCompare(list.created[a.name] ?? "") || a.name.localeCompare(b.name))
    .slice(0, limit - rows.length)
    .map((f) => ({ ...f, title: titleOf(list, f.name), opened: false }));
  return [...rows, ...made];
}

/** One row of Practise: a quiz with questions in Mistakes, and how many. */
export interface PractiseRow {
  name: string;
  title: string;
  count: number;
}

/**
 * Practise: the quizzes with questions in Mistakes — the practice record's counts, by quiz id — the
 * most to practise first. Mistakes is the one schedule a quiz has; a quiz with none is not due.
 */
export function practiseOf(list: BoardTree, counts: Readonly<Record<string, number>>): PractiseRow[] {
  return list.quizzes
    .map((name) => ({ name, title: titleOf(list, name), count: counts[list.ids[name] ?? ""] ?? 0 }))
    .filter((q) => q.count > 0)
    .sort((a, b) => b.count - a.count || byTitle(a, b));
}

/** Whether the vault holds nothing: the server answered, and there is no file and no folder. */
export const vaultEmpty = (list: BoardTree): boolean => list.loaded && list.folders.length === 0 && everyFile(list).length === 0;

const dates = new Map<string, Intl.DateTimeFormat>();

/**
 * Home's heading: a day as a person says it, in their locale — *Thursday 3 December*, *Thursday,
 * December 3*. The day is a calendar square, read in UTC, as every day word in the app is.
 */
export function dateWords(day: string): string {
  const key = locale() ?? "";
  let f = dates.get(key);
  if (!f)
    dates.set(key, (f = new Intl.DateTimeFormat(locale(), { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })));
  return f.format(calendarDate(day));
}

/**
 * When an event on Today is, in a few words: *All day*, *14:00 – 15:00*, and for a timed one that
 * runs over midnight, *From 22:00* on its first day and *Until 02:00* on its last.
 */
export function eventWords(item: CalItem, day: string): string {
  if (!item.at || item.allDay) return "All day";
  const starts = item.first === day;
  const ends = item.last === day;
  if (starts && ends) return `${clock(item.at.start)} – ${clock(item.at.end)}`;
  if (starts) return `From ${clock(item.at.start)}`;
  if (ends) return `Until ${clock(item.at.end)}`;
  return "All day";
}

/**
 * What a file on Continue is, in one quiet word: its kind — and for a note that is a task, a
 * project or an event, that, since it is what the person made it.
 */
export function kindWord(list: Pick<BoardTree, "tasks" | "projects" | "events">, kind: FileKind, name: string): string {
  switch (kind) {
    case "note":
      return list.tasks[name] ? "task" : list.projects[name] ? "project" : list.events[name] ? "event" : "note";
    case "board":
      return "board";
    case "quiz":
      return "quiz";
    case "table":
      return "table";
    case "file":
      return "file";
    default:
      return assertNever(kind);
  }
}
