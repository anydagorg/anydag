import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { BoardTree } from "@/board/useBoard";
import { setLocale } from "@/locale";
import type { Task } from "@/note/task";
import { setZone } from "@/note/zone";
import { continueOf, dateWords, eventWords, kindWord, practiseOf, todayOf, vaultEmpty } from "@/ui/homeLists";

/**
 * What Home shows (#675): each section is worked out from the listing the page already has, so it is
 * held here without a browser — and a section with nothing in it is an empty list, which Home does
 * not draw.
 */

const DAY = "2026-12-03";

function tree(over: Partial<BoardTree> = {}): BoardTree {
  return {
    loaded: true,
    fresh: true,
    boards: [],
    folders: [],
    notes: [],
    titles: {},
    tasks: {},
    projects: {},
    joins: {},
    events: {},
    tags: {},
    templates: null,
    created: {},
    ids: {},
    quizzes: [],
    questions: {},
    tables: [],
    files: [],
    sizes: {},
    ...over,
  };
}

const task = (state: Task["state"], due?: string): Task => ({ state, ...(due ? { due } : {}) });

/* The zone and the locale are the page's globals, and the unit suite shares modules: put them back. */
beforeEach(() => setZone("UTC"));
afterEach(() => {
  setZone(null);
  setLocale(undefined);
});

describe("Today", () => {
  const list = tree({
    notes: ["fix", "interview", "copy", "paid", "Templates/weekly", "review", "standup", "later"],
    titles: { fix: "Fix the export", interview: "Interview customers", copy: "Write the copy", review: "Launch review" },
    templates: "Templates",
    tasks: {
      fix: task("todo", "2026-12-01"),
      interview: task("in-progress", DAY),
      copy: task("todo", "2026-12-04"),
      paid: task("done", "2026-11-30"),
      "Templates/weekly": task("todo", "2026-11-01"),
    },
    events: {
      review: { start: `${DAY}T14:00+00:00`, end: `${DAY}T15:00+00:00` },
      standup: { start: "2026-11-05T09:00+00:00", end: "2026-11-05T09:15+00:00", repeat: "weekly" },
      later: { start: "2026-12-05" },
    },
  });

  it("is what is overdue, then due today, then today's events — a repeating one by its occurrence", () => {
    const rows = todayOf(list, DAY);
    expect(rows.map((r) => `${r.kind}:${r.name}`)).toEqual(["task:fix", "task:interview", "event:standup", "event:review"]);
    const late = rows.filter((r) => r.kind === "task" && r.late).map((r) => r.name);
    expect(late).toEqual(["fix"]);
  });

  it("leaves out what is due later, what is finished, and a template", () => {
    const names = todayOf(list, DAY).map((r) => r.name);
    expect(names).not.toContain("copy");
    expect(names).not.toContain("paid");
    expect(names).not.toContain("Templates/weekly");
    expect(names).not.toContain("later");
  });

  it("is empty in a vault with no tasks and no events, so Home draws no Today", () => {
    expect(todayOf(tree({ boards: ["a", "b"] }), DAY)).toEqual([]);
  });
});

describe("when an event on Today is", () => {
  const item = (first: string, last: string, start: string, end: string) => ({
    kind: "event" as const,
    name: "e",
    title: "E",
    first,
    last,
    allDay: false,
    at: { start: Date.parse(start), end: Date.parse(end) },
  });

  it("says its hours, or that it runs over midnight, or all day", () => {
    expect(eventWords(item(DAY, DAY, `${DAY}T14:00Z`, `${DAY}T15:30Z`), DAY)).toBe("14:00 – 15:30");
    expect(eventWords(item(DAY, "2026-12-04", `${DAY}T22:00Z`, "2026-12-04T02:00Z"), DAY)).toBe("From 22:00");
    expect(eventWords(item("2026-12-02", DAY, "2026-12-02T22:00Z", `${DAY}T02:00Z`), DAY)).toBe("Until 02:00");
    expect(eventWords({ kind: "event", name: "e", title: "E", first: DAY, last: DAY, allDay: true }, DAY)).toBe("All day");
  });
});

describe("Continue", () => {
  const list = tree({
    boards: ["plan", "map"],
    notes: ["idea", "Templates/daily", "agent-wrote"],
    quizzes: ["drill"],
    templates: "Templates",
    tasks: {},
    created: {
      plan: "2026-11-01T00:00:00.000Z",
      map: "2026-11-02T00:00:00.000Z",
      idea: "2026-11-03T00:00:00.000Z",
      "Templates/daily": "2026-12-03T00:00:00.000Z",
      "agent-wrote": "2026-12-02T00:00:00.000Z",
      drill: "2026-11-04T00:00:00.000Z",
    },
  });

  it("is what this browser opened last, newest first, and nothing the listing no longer has", () => {
    const rows = continueOf(
      list,
      [
        { kind: "quiz", name: "drill" },
        { kind: "board", name: "gone" },
        { kind: "board", name: "plan" },
      ],
      2,
    );
    expect(rows).toEqual([
      { kind: "quiz", name: "drill", title: "drill", opened: true },
      { kind: "board", name: "plan", title: "plan", opened: true },
    ]);
  });

  it("fills up with what was made most recently, so a file another program wrote shows up — never a template", () => {
    const rows = continueOf(list, [{ kind: "board", name: "plan" }], 3);
    expect(rows.map((r) => [r.name, r.opened])).toEqual([
      ["plan", true],
      ["agent-wrote", false],
      ["drill", false],
    ]);
  });

  it("is empty in an empty vault", () => {
    expect(continueOf(tree(), [])).toEqual([]);
  });

  it("names a note by what it was made: a task, a project, an event", () => {
    const named = tree({ tasks: { t: task("todo") }, events: { e: { start: DAY } } });
    expect(kindWord(named, "note", "t")).toBe("task");
    expect(kindWord(named, "note", "e")).toBe("event");
    expect(kindWord(named, "note", "n")).toBe("note");
    expect(kindWord(named, "board", "b")).toBe("board");
  });
});

describe("Practise", () => {
  it("is the quizzes with questions in Mistakes, the most first, by the record's quiz ids", () => {
    const list = tree({
      quizzes: ["sql", "rust", "go"],
      titles: { sql: "Postgres basics" },
      ids: { sql: "q1", rust: "q2", go: "q3" },
    });
    expect(practiseOf(list, { q1: 2, q2: 5, q3: 0 })).toEqual([
      { name: "rust", title: "rust", count: 5 },
      { name: "sql", title: "Postgres basics", count: 2 },
    ]);
    expect(practiseOf(list, {})).toEqual([]);
  });
});

describe("the empty vault", () => {
  it("is a listing that came back with no file and no folder", () => {
    expect(vaultEmpty(tree())).toBe(true);
    expect(vaultEmpty(tree({ loaded: false }))).toBe(false);
    expect(vaultEmpty(tree({ folders: ["notes"] }))).toBe(false);
    expect(vaultEmpty(tree({ files: ["a.pdf"] }))).toBe(false);
  });
});

describe("the date", () => {
  it("is said in the person's locale, read as a calendar day", () => {
    setLocale("en-GB");
    expect(dateWords(DAY)).toBe("Thursday 3 December");
    setLocale("en-US");
    expect(dateWords(DAY)).toBe("Thursday, December 3");
  });
});

describe("Continue beside Today", () => {
  it("does not offer a file Today already shows as merely new, but keeps one this browser opened", () => {
    const list = tree({
      notes: ["due", "opened", "other"],
      tasks: { due: task("todo", DAY), opened: task("todo", DAY) },
      created: { due: "2026-12-03T00:00:00.000Z", opened: "2026-12-02T00:00:00.000Z", other: "2026-12-01T00:00:00.000Z" },
    });
    const shown = new Set(todayOf(list, DAY).map((r) => r.name));
    const rows = continueOf(list, [{ kind: "note", name: "opened" }], 5, shown);
    expect(rows.map((r) => r.name)).toEqual(["opened", "other"]);
  });
});
