/**
 * What a day, a week or a month holds (#740): the one route that answers a range. The answer is
 * `src/calendar/range.ts`'s, the page's own; these are its shapes, said for the OpenAPI document.
 */

import { z } from "zod";

import { about, json, named, param } from "./fields";
import { route } from "./row";
import { NoteEvent, Task } from "./shapes";
import { Plan } from "./week";

const PlanTask = named(
  "PlanTask",
  "A task as the week's plan reads it: its note, its title, the task, and what its plan says today.",
  z.object({ name: z.string(), title: z.string(), task: Task, plan: Plan }),
);

const RangeEvent = named(
  "RangeEvent",
  "An event on the days asked: the event, or one occurrence of a series (`occurrence`, the day the series puts it on, with the `series` itself). `first` and `last` are the days it touches in the vault's time zone; `allDay` when it is a date or lasts a day or more, `at` a time's start and end in ms. `outside` when it is from another calendar (#738), which is not a file: `name` is then a key. `kept` when it is a file kept from another calendar's event and that calendar is here (#739): the two are one row, the outside one left out; `moved` places it at the outside event's time now (`now`), while the file keeps its own until the person says yes.",
  z.object({
    name: z.string(),
    title: z.string(),
    event: NoteEvent,
    first: z.string(),
    last: z.string(),
    allDay: z.boolean(),
    at: z.object({ start: z.number(), end: z.number() }).optional(),
    occurrence: z.string().optional(),
    series: NoteEvent.optional(),
    outside: z.object({ calendar: z.string(), read: z.string().nullable(), id: z.string(), uid: z.string() }).optional(),
    kept: z
      .object({
        state: z.enum(["same", "moved", "gone"]),
        calendar: z.string(),
        now: z.object({ start: z.string(), end: z.string().optional() }).optional(),
      })
      .optional(),
  }),
);

const MarkBase = { name: z.string(), title: z.string(), first: z.string(), last: z.string() };

const Mark = named(
  "Mark",
  "What is fixed on a day, listed on each day it covers. `deadline`: a task's `due:` — from its `start:` when it has one — `overdue` once today is after it and the task is not finished. `start`: a task's `start:` with no `due:`. `milestone` and `target`: a project's dates; `name` is the project's note and `title` its name. `event`: one that lasts all day.",
  z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("deadline"), ...MarkBase, due: z.string(), overdue: z.boolean(), task: Task }),
    z.object({ kind: z.literal("start"), ...MarkBase, task: Task }),
    z.object({ kind: z.literal("milestone"), ...MarkBase, milestone: z.string() }),
    z.object({ kind: z.literal("target"), ...MarkBase }),
    z.object({ kind: z.literal("event"), ...MarkBase, item: RangeEvent }),
  ]),
);

const DayHolds = named(
  "DayHolds",
  "What one day holds: its marks, its events by the time they start, the tasks picked for it — a finished one stays, one not finished leaves once its day has passed — and how many notes were made on it, with their list.",
  z.object({
    day: z.string(),
    marks: z.array(Mark),
    events: z.array(RangeEvent),
    tasks: z.array(PlanTask),
    notes: z.object({ count: z.int(), list: z.array(z.object({ name: z.string(), title: z.string() })) }),
  }),
);

const Week = {
  week: about("An ISO week label, `2026-W49`.", z.string()),
  first: about("The first day the week holds, by *Weeks start on*.", z.string()),
  last: z.string(),
};

const RANGE_TAG = "documents";

export const RANGE_ROUTES = [
  route({
    method: "get",
    path: "/__board/calendar",
    operationId: "calendarRange",
    summary: "What a day, a week or a month holds",
    description:
      "One answer for the calendar, an agent and the week's plan: each day's marks (a deadline, which says overdue once passed; a project's milestone or target; an event all day), its events by time — each occurrence of a series, and the other calendars' — the tasks picked for it, and how many notes were made on it. A day and a week add the week's side (its tasks with no day yet, how many are done, how many tasks wait in Todo) and what next week already holds; a month holds no picked task on any day and says each week's count instead. Worked out from the index in the vault's time zone; nothing is read from the files and nothing is written.",
    tag: RANGE_TAG,
    query: z.object({
      range: param("`day`, `week` or `month`; left out, `week`.", z.enum(["day", "week", "month"]).optional()),
      date: param(
        "A day in the range, `YYYY-MM-DD`, or `today`; left out, today in the vault's time zone.",
        z.string().optional(),
      ),
      weekStart: param(
        "The day weeks start on, `0` Sunday to `6` Saturday; left out, the person's *Weeks start on*.",
        z.string().optional(),
      ),
    }),
    answers: {
      200: json(
        "The range and what each of its days holds.",
        z.object({
          range: z.enum(["day", "week", "month"]),
          date: z.string(),
          first: about("The first day the answer holds: a month's is the first day of its first week.", z.string()),
          last: z.string(),
          today: about("Today, in the vault's time zone.", z.string()),
          weekStart: z.int(),
          zone: about("The time zone every day is read in.", z.string()),
          days: z.array(DayHolds),
          week: about(
            "A day's and a week's side: the tasks on no day of the week yet, how many are planned and done, and how many tasks wait in Todo for a week.",
            z
              .object({
                ...Week,
                noDay: z.array(PlanTask),
                planned: z.int(),
                done: z.int(),
                waiting: z.int(),
              })
              .optional(),
          ),
          next: about(
            "What next week already holds: how many tasks are planned for it, and its marks.",
            z.object({ ...Week, tasks: z.int(), marks: z.array(Mark) }).optional(),
          ),
          weeks: about(
            "A month's weeks: how many tasks are planned for each, and for this week and the past ones how many are done.",
            z
              .array(
                z.object({
                  ...Week,
                  when: z.enum(["past", "this", "coming"]),
                  planned: z.int(),
                  done: z.int().optional(),
                }),
              )
              .optional(),
          ),
        }),
      ),
    },
    refuses: { 400: "A `range`, `date` or `weekStart` that does not read." },
  }),
];
