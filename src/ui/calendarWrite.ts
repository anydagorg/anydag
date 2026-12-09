import { setOccurrence } from "@/board/useBoard";
import { eventOf, type NoteEvent } from "@/note/event";
import { projectOf, type Project } from "@/note/project";
import { withSkipped } from "@/note/repeat";
import { logStamp } from "@/note/log";
import { taskOf, type Task } from "@/note/task";
import { currentZone } from "@/note/zone";

import { applyChange, type CalChange } from "./calendarMoves";

/**
 * Writing a move of the calendar (#747) and **its one Undo**, which is a version of the file: the
 * file's text is read with its sha1, the change is made in that text (`calendarMoves.ts`), and the
 * result is put under that sha1 — so a file somebody wrote in between is refused with the store's
 * 409 and nothing is written. Undo puts the text from before under the sha1 the move left, and a
 * file changed since is left as it is.
 *
 * *This one* of a series is the one move that is two files: the route that makes it
 * (`/__board/event/occurrence`), undone by putting the series back and trashing the copy.
 */

/** A note's text and the sha1 it was read under. */
export interface FileText {
  text: string;
  base: string;
}

const address = (route: "get" | "put", name: string) => `/__board/${route}?name=${encodeURIComponent(name)}&kind=note`;

/** A note as the store has it now, or `null` when it cannot be read. */
export async function readNote(name: string): Promise<FileText | null> {
  try {
    const r = await fetch(address("get", name));
    if (!r.ok) return null;
    const got = (await r.json()) as Partial<FileText>;
    return typeof got.text === "string" && typeof got.base === "string" ? { text: got.text, base: got.base } : null;
  } catch {
    return null;
  }
}

/** Put `text` under `base`: the file as it was written, or why not, in the server's words. */
async function putNote(name: string, text: string, base: string): Promise<FileText | { refused: string }> {
  try {
    const r = await fetch(address("put", name), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text, base }),
    });
    const got = (await r.json().catch(() => ({}))) as Partial<FileText> & { error?: string };
    if (r.ok && typeof got.text === "string" && typeof got.base === "string") return { text: got.text, base: got.base };
    return { refused: got.error ?? "The file could not be written" };
  } catch {
    return { refused: "The file could not be written" };
  }
}

/** What a file's frontmatter says, of what the calendar draws: what is shown before the list says it. */
export interface Says {
  task?: Task;
  event?: NoteEvent;
  project?: Project;
}

const saysOf = (text: string): Says => {
  const task = taskOf(text);
  const event = eventOf(text);
  const project = projectOf(text);
  return { ...(task ? { task } : {}), ...(event ? { event } : {}), ...(project ? { project } : {}) };
};

/** A move that was written: how to put it back. `undo` resolves to why it could not, or `null`. */
interface Written {
  undo(): Promise<string | null>;
}

export type Wrote = Written | { refused: string };

export interface WriteAsk {
  /** What the file is called, as the refusal says it. */
  title: string;
  weekStart: number;
  /** The file as it was read when the thing was picked up; read now when there is none. */
  from?: Promise<FileText | null>;
  /** Show what a file says before the list does: `null` takes that back. */
  show(name: string, says: Says | null): void;
}

const nameOfChange = (change: CalChange): string => (change.kind === "event" ? change.item.name : change.name);

const unread = (title: string) => ({ refused: `${title} could not be read: nothing was written.` });
const stale = (title: string, why = "the file changed underneath this move") => ({
  refused: `${title}: ${why}. Nothing was written.`,
});
const changedSince = (title: string) => `${title} changed since: it was left as it is.`;

/** The Undo of one file's write: the text before, under the sha1 the write left it at. */
function versionBack(name: string, before: string, after: FileText, ask: WriteAsk): Written {
  return {
    undo: async () => {
      ask.show(name, saysOf(before));
      const got = await putNote(name, before, after.base);
      if (!("refused" in got)) return null;
      ask.show(name, null);
      return changedSince(ask.title);
    },
  };
}

/** A move made in one file: an event's, a task's or a project's — a series as *All*. */
export async function writeMove(change: CalChange, ask: WriteAsk): Promise<Wrote> {
  const name = nameOfChange(change);
  const was = (await ask.from) ?? (await readNote(name));
  if (!was) return unread(ask.title);
  const next = applyChange(was.text, change, {
    weekStart: ask.weekStart,
    stamp: logStamp(Date.now(), currentZone()),
    zone: currentZone(),
  });
  if (next === null) return stale(ask.title);
  ask.show(name, saysOf(next));
  const got = await putNote(name, next, was.base);
  if ("refused" in got) {
    ask.show(name, null);
    return stale(ask.title, got.refused);
  }
  return versionBack(name, was.text, got, ask);
}

/** *This one* of a series: the occurrence made a file of its own, and its date skipped in the series. */
export async function writeOccurrence(change: CalChange & { kind: "event" }, ask: WriteAsk): Promise<Wrote> {
  const { item, lines } = change;
  const name = item.name;
  const date = item.occurrence!;
  const was = (await ask.from) ?? (await readNote(name));
  if (!was) return unread(ask.title);
  const got = await setOccurrence(name, date, lines, was.base);
  if ("error" in got) return { refused: got.error };
  const [series, copy] = await Promise.all([readNote(name), readNote(got.copy)]);
  return { undo: () => occurrenceBack({ name, date, before: was.text, series, copy, copyName: got.copy }, ask) };
}

/** Put the series back and trash the copy — only while both are as the move left them. */
async function occurrenceBack(
  at: { name: string; date: string; before: string; series: FileText | null; copy: FileText | null; copyName: string },
  ask: WriteAsk,
): Promise<string | null> {
  const copy = await readNote(at.copyName);
  const skipped = withSkipped(at.before, eventOf(at.before)?.skip, at.date);
  if (!at.series || !at.copy || copy?.base !== at.copy.base || at.series.text !== skipped) return changedSince(ask.title);
  const back = await putNote(at.name, at.before, at.series.base);
  if ("refused" in back) return changedSince(ask.title);
  const trashed = await fetch("/__board/delete", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: at.copyName, kind: "note" }),
  }).then(
    (r) => r.ok,
    () => false,
  );
  return trashed ? null : `The series is back, but ${at.copyName} could not be moved to the trash.`;
}
