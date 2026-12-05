/**
 * A task's week, day and due date (#720, T3.0–T3.2): the lines read and written, and what they say
 * today — carried over, left this week, overdue — worked out, never stored.
 */
import { describe, expect, it } from "vitest";

import { carriedWords, planChangeFor, planOf, planWords, todayIn, weekTasks, type PlanNow } from "../src/note/plan";
import { type Task, taskOf, withTask } from "../src/note/task";

/** Friday 4 December 2026, in a vault whose weeks start on Monday: this week is 2026-W49. */
const NOW: PlanNow = { today: "2026-12-04", weekStart: 1 };
const t = (fields: Partial<Task> = {}): Task => ({ state: "todo", ...fields });

describe("the reader", () => {
  it("reads `week:` and `day:` beside the task's other lines", () => {
    const text = "---\nkind: task\nstate: todo\nweek: 2026-w49\nday: 2026-12-04\ndue: 2026-12-10\n---\n";
    expect(taskOf(text)).toEqual({ state: "todo", week: "2026-W49", day: "2026-12-04", due: "2026-12-10" });
  });

  it("leaves out a week or a day that does not read, and the line stays as it is", () => {
    const text = "---\nkind: task\nweek: next\nday: 2026-02-30\n---\n";
    expect(taskOf(text)).toEqual({ state: "inbox" });
  });

  it("reads them on no note that is not a task", () => {
    expect(taskOf("---\nweek: 2026-W49\n---\n")).toBeUndefined();
  });
});

describe("the writer", () => {
  it("adds the two lines after the task's others, and takes them out", () => {
    const text = "---\nkind: task\nstate: todo\n---\nbody\n";
    const planned = withTask(text, { week: "2026-W49", day: "2026-12-04" });
    expect(planned).toBe("---\nkind: task\nstate: todo\nweek: 2026-W49\nday: 2026-12-04\n---\nbody\n");
    expect(withTask(planned, { week: null, day: null })).toBe(text);
  });

  it("keeps a file's line ends and its byte-order mark", () => {
    const text = "﻿---\r\nkind: task\r\nstate: todo\r\n---\r\nbody\r\n";
    expect(withTask(text, { week: "2026-W49" })).toBe("﻿---\r\nkind: task\r\nstate: todo\r\nweek: 2026-W49\r\n---\r\nbody\r\n");
  });
});

describe("planChangeFor: a day inside its week", () => {
  it("a day sets the week that holds it, by the vault's week start", () => {
    expect(planChangeFor({}, { day: "2026-12-06" }, 1)).toEqual({ day: "2026-12-06", week: "2026-W49" });
    /* Sunday the 6th starts ISO week 50's Sunday-week. */
    expect(planChangeFor({}, { day: "2026-12-06" }, 0)).toEqual({ day: "2026-12-06", week: "2026-W50" });
  });

  it("a week that does not hold the day takes the day off; one that does keeps it", () => {
    const was = { week: "2026-W49", day: "2026-12-04" };
    expect(planChangeFor(was, { week: "2026-W50" }, 1)).toEqual({ week: "2026-W50", day: null });
    expect(planChangeFor(was, { week: "2026-W49" }, 1)).toEqual({ week: "2026-W49" });
  });

  it("no week, no day", () => {
    expect(planChangeFor({ week: "2026-W49", day: "2026-12-04" }, { week: null }, 1)).toEqual({ week: null, day: null });
    expect(planChangeFor({ week: "2026-W49", day: "2026-12-04" }, { day: null }, 1)).toEqual({ day: null });
  });

  it("refuses what does not read, and a day outside the week sent with it", () => {
    expect(() => planChangeFor({}, { week: "next" }, 1)).toThrow(/not a week/);
    expect(() => planChangeFor({}, { day: "04/12/2026" }, 1)).toThrow(/not a date/);
    expect(() => planChangeFor({}, { week: "2026-W50", day: "2026-12-04" }, 1)).toThrow(/not in 2026-W50/);
  });
});

describe("planOf: worked out from the lines and today", () => {
  it("a task in Backlog is never carried, and is not in the week that follows its own (#726)", () => {
    const parked = t({ state: "backlog", week: "2026-W48", day: "2026-11-24" });
    expect(planOf(parked, NOW)).toEqual({});
    expect(planOf({ ...parked, due: "2026-12-01" }, NOW)).toEqual({ overdue: true });
    expect(weekTasks({ parked }, "2026-W49", NOW)).toEqual([]);
    /* Its own week still holds it: that is the line it says. */
    expect(weekTasks({ parked }, "2026-W48", NOW).map((x) => x.name)).toEqual(["parked"]);
  });

  it("a task planned for a past week and not finished is carried, with how many weeks", () => {
    expect(planOf(t({ week: "2026-W48" }), NOW)).toEqual({ carried: 1 });
    expect(planOf(t({ week: "2026-W46", day: "2026-11-12" }), NOW)).toEqual({ carried: 3 });
    expect(planOf(t({ state: "done", week: "2026-W46" }), NOW)).toEqual({});
    expect(planOf(t({ state: "cancelled", week: "2026-W46" }), NOW)).toEqual({});
    expect(planOf(t({ week: "2026-W49" }), NOW)).toEqual({});
    expect(planOf(t({ week: "2026-W50" }), NOW)).toEqual({});
  });

  it("a pick from an earlier day this week reads as left this week; today's as today", () => {
    expect(planOf(t({ week: "2026-W49", day: "2026-12-03" }), NOW)).toEqual({ left: true });
    expect(planOf(t({ week: "2026-W49", day: "2026-12-04" }), NOW)).toEqual({ today: true });
    expect(planOf(t({ state: "done", week: "2026-W49", day: "2026-12-03" }), NOW)).toEqual({});
  });

  it("a pick written by hand with no week is in the week that holds it", () => {
    expect(planOf(t({ day: "2026-11-27" }), NOW)).toEqual({ carried: 1 });
    expect(planOf(t({ day: "2026-12-01" }), NOW)).toEqual({ left: true });
  });

  it("which week is this week follows the week start", () => {
    /* Saturday 5 December: with Saturday weeks it is ISO 50's week, so W49 has ended. */
    const sat = { today: "2026-12-05", weekStart: 6 };
    expect(planOf(t({ week: "2026-W49" }), sat)).toEqual({ carried: 1 });
    expect(planOf(t({ week: "2026-W49" }), { today: "2026-12-05", weekStart: 1 })).toEqual({});
  });

  it("a due date in the past on a task that is not finished is overdue", () => {
    expect(planOf(t({ due: "2026-12-01" }), NOW)).toEqual({ overdue: true });
    expect(planOf(t({ due: "2026-12-04" }), NOW)).toEqual({});
    expect(planOf(t({ state: "done", due: "2026-12-01" }), NOW)).toEqual({});
    expect(planOf(t({ week: "2026-W48", due: "2026-12-01" }), NOW)).toEqual({ carried: 1, overdue: true });
  });

  it("says it in words", () => {
    expect(carriedWords(1)).toBe("Carried from last week");
    expect(carriedWords(2)).toBe("Carried 2 weeks");
    expect(planWords({ left: true })).toBe("Left this week");
    expect(planWords({ today: true })).toBe("Today");
    expect(planWords({ overdue: true })).toBe("");
  });
});

describe("weekTasks: a week's list", () => {
  const tasks: Record<string, Task> = {
    a: t({ week: "2026-W49", day: "2026-12-03" }),
    b: t({ week: "2026-W49" }),
    c: t({ week: "2026-W47" }),
    d: t({ week: "2026-W48", state: "done" }),
    e: t({ week: "2026-W50" }),
    f: t(),
    tpl: t({ week: "2026-W49" }),
  };

  it("this week: carried first, then the picks by day, then the rest; a finished past week stays there", () => {
    const got = weekTasks(tasks, "2026-W49", NOW, (n) => n === "tpl");
    expect(got.map((x) => x.name)).toEqual(["c", "a", "b"]);
    expect(got[0]!.plan).toEqual({ carried: 2 });
    expect(got[1]!.plan).toEqual({ left: true });
  });

  it("another week: only what is planned for it", () => {
    expect(weekTasks(tasks, "2026-W50", NOW).map((x) => x.name)).toEqual(["e"]);
    expect(weekTasks(tasks, "2026-W48", NOW).map((x) => x.name)).toEqual(["d"]);
  });
});

describe("todayIn", () => {
  it("is the day in the zone named, not the machine's", () => {
    const at = Date.UTC(2026, 11, 4, 23, 30);
    expect(todayIn("UTC", at)).toBe("2026-12-04");
    expect(todayIn("Asia/Tokyo", at)).toBe("2026-12-05");
    expect(todayIn("America/Los_Angeles", at)).toBe("2026-12-04");
  });
});
