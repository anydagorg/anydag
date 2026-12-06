/**
 * The kept views' schemas and rows (`server/routes/views.ts`). See *Kept views* in
 * `docs/architecture/tasks-projects-calendar.md`.
 */

import { z } from "zod";

import { VIEW_LAYOUTS, VIEW_NAME_LIMIT, viewNameOf, viewSpecOf, type ViewSpec } from "../../src/note/keptview";
import { tagOf } from "../../src/note/tags";
import { PRIORITIES, STATES } from "../../src/note/task";
import { COLUMNS, DUE_BUCKETS, GROUP_KEYS, ORDER_KEYS } from "../../src/note/taskview";
import { err } from "../http";
import { about, body, field, json, kept, named, param } from "./fields";
import { route } from "./row";
import { Sha1, Task } from "./shapes";

const Order = named(
  "ViewOrder",
  "What a view is ordered by, and which way: `first` is the highest priority, the soonest date, A, the newest change.",
  z.strictObject({ by: z.enum(ORDER_KEYS), dir: z.enum(["first", "last"]) }),
);

/** The fields of a view as a body or a tool's call sends them, over the shape each says an order in. */
export const viewShape = <O extends z.ZodType>(order: O) => ({
  layout: z.enum(VIEW_LAYOUTS).optional(),
  group: z.enum(GROUP_KEYS).optional(),
  order: order.optional(),
  tie: order.nullable().optional(),
  text: z.string().optional(),
  status: z.array(z.enum(STATES)).optional(),
  priority: z.array(z.enum([...PRIORITIES, "none"])).optional(),
  project: z.array(z.string()).optional(),
  due: z.array(z.enum(DUE_BUCKETS)).optional(),
  tag: z.string().nullable().optional(),
  hide: z.array(z.enum(COLUMNS)).optional(),
});

const SHAPE = viewShape(Order);

/** A view as a body sends it: strict, since a value read as nothing would widen what the view shows. */
const SENT = z.strictObject(SHAPE);

function viewArg(raw: unknown): ViewSpec {
  const read = SENT.safeParse(raw);
  if (!read.success) {
    const issue = read.error.issues[0]!;
    throw err(400, `\`${["view", ...issue.path].join(".")}\`: ${issue.message}`);
  }
  const { tag } = read.data;
  if (typeof tag === "string" && tag !== "" && !tagOf(tag)) throw err(400, `\`view.tag\`: \`${tag}\` is not a tag`);
  return viewSpecOf(read.data);
}

function nameArg(raw: unknown): string {
  const name = viewNameOf(raw);
  if (!name) throw err(400, "expected `name`: what the view is called");
  if (name.length > VIEW_NAME_LIMIT) throw err(400, `a view's name is at most ${VIEW_NAME_LIMIT} characters`);
  return name;
}

function textArg(what: string, said: string) {
  return (raw: unknown): string => {
    if (typeof raw !== "string" || !raw) throw err(400, `expected \`${what}\`: ${said}`);
    return raw;
  };
}

const base = field(
  z.string(),
  "The `base` the views were read with.",
  textArg("base", "the `base` the views were read with"),
  "read",
);
const id = field(z.string(), "The view's id.", textArg("id", "the view's id"), "read");
const name = (description: string) => field(z.string().max(VIEW_NAME_LIMIT), description, nameArg, "read");

export const KeepViewBody = body(
  "KeepViewBody",
  "A view kept: a new one under `name`, or, with `id`, one that is kept already written again.",
  {
    base,
    id: kept(z.string(), "A kept view's id: it is written again. Left out, a new one is made."),
    name: field(z.string().max(VIEW_NAME_LIMIT), "What it is called; left out with an `id`, as it is.", nameArg, "skip"),
    view: field(
      SENT,
      'Its Filter, Order and Display. A part left out is the plain view\'s: a list by status, by due date, narrowed by nothing. `project` names projects by title, `""` the tasks in none; `tag` is `""` for the tasks with no tag, `null` or left out for every tag.',
      viewArg,
      "read",
    ),
    restore: kept(z.boolean(), "With an `id` no view has: keep it under that id again, which is what *Undo* sends."),
  },
  ["base", "view"],
);

export const RenameViewBody = body(
  "RenameViewBody",
  "A kept view called something else.",
  { base, id, name: name("Its new name.") },
  ["base", "id", "name"],
);

export const RemoveViewBody = body("RemoveViewBody", "A kept view removed.", { base, id }, ["base", "id"]);

const ViewFields = named(
  "ViewFields",
  "A kept view's Filter, Order and Display, as `.anydag/views.json` holds them: a field it does not narrow by is left out.",
  z.object({
    ...SHAPE,
    layout: SHAPE.layout.unwrap(),
    group: SHAPE.group.unwrap(),
    order: Order,
    tie: Order.optional(),
    tag: z.string().optional(),
  }),
);

const KeptView = named(
  "KeptView",
  "A kept view: its id, its name and what it shows.",
  z.object({ id: z.string(), name: z.string(), view: ViewFields }),
);

const Views = { views: about("Every kept view, by name.", z.array(KeptView)), base: Sha1 };

const VIEWS = "views";
const STALE = "`base` is not the views file's any more, so nothing was written; or the file does not read.";
const TAKEN = `${STALE} Or another view has the name: \`{code: "view-name-taken"}\`.`;
const NONE = "No kept view has that id.";
const Written = json("The view, every view now, and the file's new `base`.", z.object({ view: KeptView, ...Views }));

export const VIEW_ROUTES = [
  route({
    method: "get",
    path: "/__board/views",
    operationId: "views",
    summary: "The vault's kept views",
    tag: VIEWS,
    answers: {
      200: json(
        "The kept views and the `base` a change sends back. `problem` says why a file that does not read holds none.",
        z.object({ ...Views, problem: z.string().optional() }),
      ),
    },
  }),
  route({
    method: "get",
    path: "/__board/views/tasks",
    operationId: "viewTasks",
    summary: "The tasks of a kept view",
    description: "As the view draws them today, in the vault's time zone: in its order, under its groups, empty groups left out.",
    tag: VIEWS,
    query: z.object({ view: param("The view's id, or its name.", z.string()) }),
    answers: {
      200: json(
        "The view, the day it was read on, its tasks in the order it draws them, and the projects it names that no note is.",
        z.object({
          view: KeptView,
          today: z.string(),
          tasks: z.array(
            z.object({
              name: z.string(),
              title: z.string(),
              group: z.object({ key: z.string(), label: z.string() }),
              task: Task,
              project: z.object({ name: z.string(), title: z.string() }).nullable(),
              tags: z.array(z.string()),
            }),
          ),
          missingProjects: z.array(z.string()),
        }),
      ),
    },
    refuses: { 400: "No `view`.", 404: "No kept view has that id or name." },
  }),
  route({
    method: "post",
    path: "/__board/views/keep",
    operationId: "keepView",
    summary: "Keep a view",
    tag: VIEWS,
    body: { schema: KeepViewBody },
    answers: { 200: Written },
    refuses: { 400: "No `base`, no name, a name too long, or a view that does not read.", 404: NONE, 409: TAKEN },
    conflict: true,
  }),
  route({
    method: "post",
    path: "/__board/views/rename",
    operationId: "renameView",
    summary: "Rename a kept view",
    tag: VIEWS,
    body: { schema: RenameViewBody },
    answers: { 200: Written },
    refuses: { 400: "No `base`, `id` or name, or a name too long.", 404: NONE, 409: TAKEN },
    conflict: true,
  }),
  route({
    method: "post",
    path: "/__board/views/remove",
    operationId: "removeView",
    summary: "Remove a kept view",
    description: "The view it was is answered, so *Undo* can keep it again under its id with `restore`.",
    tag: VIEWS,
    body: { schema: RemoveViewBody },
    answers: { 200: Written },
    refuses: { 400: "No `base` or `id`.", 404: NONE, 409: STALE },
    conflict: true,
  }),
];
