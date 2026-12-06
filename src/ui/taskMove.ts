import type { PlanChange } from "@/note/plan";
import type { JoinChange, Joined } from "@/note/project";
import type { Task, TaskState } from "@/note/task";

import { planBack, type PlanWrite, type Write } from "./taskMoves";
import { turnQuietly, undoTurn, type TurnedFile } from "./turn";

/**
 * Making the writes a move asks for (`taskMoves.ts`), and **their one Undo** (#729): however many
 * tasks a key or a drag changed, one press puts them all back. Each write is a route's, which writes
 * the file under the sha1 it read and recomputes over a conflict, as every task write does; the Undo
 * is the same kind of write, asked of each task that still says what this move wrote — one that
 * somebody changed since is left as it is, and counted.
 */

/** How the writes are made: a task page's, which shows them at once, or the plain routes'. */
export interface MoveIo {
  weekStart: number;
  /** The task and its join as the page or the listing has them now. */
  task(name: string): Task | undefined;
  join(name: string): Joined | undefined;
  /** Resolve to the task as it was written, or `undefined` when refused. */
  plan(name: string, change: PlanWrite): Promise<Task | undefined>;
  /** Resolves to whether it landed. */
  project(name: string, change: JoinChange): Promise<boolean>;
  /** Resolves to why it was refused, or `null`. */
  parent(name: string, parent: number | null): Promise<string | null>;
}

export interface Moved {
  /** How many of the writes landed. */
  done: number;
  /** Why the others did not, in the server's words where it said. */
  why: string[];
  /** Put back what landed. Resolves to how many were left because they changed since. */
  undo(): Promise<number>;
}

const REFUSED = "The task could not be changed. Try again.";

/** Whether two readings of a task say the same of what a plan write touches. */
const samePlan = (a: Task | undefined, b: Task | undefined) => a?.state === b?.state && a?.week === b?.week && a?.day === b?.day;

/** One write made: what puts it back, or why it was not made. `undo` resolves to whether it did. */
type Made = { undo(): Promise<boolean> } | { why: string };

async function planned(name: string, change: PlanChange & { state?: TaskState }, io: MoveIo): Promise<Made> {
  const was = io.task(name);
  if (!was) return { why: REFUSED };
  const got = await io.plan(name, change);
  if (!got) return { why: REFUSED };
  return {
    undo: async () => {
      const now = io.task(name);
      /* The listing may lag the write: either reading is one nobody else made. */
      if (!samePlan(now, got) && !samePlan(now, was)) return false;
      return !!(await io.plan(name, planBack(was, io.weekStart)));
    },
  };
}

async function joined(name: string, project: string | null, io: MoveIo): Promise<Made> {
  const was = io.join(name);
  const ok = await io.project(name, { project, milestone: null });
  if (!ok) return { why: REFUSED };
  return {
    undo: async () => {
      const now = io.join(name)?.project ?? null;
      if (now !== project && now !== (was?.project ?? null)) return false;
      return io.project(name, { project: was?.project ?? null, milestone: was?.milestone ?? null });
    },
  };
}

async function parented(name: string, parent: number | null, io: MoveIo): Promise<Made> {
  const was = io.task(name)?.parent ?? null;
  const why = await io.parent(name, parent);
  if (why) return { why };
  return {
    undo: async () => {
      const now = io.task(name)?.parent ?? null;
      if (now !== parent && now !== was) return false;
      return (await io.parent(name, was)) === null;
    },
  };
}

async function turned(name: string, week: string | undefined): Promise<Made> {
  const got = await turnQuietly(name, week);
  if ("error" in got) return { why: got.error };
  const files: TurnedFile[] = got.files;
  return { undo: async () => (await undoTurn(files)).length === 0 };
}

function make(w: Write, io: MoveIo): Promise<Made> {
  switch (w.kind) {
    case "plan":
      return planned(w.name, w.change, io);
    case "project":
      return joined(w.name, w.project, io);
    case "parent":
      return parented(w.name, w.parent, io);
    case "turn":
      return turned(w.name, w.week);
  }
}

export async function runMove(writes: readonly Write[], io: MoveIo): Promise<Moved> {
  const made = await Promise.all(writes.map((w) => make(w, io).catch((): Made => ({ why: REFUSED }))));
  const undos = made.flatMap((m) => ("undo" in m ? [m.undo] : []));
  return {
    done: undos.length,
    why: made.flatMap((m) => ("why" in m ? [m.why] : [])),
    undo: async () => {
      const back = await Promise.all(undos.map((u) => u().catch(() => false)));
      return back.filter((ok) => !ok).length;
    },
  };
}

/** What a move that was made says: its words, with how many were refused, or why none landed. */
export function movedWords(said: string, moved: Moved, total: number): string {
  if (!moved.done) return moved.why[0] ?? REFUSED;
  return moved.why.length ? `${said} (${moved.why.length} of ${total} could not be changed)` : said;
}

/** What is said when an Undo left some as they were. */
export const leftWords = (left: number): string =>
  left === 1 ? "1 task changed since and was left as it is." : `${left} tasks changed since and were left as they are.`;
