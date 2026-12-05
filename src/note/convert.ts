/**
 * The lines a task, a project and an event were written with before v0.2, made the new ones (#722,
 * decisions T1.0, T3.3 and T7.2). **The only reader of the old lines, and nothing the app runs
 * imports it**: `anydag tasks convert` does, which a person runs (`test/convert.test.ts` holds that).
 * Opening, listing and editing a vault never convert anything.
 *
 * What it reads, one note at a time:
 *
 * - **A task** was a note whose `status:` is `todo`, `in-progress` or `done` (spelled as leniently as
 *   it was: any case, a space or an underscore for the hyphen, `to-do`). Its `status:` line becomes
 *   `kind: task`, its `number:` and the `state:` of the same word; every other line stays.
 * - **A project** was a note whose `project:` is `active`, `paused` or `done`. The line becomes
 *   `kind: project` and the `state:` of the same word, and its `hue:` goes (T7.2). Where a project of
 *   that very word exists, the line is a membership in it and is not read as the old one.
 * - **An event** is a note with a `start:` moment and no kind: it gains `kind: event` above it.
 *
 * **A line the author wrote is never overwritten**: a `kind:`, `state:` or `number:` that is in the
 * way leaves the note alone, with the reason in words. And a frontmatter the line writers cannot
 * change without changing something else — a flow mapping, a quoted key — is left alone too: what the
 * rewrite reads as is compared with what was there before it is offered.
 *
 * No browser, no React, no `@/` aliases: `src/board/`'s rule, since the CLI bundles this.
 */
import { underMark } from "./bom";
import { eventOfFront } from "./event";
import { frontBlock, type FrontRead, readFront } from "./front";
import { kindOf } from "./kind";
import { type ProjectState, joinOf, nameKey, projectStateOf, withJoin } from "./project";
import { type TaskState, keyEnd, stateOf, withLines } from "./task";

/** What a note's lines are, to the conversion. */
export type OldNote =
  /** An old task, to be made `kind: task` in `state`. */
  | { is: "task"; state: TaskState }
  /** An old project note, to be made `kind: project` in `state`; `notes` are what the person is told. */
  | { is: "project"; state: ProjectState; notes: string[] }
  /** An event with no kind line. */
  | { is: "event" }
  /** Its `kind:` already says what it is. */
  | { is: "kinded" }
  /** Nothing old in it. */
  | { is: "none" }
  /** Old-looking lines that stay as they are, and why; `was` says what it would have become. */
  | { is: "left"; why: string; was?: "task" | "project" | "event" };

/** An {@link OldNote} that a write changes. */
export type Convertible = Extract<OldNote, { is: "task" | "project" | "event" }>;

export const convertible = (old: OldNote): old is Convertible => old.is === "task" || old.is === "project" || old.is === "event";

/** The three a task's `status:` was, with the state each becomes: the same word. */
const STATUSES: readonly TaskState[] = ["todo", "in-progress", "done"];

/** A `status:` as it was read before v0.2, or `undefined` when it was never a task's. */
function statusOf(raw: unknown): TaskState | undefined {
  const state = stateOf(raw);
  return state && STATUSES.includes(state) ? state : undefined;
}

/** A `project:` as a project note's status was read before v0.2: case and blanks only. */
function oldProjectOf(raw: unknown): ProjectState | undefined {
  if (typeof raw !== "string") return undefined;
  const s = raw.trim().toLowerCase();
  return s === "active" || s === "paused" || s === "done" ? s : undefined;
}

type Fields = Record<string, unknown>;

const mapping = (front: FrontRead): Fields | undefined => {
  const data = front.data;
  return data && typeof data === "object" && !Array.isArray(data) ? (data as Fields) : undefined;
};

/** Whether a key says something: there, and not an empty line. */
const says = (fields: Fields, key: string): boolean => fields[key] !== undefined && fields[key] !== null && fields[key] !== "";

/** A value as a reason quotes it. */
const quoted = (v: unknown): string => `\`${typeof v === "string" ? v : JSON.stringify(v)}\``;

/** A line that would have made a frontmatter old, for one YAML cannot read. */
const OLD_KEY = /^(status|project|start)\s*:/m;

/**
 * What `text` is to the conversion. `projects` holds the keys (`nameKey`) of the vault's projects
 * that are `kind: project` already: a `project:` naming one is a membership, never the old status.
 */
export function readOld(text: string, projects: ReadonlySet<string> = new Set()): OldNote {
  const front = readFront(text);
  if (!front.block) return { is: "none" };
  const fields = mapping(front);
  if (!fields) {
    return OLD_KEY.test(front.block[1]!) ? { is: "left", why: "its frontmatter is not YAML a reader can read" } : { is: "none" };
  }
  if (kindOf(fields.kind)) return { is: "kinded" };
  const found = oldIn(front, fields, projects);
  if (!convertible(found)) return found;
  if (says(fields, "kind")) {
    const still = found.is === "event" ? "; it is still an event on the calendar" : "";
    return { is: "left", why: `its own \`kind:\` line says ${quoted(fields.kind)}${still}`, was: found.is };
  }
  const blocked = inTheWay(fields, found);
  if (blocked) return { is: "left", why: blocked, was: found.is };
  /* Tried with a number, so a writer that cannot change this block is found now, not mid-run. */
  if (rewritten(text, found, found.is === "task" ? 1 : undefined) === null)
    return { is: "left", why: "its frontmatter is written in a way a line writer cannot change", was: found.is };
  return found;
}

/** What the old rules read in a block with no kind: a project first, then a task, then an event. */
function oldIn(front: FrontRead, fields: Fields, projects: ReadonlySet<string>): OldNote {
  const project = oldProjectOf(fields.project);
  const member = project !== undefined && projects.has(nameKey(String(fields.project)));
  const state = statusOf(fields.status);
  const event = eventOfFront(front) !== undefined;
  if (project && !member) {
    const notes: string[] = [];
    if (state) notes.push("it was a task too: a project is not one, and its `status:` line stays, unread");
    else if (event) notes.push("it was an event too: a project is not one, and its `start:` line stays, unread");
    return { is: "project", state: project, notes };
  }
  if (state) return { is: "task", state };
  if (event) return { is: "event" };
  if (member)
    return { is: "left", why: `its \`project: ${String(fields.project).trim()}\` is read as being in the project of that name` };
  if (says(fields, "status"))
    return { is: "left", why: `its \`status:\` is ${quoted(fields.status)}, not todo, in-progress or done: it was never a task` };
  return { is: "none" };
}

/** A `state:` as the kind reads it: a task's seven or a project's five. */
const stateIn = (kind: "task" | "project", raw: unknown) => (kind === "task" ? stateOf(raw) : projectStateOf(raw));

/** The author's line that the new one would have to overwrite, in words, or `undefined`. */
function inTheWay(fields: Fields, old: Convertible): string | undefined {
  if (old.is === "event") return undefined;
  if (says(fields, "state") && stateIn(old.is, fields.state) !== old.state)
    return `its own \`state:\` line says ${quoted(fields.state)}: take it out and run again`;
  if (old.is === "task" && says(fields, "number"))
    return `its own \`number:\` line says ${quoted(fields.number)}: take it out and run again`;
  return undefined;
}

/**
 * `text` with the lines `drop` names taken out and `put` written where `anchor`'s lines were — or, with
 * `above`, right above them. `null` when there is no such line to find.
 */
function relined(text: string, anchor: string, put: readonly string[], drop: readonly string[], above = false): string | null {
  let missing = false;
  const out = underMark(text, (rest) => {
    const m = frontBlock(rest)!;
    const lines = m[1]!.split(m[0].includes("\r\n") ? "\r\n" : "\n");
    const find = (key: string) => lines.findIndex((l) => new RegExp(`^${key}\\s*:`).test(l));
    for (const key of drop) {
      const at = find(key);
      if (at >= 0) lines.splice(at, keyEnd(lines, at) - at);
    }
    const at = find(anchor);
    if (at < 0) {
      missing = true;
      return rest;
    }
    lines.splice(at, above ? 0 : keyEnd(lines, at) - at, ...put);
    return withLines(rest, m, lines, false);
  });
  return missing ? null : out;
}

/** The keys a conversion may add, rewrite or drop: every other one must read the same afterwards. */
const TOUCHED: Readonly<Record<Convertible["is"], readonly string[]>> = {
  task: ["kind", "number", "state", "status"],
  project: ["kind", "state", "project", "hue"],
  event: ["kind"],
};

/** The block's keys other than `skip`, in one comparable string. */
const others = (fields: Fields, skip: readonly string[]): string =>
  JSON.stringify(
    Object.keys(fields)
      .filter((k) => !skip.includes(k))
      .sort()
      .map((k) => [k, fields[k]]),
  );

/**
 * The new text of a convertible note, or `null` when the line writer cannot make it: the anchor's
 * line is not found, or the result does not read as what was meant with every other key as it was.
 */
function rewritten(text: string, old: Convertible, number: number | undefined): string | null {
  const fields = mapping(readFront(text))!;
  /* An empty `kind:`, `state:` or `number:` line would be a second key beside the new one. */
  const empty = ["kind", "state", "number"].filter((k) => k in fields && !says(fields, k) && TOUCHED[old.is].includes(k));
  const kept = (key: string) => says(fields, key);
  let out: string | null;
  switch (old.is) {
    case "task": {
      const put = ["kind: task", ...(number === undefined ? [] : [`number: ${number}`])];
      if (!kept("state")) put.push(`state: ${old.state}`);
      out = relined(text, "status", put, empty);
      break;
    }
    case "project": {
      const put = ["kind: project"];
      if (!kept("state")) put.push(`state: ${old.state}`);
      out = relined(text, "project", put, [...empty, "hue"]);
      break;
    }
    case "event":
      out = relined(text, "start", ["kind: event"], empty, true);
      break;
  }
  if (out === null) return null;
  const after = mapping(readFront(out));
  if (!after || kindOf(after.kind) !== old.is) return null;
  if (old.is !== "event" && stateIn(old.is, after.state) !== old.state) return null;
  if (number !== undefined && after.number !== number) return null;
  return others(after, TOUCHED[old.is]) === others(fields, TOUCHED[old.is]) ? out : null;
}

/** What the conversion of one note is given: only the vault knows the number and the project. */
export interface Fill {
  /** The number an old task is given. A template is given none. */
  number?: number;
  /** The project a task is put in: what its old folder's project note is called. */
  project?: string;
  /** The keys of the vault's projects that are `kind: project` already ({@link readOld}). */
  projects?: ReadonlySet<string>;
}

/** Whether a task's text can still be given a `project:` line: it is in no project, and a line writer reaches its block. */
export function joinable(text: string, project: string): boolean {
  const fields = mapping(readFront(text));
  if (!fields || says(fields, "project")) return false;
  const out = withJoin(text, { project });
  return joinOf(out)?.project === project.trim();
}

/**
 * `text` converted, or `null` when there is nothing to write: nothing old in it, left alone, or
 * converted already. `project` is given to an old task and to a task already `kind: task`, and only
 * to one that names no project of its own.
 */
export function convertNote(text: string, fill: Fill = {}): string | null {
  const old = readOld(text, fill.projects);
  let out = text;
  if (convertible(old)) out = rewritten(text, old, old.is === "task" ? fill.number : undefined)!;
  const task = old.is === "task" || (old.is === "kinded" && kindOf(mapping(readFront(text))?.kind) === "task");
  if (task && fill.project !== undefined && joinable(out, fill.project)) out = withJoin(out, { project: fill.project });
  return out === text ? null : out;
}
