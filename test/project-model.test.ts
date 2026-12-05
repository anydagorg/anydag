import { describe, expect, it } from "vitest";

import { progressOf, type Project } from "@/note/project";
import type { Task, TaskState } from "@/note/task";
import { blankDraft, newTaskText } from "@/ui/NewTask";
import {
  atMilestone,
  foldedGroup,
  holdsWords,
  listedProjects,
  milestoneGroups,
  milestoneNameProblem,
  progressWords,
  withMilestone,
  withoutMilestone,
  type MemberRow,
} from "@/ui/projectModel";

const task = (state: TaskState, more: Partial<Task> = {}): Task => ({ state, ...more });

const row = (name: string, state: TaskState, milestone?: string, more: Partial<Task> = {}): MemberRow => {
  const t = task(state, more);
  return { name, title: name, task: t, now: t, milestone };
};

const launch: Project = {
  state: "active",
  target: "2026-12-18",
  milestones: [{ name: "Beta closes", date: "2026-12-09" }, { name: "Announce" }],
};

describe("the Projects page's list", () => {
  const projects: Record<string, Project> = {
    "p/old": { state: "done" },
    "p/later": { state: "planned" },
    "p/soon": { state: "active", target: "2026-12-01" },
    "p/open": { state: "active" },
    "p/rest": { state: "paused" },
    "p/gone": { state: "cancelled" },
  };
  const titles = { "p/soon": "Zebra", "p/open": "Apple" };
  const tasks = {
    a: task("done"),
    b: task("todo"),
    c: task("cancelled"),
    d: task("todo"),
  };
  const joins = { a: { project: "Zebra" }, b: { project: "Zebra" }, c: { project: "Zebra" }, d: { project: "Nobody" } };

  it("reads what is being worked on first, then what waits, then what is over, by target date", () => {
    expect(listedProjects(projects, titles, tasks, joins).map((p) => p.name)).toEqual([
      "p/soon",
      "p/open",
      "p/later",
      "p/rest",
      "p/old",
      "p/gone",
    ]);
  });

  it("counts the tasks that name each, a cancelled one left out", () => {
    const [soon, open] = listedProjects(projects, titles, tasks, joins);
    expect(progressWords(soon!.progress)).toBe("1 of 2 done");
    expect(progressWords(open!.progress)).toBe("No tasks yet");
  });

  it("says 0 of 0 where every task was cancelled, rather than that there are none", () => {
    expect(progressWords(progressOf(["cancelled"]))).toBe("0 of 0 done");
  });
});

describe("a project's tasks under its milestones", () => {
  const rows = [
    row("one", "done", "Beta closes"),
    row("two", "todo", "beta closes"),
    row("three", "in-review", "Beta closes"),
    row("four", "backlog"),
    row("five", "todo", "No such milestone"),
  ];

  it("keeps the file's order of milestones and puts the rest in a group of their own", () => {
    const groups = milestoneGroups(launch, rows);
    expect(groups.map((g) => g.milestone?.name ?? "")).toEqual(["Beta closes", "Announce", ""]);
    expect(groups[0]!.rows.map((r) => r.name)).toEqual(["three", "two", "one"]);
    expect(groups[2]!.rows.map((r) => r.name).sort()).toEqual(["five", "four"]);
    expect([groups[0]!.done, groups[0]!.total]).toEqual([1, 3]);
  });

  it("has the group of the rest only when it holds something, or there is no milestone at all", () => {
    expect(milestoneGroups(launch, [row("one", "todo", "Announce")]).map((g) => g.key)).toHaveLength(2);
    expect(milestoneGroups({ state: "active" }, []).map((g) => g.milestone)).toEqual([null]);
  });

  it("folds a milestone whose every task is finished, and says how many it holds", () => {
    const [beta, announce] = milestoneGroups(launch, [row("a", "done", "Beta closes"), row("b", "cancelled", "Beta closes")]);
    expect(foldedGroup(beta!, true, undefined)).toBe(true);
    expect(holdsWords(beta!, true)).toBe("2 tasks");
    expect(holdsWords(beta!, false)).toBe("1 of 1");
    expect(foldedGroup(announce!, true, undefined)).toBe(false);
    expect(holdsWords(announce!, false)).toBe("No tasks");
  });

  it("does what the person chose, and folds nothing by itself with the switch off", () => {
    const [beta] = milestoneGroups(launch, [row("a", "done", "Beta closes")]);
    expect(foldedGroup(beta!, false, undefined)).toBe(false);
    expect(foldedGroup(beta!, false, true)).toBe(true);
    expect(foldedGroup(beta!, true, false)).toBe(false);
  });

  it("never folds the tasks that name no milestone by itself", () => {
    const groups = milestoneGroups({ state: "active" }, [row("a", "done")]);
    expect(foldedGroup(groups[0]!, true, undefined)).toBe(false);
  });

  it("counts a task as it is now, and folds by where its row still stands", () => {
    const held: MemberRow = { ...row("a", "todo", "Beta closes"), now: task("done") };
    const [beta] = milestoneGroups(launch, [held]);
    expect([beta!.done, beta!.finished]).toEqual([1, false]);
  });
});

describe("a change to a project's milestones", () => {
  const list = launch.milestones!;

  it("adds after the last, changes in place and takes one out", () => {
    expect(withMilestone(list, { name: " Ship " }).map((m) => m.name)).toEqual(["Beta closes", "Announce", "Ship"]);
    expect(withMilestone(list, { name: "Beta", date: "2026-12-10" }, "beta closes")[0]).toEqual({
      name: "Beta",
      date: "2026-12-10",
    });
    expect(withoutMilestone(list, "ANNOUNCE").map((m) => m.name)).toEqual(["Beta closes"]);
  });

  it("refuses a name the file could not say, or one already taken, in words", () => {
    expect(milestoneNameProblem("  ", list)).toBe("Give the milestone a name.");
    expect(milestoneNameProblem("Ship, 2026-12-01", list)).toMatch(/cannot end in a comma/);
    expect(milestoneNameProblem("announce", list)).toMatch(/already a milestone/);
    expect(milestoneNameProblem("announce", list, "Announce")).toBeUndefined();
    expect(milestoneNameProblem("Ship, then rest", list)).toBeUndefined();
  });

  it("finds the tasks that name a milestone, however its case was typed", () => {
    expect(atMilestone([row("a", "todo", "BETA CLOSES"), row("b", "todo", "Announce")], "Beta closes")).toEqual(["a"]);
  });
});

describe("a task made on a project's page", () => {
  it("lands in the project's Backlog, with the line that names the project", () => {
    const text = newTaskText({ ...blankDraft(null, "backlog"), title: "Write the notes", project: "p/launch" }, "", "Launch");
    expect(text).toContain("state: backlog");
    expect(text).toContain("project: Launch");
  });
});
