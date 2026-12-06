/**
 * What `W`, `T` and a task's drags mean (#729): the writes each makes, the words it says, what it
 * refuses and why, and the one Undo of a move of several.
 */
import { describe, expect, it } from "vitest";

import type { Task } from "../src/note/task";
import { weekHolding } from "../src/note/week";
import { movedWords, runMove, type MoveIo } from "../src/ui/taskMove";
import { dayToggle, dropOf, fileDropOf, isRefused, planBack, weekToggle, type Held, type Verdict } from "../src/ui/taskMoves";

const NOW = { today: "2026-12-02", weekStart: 1 };
const WEEK = weekHolding(NOW.today, 1);

const task = (over: Partial<Task> = {}): Task => ({ state: "todo", ...over }) as Task;
const held = (name: string, over: Partial<Task> = {}): Held => ({ name, title: name.toUpperCase(), task: task(over) });

const writes = (v: Verdict | null) => {
  if (!v || isRefused(v)) throw new Error(v ? v.refused : "nothing");
  return v.writes;
};
const refusal = (v: Verdict | null) => (v && isRefused(v) ? v.refused : undefined);

describe("W", () => {
  it("brings every task in hand into this week, deciding the ones in Inbox and Backlog", () => {
    const got = weekToggle([held("a", { state: "inbox" }), held("b", { state: "backlog" }), held("c")], NOW);
    expect(writes(got)).toEqual([
      { kind: "plan", name: "a", change: { week: WEEK, state: "todo" } },
      { kind: "plan", name: "b", change: { week: WEEK, state: "todo" } },
      { kind: "plan", name: "c", change: { week: WEEK } },
    ]);
    expect(got).toMatchObject({ said: "3 tasks brought into this week" });
  });

  it("takes them out only when every open one is in it already", () => {
    expect(writes(weekToggle([held("a", { week: WEEK }), held("b", { week: WEEK })], NOW))).toEqual([
      { kind: "plan", name: "a", change: { week: null } },
      { kind: "plan", name: "b", change: { week: null } },
    ]);
    const mixed = weekToggle([held("a", { week: WEEK }), held("b")], NOW);
    expect(writes(mixed)).toEqual([{ kind: "plan", name: "b", change: { week: WEEK } }]);
    expect(mixed).toMatchObject({ said: "Brought into this week: B (1 left as it was)" });
  });

  it("brings a carried task into this week", () => {
    expect(writes(weekToggle([held("a", { week: "2026-W40" })], NOW))).toHaveLength(1);
  });

  it("refuses a finished task, saying why", () => {
    expect(refusal(weekToggle([held("a", { state: "done" })], NOW))).toBe("A is done: reopen it first (Ctrl+Enter).");
  });
});

describe("T", () => {
  it("picks for today, and puts back keeping the week", () => {
    expect(writes(dayToggle([held("a")], NOW))).toEqual([{ kind: "plan", name: "a", change: { day: NOW.today } }]);
    expect(writes(dayToggle([held("a", { week: WEEK, day: NOW.today })], NOW))).toEqual([
      { kind: "plan", name: "a", change: { day: null } },
    ]);
  });

  it("gives a day written by hand its week when it is put back", () => {
    expect(writes(dayToggle([held("a", { day: NOW.today })], NOW))).toEqual([
      { kind: "plan", name: "a", change: { week: WEEK, day: null } },
    ]);
  });
});

describe("a drag of tasks", () => {
  const tasks = { a: task({ number: 1 }), b: task({ number: 2, parent: 1 }), c: task() };
  const rows = (name: keyof typeof tasks): Held[] => [{ name, title: name.toUpperCase(), task: tasks[name] }];
  const onto = (name: keyof typeof tasks) => ({ kind: "task" as const, name, title: name.toUpperCase(), task: tasks[name] });

  it("makes a sub-task, and refuses a loop, a task with no number and one already under it", () => {
    expect(writes(dropOf(rows("c"), onto("a"), NOW, tasks))).toEqual([{ kind: "parent", name: "c", parent: 1 }]);
    expect(refusal(dropOf(rows("a"), onto("b"), NOW, tasks))).toContain("#1");
    expect(refusal(dropOf(rows("a"), onto("c"), NOW, tasks))).toContain("has no number");
    expect(refusal(dropOf(rows("b"), onto("a"), NOW, tasks))).toBe("B is already a sub-task of #1.");
    expect(dropOf(rows("a"), onto("a"), NOW, tasks)).toBeNull();
  });

  it("moves between Today and Left this week, and refuses the other bands", () => {
    const picked = [held("a", { week: WEEK, day: NOW.today })];
    expect(writes(dropOf(picked, { kind: "band", band: "left" }, NOW, {}))).toEqual([
      { kind: "plan", name: "a", change: { day: null } },
    ]);
    expect(writes(dropOf([held("a", { week: WEEK })], { kind: "band", band: "today" }, NOW, {}))).toEqual([
      { kind: "plan", name: "a", change: { day: NOW.today } },
    ]);
    for (const band of ["carried", "done", "todo"] as const)
      expect(refusal(dropOf(picked, { kind: "band", band }, NOW, {}))).toBeTruthy();
  });

  it("joins a project by its line, and refuses Inbox and the Projects row", () => {
    const project = { kind: "project" as const, name: "p", title: "Atlas" };
    expect(writes(dropOf([held("a")], project, NOW, {}))).toEqual([{ kind: "project", name: "a", project: "Atlas" }]);
    expect(refusal(dropOf([{ ...held("a"), project: { name: "p" } }], project, NOW, {}))).toBe("A is already in Atlas.");
    expect(refusal(dropOf([held("a")], { kind: "inbox" }, NOW, {}))).toBeTruthy();
    expect(refusal(dropOf([held("a")], { kind: "projects" }, NOW, {}))).toBeTruthy();
  });
});

describe("a note of the files", () => {
  const note = { name: "n", title: "Notes", kind: "note" };

  it("is made a task in Inbox, or in this week", () => {
    expect(writes(fileDropOf([note], { kind: "inbox" }, NOW))).toEqual([{ kind: "turn", name: "n" }]);
    expect(writes(fileDropOf([note], { kind: "week" }, NOW))).toEqual([{ kind: "turn", name: "n", week: WEEK }]);
  });

  it("that is a task is planned, not turned", () => {
    expect(writes(fileDropOf([{ ...note, task: task() }], { kind: "week" }, NOW))).toEqual([
      { kind: "plan", name: "n", change: { week: WEEK } },
    ]);
    expect(refusal(fileDropOf([{ ...note, task: task() }], { kind: "inbox" }, NOW))).toBe("Notes is a task already.");
  });

  it("is refused when it is no note, a template, or a folder", () => {
    expect(refusal(fileDropOf([{ ...note, kind: "board" }], { kind: "inbox" }, NOW))).toContain("is not a note");
    expect(refusal(fileDropOf([{ ...note, is: "template" }], { kind: "week" }, NOW))).toContain("template");
    expect(refusal(fileDropOf([], { kind: "week" }, NOW))).toContain("folder");
  });
});

describe("the one Undo", () => {
  it("puts the week, the day and the state back", () => {
    expect(planBack(task({ state: "inbox" }), 1)).toEqual({ state: "inbox", week: null });
    expect(planBack(task({ week: WEEK }), 1)).toEqual({ state: "todo", week: WEEK, day: null });
    expect(planBack(task({ week: WEEK, day: NOW.today }), 1)).toEqual({ state: "todo", week: WEEK, day: NOW.today });
  });

  it("undoes every write of a move, and leaves a task that changed since", async () => {
    const files: Record<string, Task> = { a: task(), b: task() };
    const io: MoveIo = {
      weekStart: 1,
      task: (name) => files[name],
      join: () => undefined,
      plan: async (name, change) => {
        files[name] = { ...files[name]!, ...change, week: change.week ?? undefined, day: change.day ?? undefined } as Task;
        return files[name];
      },
      project: async () => true,
      parent: async () => null,
    };
    const verdict = weekToggle([held("a"), held("b")], NOW);
    if (isRefused(verdict)) throw new Error(verdict.refused);
    const moved = await runMove(verdict.writes, io);
    expect([files.a!.week, files.b!.week]).toEqual([WEEK, WEEK]);
    expect(movedWords(verdict.said, moved, 2)).toBe("2 tasks brought into this week");
    files.b = { ...files.b!, state: "done" };
    expect(await moved.undo()).toBe(1);
    expect(files.a!.week).toBeUndefined();
    expect(files.b!.week).toBe(WEEK);
  });
});
