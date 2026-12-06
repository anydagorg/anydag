import { collation } from "@/locale";
import {
  memberOf,
  milestoneOf,
  nameKey,
  type Joined,
  type Milestone,
  type Progress,
  progressOf,
  type Project,
  projectNames,
  type ProjectState,
} from "@/note/project";
import { finished, type Task } from "@/note/task";

import { compareRows, DEFAULT_DISPLAY, groupRows, type ViewRow } from "./taskView";

/**
 * The Projects page's and a project's page's rules with no drawing in them (#728, decisions T4.0 and
 * T5.3): the order the projects are listed in, how far along each is, the tasks of one under its
 * milestones, which of those fold, and what a change to a list of milestones makes of it.
 * `test/project-model.test.ts` holds them.
 */

/** The order a list of projects reads in: what is being worked on, then what waits, then what is over. */
const LIST_ORDER: readonly ProjectState[] = ["active", "planned", "paused", "done", "cancelled"];

/** A project as the Projects page lists it: what it is, and how far along it is, off the tasks that name it. */
export interface ListedProject {
  name: string;
  title: string;
  project: Project;
  progress: Progress;
}

const leaf = (name: string) => name.slice(name.lastIndexOf("/") + 1);

/**
 * Every project of the listing, in the order the Projects page draws them: by state ({@link
 * LIST_ORDER}), then the soonest target date (none last), then the name. Its progress counts the
 * tasks that name it, wherever their files are (#719).
 */
export function listedProjects(
  projects: Readonly<Record<string, Project>>,
  titles: Readonly<Record<string, string>>,
  tasks: Readonly<Record<string, Task>>,
  joins: Readonly<Record<string, Joined>>,
): ListedProject[] {
  const names = projectNames(projects, titles);
  const states = new Map<string, Task["state"][]>();
  for (const [name, task] of Object.entries(tasks)) {
    const owner = memberOf(joins[name], names);
    if (!owner) continue;
    const had = states.get(owner);
    if (had) had.push(task.state);
    else states.set(owner, [task.state]);
  }
  const words = collation({ numeric: true });
  const last = "9999-99-99";
  return Object.entries(projects)
    .map(([name, project]) => ({
      name,
      project,
      title: titles[name] ?? leaf(name),
      progress: progressOf(states.get(name) ?? []),
    }))
    .sort(
      (a, b) =>
        LIST_ORDER.indexOf(a.project.state) - LIST_ORDER.indexOf(b.project.state) ||
        (a.project.target ?? last).localeCompare(b.project.target ?? last) ||
        words.compare(a.title, b.title) ||
        words.compare(a.name, b.name),
    );
}

/** How far along a project is, in words: *3 of 8 done*, or *No tasks yet*. A cancelled task is not counted. */
export function progressWords(progress: Pick<Progress, "done" | "total" | "counts">): string {
  const any = progress.total + progress.counts.cancelled;
  return any === 0 ? "No tasks yet" : `${progress.done} of ${progress.total} done`;
}

/** A task of a project's page, as the page's list holds it: `task` is where it is placed, `now` what it is. */
export interface MemberRow extends ViewRow {
  now: Task;
  milestone: string | undefined;
}

/** The tasks under one heading of a project's page: a milestone, or the tasks that name none. */
export interface MilestoneGroup<R> {
  /** The milestone's name as the file compares it, `""` for the tasks that name none. */
  key: string;
  /** `null` for the tasks that name no milestone, or one the project does not have. */
  milestone: Milestone | null;
  rows: R[];
  /** Counted as the tasks are now, a cancelled one in neither. */
  done: number;
  total: number;
  /** Every task under it is finished, and it has some: what Display folds. */
  finished: boolean;
}

/** What orders the tasks of a project's page: what needs the person first, then the date, then the priority. */
const ordered = <R extends MemberRow>(rows: readonly R[]): R[] =>
  groupRows(rows, "status", compareRows(DEFAULT_DISPLAY.order, DEFAULT_DISPLAY.tie)).flatMap((g) => g.rows);

function groupOf<R extends MemberRow>(key: string, milestone: Milestone | null, rows: readonly R[]): MilestoneGroup<R> {
  const counted = progressOf(rows.map((r) => r.now.state));
  return {
    key,
    milestone,
    rows: ordered(rows),
    done: counted.done,
    total: counted.total,
    /* By where each row is placed, so a milestone folds once the toast of its last check has gone. */
    finished: rows.length > 0 && rows.every((r) => finished(r.task.state)),
  };
}

/**
 * A project's tasks under its milestones, in the file's order, then the tasks that name none of them
 * — one that names a milestone the project lacks is among those, and the project says so in words
 * (`projectProblems`). The group of the rest is there when it holds something, or when the project
 * has no milestone at all.
 */
export function milestoneGroups<R extends MemberRow>(project: Project, rows: readonly R[]): MilestoneGroup<R>[] {
  const milestones = project.milestones ?? [];
  const by = new Map<string, R[]>(milestones.map((m) => [nameKey(m.name), []]));
  const rest: R[] = [];
  for (const r of rows) {
    const under = r.milestone === undefined ? undefined : by.get(nameKey(r.milestone));
    (under ?? rest).push(r);
  }
  const groups = milestones.map((m) => groupOf(nameKey(m.name), m, by.get(nameKey(m.name))!));
  if (rest.length || !milestones.length) groups.push(groupOf("", null, rest));
  return groups;
}

/**
 * Whether a group is folded: as the person left it (`chosen`), else — with Display's *Fold finished
 * milestones* on — when it is a milestone whose every task is finished.
 */
export function foldedGroup(group: MilestoneGroup<unknown>, foldFinished: boolean, chosen: boolean | undefined): boolean {
  return chosen ?? (foldFinished && group.milestone !== null && group.finished);
}

/** What a milestone's heading says it holds: *2 of 3* while open, *3 tasks* folded, *No tasks*. */
export function holdsWords(group: MilestoneGroup<unknown>, folded: boolean): string {
  const n = group.rows.length;
  if (n === 0) return "No tasks";
  if (folded) return n === 1 ? "1 task" : `${n} tasks`;
  return `${group.done} of ${group.total}`;
}

/** Why a milestone cannot be called `name` beside `others`, in words, or `undefined`. `was` is its name now. */
export function milestoneNameProblem(name: string, others: readonly Milestone[], was?: string): string | undefined {
  const said = name.trim();
  if (!said) return "Give the milestone a name.";
  /* `Name, YYYY-MM-DD` is how the file says a name and its date, so a name cannot end like one. */
  const read = milestoneOf(said);
  if (!read || read.date || read.name !== said) return "A name cannot end in a comma and a date: set the date below.";
  const taken = others.some((m) => nameKey(m.name) === nameKey(said) && nameKey(m.name) !== nameKey(was ?? ""));
  return taken ? `${said} is already a milestone of this project.` : undefined;
}

/** `list` with `next` in the place of the milestone called `was`, or after the last when there is none. */
export function withMilestone(list: readonly Milestone[], next: Milestone, was?: string): Milestone[] {
  const at = was === undefined ? -1 : list.findIndex((m) => nameKey(m.name) === nameKey(was));
  const clean: Milestone = next.date ? { name: next.name.trim(), date: next.date } : { name: next.name.trim() };
  return at < 0 ? [...list, clean] : list.map((m, i) => (i === at ? clean : m));
}

/** `list` without the milestone called `name`. */
export const withoutMilestone = (list: readonly Milestone[], name: string): Milestone[] =>
  list.filter((m) => nameKey(m.name) !== nameKey(name));

/** The notes of `rows` whose `milestone:` names the one called `name`: what a rename or a removal rewrites. */
export const atMilestone = (rows: readonly Pick<MemberRow, "name" | "milestone">[], name: string): string[] =>
  rows.filter((r) => r.milestone !== undefined && nameKey(r.milestone) === nameKey(name)).map((r) => r.name);
