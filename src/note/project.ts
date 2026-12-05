/**
 * A project: a note whose frontmatter says `kind: project` (#719, decision T3.3).
 *
 * A goal in words — the note's body — a `state:` (planned, active, paused, done, cancelled), a
 * `target:` date and `milestones:`, a list of `Name, YYYY-MM-DD`. A note joins one by a line,
 * `project: Launch`, and names one of its milestones by `milestone:`. **Its file can be anywhere,
 * and joining moves nothing: a folder no longer means membership.** How far along a project is comes
 * from the states of the tasks that name it.
 *
 * A project is called by its name: its `title:`, or its file's name when it has none — what the
 * listing's `titles` already say. Two projects cannot have one name; the routes that make or rename
 * one refuse it (`server/projects.ts`), and two a hand wrote are each told so.
 *
 * **One parser reads a project and one reads a membership**, these — the page, the server, the CLI
 * and the MCP tools all import them — held to `test/fixtures/projects.json` and
 * `spec/conformance/note/`.
 *
 * No browser, no React, no `@/` aliases: the local server imports this through `src/refs/extract.ts`.
 */
import { HUE_ORDER, type Hue } from "../dsl/ir";

import { underMark } from "./bom";
import { frontBlock, type FrontRead, readFront } from "./front";
import { kindOfFront } from "./kind";
import { scalarOf } from "./scalar";
import { type TaskState, dueOf, keyEnd, newLineAt, withKeys, withLines } from "./task";

/** The five a project can be (T3.3), in the order a project moves through them. */
export const PROJECT_STATES = ["planned", "active", "paused", "done", "cancelled"] as const;
export type ProjectState = (typeof PROJECT_STATES)[number];

export const PROJECT_STATE_LABEL: Readonly<Record<ProjectState, string>> = {
  planned: "Planned",
  active: "Active",
  paused: "Paused",
  done: "Done",
  cancelled: "Cancelled",
};

/** The state a project with no `state:` line, or one that names none of the five, reads as: not started. */
export const DEFAULT_PROJECT_STATE: ProjectState = "planned";

/** The two states a project is over in: listed last, and never late. */
export const projectOver = (state: ProjectState): boolean => state === "done" || state === "cancelled";

/** One of a project's milestones: a name, and the day it falls on when it has one. */
export interface Milestone {
  name: string;
  date?: string;
}

/** What a project is, off its note's frontmatter. `target` and `milestones` are absent when it has none. */
export interface Project {
  state: ProjectState;
  target?: string;
  milestones?: Milestone[];
}

/**
 * What a write asks for: a key left out stays as it is, `null` takes its line out. `kind: "project"`
 * makes a note a project and `kind: null` a note again — the kind line alone, every other line kept,
 * the task's rule (T3.4).
 */
export interface ProjectChange {
  kind?: "project" | null;
  state?: ProjectState | null;
  target?: string | null;
  milestones?: readonly Milestone[] | null;
}

/** A note's place in a project: the `project:` line naming it, and the `milestone:` naming one of its milestones. */
export interface Joined {
  project: string;
  milestone?: string;
}

/** What a write of a membership asks for — `project: null` leaves the project, and its milestone with it. */
export interface JoinChange {
  project?: string | null;
  milestone?: string | null;
}

/**
 * A `state:` value, or `undefined` when it is not one of the five. Lenient in spelling only, as a
 * task's is — case and blanks, and the American `canceled`.
 */
export function projectStateOf(raw: unknown): ProjectState | undefined {
  if (typeof raw !== "string") return undefined;
  const s = raw.trim().toLowerCase();
  if (s === "canceled") return "cancelled";
  return (PROJECT_STATES as readonly string[]).includes(s) ? (s as ProjectState) : undefined;
}

/**
 * A `hue:` value: one of the ten theme hues, or `undefined` — a colour the theme does not own is
 * none. A tag's colour (`server/tags.ts`); a project has none since T7.2.
 */
export function hueOf(raw: unknown): Hue | undefined {
  if (typeof raw !== "string") return undefined;
  const s = raw.trim().toLowerCase();
  return HUE_ORDER.includes(s) ? s : undefined;
}

/**
 * One `milestones:` entry, or `undefined` when it is not one: a string, `Name, YYYY-MM-DD` — split at
 * the last comma when what follows it is a date — or a name alone. A blank name is none.
 */
export function milestoneOf(raw: unknown): Milestone | undefined {
  if (typeof raw !== "string") return undefined;
  const s = raw.trim();
  const at = s.lastIndexOf(",");
  const date = at >= 0 ? dueOf(s.slice(at + 1)) : undefined;
  const name = (date ? s.slice(0, at) : s).trim();
  if (!name) return undefined;
  return date ? { name, date } : { name };
}

/** How two names of a project or of a milestone are compared: trimmed, without case. */
export const nameKey = (name: string): string => name.trim().toLowerCase();

/**
 * A `milestones:` value: the entries of a YAML list that are milestones, the first of two with one
 * name kept. Anything that is not a list is none.
 */
export function milestonesOf(raw: unknown): Milestone[] {
  if (!Array.isArray(raw)) return [];
  const out: Milestone[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    const m = milestoneOf(entry);
    if (!m || seen.has(nameKey(m.name))) continue;
    seen.add(nameKey(m.name));
    out.push(m);
  }
  return out;
}

const mapping = (front: FrontRead): Record<string, unknown> | undefined => {
  const data = front.data;
  return data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : undefined;
};

/** The project a note's text describes, or `undefined` for a note that is not one. */
export function projectOf(text: string): Project | undefined {
  return projectOfFront(readFront(text));
}

/**
 * {@link projectOf} over a frontmatter read once (`readFront`). A note is a project when its `kind:`
 * says so, and only then: its state is `state:`'s, or Planned when that line is missing or names none
 * of the five — the line left as it is, a task's rule.
 */
export function projectOfFront(front: FrontRead): Project | undefined {
  if (kindOfFront(front) !== "project") return undefined;
  const fields = mapping(front) ?? {};
  const state = projectStateOf(fields.state) ?? DEFAULT_PROJECT_STATE;
  const target = dueOf(fields.target);
  const milestones = milestonesOf(fields.milestones);
  return { state, ...(target ? { target } : {}), ...(milestones.length ? { milestones } : {}) };
}

/** A name on a `project:` or `milestone:` line: a string that is not blank, trimmed. */
const nameOf = (raw: unknown): string | undefined => (typeof raw === "string" && raw.trim() ? raw.trim() : undefined);

/** The project a note's text says it is in, or `undefined`. */
export function joinOf(text: string): Joined | undefined {
  return joinOfFront(readFront(text));
}

/**
 * {@link joinOf} over a frontmatter read once. A note that is not a project is in the project its
 * `project:` names — a task, and an event or a plain note too — and at the milestone its
 * `milestone:` names, which means nothing without a project. A project's own `project:` line is the
 * author's: a project is in no project.
 */
export function joinOfFront(front: FrontRead): Joined | undefined {
  if (kindOfFront(front) === "project") return undefined;
  const fields = mapping(front);
  const project = nameOf(fields?.project);
  if (!project) return undefined;
  const milestone = nameOf(fields?.milestone);
  return milestone ? { project, milestone } : { project };
}

/** The lines a project's write sets, in the order a new one is added: the kind first. */
const PROJECT_KEYS = ["kind", "state", "target"] as const;

/**
 * `text` with its frontmatter's project lines — `kind:`, `state:`, `target:` and `milestones:` — set
 * as `change` asks, and every other byte as it was: `withTask`'s rule (`withKeys`). Milestones are
 * written as a block list, `  - Name, YYYY-MM-DD` a line, each entry as every YAML reads it back
 * (`scalarOf`); an empty list takes the key out.
 */
export function withProject(text: string, change: ProjectChange): string {
  const lines: Record<string, string | null> = {};
  for (const key of PROJECT_KEYS) {
    if (!(key in change)) continue;
    const v = change[key];
    lines[key] = v === null || v === undefined ? null : String(v);
  }
  const keyed = withKeys(text, lines, PROJECT_KEYS);
  if (!("milestones" in change)) return keyed;
  return underMark(keyed, (rest) => milestonesIn(rest, change.milestones ?? []));
}

/** How a milestone is written on its line: `Name, YYYY-MM-DD`, or the name alone. */
const milestoneText = (m: Milestone): string => (m.date ? `${m.name.trim()}, ${m.date}` : m.name.trim());

function milestonesIn(text: string, list: readonly Milestone[]): string {
  const m = frontBlock(text);
  const block = m ? m[1]! : "";
  const nl = m?.[0].includes("\r\n") ? "\r\n" : "\n";
  const lines = block === "" ? [] : block.split(nl);
  const at = lines.findIndex((l) => /^milestones\s*:/.test(l));
  const end = at >= 0 ? keyEnd(lines, at) : at;
  const entries = list.filter((x) => x.name.trim()).map((x) => `  - ${scalarOf(milestoneText(x))}`);
  const written = entries.length ? ["milestones:", ...entries] : [];
  if (at >= 0) lines.splice(at, end - at, ...written);
  else if (written.length) lines.splice(newLineAt(lines), 0, ...written);
  else return text;
  return withLines(text, m, lines, !written.length);
}

/**
 * `text` with its `project:` and `milestone:` lines set as `change` asks — a name written as every
 * YAML reads it back (`scalarOf`). Leaving the project (`project: null`) takes the milestone too.
 */
export function withJoin(text: string, change: JoinChange): string {
  const lines: Record<string, string | null> = {};
  if ("project" in change) lines.project = change.project?.trim() ? scalarOf(change.project.trim()) : null;
  if ("milestone" in change || lines.project === null)
    lines.milestone = lines.project !== null && change.milestone?.trim() ? scalarOf(change.milestone.trim()) : null;
  return withKeys(text, lines, ["project", "milestone"], { milestone: "project" });
}

/**
 * A project's note as it is made: its title, `kind: project`, a state, and a target and milestones
 * when given; the goal is the body.
 */
export function projectText(title: string, change: Omit<ProjectChange, "kind"> = {}, goal = ""): string {
  const head = `---\ntitle: ${JSON.stringify(title)}\n---\n`;
  const made = withProject(head, { kind: "project", state: "planned", ...change });
  return goal.trim() ? `${made}${goal.trim()}\n` : made;
}

/* ------------------------------------------------------------------------------- the index */

/**
 * The vault's projects by name: each name's key (`nameKey`) to the notes called it, sorted, so the
 * first is the one a membership resolves to and a second is a clash both are told about.
 */
export function projectNames(
  projects: Readonly<Record<string, Project>>,
  titles: Readonly<Record<string, string>>,
): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const name of Object.keys(projects).sort()) {
    const key = nameKey(titles[name] ?? leafName(name));
    const had = out.get(key);
    if (had) had.push(name);
    else out.set(key, [name]);
  }
  return out;
}

/** The folder a name is in, `""` at the top level. */
export const folderOf = (name: string): string => (name.includes("/") ? name.slice(0, name.lastIndexOf("/")) : "");

/** Whether `name` is anywhere under `folder` — a file in it, or in a folder inside it. Not a project's members (#719). */
export const within = (name: string, folder: string): boolean => folder !== "" && name.startsWith(`${folder}/`);

/** A name's last part, which is what a note nobody titled is called. */
const leafName = (name: string): string => name.slice(name.lastIndexOf("/") + 1);

/** The project note a membership names, or `undefined` when no project is called that. */
export function memberOf(join: Joined | undefined, names: ReadonlyMap<string, readonly string[]>): string | undefined {
  return join ? names.get(nameKey(join.project))?.[0] : undefined;
}

/** How far along a project is, off its tasks' states: a cancelled task is not counted (#719). */
export interface Progress {
  /** How many of its tasks are in each state, the cancelled ones too. */
  counts: Record<TaskState, number>;
  /** The tasks that count: every one that is not cancelled. */
  total: number;
  /** Of those, the done ones. */
  done: number;
}

/** {@link Progress} over the states of a project's tasks. */
export function progressOf(states: Iterable<TaskState>): Progress {
  const counts: Record<TaskState, number> = {
    inbox: 0,
    backlog: 0,
    todo: 0,
    "in-progress": 0,
    "in-review": 0,
    done: 0,
    cancelled: 0,
  };
  for (const s of states) counts[s]++;
  const total = Object.values(counts).reduce((n, c) => n + c, 0) - counts.cancelled;
  return { counts, total, done: counts.done };
}

/**
 * What is wrong with a note's membership, in words, or `undefined`: it names a project no note is
 * called, or a milestone its project does not have. What the task's page says under its project.
 */
export function joinProblem(
  join: Joined | undefined,
  names: ReadonlyMap<string, readonly string[]>,
  projects: Readonly<Record<string, Project>>,
): string | undefined {
  if (!join) return undefined;
  const note = memberOf(join, names);
  if (!note) return `No project is called ${join.project}.`;
  if (join.milestone === undefined) return undefined;
  const has = (projects[note]?.milestones ?? []).some((m) => nameKey(m.name) === nameKey(join.milestone!));
  return has ? undefined : `${join.project} has no milestone called ${join.milestone}.`;
}

/**
 * What is wrong with a project, in words: another note has its name, and each milestone one of its
 * members names that it does not have — with how many name it. What the project's page says.
 */
export function projectProblems(
  name: string,
  names: ReadonlyMap<string, readonly string[]>,
  projects: Readonly<Record<string, Project>>,
  titles: Readonly<Record<string, string>>,
  joins: Readonly<Record<string, Joined>>,
): string[] {
  const project = projects[name];
  if (!project) return [];
  const called = titles[name] ?? leafName(name);
  const out: string[] = [];
  const same = (names.get(nameKey(called)) ?? []).filter((n) => n !== name);
  if (same.length) out.push(`Another project is called ${called} too: ${same.join(", ")}. Rename one of them.`);
  const has = new Set((project.milestones ?? []).map((m) => nameKey(m.name)));
  const missing = new Map<string, { said: string; count: number }>();
  for (const join of Object.values(joins)) {
    if (join.milestone === undefined || memberOf(join, names) !== name || has.has(nameKey(join.milestone))) continue;
    const key = nameKey(join.milestone);
    const was = missing.get(key);
    if (was) was.count++;
    else missing.set(key, { said: join.milestone, count: 1 });
  }
  for (const { said, count } of missing.values())
    out.push(`${count === 1 ? "A task names" : `${count} tasks name`} the milestone ${said}, which ${called} does not have.`);
  return out;
}
