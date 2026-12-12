import { memberOf, projectNames, type Joined, type Project } from "@/note/project";
import { compareTasks, finished, numberText, type Task } from "@/note/task";
import { inTemplates } from "@/note/template";
import { plusDays } from "@/note/week";

import type { ShownKind } from "./filter";
import { ancestors, keyOf, labelOf, projectFold, type Entry, type Tree, type Under } from "./tree";

/**
 * Where a task is drawn in *Files* (#1171), with no DOM in it.
 *
 * **A task is drawn under its project, and nowhere else.** A project's row folds as a folder's does,
 * and holds at most {@link LIVE_SHOWN} of its tasks — the ones under way or due soon — and a line that
 * says how many more there are and opens the project. So the column is as short for a project of a
 * thousand tasks as for one of ten. A task no project claims is not in *Files* at all: Inbox and All
 * tasks list it.
 *
 * The nesting is drawn and never stored. Which project a task is in is its `project:` line (#719), so
 * no file moves, and a task filed in another folder is still under its project here.
 */

/** The most live tasks a project's row opens to. */
export const LIVE_SHOWN = 5;
/** How far ahead a due date still counts as soon, in days. */
const SOON_DAYS = 7;

/** What of the listing decides where a task is drawn. */
export interface TaskListing {
  tasks: Readonly<Record<string, Task>>;
  projects: Readonly<Record<string, Project>>;
  titles: Readonly<Record<string, string>>;
  joins: Readonly<Record<string, Joined>>;
  /** The folder the vault's templates are in: a template with a status is a template, and stays a file. */
  templates: string | null;
}

/** Whether a task is worth a row under its project: in progress, in review, overdue, or due within the week. */
export function live(task: Task, today: string): boolean {
  if (finished(task.state)) return false;
  if (task.state === "in-progress" || task.state === "in-review") return true;
  return task.due !== undefined && task.due <= plusDays(today, SOON_DAYS);
}

/** The project whose row a file is drawn under, or `undefined` for a file that is no task or in no project. */
function projectOver(name: string, at: TaskListing): string | undefined {
  return isTask(name, at) ? memberOf(at.joins[name], projectNames(at.projects, at.titles)) : undefined;
}

/** A project that also has a status is a project, as the mark it wears says (`shownKind`). */
const isTask = (name: string, at: TaskListing): boolean =>
  at.tasks[name] !== undefined && at.projects[name] === undefined && !inTemplates(name, at.templates);

/**
 * What has to be open for a file's row to be drawn: the folders it is in — or, for a task in a
 * project, the folders the *project* is in, and the project's own row.
 */
export function wayTo(name: string, at: TaskListing): string[] {
  const project = projectOver(name, at);
  return project === undefined ? ancestors(name) : [...ancestors(project), projectFold(project)];
}

/** The tree with its tasks taken out, what each project's row holds, and the folders that held only tasks. */
export interface TaskRows {
  tree: Tree;
  under: ReadonlyMap<string, Under>;
  onlyTasks: ReadonlySet<string>;
}

/**
 * `shown` — `all`, narrowed to the kinds that are drawn — with every task taken out of its folder and
 * hung under its project. `open` is the open file's key, which is **always drawn somewhere**: under
 * its project even when it is not one of the live ones, and in its own folder when it has no project
 * whose row is there, so the column never hides where somebody is.
 */
export function underProjects(
  all: Tree,
  shown: Tree,
  entries: readonly Entry[],
  at: TaskListing,
  hidden: ReadonlySet<ShownKind>,
  open: string | null,
  today: string,
): TaskRows {
  const names = projectNames(at.projects, at.titles);
  const held = new Map<string, Entry[]>();
  let loose: string | null = null;
  for (const e of entries) {
    if (e.kind !== "note" || !isTask(e.name, at)) continue;
    const project = memberOf(at.joins[e.name], names);
    const drawn = project !== undefined && (!hidden.has("project") || open === `note:${project}`);
    if (!drawn) {
      if (keyOf(e) === open) loose = open;
      continue;
    }
    const had = held.get(project);
    if (had) had.push(e);
    else held.set(project, [e]);
  }
  const under = new Map<string, Under>();
  for (const [project, tasks] of held) {
    const holds = holdsOf(tasks, at, hidden.has("task"), open, today);
    if (holds.tasks.length + holds.more > 0) under.set(project, holds);
  }
  const taskFile = (e: Entry) => e.kind === "note" && isTask(e.name, at) && keyOf(e) !== loose;
  const strip = (node: Tree): Tree => ({
    ...node,
    files: node.files.filter((e) => !taskFile(e)),
    folders: node.folders.map(strip),
  });
  return { tree: strip(shown), under, onlyTasks: taskFolders(all, taskFile) };
}

/** The folders whose every file is a task and which hold no folder: drawn with nothing in them, and not empty. */
function taskFolders(node: Tree, taskFile: (e: Entry) => boolean, into = new Set<string>()): Set<string> {
  if (node.files.length && !node.folders.length && node.files.every(taskFile)) into.add(node.path);
  for (const f of node.folders) taskFolders(f, taskFile, into);
  return into;
}

/** What one project's row holds: the live tasks, then the open one if it is not among them, and how many are left. */
function holdsOf(all: readonly Entry[], at: TaskListing, hidden: boolean, open: string | null, today: string): Under {
  const unfinished = all.filter((e) => !finished(at.tasks[e.name]!.state));
  const tasks = hidden
    ? []
    : unfinished
        .filter((e) => live(at.tasks[e.name]!, today))
        .map((entry) => ({ entry, task: at.tasks[entry.name]!, title: labelOf(entry) }))
        .sort((a, b) => compareTasks(a, b) || (a.entry.name < b.entry.name ? -1 : 1))
        .slice(0, LIVE_SHOWN)
        .map((r) => r.entry);
  const here = all.find((e) => keyOf(e) === open);
  if (here && !tasks.includes(here)) tasks.push(here);
  const shown = new Set(tasks);
  return { tasks, more: hidden ? 0 : unfinished.filter((e) => !shown.has(e)).length, unfinished: unfinished.length };
}

/** The line under a project's tasks: how many of its unfinished tasks are not drawn, and that it opens them. */
export function moreWords(n: number, project: string, alone: boolean): string {
  if (alone) return `${n} ${n === 1 ? "task" : "tasks"} in ${project}`;
  return `${n} more in ${project}`;
}

/** What a task's row says before its title — `#8` — or nothing for a file that is no task, or has no number yet. */
export function numberOf(e: Entry, tasks: Readonly<Record<string, Task>>): string | null {
  const number = e.kind === "note" ? tasks[e.name]?.number : undefined;
  return number === undefined ? null : numberText(number);
}
