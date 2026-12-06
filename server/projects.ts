/**
 * What the server knows of the vault's projects (#719): which note each name is, a name another
 * project has already, a project's members and progress, and the rename that keeps them its members.
 *
 * A project is a note that says `kind: project`, and a note is in one when its `project:` line names
 * it (`src/note/project.ts`). Its name is its title — the listing's `titles`, the file's name when it
 * has none — compared without case. **Two projects cannot have one name**: making one, renaming one or
 * making a note one is refused when another has the name, in words (`refuseClash`). A file written by
 * hand may still do it; both are then told, and a member resolves to the first by file name.
 *
 * **Renaming a project rewrites the `project:` line of every note in it**, the tag rename's way
 * (`server/routes/tags.ts`): an ordinary write under each text's sha1, recomputed from the text that
 * beat it on a conflict — so a member changed meanwhile keeps its change — and a file that kept
 * changing is answered in `missed` and nothing is rolled back: it still names the old name, and
 * setting its line (`/__board/task`, `task_set`) finishes it.
 * The renames of a title or a file that change a project's name (`/__board/retitle`,
 * `/__board/rename`) do the same through `keepingMembers`.
 */

import {
  joinOf,
  memberOf,
  nameKey,
  progressOf,
  projectNames,
  projectProblems,
  withJoin,
  type Project,
  type Progress,
} from "../src/note/project";
import { retitleViewProjects } from "../src/note/keptview";
import { inTemplates } from "../src/note/template";
import type { Session } from "./context";
import { Http, err, recompute } from "./http";
import { leafOf } from "./names";
import type { Tree } from "./vault";
import { followViews } from "./views";

/** A note a rename reached: its name. */
interface Member {
  name: string;
  kind: "note";
}

/** What a rename of a project did to its members: those it rewrote, and those that kept changing. */
export interface Rejoined {
  from: string;
  to: string;
  files: Member[];
  missed: Member[];
}

/** The vault's projects by name (`projectNames`), off a listing. */
const namesOf = (tree: Tree): Map<string, string[]> => projectNames(tree.projects, tree.titles);

/** A project's name: its title, or its file's name when it has none. */
export const projectName = (tree: Tree, name: string): string => tree.titles[name] ?? leafOf(name);

/** The note `wanted` names: a project's note by its name in the vault, else by what it is called. */
export function findProject(tree: Tree, wanted: string): string | undefined {
  if (tree.projects[wanted]) return wanted;
  return namesOf(tree).get(nameKey(wanted))?.[0];
}

/**
 * Refuse a project called `title` when another project — any but `except` — is called that already:
 * a 400 that says which, so the person can pick another name or rename that one.
 */
export function refuseClash(tree: Tree, title: string, except?: string): void {
  const other = (namesOf(tree).get(nameKey(title)) ?? []).find((n) => n !== except);
  if (other)
    throw err(400, `A project is called ${title.trim()} already (\`${other}\`): give this one another name`, {
      code: "project-name-taken",
    });
}

/**
 * Rewrite `from` to `to` on the `project:` line of every note that names it: the listed ones, and every
 * note in the templates folder — a template left naming the old project would put every note made from
 * it in no project. Answers what landed and what kept changing; a note that names something else by
 * the time it is read is left as it is.
 */
async function rejoin(s: Session, from: string, to: string): Promise<Rejoined> {
  const files: Member[] = [];
  const missed: Member[] = [];
  for (const name of await naming(s, from)) {
    const landed = await renameIn(s, name, from, to);
    if (landed === "changed") files.push({ name, kind: "note" });
    else if (landed === "missed") missed.push({ name, kind: "note" });
  }
  return { from, to, files, missed };
}

/** The notes a rename of `from` reaches, sorted: those listed naming it, and every template. */
async function naming(s: Session, from: string): Promise<string[]> {
  const tree = await s.vault.tree();
  const reached = new Set<string>();
  for (const [name, join] of Object.entries(tree.joins)) if (nameKey(join.project) === nameKey(from)) reached.add(name);
  const templates = s.vault.templatesFolder();
  if (templates) for (const name of tree.notes) if (inTemplates(name, templates)) reached.add(name);
  return [...reached].sort();
}

/**
 * Rewrite one note's `project:` from `from` to `to`, recomputed over the text that beat it: whether it
 * changed, named something else by then (or is gone), or kept changing.
 */
async function renameIn(s: Session, name: string, from: string, to: string): Promise<"changed" | "same" | "missed"> {
  let changed = false;
  const step = (t: string): string => {
    const join = joinOf(t);
    const next = join && nameKey(join.project) === nameKey(from) && join.project !== to ? withJoin(t, { project: to }) : t;
    changed = next !== t;
    return next;
  };
  try {
    await recompute(s.vault, name, "note", step, "its project");
  } catch (e) {
    if (!(e instanceof Http)) throw e;
    /* A note gone since the listing has nothing left to rename. */
    return e.status === 404 ? "same" : "missed";
  }
  return changed ? "changed" : "same";
}

/**
 * Run `change` — a retitle or a rename of the note `name` — and, when it changed what that note's
 * project is called, rewrite the line in each of its members (`rejoin`). `null` when the note is no
 * project, or another project already answers to its old name (its members are that one's).
 */
export async function keepingMembers<T extends { name: string }>(
  s: Session,
  name: string,
  change: () => Promise<T>,
): Promise<{ result: T; rejoined: Rejoined | null }> {
  const before = await s.vault.tree();
  const was = before.projects[name] ? projectName(before, name) : null;
  const owned = was !== null && namesOf(before).get(nameKey(was))?.[0] === name;
  const result = await change();
  if (!owned) return { result, rejoined: null };
  const after = await s.vault.tree();
  const now = after.projects[result.name] ? projectName(after, result.name) : null;
  if (now === null || now === was) return { result, rejoined: null };
  /* A kept view says a project by its title, so it follows too (#731). */
  if (followViews(s.vault, (raw) => retitleViewProjects(raw, was, now))) s.vault.emit({ type: "views" });
  return { result, rejoined: await rejoin(s, was, now) };
}

/** One task of a project, as its read answers it. */
interface ProjectTask {
  name: string;
  title: string;
  number: number | null;
  state: string;
  milestone: string | null;
}

/** A project as its read answers it: the note, its name, the project, its progress, its tasks and what is wrong. */
export interface ProjectAnswer {
  name: string;
  title: string;
  project: Project;
  progress: Progress;
  tasks: ProjectTask[];
  problems: string[];
}

/** What `GET /__board/project` and `project_read` answer for the project note `name`. */
export function projectAnswer(tree: Tree, name: string): ProjectAnswer {
  const project = tree.projects[name]!;
  const names = namesOf(tree);
  const tasks: ProjectTask[] = [];
  const taskJoins: Record<string, NonNullable<Tree["joins"][string]>> = {};
  for (const [member, join] of Object.entries(tree.joins)) {
    const task = tree.tasks[member];
    if (!task || memberOf(join, names) !== name) continue;
    taskJoins[member] = join;
    tasks.push({
      name: member,
      title: tree.titles[member] ?? leafOf(member),
      number: task.number ?? null,
      state: task.state,
      milestone: join.milestone ?? null,
    });
  }
  tasks.sort((a, b) => (a.number ?? Infinity) - (b.number ?? Infinity) || a.name.localeCompare(b.name));
  return {
    name,
    title: projectName(tree, name),
    project,
    progress: progressOf(tasks.map((t) => tree.tasks[t.name]!.state)),
    tasks,
    problems: projectProblems(name, names, tree.projects, tree.titles, taskJoins),
  };
}
