/**
 * The schema and row of *Turn into* (#721): a note, a task, an event and a project turn into each
 * other (`server/routes/turn.ts`). See *Turn into* in `docs/architecture/tasks-projects-calendar.md`.
 */

import { z } from "zod";

import { TURN_KINDS, turnKindOf } from "../../src/note/turn";
import { weekOf } from "../../src/note/week";
import { baseFrom, err } from "../http";
import { str } from "./docs";
import { body, field, json, kept, named } from "./fields";
import { route } from "./row";
import { Joined, NoteEvent, Project, Sha1, Task } from "./shapes";

function weekAsked(raw: unknown): string {
  const week = weekOf(raw);
  if (!week) throw err(400, `\`${str(raw)}\` is not a week: write it like 2026-W49`);
  return week;
}

const TurnKind = named("NoteKind", "What a note is: a plain note, a task, an event or a project.", z.enum(TURN_KINDS));

export const TurnBody = body(
  "TurnIntoBody",
  "Turn a note into another kind: its `kind:` line is rewritten, or taken out, and nothing else in it changes but what the kind needs and the file lacks.",
  {
    name: kept(z.string(), "The note's name: its path in the vault without the suffix."),
    to: field(
      TurnKind,
      "The kind it becomes.",
      (raw) => {
        const to = turnKindOf(raw);
        if (!to) throw err(400, "expected `to`: `note`, `task`, `event` or `project`");
        return to;
      },
      "read",
    ),
    base: field(
      z.string().nullable(),
      "The sha1 the note was read at. Left out or `null`, the conversion is made over whatever is there; a sha1 that is not the note's now is a 409 with the text that won.",
      baseFrom,
      "read",
    ),
    week: field(
      z.string(),
      "Sent with `to: task` only: the week the task is planned for, an ISO week label (`2026-W49`), written in the same write — and a task that would be in Inbox or Backlog is put in Todo. What a note dropped on *This week* sends.",
      weekAsked,
      "skip",
    ),
  },
  ["name", "to"],
);

/** One file a conversion wrote: what it held before, and the sha1 it has now — what an undo puts back, and under what. */
const Turned = named(
  "TurnedFile",
  "A file a conversion wrote: its text before, and the sha1 of what it holds now. Writing `was` back with that `base` undoes it; a file changed since is a 409.",
  z.object({ name: z.string(), was: z.string(), base: Sha1 }),
);

const ANSWER = json(
  "What the note is now, and every file the conversion wrote — the note first, then each sub-task a task made a project took with it. `files` is empty when the note was that kind already. `missed` names a sub-task that kept changing and still names its parent.",
  z.object({
    name: z.string(),
    from: TurnKind,
    to: TurnKind,
    task: Task.nullable(),
    event: NoteEvent.nullable(),
    project: Project.nullable(),
    joins: Joined.nullable(),
    files: z.array(Turned),
    missed: z.array(z.string()),
  }),
);

export const TURN_ROUTES = [
  route({
    method: "post",
    path: "/__board/turn",
    operationId: "turnInto",
    summary: "Turn a note into a note, a task, an event or a project",
    description:
      "Rewrites the note's `kind:` line, or takes it out, and keeps every other line, so turning it back restores it. A task gains the vault's next number when it has none and a state when it has no `state:` line (Inbox, Todo from an event); an event made a task takes the day the event starts; a task made an event starts on its day, else its due date, else today, at the next whole hour, for an hour; a note made a project with no state is Active; a task made a project takes its sub-tasks with it — each one's `parent:` line becomes the project's `project:` line, and no file moves.",
    tag: "documents",
    body: { schema: TurnBody },
    answers: { 200: ANSWER },
    refuses: {
      400: 'No `to`; a `week` that does not read, or sent with another `to`; a project\'s name another project has (`{code: "project-name-taken"}`); a note whose frontmatter YAML cannot read, which a `kind:` line would not make that kind — the sentence says where YAML stops reading and how to fix it, and nothing is written (`{code: "properties-unreadable"}`).',
      404: "No such note.",
      409: "The note changed since `base`, or kept changing underneath the conversion, or the vault's count did.",
    },
    conflict: true,
  }),
];
