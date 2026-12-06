import { dayWords } from "@/calendar/model";
import type { PlanChange, PlanNow } from "@/note/plan";
import { cycleThrough, cycleWords, tasksByNumber } from "@/note/relations";
import { finished, numberText, STATE_LABEL, type Task, type TaskState } from "@/note/task";
import { weekHolding } from "@/note/week";

import { weekWords } from "./TaskPlan";

/**
 * What `W`, `T` and every drag of a task **mean** (#729, decisions T3.x and T6.0), with no pointer,
 * no key and no network in it: given the tasks in hand and, for a drag, what they were let go on,
 * the writes to make and the words to say, or why it is refused. A key and its drag are one answer
 * here, so they cannot drift. `taskMove.ts` makes the writes and their one Undo; `useTaskDrag.ts`
 * and the sidebar find the target under the pointer.
 */

/** A task in hand: its note, what it is called, what it says, and the project it is in. */
export interface Held {
  name: string;
  title: string;
  task: Task;
  /** The project it is in, by that project's note. */
  project?: { name: string };
}

/** A change of week or day, and the state sent with it in the same write. */
export type PlanWrite = PlanChange & { state?: TaskState };

export type Write =
  | { kind: "plan"; name: string; change: PlanWrite }
  /** The project's title, or `null` for none: the `project:` line. */
  | { kind: "project"; name: string; project: string | null }
  | { kind: "parent"; name: string; parent: number | null }
  /** A note made a task (`/__board/turn`), in `week` when the drop was This week. */
  | { kind: "turn"; name: string; week?: string };

interface Move {
  writes: Write[];
  /** What it would do, said while it is held over a target. */
  hint: string;
  /** What it did, said beside the Undo. */
  said: string;
}

export interface Refusal {
  refused: string;
}

export type Verdict = Move | Refusal;

export const isRefused = (v: Verdict): v is Refusal => "refused" in v;

/** What a drag was let go on. `null` where it was let go is nothing: no answer, and nothing said. */
export type Target =
  | { kind: "week" }
  | { kind: "inbox" }
  /** The *Projects* row, which is every project and so none of them. */
  | { kind: "projects" }
  | { kind: "project"; name: string; title: string }
  | { kind: "band"; band: "carried" | "today" | "left" | "done" | "todo" }
  | { kind: "task"; name: string; title: string; task: Task }
  /** A day of the calendar (#747): the task is picked for it. */
  | { kind: "day"; day: string }
  /** A week with no day — the calendar's side, *Next week*, a month's week (#747): planned for it. */
  | { kind: "noday"; week: string };

/* ---- one task's step ---- */

type Step = { change: PlanWrite } | { why: string };

/** The week `task` is planned for: its line, or the week that holds a day written by hand. */
const plannedWeek = (task: Task, weekStart: number): string | undefined =>
  task.week ?? (task.day ? weekHolding(task.day, weekStart) : undefined);

const thisWeek = (now: PlanNow) => weekHolding(now.today, now.weekStart);

const inThisWeek = (task: Task, now: PlanNow): boolean => plannedWeek(task, now.weekStart) === thisWeek(now);

/** Not decided yet: planning one decides it, and it is in Todo. */
const undecided = (state: TaskState) => state === "inbox" || state === "backlog";

const landed = (task: Task): { state?: "todo" } => (undecided(task.state) ? { state: "todo" } : {});

const over = (task: Task): Step | null =>
  finished(task.state) ? { why: `is ${STATE_LABEL[task.state].toLowerCase()}: reopen it first (Ctrl+Enter)` } : null;

function bringIn(task: Task, now: PlanNow): Step {
  if (inThisWeek(task, now) && !undecided(task.state)) return over(task) ?? { why: "is already in this week" };
  return over(task) ?? { change: { week: thisWeek(now), ...landed(task) } };
}

function takeOut(task: Task, now: PlanNow): Step {
  if (!plannedWeek(task, now.weekStart)) return over(task) ?? { why: "is in no week" };
  return over(task) ?? { change: { week: null } };
}

function pickToday(task: Task, now: PlanNow): Step {
  if (task.day === now.today && !undecided(task.state)) return over(task) ?? { why: "is already picked for today" };
  return over(task) ?? { change: { day: now.today, ...landed(task) } };
}

/** Off today and still in its week: a day written by hand with no week keeps the week it was in. */
function putBack(task: Task, now: PlanNow): Step {
  if (task.day !== now.today) return over(task) ?? { why: "is not picked for today" };
  return over(task) ?? { change: task.week ? { day: null } : { week: thisWeek(now), day: null } };
}

/** *Left this week*, dropped on: put back, or brought into the week with no day. */
function leftOfWeek(task: Task, now: PlanNow): Step {
  if (task.day === now.today) return putBack(task, now);
  if (inThisWeek(task, now) && !undecided(task.state)) return over(task) ?? { why: "is already left this week" };
  return over(task) ?? { change: { week: thisWeek(now), day: null, ...landed(task) } };
}

/* ---- several at once ---- */

interface Words {
  hint: string;
  /** *Brought into this week*: followed by the title for one task. */
  one: string;
  /** *brought into this week*: after *5 tasks*. */
  many: string;
}

const BRING: Words = { hint: "Bring into this week", one: "Brought into this week", many: "brought into this week" };
const OUT: Words = { hint: "Take out of this week", one: "Taken out of this week", many: "taken out of this week" };
const TODAY: Words = { hint: "Pick for today", one: "Picked for today", many: "picked for today" };
const BACK: Words = { hint: "Put back", one: "Put back", many: "put back" };

/** Why none of the tasks in hand can go: the one's own reason, said with its name. */
const none = (held: readonly Held[], why: string): Refusal => ({
  refused: held.length === 1 ? `${held[0]!.title} ${why}.` : `None of the ${held.length} tasks: ${held[0]!.title} ${why}.`,
});

/** What a move of several says: the title of one, the count of more, and how many were left. */
function told(words: Words, moving: readonly { title: string }[], left: number): { hint: string; said: string } {
  const said = moving.length === 1 ? `${words.one}: ${moving[0]!.title}` : `${moving.length} tasks ${words.many}`;
  return { hint: words.hint, said: left ? `${said} (${left} left as ${left === 1 ? "it was" : "they were"})` : said };
}

/** Each task's own step: the ones that can go, written, and a refusal when none can. */
function planned(held: readonly Held[], step: (task: Task) => Step, words: Words): Verdict {
  const moving: Held[] = [];
  const writes: Write[] = [];
  let why: string | undefined;
  for (const h of held) {
    const s = step(h.task);
    if ("why" in s) {
      why ??= s.why;
      continue;
    }
    moving.push(h);
    writes.push({ kind: "plan", name: h.name, change: s.change });
  }
  if (!moving.length) return none(held, why ?? "cannot go there");
  return { writes, ...told(words, moving, held.length - moving.length) };
}

/** Whether every unfinished task in hand already says so; a finished one is not asked. */
function allAre(held: readonly Held[], is: (task: Task) => boolean): boolean {
  const open = held.filter((h) => !finished(h.task.state));
  return open.length > 0 && open.every((h) => is(h.task));
}

/** `W`: into this week, or — when every task in hand is in it already — out of it. */
export function weekToggle(held: readonly Held[], now: PlanNow): Verdict {
  const out = allAre(held, (t) => inThisWeek(t, now) && !undecided(t.state));
  return out ? planned(held, (t) => takeOut(t, now), OUT) : planned(held, (t) => bringIn(t, now), BRING);
}

/** `T`: picked for today, or — when every task in hand is already — put back. */
export function dayToggle(held: readonly Held[], now: PlanNow): Verdict {
  const back = allAre(held, (t) => t.day === now.today && !undecided(t.state));
  return back ? planned(held, (t) => putBack(t, now), BACK) : planned(held, (t) => pickToday(t, now), TODAY);
}

/** Picked for `day` (#747): a day to come, or today. */
function pickFor(task: Task, day: string, now: PlanNow): Step {
  if (day < now.today) return over(task) ?? { why: "cannot be picked for a day that has gone" };
  if (task.day === day && !undecided(task.state)) return over(task) ?? { why: "is picked for that day already" };
  return over(task) ?? { change: { day, ...landed(task) } };
}

/** Planned for `week` on no day of it (#747): a pick is taken off. */
function weekWithNoDay(task: Task, week: string, now: PlanNow): Step {
  if (week < thisWeek(now)) return over(task) ?? { why: "cannot be planned for a week that has ended" };
  if (plannedWeek(task, now.weekStart) === week && !task.day && !undecided(task.state))
    return over(task) ?? { why: "is planned for that week already, on no day" };
  return over(task) ?? { change: { week, day: null, ...landed(task) } };
}

/** A day of the calendar, dropped on (#747). */
function ontoDay(held: readonly Held[], day: string, now: PlanNow): Verdict {
  const on = day === now.today ? "today" : dayWords(day, now.today.slice(0, 4));
  const words = { hint: `Pick for ${on}`, one: `Picked for ${on}`, many: `picked for ${on}` };
  return planned(held, (t) => pickFor(t, day, now), words);
}

/** What a week with no day says: *Put back with no day* when each task's pick is in it, else the week. */
function noDayWords(held: readonly Held[], week: string, now: PlanNow): Words {
  if (held.every((h) => h.task.day && weekHolding(h.task.day, now.weekStart) === week))
    return { hint: "Put back with no day", one: "Put back with no day", many: "put back with no day" };
  const named = weekWords(week, now);
  const of = /^(This|Next|Last) week$/.test(named) ? named.toLowerCase() : `the week of ${named}`;
  return { hint: `Plan for ${of}`, one: `Planned for ${of}`, many: `planned for ${of}` };
}

const ontoNoDay = (held: readonly Held[], week: string, now: PlanNow): Verdict =>
  planned(held, (t) => weekWithNoDay(t, week, now), noDayWords(held, week, now));

function intoProject(held: readonly Held[], project: { name: string; title: string }): Verdict {
  const moving = held.filter((h) => h.project?.name !== project.name && h.name !== project.name);
  if (!moving.length) return none(held, `is already in ${project.title}`);
  const words = { hint: `Add to ${project.title}`, one: `Added to ${project.title}`, many: `added to ${project.title}` };
  return {
    writes: moving.map((h) => ({ kind: "project", name: h.name, project: project.title })),
    ...told(words, moving, held.length - moving.length),
  };
}

function underTask(
  held: readonly Held[],
  parent: { name: string; title: string; task: Task },
  tasks: Readonly<Record<string, Task>>,
): Verdict | null {
  const others = held.filter((h) => h.name !== parent.name);
  if (!others.length) return null;
  const number = parent.task.number;
  if (number === undefined) return { refused: `${parent.title} has no number yet, so a sub-task cannot name it.` };
  const byNumber = tasksByNumber(tasks);
  const next = (n: number) => {
    const at = byNumber.get(n);
    return at === undefined ? undefined : tasks[at]?.parent;
  };
  const moving: Held[] = [];
  let refused: string | undefined;
  for (const h of others) {
    if (h.task.parent === number) refused ??= `${h.title} is already a sub-task of ${numberText(number)}.`;
    else {
      const chain = h.task.number === undefined ? null : cycleThrough(h.task.number, number, next);
      if (chain) refused ??= cycleWords("parent", h.task.number!, chain);
      else moving.push(h);
    }
  }
  if (!moving.length) return { refused: refused! };
  const ref = numberText(number);
  const words = { hint: `Make a sub-task of ${ref}`, one: `Made a sub-task of ${ref}`, many: `made sub-tasks of ${ref}` };
  return {
    writes: moving.map((h) => ({ kind: "parent", name: h.name, parent: number })),
    ...told(words, moving, others.length - moving.length),
  };
}

function ontoBand(held: readonly Held[], band: (Target & { kind: "band" })["band"], now: PlanNow): Verdict {
  switch (band) {
    case "today":
      return planned(held, (t) => pickToday(t, now), TODAY);
    case "left": {
      const back = held.every((h) => h.task.day === now.today);
      return planned(held, (t) => leftOfWeek(t, now), back ? BACK : BRING);
    }
    case "carried":
      return { refused: "Carried over is worked out from a task’s week: a drag cannot put one there." };
    case "done":
      return { refused: "A drag does not finish a task: its mark does, or Ctrl+Enter." };
    case "todo":
      return { refused: "A drag does not take a task out of the week: W does." };
  }
}

/** What letting `held` go on `target` does; `null` when that is nothing at all, and nothing is said. */
export function dropOf(
  held: readonly Held[],
  target: Target,
  now: PlanNow,
  tasks: Readonly<Record<string, Task>>,
): Verdict | null {
  if (!held.length) return null;
  switch (target.kind) {
    case "week":
      return planned(held, (t) => bringIn(t, now), BRING);
    case "inbox":
      return { refused: "Inbox holds what is not decided yet: a task goes back there by its state (S, then 1)." };
    case "projects":
      return { refused: "Drop it on one project: pin one under Tasks, or press M." };
    case "project":
      return intoProject(held, target);
    case "band":
      return ontoBand(held, target.band, now);
    case "task":
      return underTask(held, target, tasks);
    case "day":
      return ontoDay(held, target.day, now);
    case "noday":
      return ontoNoDay(held, target.week, now);
  }
}

/* ---- files of the sidebar ---- */

/** A file of the sidebar's tree, as a drag onto a place of Tasks reads it. */
export interface HeldFile {
  name: string;
  title: string;
  /** Its kind of file: only a `note` can be a task. */
  kind: string;
  /** What the note is, when it is not a plain one. */
  task?: Task;
  is?: "project" | "event" | "template";
  /** The project a task note is in, by that project's note. */
  project?: { name: string };
}

/** Why a file of the tree cannot become a task by being dropped on a place, or `null`. */
function whyNotNote(f: HeldFile): string | null {
  if (f.kind !== "note") return "is not a note: only a note becomes a task";
  if (f.is === "template") return "is a template, which is never a task";
  if (f.is) return `is ${f.is === "event" ? "an event" : "a project"}: Turn into, in its menu, makes it a task`;
  return null;
}

/** One file's write for a drop on Inbox or This week: a task planned, or a note made a task. */
function fileStep(f: HeldFile, place: "week" | "inbox", now: PlanNow): Write | { why: string } {
  if (f.task) {
    const step: Step = place === "week" ? bringIn(f.task, now) : { why: "is a task already" };
    return "why" in step ? step : { kind: "plan", name: f.name, change: step.change };
  }
  const why = whyNotNote(f);
  return why ? { why } : { kind: "turn", name: f.name, ...(place === "week" ? { week: thisWeek(now) } : {}) };
}

const PLACE_WORDS = {
  week: { hint: "Make a task in this week", one: "Made a task in this week", many: "made tasks in this week" },
  inbox: { hint: "Make a task in Inbox", one: "Made a task in Inbox", many: "made tasks in Inbox" },
} as const;

/** Notes made tasks, or tasks planned, by a drop on Inbox or This week. */
function ontoPlace(files: readonly HeldFile[], place: "week" | "inbox", now: PlanNow): Verdict {
  const steps = files.map((f) => ({ f, step: fileStep(f, place, now) }));
  const writes = steps.flatMap((s) => ("why" in s.step ? [] : [s.step]));
  if (!writes.length) {
    const { f, step } = steps[0]!;
    const why = `${f.title} ${(step as { why: string }).why}.`;
    return { refused: files.length === 1 ? why : `None of the ${files.length}: ${why}` };
  }
  const moving = steps.filter((s) => !("why" in s.step)).map((s) => s.f);
  /* A note made a task, or only tasks brought into the week. */
  const words = writes.every((w) => w.kind === "turn") ? PLACE_WORDS[place] : BRING;
  return { writes, ...told(words, moving, files.length - moving.length) };
}

/** What letting files of the tree go on a place of Tasks, or on a project, does. */
export function fileDropOf(files: readonly HeldFile[], target: Target, now: PlanNow): Verdict | null {
  if (!files.length) return { refused: "A folder is not made a task: drop a note." };
  switch (target.kind) {
    case "week":
    case "inbox":
      return ontoPlace(files, target.kind, now);
    case "projects":
      return { refused: "Drop it on one project: pin one under Tasks." };
    case "project": {
      const tasks = files.flatMap((f) => (f.task ? [{ name: f.name, title: f.title, task: f.task, project: f.project }] : []));
      if (!tasks.length) return { refused: `${files[0]!.title} is not a task: only a task joins a project this way.` };
      return intoProject(tasks, target);
    }
    case "band":
    case "task":
    /* A note of the files dropped on a day of the calendar is not part of #747. */
    case "day":
    case "noday":
      return null;
  }
}

/* ---- undo ---- */

/**
 * The plan write that puts a task's state, week and day back as `was`. A pick that is not in the
 * week it had is not put back; a task that had a week and no day loses the day it was given.
 */
export function planBack(was: Task, weekStart: number): PlanWrite {
  const day = was.day && (!was.week || weekHolding(was.day, weekStart) === was.week) ? was.day : undefined;
  if (day) return { state: was.state, ...(was.week ? { week: was.week } : {}), day };
  return was.week ? { state: was.state, week: was.week, day: null } : { state: was.state, week: null };
}
