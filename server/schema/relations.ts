/**
 * The schemas and rows of a task's two relations (#718): the task it is a sub-task of, and the task
 * it waits on (`server/routes/relations.ts`). See *Sub-tasks and blocked by* in
 * `docs/architecture/tasks-projects-calendar.md`.
 */

import { z } from "zod";

import { numberOf } from "../../src/note/task";
import { err } from "../http";
import { body, field, json, kept } from "./fields";
import { route } from "./row";
import { Task } from "./shapes";

const TAG = "documents";

/** A task's number in a body, `31` or `"#31"`, or `null` to take the line out. */
const other = (what: string) =>
  field(
    z.union([z.int(), z.string()]).nullable(),
    `${what}, by its number (\`31\` or \`"#31"\`); \`null\` takes the line out.`,
    (raw) => {
      if (raw === null) return null;
      const n = numberOf(raw);
      if (n === undefined) throw err(400, `\`${String(raw)}\` is not a task's number: send 31 or "#31", or null`);
      return n;
    },
    "read",
  );

export const TaskParentBody = body(
  "TaskParentBody",
  "Make a task a sub-task of another, or take it out from under one. The task is given the vault's next number in the same write when it has none.",
  {
    name: kept(z.string(), "The task's note's name."),
    parent: other("The task it becomes a sub-task of"),
  },
  ["name", "parent"],
);

export const TaskBlockedByBody = body(
  "TaskBlockedByBody",
  "Say which task a task waits on, or that it waits on none. The task is given the vault's next number in the same write when it has none.",
  {
    name: kept(z.string(), "The task's note's name."),
    by: other("The task it waits on"),
  },
  ["name", "by"],
);

const ANSWER = json("The task as it is now.", z.object({ name: z.string(), task: Task }));

const REFUSES = (what: string) => ({
  400: `Not a number; a note that is not a task; no task carrying the number (\`{code: "no-task"}\`); or ${what} that would make the task its own, directly or through a chain — the sentence names the chain (\`{code: "cycle"}\`).`,
  404: "No such note.",
  409: "The note kept changing underneath the edit, or the vault's count did.",
});

export const RELATION_ROUTES = [
  route({
    method: "post",
    path: "/__board/task/parent",
    operationId: "taskParent",
    summary: "Make a task a sub-task of another, or of none",
    description:
      "Writes the task's `parent:` line, the other task's number, and nothing else. The parent's count (*2 of 3*) is worked out from its sub-tasks' states and never written.",
    tag: TAG,
    body: { schema: TaskParentBody },
    answers: { 200: ANSWER },
    refuses: REFUSES("a parent"),
  }),
  route({
    method: "post",
    path: "/__board/task/blocked-by",
    operationId: "taskBlockedBy",
    summary: "Say which task a task waits on, or none",
    description:
      "Writes the task's `blocked-by:` line, the other task's number, and nothing else. The task reads as blocked while that one is listed and not finished; nothing is written when it finishes.",
    tag: TAG,
    body: { schema: TaskBlockedByBody },
    answers: { 200: ANSWER },
    refuses: REFUSES("a blocker"),
  }),
];
