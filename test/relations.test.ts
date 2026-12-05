import { describe, expect, it } from "vitest";

import { cycleThrough, cycleWords, relationFacts, relationsOf, tasksByNumber, withRelations } from "@/note/relations";
import { taskOf, type Task } from "@/note/task";
import { pickable, type TaskChoice } from "@/ui/taskModel";

/**
 * How tasks know each other (#718): `parent:` and `blocked-by:`, each the other task's number; the
 * walk that refuses a loop; and what the listing works out from the two lines, never writing it.
 */

describe("reading the two lines", () => {
  it("reads each as a task number, on a task only", () => {
    expect(taskOf("---\nkind: task\nnumber: 38\nparent: 31\nblocked-by: '#37'\n---\n")).toMatchObject({
      parent: 31,
      blockedBy: 37,
    });
    expect(taskOf("---\nparent: 31\n---\n")).toBeUndefined();
  });
  it("reads a value that names no number as no relation", () => {
    expect(relationsOf({ parent: "soon", "blocked-by": 0 })).toEqual({});
    expect(relationsOf({ parent: " #12 ", "blocked-by": "7" })).toEqual({ parent: 12, blockedBy: 7 });
    expect(relationsOf(null)).toEqual({});
    expect(relationsOf(["parent"])).toEqual({});
  });
});

describe("writing the two lines", () => {
  const text = "---\ntitle: T\nkind: task\nnumber: 38\n---\nbody\n";
  it("adds, replaces and takes out one line each, and nothing else", () => {
    const set = withRelations(text, { parent: 31, blockedBy: 29 });
    expect(set).toBe("---\ntitle: T\nkind: task\nnumber: 38\nparent: 31\nblocked-by: 29\n---\nbody\n");
    expect(withRelations(set, { blockedBy: 30 })).toBe(
      "---\ntitle: T\nkind: task\nnumber: 38\nparent: 31\nblocked-by: 30\n---\nbody\n",
    );
    expect(withRelations(set, { parent: null, blockedBy: null })).toBe(text);
    expect(withRelations(text, {})).toBe(text);
  });
  it("keeps a file's line endings and its mark", () => {
    const crlf = "﻿---\r\nkind: task\r\nnumber: 4\r\n---\r\nbody\r\n";
    expect(withRelations(crlf, { parent: 2 })).toBe("﻿---\r\nkind: task\r\nnumber: 4\r\nparent: 2\r\n---\r\nbody\r\n");
  });
});

describe("the walk that refuses a loop", () => {
  /** Each number's line, as a map: `{38: 31}` is task 38 naming 31. */
  const by = (lines: Record<number, number>) => (n: number) => lines[n];

  it("refuses a task as its own, directly", () => {
    expect(cycleThrough(31, 31, by({}))).toEqual([31]);
    expect(cycleWords("parent", 31, [31])).toBe("#31 cannot be a sub-task of itself.");
    expect(cycleWords("blockedBy", 31, [31])).toBe("#31 cannot be blocked by itself.");
  });
  it("refuses a two-step chain, and names it", () => {
    const chain = cycleThrough(31, 32, by({ 32: 31 }));
    expect(chain).toEqual([32, 31]);
    expect(cycleWords("parent", 31, chain!)).toBe("#31 cannot be a sub-task of #32: #32 is a sub-task of #31.");
  });
  it("refuses a long chain, and names every step", () => {
    const chain = cycleThrough(1, 6, by({ 6: 5, 5: 4, 4: 3, 3: 2, 2: 1 }));
    expect(chain).toEqual([6, 5, 4, 3, 2, 1]);
    expect(cycleWords("blockedBy", 1, chain!)).toBe(
      "#1 cannot be blocked by #6: #6 is blocked by #5, which is blocked by #4, which is blocked by #3, which is blocked by #2, which is blocked by #1.",
    );
  });
  it("lets a chain that does not come back pass", () => {
    expect(cycleThrough(31, 32, by({ 32: 33, 33: 34 }))).toBeNull();
    expect(cycleThrough(31, 32, by({}))).toBeNull();
  });
  it("ends on a loop already in the files that does not pass through the task", () => {
    expect(cycleThrough(31, 32, by({ 32: 33, 33: 32 }))).toBeNull();
  });
});

describe("what the listing works out", () => {
  const t = (number: number, state: Task["state"], more: Partial<Task> = {}): Task => ({ number, state, ...more });

  it("counts a parent's sub-tasks done of all, a cancelled one in neither", () => {
    const facts = relationFacts({
      parent: t(31, "in-progress"),
      a: t(32, "done", { parent: 31 }),
      b: t(33, "done", { parent: 31 }),
      c: t(34, "todo", { parent: 31 }),
      d: t(35, "cancelled", { parent: 31 }),
    });
    expect(facts.get("parent")?.subtasks).toEqual({ done: 2, total: 3 });
  });
  it("gives a parent whose sub-tasks are all cancelled no count", () => {
    expect(relationFacts({ p: t(1, "todo"), a: t(2, "cancelled", { parent: 1 }) }).get("p")?.subtasks).toBeUndefined();
  });
  it("says Blocked by until the blocker is finished, or gone", () => {
    const waiting = (blocker: Task | undefined) =>
      relationFacts({ w: t(38, "todo", { blockedBy: 37 }), ...(blocker ? { b: blocker } : {}) }).get("w")?.blockedBy;
    expect(waiting(t(37, "in-progress"))).toBe(37);
    expect(waiting(t(37, "done"))).toBeUndefined();
    expect(waiting(t(37, "cancelled"))).toBeUndefined();
    /* Trashed: no longer in the listing. */
    expect(waiting(undefined)).toBeUndefined();
  });
  it("says a parent is gone when no listed task carries its number", () => {
    const facts = relationFacts({ a: t(32, "todo", { parent: 31 }) });
    expect(facts.get("a")?.parentGone).toBe(31);
  });
  it("reads a line naming the task's own number as nothing", () => {
    const facts = relationFacts({ a: t(5, "todo", { parent: 5, blockedBy: 5 }) });
    expect(facts.get("a")).toBeUndefined();
  });
  it("resolves a number two tasks carry as a #31 does: the shortest name, then the lesser", () => {
    const tasks = { "deep/x": t(9, "todo"), b: t(9, "todo"), a: t(9, "todo") };
    expect(tasksByNumber(tasks).get(9)).toBe("a");
    expect(relationFacts({ ...tasks, s: t(10, "done", { parent: 9 }) }).get("a")?.subtasks).toEqual({ done: 1, total: 1 });
  });
});

describe("the picker's find", () => {
  const choices: TaskChoice[] = [
    { name: "a", title: "Ship the pricing page", task: { number: 31, state: "todo" } },
    { name: "b", title: "Interview customers", task: { number: 3, state: "in-progress" } },
    { name: "c", title: "Price list", task: { number: 310, state: "todo" } },
    { name: "d", title: "No number", task: { state: "todo" } },
  ];
  it("finds by number, the exact one first", () => {
    expect(pickable(choices, "#31").map((c) => c.name)).toEqual(["a", "c"]);
    expect(pickable(choices, "3").map((c) => c.name)).toEqual(["b", "c", "a"]);
  });
  it("finds by the words of a title, and never offers a task with no number", () => {
    expect(pickable(choices, "pric").map((c) => c.name)).toEqual(["c", "a"]);
    expect(pickable(choices, "").map((c) => c.name)).toEqual(["b", "c", "a"]);
  });
});
