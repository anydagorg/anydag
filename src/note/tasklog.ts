/**
 * What the app writes in a task's log (#717, T2.3): one line when the state, the project or the
 * owner changes, in words a person reads months later — `Todo to In progress`, `Moved to Launch`,
 * `Handed to claude-code`. The log itself, its reader and its one-line writer, is `log.ts`.
 *
 * A change of week is the fourth (T2.3) and waits for the week to exist (#720): whichever of the two
 * lands second adds its line in {@link taskLogWords}, beside the state's.
 *
 * Nothing here is written for a note becoming a task or a task a note: neither is a change of state,
 * project or owner, and *Made, in Inbox* (the drawing's first line) is not in #717's list.
 *
 * No browser, no React, no `@/` aliases: the server and the CLI bundle this.
 */
import { type Joined, memberOf, nameKey } from "./project";
import { STATE_LABEL, type Task } from "./task";

/**
 * The entries a change from `before` to `after` gives, in the order they are written: the state,
 * then the owner. Nothing when either is no task, or when nothing the log follows changed.
 */
export function taskLogWords(before: Task | undefined, after: Task | undefined): string[] {
  if (!before || !after) return [];
  const out: string[] = [];
  if (before.state !== after.state) out.push(`${STATE_LABEL[before.state]} to ${STATE_LABEL[after.state]}`);
  /* #720: a change of week goes here, `Moved to the week of 7 Dec` or the words it settles on. */
  if (before.who !== after.who) out.push(after.who ? `Handed to ${after.who}` : `Back from ${before.who}`);
  return out;
}

/**
 * The entry a move between projects gives: `Moved to Launch`, `Moved out of Launch` for none, and
 * nothing when the project it is in did not change. A project is its note's name, and is said by its
 * title: two projects may share a title and still be two.
 */
export interface Named {
  name: string;
  title: string;
}

/**
 * Where a `project:` line puts a task (#719), for {@link projectLogWords}: the project note it
 * resolves to among `names` (`projectNames`), said by that note's title. A project is its note, so
 * moving the task's file is no move, and a project renamed, its tasks' lines rewritten with it, is
 * still the one project. A line naming no project is that name.
 */
export function placeOf(
  join: Joined | undefined,
  names: ReadonlyMap<string, readonly string[]>,
  titles: Readonly<Record<string, string>>,
): Named | undefined {
  if (!join) return undefined;
  const note = memberOf(join, names);
  if (!note) return { name: nameKey(join.project), title: join.project };
  return { name: note, title: titles[note] ?? note.slice(note.lastIndexOf("/") + 1) };
}

export function projectLogWords(before: Named | undefined, after: Named | undefined): string | undefined {
  if (before?.name === after?.name) return undefined;
  return after ? `Moved to ${after.title}` : `Moved out of ${before!.title}`;
}
