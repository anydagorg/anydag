/**
 * What a month draws and where each line goes (#744): `src/calendar/month.ts`, over the items and
 * the days of the range answer, with today and the zone handed in — nothing here reads the clock.
 *
 * 2026-12-01 is a Tuesday: with Monday weeks the first row of December runs from Monday 30 November
 * to Sunday 6 December and the second from the 7th. The vault's zone is Paris's.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { itemsOfDays } from "../src/calendar/bridge";
import { CAL_KINDS, daysFrom } from "../src/calendar/model";
import {
  MONTH_LINES,
  dateWord,
  daySigns,
  isOver,
  monthThings,
  placeWeek,
  projectWords,
  thingsOn,
  weekHolds,
  type MonthThing,
} from "../src/calendar/month";
import { calendarDays, calendarRange, monthWeek, type RangeIndex, type RangeNow } from "../src/calendar/range";
import type { NoteEvent } from "../src/note/event";
import type { Project } from "../src/note/project";
import type { Task } from "../src/note/task";
import { setZone } from "../src/note/zone";

const ZONE = "Europe/Paris";
const NOW: RangeNow = { today: "2026-12-04", weekStart: 1, zone: ZONE };
const FIRST = "2026-11-30";
const LAST = "2027-01-03";
const WEEK1 = daysFrom("2026-11-30", "2026-12-06");
const WEEK2 = daysFrom("2026-12-07", "2026-12-13");

beforeEach(() => setZone(ZONE));
afterEach(() => setZone(null));

function indexOf(parts: {
  tasks?: Record<string, Task>;
  events?: Record<string, NoteEvent>;
  projects?: Record<string, Project>;
  notes?: string[];
}): RangeIndex {
  const names = [
    ...Object.keys(parts.tasks ?? {}),
    ...Object.keys(parts.events ?? {}),
    ...Object.keys(parts.projects ?? {}),
    ...(parts.notes ?? []),
  ];
  const created = Object.fromEntries((parts.notes ?? []).map((n) => [n, "2026-12-04T12:00:00.000Z"]));
  return {
    notes: names,
    titles: {},
    tasks: parts.tasks ?? {},
    events: parts.events ?? {},
    projects: parts.projects ?? {},
    created,
    templates: null,
  };
}

/** What the December month draws from `index`, as the page works it out. */
function month(index: RangeIndex, keep?: (name: string) => boolean) {
  const answer = calendarDays(index, FIRST, LAST, NOW);
  const items = itemsOfDays(answer, new Set(CAL_KINDS), FIRST, LAST);
  return { answer, items, things: monthThings(items, answer.days, keep) };
}

const names = (things: readonly MonthThing[]) => things.map((t) => (t.is === "project" ? projectWords(t.mark) : t.item.name));

/** A week's row said briefly: each thing with its column, span and line. */
const rowOf = (things: readonly MonthThing[], days: readonly string[]) => {
  const row = placeWeek(things, days);
  return {
    drawn: row.drawn.map((b) => [names([b.item])[0], b.col, b.span, b.lane, b.before, b.after]),
    more: row.more,
  };
};

const at = (day: string, hour: number) => `${day}T${String(hour).padStart(2, "0")}:00+01:00`;

describe("what a month draws", () => {
  it("never draws a task on the day it is picked for, today's included, and counts it in its week", () => {
    const index = indexOf({ tasks: { picked: { state: "todo", week: "2026-W49", day: "2026-12-04" } } });
    expect(month(index).things).toEqual([]);
    const weeks = calendarRange(index, { range: "month", date: "2026-12-04" }, NOW).weeks!;
    expect(weeks[0]).toMatchObject({ week: "2026-W49", when: "this", planned: 1, done: 0 });
  });

  it("draws a task's deadline and its start as marks, and no note", () => {
    const index = indexOf({
      tasks: {
        ship: { state: "todo", week: "2026-W49", day: "2026-12-02", due: "2026-12-08" },
        later: { state: "todo", start: "2026-12-09" },
      },
      notes: ["idea"],
    });
    expect(names(month(index).things)).toEqual(["ship", "later"]);
  });

  it("reads a day's lines as the marks, then the events by their times", () => {
    const index = indexOf({
      tasks: { ship: { state: "todo", due: "2026-12-10" } },
      events: {
        late: { start: at("2026-12-10", 17) },
        early: { start: at("2026-12-10", 9) },
        holiday: { start: "2026-12-10" },
      },
      projects: { Launch: { state: "active", milestones: [{ name: "Beta closes", date: "2026-12-10" }], target: "2026-12-10" } },
    });
    expect(names(thingsOn(month(index).things, "2026-12-10"))).toEqual([
      "Beta closes, Launch",
      "Target, Launch",
      "holiday",
      "ship",
      "early",
      "late",
    ]);
  });

  it("keeps a project's marks only while Display's project and tag let its note through", () => {
    const index = indexOf({ projects: { Launch: { state: "active", target: "2026-12-10" } } });
    expect(month(index, () => false).things).toEqual([]);
    expect(month(index, (n) => n === "Launch").things).toHaveLength(1);
  });
});

describe("the placing of a week", () => {
  it("draws three lines of a day and counts the rest: five events are three and 2 more", () => {
    const events = Object.fromEntries([9, 10, 11, 12, 13].map((h) => [`e${h}`, { start: at("2026-12-04", h) }]));
    const row = rowOf(month(indexOf({ events })).things, WEEK1);
    expect(MONTH_LINES).toBe(3);
    expect(row.drawn.map((b) => [b[0], b[3]])).toEqual([
      ["e9", 0],
      ["e10", 1],
      ["e11", 2],
    ]);
    expect(row.more).toEqual([0, 0, 0, 0, 2, 0, 0]);
  });

  it("draws an event from Wednesday to Friday as one band, on the line above that days' own things", () => {
    const index = indexOf({
      events: {
        trip: { start: "2026-12-09", end: "2026-12-11" },
        standup: { start: at("2026-12-11", 9) },
      },
      projects: { Launch: { state: "active", milestones: [{ name: "Beta closes", date: "2026-12-09" }] } },
    });
    expect(rowOf(month(index).things, WEEK2).drawn).toEqual([
      ["trip", 2, 3, 0, false, false],
      ["Beta closes, Launch", 2, 1, 1, false, false],
      ["standup", 4, 1, 1, false, false],
    ]);
  });

  it("carries a band that crosses a week's end on into the next row, open at the cut ends", () => {
    const things = month(indexOf({ events: { trip: { start: "2026-12-05", end: "2026-12-08" } } })).things;
    expect(rowOf(things, WEEK1).drawn).toEqual([["trip", 5, 2, 0, false, true]]);
    expect(rowOf(things, WEEK2).drawn).toEqual([["trip", 0, 2, 0, true, false]]);
  });

  it("draws a timed event that crosses midnight as a band too", () => {
    const things = month(indexOf({ events: { night: { start: at("2026-12-09", 23), end: at("2026-12-10", 1) } } })).things;
    expect(rowOf(things, WEEK2).drawn).toEqual([["night", 2, 2, 0, false, false]]);
  });

  it("places bands first, the earlier start and then the longer on top, and counts a band it cannot draw on each day", () => {
    const index = indexOf({
      events: {
        d: { start: "2026-12-08", end: "2026-12-09" },
        b: { start: "2026-12-07", end: "2026-12-08" },
        a: { start: "2026-12-07", end: "2026-12-10" },
        c: { start: "2026-12-07", end: "2026-12-08" },
        one: { start: "2026-12-07" },
      },
    });
    const row = rowOf(month(index).things, WEEK2);
    expect(row.drawn.map((x) => [x[0], x[3]])).toEqual([
      ["a", 0],
      ["b", 1],
      ["c", 2],
    ]);
    /* `one` on Monday, `d` on Tuesday and Wednesday. */
    expect(row.more).toEqual([1, 1, 1, 0, 0, 0, 0]);
  });
});

describe("what a thing says", () => {
  it("names a task's date: Due, Overdue once passed and unfinished, Starts", () => {
    const index = indexOf({
      tasks: {
        coming: { state: "todo", due: "2026-12-08" },
        late: { state: "todo", due: "2026-12-01" },
        kept: { state: "done", due: "2026-12-02" },
        begins: { state: "todo", start: "2026-12-09" },
      },
    });
    const words = Object.fromEntries(month(index).items.map((i) => [i.name, dateWord(i, NOW.today)]));
    expect(words).toEqual({ coming: "Due", late: "Overdue", kept: "Due", begins: "Starts" });
  });

  it("calls an event over once its time has ended or its last day has passed, and never a task", () => {
    const index = indexOf({
      tasks: { late: { state: "todo", due: "2026-12-01" } },
      events: {
        morning: { start: at("2026-12-04", 9) },
        evening: { start: at("2026-12-04", 18) },
        yesterday: { start: "2026-12-03" },
        today: { start: "2026-12-04" },
      },
    });
    const noon = Date.parse(at("2026-12-04", 12));
    const over = month(index)
      .items.filter((i) => isOver(i, NOW.today, noon))
      .map((i) => i.name);
    expect(over.sort()).toEqual(["morning", "yesterday"]);
  });

  it("signs a phone's day with a square for a mark and a dot for an event, three at most", () => {
    const index = indexOf({
      tasks: { ship: { state: "todo", due: "2026-12-04" } },
      events: Object.fromEntries([9, 10, 11].map((h) => [`e${h}`, { start: at("2026-12-04", h) }])),
    });
    const { things } = month(index);
    expect(daySigns(things, "2026-12-04")).toEqual(["mark", "event", "event"]);
    expect(daySigns(things, "2026-12-05")).toEqual([]);
  });

  it("says what a week holds: how it is going, or how many are planned for one to come", () => {
    const tasks: Record<string, Task> = {
      a: { state: "done", week: "2026-W49" },
      b: { state: "todo", week: "2026-W49" },
      c: { state: "cancelled", week: "2026-W49" },
      d: { state: "todo", week: "2026-W50" },
      e: { state: "done", week: "2026-W48" },
    };
    const index = indexOf({ tasks });
    const weeks = calendarDays(index, "2026-11-23", "2026-12-20", NOW).weeks.map((w) => weekHolds(monthWeek(w, NOW)));
    expect(weeks).toEqual(["1 of 1 done", "1 of 2 done", "1 task", "No tasks yet"]);
    expect(weekHolds({ when: "this", planned: 0, done: 0 })).toBe("Nothing planned");
    expect(weekHolds({ when: "past", planned: 0, done: 0 })).toBe("No tasks");
    expect(weekHolds({ when: "coming", planned: 4 })).toBe("4 tasks");
  });
});
