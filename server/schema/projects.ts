/**
 * The project routes' schemas and rows (`server/routes/projects.ts`, #719): make, read, change and
 * rename a project. See *Projects* in `docs/architecture/tasks-projects-calendar.md`.
 */

import { z } from "zod";

import { cleanTitle } from "../../src/note/format";
import { type Milestone as MilestoneValue, milestoneOf, PROJECT_STATES, projectStateOf } from "../../src/note/project";
import { dueOf } from "../../src/note/task";
import { err } from "../http";
import { about, body, field, json, kept, named, param } from "./fields";
import { either } from "./docs";
import { route } from "./row";
import { Milestone, Project } from "./shapes";

const str = (v: unknown): string => (typeof v === "string" ? v : v === undefined || v === null ? "" : String(v));

/**
 * A `milestones` list in a body: each entry `Name, YYYY-MM-DD` or a name alone, or `{name, date?}`.
 * `null` or `[]` takes them all out; anything that is not one is refused.
 */
function milestonesArg(raw: unknown): MilestoneValue[] | null {
  if (raw === null) return null;
  if (!Array.isArray(raw)) throw err(400, "`milestones` is a list: `Name, YYYY-MM-DD` or `{name, date}` each");
  return raw.map((entry) => {
    if (entry && typeof entry === "object" && !Array.isArray(entry)) {
      const { name, date } = entry as { name?: unknown; date?: unknown };
      if (typeof name !== "string" || !name.trim()) throw err(400, "a milestone needs a `name`");
      if (date === undefined || date === null) return { name: name.trim() };
      const day = dueOf(date);
      if (!day) throw err(400, `\`${str(date)}\` is not a date: write it YYYY-MM-DD`);
      return { name: name.trim(), date: day };
    }
    const m = milestoneOf(entry);
    if (!m) throw err(400, `\`${str(entry)}\` is not a milestone: write it \`Name, YYYY-MM-DD\` or a name`);
    return m;
  });
}

const STATE = field(
  z.enum(PROJECT_STATES).nullable(),
  "One of the five states; `null` takes the line out, which reads as planned.",
  (raw) => either(raw, projectStateOf, `\`${str(raw)}\` is not a project state: ${PROJECT_STATES.join(", ")}`),
  "skip",
);
const TARGET = field(
  z.string().nullable(),
  "The target date, `YYYY-MM-DD`, or `null` to take it out.",
  (raw) => either(raw, dueOf, `\`${str(raw)}\` is not a date: write it YYYY-MM-DD`),
  "skip",
);
const MILESTONES = field(
  z.array(z.union([z.string(), Milestone])).nullable(),
  "Every milestone, in order — `Name, YYYY-MM-DD` or `{name, date?}` each — replacing the list; `null` or `[]` takes it out.",
  milestonesArg,
  "skip",
);

export const ProjectBody = body(
  "ProjectBody",
  "What to change of a note that is a project. A field left out stays as it is; `null` takes its line out. At least one is sent.",
  {
    name: kept(z.string(), "The note's name."),
    kind: field(
      z.literal("project").nullable(),
      "`project` makes a note a project (planned unless `state` says otherwise); `null` makes it a note again, taking the `kind:` line out and keeping every other.",
      (raw) =>
        either(
          raw,
          (v) => (v === "project" ? ("project" as const) : undefined),
          `\`${str(raw)}\` is not a kind this sets: send \`project\` or \`null\``,
        ),
      "skip",
    ),
    state: STATE,
    target: TARGET,
    milestones: MILESTONES,
  },
  ["name"],
);

export const NewProjectBody = body(
  "NewProjectBody",
  "A project to make: a note titled `title` that says `kind: project`, in `folder` or else the vault's tasks folder.",
  {
    title: field(
      z.string(),
      "What the project is called: its name, which no other project may have.",
      (raw) => {
        const t = typeof raw === "string" ? cleanTitle(raw) : undefined;
        if (!t) throw err(400, "expected `title`: what the project is called");
        return t;
      },
      "read",
    ),
    folder: kept(z.string(), "The folder its file goes in; left out, the vault's tasks folder. Where it is means nothing."),
    state: STATE,
    target: TARGET,
    milestones: MILESTONES,
    goal: kept(z.string(), "The goal in words: the note's body."),
  },
  ["title"],
);

export const RenameProjectBody = body(
  "RenameProjectBody",
  "A project renamed: its title, its file when the file is called it, and the `project:` line of each of its tasks.",
  {
    name: kept(z.string(), "The project's note, or its name."),
    to: field(
      z.string(),
      "What it is called now: a name no other project has.",
      (raw) => {
        const t = typeof raw === "string" ? cleanTitle(raw) : undefined;
        if (!t) throw err(400, "expected `to`: what the project is called now");
        return t;
      },
      "read",
    ),
  },
  ["name", "to"],
);

const Member = z.object({ name: z.string(), kind: z.literal("note") });

export const Rejoined = named(
  "Rejoined",
  "A project renamed in its members: the `project:` lines rewritten (`files`) and those that kept changing (`missed`), which still name the old name until their line is set (`/__board/task`).",
  z.object({ from: z.string(), to: z.string(), files: z.array(Member), missed: z.array(Member) }),
);

const Progress = named(
  "Progress",
  "How far along a project is, off its tasks: how many are in each state, and — a cancelled one not counted — how many there are and how many are done.",
  z.object({ counts: z.record(z.string(), z.int()), total: z.int(), done: z.int() }),
);

const ProjectRead = named(
  "ProjectRead",
  "A project: its note, its name, what its file says, its progress, its tasks and what is wrong with it, in words.",
  z.object({
    name: z.string(),
    title: z.string(),
    project: Project,
    progress: Progress,
    tasks: z.array(
      z.object({
        name: z.string(),
        title: z.string(),
        number: z.int().nullable(),
        state: z.string(),
        milestone: about("The milestone it names, `null` for none.", z.string().nullable()),
      }),
    ),
    problems: about("Another project with its name, and each milestone a task names that it does not have.", z.array(z.string())),
  }),
);

const TAG = "documents";
const TAKEN = "A project is called that already: the answer's `code` is `project-name-taken`, and its sentence names the other.";

export const PROJECT_ROUTES = [
  route({
    method: "get",
    path: "/__board/project",
    operationId: "readProject",
    summary: "Read a project, its progress and its tasks",
    description:
      "Its tasks are every task whose `project:` names it, wherever its file is. A cancelled task is not counted toward its progress.",
    tag: TAG,
    query: z.object({ name: param("The project's note, or its name.", z.string()) }),
    answers: { 200: json("The project.", ProjectRead) },
    refuses: { 404: "No project by that note or that name." },
  }),
  route({
    method: "post",
    path: "/__board/project",
    operationId: "project",
    summary: "Set a project's state, target or milestones, or make a note a project",
    description:
      "Recomputed over the text that beat it on a conflict, rather than refused: a line or two nobody else is likely to be writing.",
    tag: TAG,
    body: { schema: ProjectBody },
    answers: {
      200: json(
        "The project as it is now; `null` when the note is no project.",
        z.object({ name: z.string(), project: Project.nullable() }),
      ),
    },
    refuses: {
      400: `A value that is not a state, a date or a milestone; none sent; a target or milestones for a note that is not a project. ${TAKEN}`,
      404: "No such note.",
      409: "The note kept changing underneath the edit.",
    },
  }),
  route({
    method: "post",
    path: "/__board/project/create",
    operationId: "createProject",
    summary: "Make a project",
    tag: TAG,
    body: { schema: NewProjectBody },
    answers: {
      200: json(
        "Where it was filed, its id and the project.",
        z.object({ name: z.string(), id: z.string().nullable(), project: Project }),
      ),
    },
    refuses: { 400: `No title, a value that is not one, or a name the vault refuses. ${TAKEN}` },
  }),
  route({
    method: "post",
    path: "/__board/project/rename",
    operationId: "renameProject",
    summary: "Rename a project, and the line in each of its tasks",
    description:
      "Each task is an ordinary write under its sha1, recomputed from the text that beat it: a task changed meanwhile keeps its change. One that kept changing is in `missed`, nothing is rolled back, and it still names the old name: setting its `project` through `/__board/task` finishes it.",
    tag: TAG,
    body: { schema: RenameProjectBody },
    answers: {
      200: json(
        "Where the note settled, and the tasks renamed and missed.",
        z.object({ name: z.string(), title: z.string(), rejoined: Rejoined }),
      ),
    },
    refuses: { 400: `No name. ${TAKEN}`, 404: "No project by that note or that name." },
  }),
];
