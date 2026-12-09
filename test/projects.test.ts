import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { splitNote } from "@/note/format";
import {
  type JoinChange,
  type Joined,
  joinOf,
  joinProblem,
  memberOf,
  PROJECT_STATES,
  progressOf,
  type Project,
  type ProjectChange,
  projectNames,
  projectOf,
  projectProblems,
  projectText,
  withJoin,
  withProject,
} from "@/note/project";
import { taskOf } from "@/note/task";

/**
 * What a project is, and who is in it (#719).
 *
 * A project is a note that says `kind: project`; a note is in one when its `project:` line names it,
 * wherever either file is. The server, the page and the CLI read both here, held to
 * `test/fixtures/projects.json`.
 */
const FIXTURE = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "projects.json"), "utf8")) as {
  read: { why: string; text: string; project: Project | null }[];
  joins: { why: string; text: string; joins: Joined | null }[];
  write: { why: string; text: string; set: ProjectChange; out: string }[];
  join: { why: string; text: string; set: JoinChange; out: string }[];
};

describe("reading a project", () => {
  it.each(FIXTURE.read.map((c) => [c.why, c] as const))("%s", (_, c) => {
    expect(projectOf(c.text) ?? null).toEqual(c.project);
  });
});

describe("reading who is in one", () => {
  it.each(FIXTURE.joins.map((c) => [c.why, c] as const))("%s", (_, c) => {
    expect(joinOf(c.text) ?? null).toEqual(c.joins);
  });
});

describe("writing a project", () => {
  it.each(FIXTURE.write.map((c) => [c.why, c] as const))("%s", (_, c) => {
    expect(withProject(c.text, c.set)).toBe(c.out);
  });

  it("writes what it reads back, for every state, with a target and milestones", () => {
    for (const state of PROJECT_STATES) {
      const milestones = [{ name: "Beta", date: "2026-10-01" }, { name: "Launch: day one" }, { name: "Plain" }];
      const text = withProject("---\ntitle: P\n---\nbody\n", { kind: "project", state, target: "2026-12-01", milestones });
      expect(projectOf(text)).toEqual({ state, target: "2026-12-01", milestones });
      expect(splitNote(text).body).toBe("body\n");
      expect(splitNote(text).title).toBe("P");
    }
  });

  it("makes what a new project is: a titled note that is a project and not a task, its goal the body", () => {
    const text = projectText("Pricing relaunch", {}, "Ship the new prices.");
    expect(projectOf(text)).toEqual({ state: "planned" });
    expect(taskOf(text)).toBeUndefined();
    expect(splitNote(text).title).toBe("Pricing relaunch");
    expect(splitNote(text).body).toBe("Ship the new prices.\n");
    expect(splitNote(projectText('He said "go": now')).title).toBe('He said "go": now');
    expect(projectOf(projectText("P", { state: "active", target: "2026-12-01" }))).toEqual({
      state: "active",
      target: "2026-12-01",
    });
  });
});

describe("writing who is in one", () => {
  it.each(FIXTURE.join.map((c) => [c.why, c] as const))("%s", (_, c) => {
    expect(withJoin(c.text, c.set)).toBe(c.out);
  });

  it("reads back every name it writes", () => {
    for (const name of ["Q3: pricing", "#2", "yes", "  Spaced  ", "- dash", "it's"]) {
      const text = withJoin("---\nkind: task\n---\n", { project: name, milestone: name });
      expect(joinOf(text)).toEqual({ project: name.trim(), milestone: name.trim() });
    }
  });
});

describe("the index", () => {
  const projects: Record<string, Project> = {
    "work/pricing": { state: "active", milestones: [{ name: "Beta", date: "2026-10-01" }] },
    "elsewhere/launch-plan": { state: "planned" },
    /* A second project with one name, written by hand: the first by file name owns it. */
    "zz/pricing-copy": { state: "paused" },
    untitled: { state: "done" },
  };
  const titles = { "work/pricing": "Pricing", "elsewhere/launch-plan": "Launch", "zz/pricing-copy": "pricing" };
  const names = projectNames(projects, titles);

  it("names each project by its title, else its file's name, without case", () => {
    expect([...names.entries()]).toEqual([
      ["launch", ["elsewhere/launch-plan"]],
      ["untitled", ["untitled"]],
      ["pricing", ["work/pricing", "zz/pricing-copy"]],
    ]);
  });

  it("puts a note in the project its line names, wherever either file is", () => {
    expect(memberOf({ project: "pricing" }, names)).toBe("work/pricing");
    expect(memberOf({ project: " PRICING " }, names)).toBe("work/pricing");
    expect(memberOf({ project: "Launch" }, names)).toBe("elsewhere/launch-plan");
    expect(memberOf({ project: "Untitled" }, names)).toBe("untitled");
    expect(memberOf({ project: "Nothing" }, names)).toBeUndefined();
    expect(memberOf(undefined, names)).toBeUndefined();
  });

  it("counts progress off the tasks' states, a cancelled one not at all", () => {
    const p = progressOf(["done", "done", "todo", "cancelled", "in-progress", "cancelled"]);
    expect(p.total).toBe(4);
    expect(p.done).toBe(2);
    expect(p.counts).toEqual({ inbox: 0, backlog: 0, todo: 1, "in-progress": 1, "in-review": 0, done: 2, cancelled: 2 });
    expect(progressOf([])).toMatchObject({ total: 0, done: 0 });
    expect(progressOf(["cancelled"])).toMatchObject({ total: 0, done: 0 });
  });

  it("tells a task in words what is wrong with its project line", () => {
    expect(joinProblem({ project: "Pricing" }, names, projects)).toBeUndefined();
    expect(joinProblem({ project: "Pricing", milestone: "beta" }, names, projects)).toBeUndefined();
    expect(joinProblem({ project: "Pricing", milestone: "Gamma" }, names, projects)).toBe(
      "Pricing has no milestone called Gamma.",
    );
    expect(joinProblem({ project: "Nothing" }, names, projects)).toBe("No project is called Nothing.");
    expect(joinProblem(undefined, names, projects)).toBeUndefined();
  });

  it("tells a project in words of a name it shares and of the milestones its tasks name that it lacks", () => {
    const joins: Record<string, Joined> = {
      a: { project: "Pricing", milestone: "Gamma" },
      b: { project: "pricing", milestone: "gamma" },
      c: { project: "Pricing", milestone: "Beta" },
      d: { project: "Pricing", milestone: "Delta" },
      e: { project: "Launch", milestone: "Gamma" },
    };
    expect(projectProblems("work/pricing", names, projects, titles, joins)).toEqual([
      "Another project is called Pricing too: zz/pricing-copy. Rename one of them.",
      "2 tasks name the milestone Gamma, which Pricing does not have.",
      "A task names the milestone Delta, which Pricing does not have.",
    ]);
    /* The second of two: its name is told, and its members are the first's. */
    expect(projectProblems("zz/pricing-copy", names, projects, titles, joins)).toEqual([
      "Another project is called pricing too: work/pricing. Rename one of them.",
    ]);
    expect(projectProblems("elsewhere/launch-plan", names, projects, titles, joins)).toEqual([
      "A task names the milestone Gamma, which Launch does not have.",
    ]);
    expect(projectProblems("not-a-project", names, projects, titles, joins)).toEqual([]);
  });
});

describe("a project file written when a project had a colour (T7.2, #734)", () => {
  const old = ["---", "kind: project", "state: active", "hue: coral", "---", "Ship it.", ""].join("\n");

  it("reads as any other project, with no colour in what it says", () => {
    expect(projectOf(old)).toEqual({ state: "active" });
  });

  it("keeps the line, byte for byte, when something else of the project is written", () => {
    expect(withProject(old, { state: "paused" })).toBe(old.replace("state: active", "state: paused"));
  });
});
