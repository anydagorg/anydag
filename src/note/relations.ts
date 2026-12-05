/**
 * How tasks know each other (#718, T2.4): a sub-task is a task with a `parent:` line, and a task
 * waits on another with a `blocked-by:` line. **Both name the other task by its number** —
 * `parent: 31`, `blocked-by: 29` — because a number never changes, where a name does on every move
 * and rename.
 *
 * Everything else is worked out, never written: the parent's count (*2 of 3*) comes from its
 * sub-tasks' states, and a row says *Blocked by #29* while #29 is listed and not finished. A
 * cancelled sub-task counts for nothing, neither done nor to do. A task whose parent or blocker is
 * gone — trashed, or never there — is still a task: the count and the words just have nothing to
 * say about it.
 *
 * Kept beside `task.ts` rather than in it, so the task's own lines and these two each have one
 * place. No browser, no React, no `@/` aliases: the server and the CLI bundle it.
 */
import { finished, numberOf, numberText, type Task, withKeys } from "./task";

/** The two lines, as the frontmatter spells them, in the order a writer adds them. */
const RELATION_KEYS = ["parent", "blocked-by"] as const;

/** What a task's file says about the others: the task it is a sub-task of, and the one it waits on. */
export interface TaskRelations {
  parent?: number;
  blockedBy?: number;
}

/** A write of the two lines: a key left out stays as it is, `null` takes its line out. */
export interface RelationChange {
  parent?: number | null;
  blockedBy?: number | null;
}

/**
 * The two lines off a frontmatter's data, each read as `number:` is (`31`, `"31"`, `"#31"`). A value
 * that names no number is no relation, and its line is left as it is.
 */
export function relationsOf(data: unknown): TaskRelations {
  if (!data || typeof data !== "object" || Array.isArray(data)) return {};
  const fields = data as Record<string, unknown>;
  const parent = numberOf(fields.parent);
  const blockedBy = numberOf(fields["blocked-by"]);
  return { ...(parent ? { parent } : {}), ...(blockedBy ? { blockedBy } : {}) };
}

/**
 * `text` with its `parent:` and `blocked-by:` lines set as `change` asks, one line each and every
 * other byte as it was — `withTask`'s rule (`withKeys`). A number is written bare.
 */
export function withRelations(text: string, change: RelationChange): string {
  const lines: Record<string, string | null> = {};
  if ("parent" in change) lines.parent = change.parent == null ? null : String(change.parent);
  if ("blockedBy" in change) lines["blocked-by"] = change.blockedBy == null ? null : String(change.blockedBy);
  return withKeys(text, lines, RELATION_KEYS);
}

/** Which relation: a task's parent, or the task it is blocked by. */
export type Relation = "parent" | "blockedBy";

/**
 * The chain that setting `self`'s relation to `other` would close, or `null` when it closes none.
 *
 * `next(n)` is the number task `n` names by the same relation now. The walk starts at `other` and
 * follows `next`; reaching `self` means `self` would be its own parent (or blocker) through every
 * task on the way, and the answer is that way, `[other, …, self]` — `[self]` when `other` is `self`.
 * A loop already in the files that does not pass through `self` ends the walk with no answer: it is
 * not this change's to refuse. One pure function, so a chain of any length is one test.
 */
export function cycleThrough(self: number, other: number, next: (n: number) => number | undefined): number[] | null {
  const chain = [other];
  const seen = new Set<number>();
  for (let at: number | undefined = other; at !== undefined; at = next(at)) {
    if (at === self) return chain;
    if (seen.has(at)) return null;
    seen.add(at);
    const after = next(at);
    if (after !== undefined) chain.push(after);
  }
  return null;
}

/**
 * Why setting `self`'s relation to `chain[0]` is refused, in words, naming the chain
 * ({@link cycleThrough}'s answer): *#31 cannot be a sub-task of #33: #33 is a sub-task of #32,
 * which is a sub-task of #31.*
 */
export function cycleWords(relation: Relation, self: number, chain: readonly number[]): string {
  const is = relation === "parent" ? "a sub-task of" : "blocked by";
  const me = numberText(self);
  if (chain.length === 1)
    return relation === "parent" ? `${me} cannot be a sub-task of itself.` : `${me} cannot be blocked by itself.`;
  const steps = chain.slice(1).map((n, i) => `${i === 0 ? "" : "which is "}${is} ${numberText(n)}`);
  return `${me} cannot be ${is} ${numberText(chain[0]!)}: ${numberText(chain[0]!)} is ${steps.join(", ")}.`;
}

/**
 * The task each number names in `tasks`: the one carrying it — when two do, the shortest name, then
 * the lesser, as a `#31` in text resolves (`spec/references.md`).
 */
export function tasksByNumber(tasks: Readonly<Record<string, Task>>): Map<number, string> {
  const out = new Map<number, string>();
  for (const [name, task] of Object.entries(tasks)) {
    if (task.number === undefined) continue;
    const had = out.get(task.number);
    if (had === undefined || name.length < had.length || (name.length === had.length && name < had)) out.set(task.number, name);
  }
  return out;
}

/**
 * What the listing's tasks say of each other, worked out and never written:
 *
 * - `subtasks`: for a task that has sub-tasks, how many are done of how many count. A cancelled one
 *   counts for nothing, so a parent of three with one cancelled reads *1 of 2*. Absent when none
 *   counts.
 * - `blockedBy`: the number of the task this one waits on, while that task is listed and not
 *   finished. A blocker that is done, cancelled, trashed or never there says nothing.
 * - `parentGone`: the number a `parent:` names when no listed task carries it — its parent was
 *   trashed, or the line names one this vault never had.
 *
 * A line naming the task's own number is read as written but counts for nothing here.
 */
export interface RelationFacts {
  subtasks?: { done: number; total: number };
  blockedBy?: number;
  parentGone?: number;
}

export function relationFacts(tasks: Readonly<Record<string, Task>>): Map<string, RelationFacts> {
  const byNumber = tasksByNumber(tasks);
  const out = new Map<string, RelationFacts>();
  const at = (name: string): RelationFacts => {
    let f = out.get(name);
    if (!f) out.set(name, (f = {}));
    return f;
  };
  for (const [name, task] of Object.entries(tasks)) {
    const parent = named(task, "parent", byNumber);
    if (parent === null) at(name).parentGone = task.parent;
    else if (parent !== undefined && parent !== name) countUnder(at(parent), task);
    const blocker = named(task, "blockedBy", byNumber);
    if (blocker && blocker !== name && !finished(tasks[blocker]!.state)) at(name).blockedBy = task.blockedBy;
  }
  return out;
}

/**
 * The task `task`'s `relation` line names: its name, `null` when no task carries the number, and
 * `undefined` when there is no line — or one naming the task's own number, which counts for nothing.
 */
function named(task: Task, relation: Relation, byNumber: ReadonlyMap<number, string>): string | null | undefined {
  const n = task[relation];
  if (n === undefined || n === task.number) return undefined;
  return byNumber.get(n) ?? null;
}

/** One sub-task in its parent's count: done counts in both, cancelled in neither. */
function countUnder(parent: RelationFacts, sub: Task): void {
  if (sub.state === "cancelled") return;
  const count = (parent.subtasks ??= { done: 0, total: 0 });
  count.total++;
  if (sub.state === "done") count.done++;
}
