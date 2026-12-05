/**
 * A task's week and day (#720): the route that sets and clears them, and the one that lists a week.
 * Their own family, beside `docs.ts`'s `/__board/task`, so the plan's rule — a day picks its week, a
 * week moved away from the day takes the day off — is said once, in `src/note/plan.ts`.
 */

import { z } from "zod";

import { dueOf, STATES, stateOf, type TaskState } from "../../src/note/task";
import { weekOf } from "../../src/note/week";
import { err } from "../http";
import { about, body, field, json, kept, named, param } from "./fields";
import { either, str } from "./docs";
import { route } from "./row";
import { Task } from "./shapes";

/** A state sent with a plan: one of the seven, never `null` — a line taken out is `/__board/task`'s. */
function stateAsked(raw: unknown): TaskState {
  const state = stateOf(raw);
  if (!state) throw err(400, `\`${str(raw)}\` is not a state: ${STATES.join(", ")}`);
  return state;
}

export const PlanBody = body(
  "PlanBody",
  "A task's week and its day. A field left out stays as it is; `null` takes its line out. At least one of `week` and `day` is sent. A day sets the week to the one that holds it; a week that does not hold the task's day takes the day off; no week, no day. `state`, sent with them, is written in the same write.",
  {
    name: kept(z.string(), "The task's note name."),
    week: field(
      z.string().nullable(),
      "The week it is planned for, an ISO week label (`2026-W49`), or `null` to take it (and the day) off. In a vault whose weeks start on Sunday or Saturday it is the week that holds that ISO week's Monday.",
      (raw) => either(raw, weekOf, `\`${str(raw)}\` is not a week: write it like 2026-W49`),
      "skip",
    ),
    day: field(
      z.string().nullable(),
      "Its pick for a day, `YYYY-MM-DD`, or `null` to take the pick off. A task has a day, not an hour.",
      (raw) => either(raw, dueOf, `\`${str(raw)}\` is not a date: write it YYYY-MM-DD`),
      "skip",
    ),
    state: field(
      z.enum(STATES),
      "Its state, written in the same write as the week and the day. A move into Backlog that takes the week off, and the way back that gives it one, is one line in the log: the change of state.",
      stateAsked,
      "skip",
    ),
  },
  ["name"],
);

export const Plan = named(
  "Plan",
  "What a task's week, day and due date say today — worked out, never stored.",
  z.object({
    carried: about("How many weeks ago the week it was planned for ended, when it is not finished.", z.int().optional()),
    left: about("Its pick is an earlier day of this week, and it is not finished.", z.literal(true).optional()),
    today: about("Its pick is today.", z.literal(true).optional()),
    overdue: about("Its due date has passed and it is not finished.", z.literal(true).optional()),
  }),
);

const TAG = "documents";

export const WEEK_ROUTES = [
  route({
    method: "post",
    path: "/__board/task/plan",
    operationId: "taskPlan",
    summary: "Set or clear a task's week and day",
    description:
      "Recomputed over the text that beat it on a conflict, as `/__board/task` is: two lines nobody else is likely to be writing. Only the `week:` and `day:` lines change, and `state:` when it is sent; a file keeps its line ends and its byte-order mark.",
    tag: TAG,
    body: { schema: PlanBody },
    answers: {
      200: json("The task as it is now.", z.object({ name: z.string(), task: Task })),
    },
    refuses: {
      400: "A week, a date or a state that does not read; neither `week` nor `day` sent; a day outside the week sent with it; or a note that is not a task.",
      404: "No such note.",
      409: "The note kept changing underneath the edit.",
    },
  }),
  route({
    method: "get",
    path: "/__board/week",
    operationId: "week",
    summary: "A week's tasks",
    description:
      "The tasks planned for a week, and — for this week — every task carried into it from a week that ended with it unfinished, or finished during this week, each with what its plan says today. Carried over is worked out from the `week:` line and today, in the vault's time zone; nothing is written.",
    tag: TAG,
    query: z.object({
      week: param("The week, `2026-W49`; left out, this week.", z.string().optional()),
    }),
    answers: {
      200: json(
        "The week and its tasks, carried first, then by day.",
        z.object({
          week: z.string(),
          first: about("The first day the week holds, by *Weeks start on*.", z.string()),
          last: z.string(),
          thisWeek: z.string(),
          today: about("Today, in the vault's time zone.", z.string()),
          weekStart: about("The day weeks start on, `0` Sunday to `6` Saturday.", z.int()),
          tasks: z.array(z.object({ name: z.string(), title: z.string(), task: Task, plan: Plan })),
        }),
      ),
    },
    refuses: { 400: "A `week` that is not an ISO week label." },
  }),
];
