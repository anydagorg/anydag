/**
 * What a day, a week or a month holds (#740): `src/calendar/range.ts`'s answer, worked out from an
 * index with today, the week's first day and the zone handed in — a fake clock, so nothing here
 * reads the time — and `src/calendar/bridge.ts`, which draws today's calendar from it and must lose
 * nothing `itemsOf` drew from the listing.
 *
 * 2026-12-01 is a Tuesday: 2026-W49 is Monday 30 November to Sunday 6 December with Monday weeks,
 * Sunday 29 November to Saturday 5 December with Sunday weeks.
 */
import { afterEach, describe, expect, it } from "vitest";

import { itemsOfDays } from "../src/calendar/bridge";
import { CAL_KINDS, itemsOf, type Listing } from "../src/calendar/model";
import {
  calendarDays,
  calendarRange,
  type DayHolds,
  type RangeIndex,
  type RangeNow,
  rangeDays,
  weekPlan,
} from "../src/calendar/range";
import type { NoteEvent } from "../src/note/event";
import type { Project } from "../src/note/project";
import type { Task } from "../src/note/task";
import { setZone } from "../src/note/zone";

const MONDAY = 1;
const SUNDAY = 0;

/** A day at noon UTC, as the index's `created` says when a note was made. */
const madeOn = (day: string) => `${day}T12:00:00.000Z`;

function indexOf(parts: {
  tasks?: Record<string, Task>;
  events?: Record<string, NoteEvent>;
  projects?: Record<string, Project>;
  notes?: Record<string, string>;
  titles?: Record<string, string>;
  templates?: string | null;
  outside?: RangeIndex["outside"];
}): RangeIndex {
  const names = [
    ...Object.keys(parts.tasks ?? {}),
    ...Object.keys(parts.events ?? {}),
    ...Object.keys(parts.projects ?? {}),
    ...Object.keys(parts.notes ?? {}),
  ];
  const created: Record<string, string> = {};
  for (const [name, day] of Object.entries(parts.notes ?? {})) created[name] = madeOn(day);
  return {
    notes: names,
    titles: parts.titles ?? {},
    tasks: parts.tasks ?? {},
    events: parts.events ?? {},
    projects: parts.projects ?? {},
    created,
    templates: parts.templates ?? null,
    outside: parts.outside ?? [],
  };
}

const at = (today: string, weekStart = MONDAY, zone = "UTC"): RangeNow => ({ today, weekStart, zone });
const dayOf = (answer: { days: DayHolds[] }, day: string): DayHolds => answer.days.find((d) => d.day === day)!;

describe("a week's tasks", () => {
  it("a task with this week and no day is in the week's no-day list and on no day", () => {
    const index = indexOf({ tasks: { Ship: { state: "todo", week: "2026-W49" } }, titles: { Ship: "Ship it" } });
    const got = calendarRange(index, { range: "week", date: "2026-12-01" }, at("2026-12-01"));
    expect(got.week!.noDay.map((t) => [t.name, t.title])).toEqual([["Ship", "Ship it"]]);
    expect(got.days.flatMap((d) => d.tasks)).toEqual([]);
    expect(got.week!.planned).toBe(1);
  });

  it("a task picked for a day is on that day; finished, it stays there once the day has passed", () => {
    const index = indexOf({
      tasks: {
        Done: { state: "done", week: "2026-W49", day: "2026-11-30" },
        Left: { state: "todo", week: "2026-W49", day: "2026-11-30" },
        Later: { state: "todo", week: "2026-W49", day: "2026-12-03" },
      },
    });
    const got = calendarRange(index, { range: "week", date: "2026-12-01" }, at("2026-12-01"));
    expect(dayOf(got, "2026-11-30").tasks.map((t) => t.name)).toEqual(["Done"]);
    expect(dayOf(got, "2026-12-03").tasks.map((t) => t.name)).toEqual(["Later"]);
    /* Not finished and its day past: back to the week's side, as *Left this week*. */
    expect(got.week!.noDay.map((t) => [t.name, t.plan])).toEqual([["Left", { left: true }]]);
    expect([got.week!.planned, got.week!.done]).toEqual([3, 1]);
  });

  it("the week's counts are weekPlan's, the function This week in Tasks calls", () => {
    const index = indexOf({
      tasks: {
        A: { state: "done", week: "2026-W49", day: "2026-11-30" },
        B: { state: "todo", week: "2026-W49" },
        C: { state: "cancelled", week: "2026-W49" },
        D: { state: "in-progress", week: "2026-W48" },
        E: { state: "todo", week: "2026-W50" },
      },
    });
    const now = at("2026-12-01");
    const plan = weekPlan(index, "2026-W49", now);
    const got = calendarRange(index, { range: "week", date: "2026-12-01" }, now);
    const { tasks: _all, ...side } = plan;
    expect(got.week).toEqual({ ...side, waiting: 0 });
    /* D was planned for last week and is not finished: carried into this one, with no day here. */
    expect(plan.tasks.map((t) => t.name)).toEqual(["D", "A", "B", "C"]);
    expect([plan.planned, plan.done]).toEqual([3, 1]);
    expect(plan.noDay.map((t) => t.name)).toEqual(["D", "B", "C"]);
  });

  it("says how many tasks wait in Todo for a week, and what next week already holds", () => {
    const index = indexOf({
      tasks: {
        Waiting: { state: "todo" },
        Also: { state: "todo" },
        Inbox: { state: "inbox" },
        Planned: { state: "todo", week: "2026-W50" },
        Due: { state: "todo", due: "2026-12-09" },
      },
      projects: { Launch: { state: "active", milestones: [{ name: "Beta closes", date: "2026-12-09" }] } },
    });
    const got = calendarRange(index, { range: "week", date: "2026-12-01" }, at("2026-12-01"));
    expect(got.week!.waiting).toBe(3);
    expect(got.next!.week).toBe("2026-W50");
    expect(got.next!.tasks).toBe(1);
    expect(got.next!.marks.map((m) => [m.kind, m.title, m.first])).toEqual([
      ["milestone", "Launch", "2026-12-09"],
      ["deadline", "Due", "2026-12-09"],
    ]);
  });
});

describe("a day's marks", () => {
  const index = indexOf({ tasks: { Pay: { state: "todo", due: "2026-12-01" } }, titles: { Pay: "Pay the rent" } });

  it("a deadline on Tuesday, not finished, is a mark on Tuesday that says Overdue from Wednesday", () => {
    const tuesday = calendarRange(index, { range: "week", date: "2026-12-01" }, at("2026-12-01"));
    const mark = dayOf(tuesday, "2026-12-01").marks[0]!;
    expect(mark).toMatchObject({ kind: "deadline", name: "Pay", title: "Pay the rent", due: "2026-12-01", overdue: false });
    expect(tuesday.days.filter((d) => d.marks.length).map((d) => d.day)).toEqual(["2026-12-01"]);
    const wednesday = calendarRange(index, { range: "week", date: "2026-12-01" }, at("2026-12-02"));
    expect(dayOf(wednesday, "2026-12-01").marks[0]).toMatchObject({ kind: "deadline", overdue: true });
  });

  it("a finished task's deadline is never overdue", () => {
    const done = indexOf({ tasks: { Pay: { state: "done", due: "2026-12-01" } } });
    const got = calendarRange(done, { range: "day", date: "2026-12-01" }, at("2026-12-09"));
    expect(got.days[0]!.marks[0]).toMatchObject({ kind: "deadline", overdue: false });
  });

  it("is told today in the vault's zone: Tuesday is over in Tokyo before it is in New York", () => {
    /* 2026-12-01T20:00Z is Wednesday in Tokyo and still Tuesday in New York: the caller says which. */
    const ms = Date.parse("2026-12-01T20:00:00Z");
    const tokyo = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo" }).format(ms);
    const york = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(ms);
    expect([tokyo, york]).toEqual(["2026-12-02", "2026-12-01"]);
    const overdue = (today: string) =>
      (calendarRange(index, { range: "day", date: "2026-12-01" }, at(today)).days[0]!.marks[0] as { overdue: boolean }).overdue;
    expect([overdue(tokyo), overdue(york)]).toEqual([true, false]);
  });

  it("a project's milestone and target are marks on their days, saying the project's name", () => {
    const projects = indexOf({
      projects: {
        "Projects/launch": { state: "active", target: "2026-12-04", milestones: [{ name: "Beta closes", date: "2026-12-02" }] },
      },
      titles: { "Projects/launch": "Launch" },
    });
    const got = calendarRange(projects, { range: "week", date: "2026-12-01" }, at("2026-12-01"));
    expect(dayOf(got, "2026-12-02").marks).toEqual([
      {
        kind: "milestone",
        name: "Projects/launch",
        title: "Launch",
        first: "2026-12-02",
        last: "2026-12-02",
        milestone: "Beta closes",
      },
    ]);
    expect(dayOf(got, "2026-12-04").marks).toEqual([
      { kind: "target", name: "Projects/launch", title: "Launch", first: "2026-12-04", last: "2026-12-04" },
    ]);
  });

  it("an event all day, or across days, is one mark on each of its days; a timed one is an event", () => {
    const got = calendarRange(
      indexOf({
        events: {
          Trip: { start: "2026-11-30", end: "2026-12-02" },
          Call: { start: "2026-12-01T09:00Z", end: "2026-12-01T10:00Z" },
          Early: { start: "2026-12-01T07:00Z" },
        },
      }),
      { range: "week", date: "2026-12-01" },
      at("2026-12-01"),
    );
    for (const day of ["2026-11-30", "2026-12-01", "2026-12-02"])
      expect(dayOf(got, day).marks.map((m) => [m.kind, m.name, m.first, m.last])).toEqual([
        ["event", "Trip", "2026-11-30", "2026-12-02"],
      ]);
    expect(dayOf(got, "2026-12-03").marks).toEqual([]);
    /* In the order of their times, an event with no end an hour long; each from the vault. */
    expect(dayOf(got, "2026-12-01").events.map((e) => [e.name, e.at!.end - e.at!.start, e.outside])).toEqual([
      ["Early", 3_600_000, undefined],
      ["Call", 3_600_000, undefined],
    ]);
  });

  it("an event from another calendar says where it is from", () => {
    const got = calendarRange(
      indexOf({
        outside: [
          {
            id: "abc",
            uid: "u1",
            title: "Standup",
            calendar: "Work",
            read: "2026-12-01T08:00:00Z",
            event: { start: "2026-12-01T09:30Z", end: "2026-12-01T09:45Z" },
          },
        ],
      }),
      { range: "day", date: "2026-12-01" },
      at("2026-12-01"),
    );
    expect(got.days[0]!.events).toEqual([
      expect.objectContaining({
        name: "outside:abc:u1:2026-12-01T09:30Z",
        title: "Standup",
        outside: { calendar: "Work", read: "2026-12-01T08:00:00Z", id: "abc", uid: "u1" },
      }),
    ]);
  });

  it("a file kept from an outside event is one row with it, and drawn at its time now when it moved (#739)", () => {
    const standup = {
      id: "abc",
      uid: "u1",
      title: "Standup",
      calendar: "Work",
      read: "2026-12-01T08:00:00Z",
      event: { start: "2026-12-01T10:00Z", end: "2026-12-01T10:15Z" },
    };
    const index = indexOf({
      events: { standup: { start: "2026-12-01T09:30Z", end: "2026-12-01T09:45Z", from: "Work", uid: "u1" } },
      outside: [standup],
    });
    const tie = { state: "here" as const, event: { title: "Standup", start: "2026-12-01T10:00Z", end: "2026-12-01T10:15Z" } };
    const got = calendarRange(
      { ...index, ties: new Map([[JSON.stringify(["Work", "u1"]), tie]]) },
      { range: "day", date: "2026-12-01" },
      at("2026-12-01"),
    );
    const now = { start: "2026-12-01T10:00Z", end: "2026-12-01T10:15Z" };
    expect(got.days[0]!.events).toEqual([
      expect.objectContaining({
        name: "standup",
        event: expect.objectContaining(now),
        kept: { state: "moved", calendar: "Work", now },
      }),
    ]);
    /* With no tie answered, the file is a plain event at its own time, and the outside one is drawn too. */
    const plain = calendarRange(index, { range: "day", date: "2026-12-01" }, at("2026-12-01"));
    expect(plain.days[0]!.events.map((e) => [e.name, e.event.start, e.kept])).toEqual([
      ["standup", "2026-12-01T09:30Z", undefined],
      ["outside:abc:u1:2026-12-01T10:00Z", "2026-12-01T10:00Z", undefined],
    ]);
  });
});

describe("a day's notes", () => {
  it("a day with three notes made on it says 3, and the count leads to their list", () => {
    const index = indexOf({
      notes: { b: "2026-12-01", a: "2026-12-01", c: "2026-12-01", other: "2026-12-02" },
      titles: { a: "Alpha", b: "Beta", c: "Gamma" },
      tasks: { Task: { state: "todo" } },
    });
    const got = calendarRange(index, { range: "day", date: "2026-12-01" }, at("2026-12-01"));
    expect(got.days[0]!.notes).toEqual({
      count: 3,
      list: [
        { name: "a", title: "Alpha" },
        { name: "b", title: "Beta" },
        { name: "c", title: "Gamma" },
      ],
    });
    /* A note is never a row among the plans. */
    expect(got.days[0]!.tasks).toEqual([]);
    expect(got.days[0]!.marks).toEqual([]);
  });

  it("a note made late at night is on the day it was made where the vault is", () => {
    const index = { ...indexOf({ notes: { n: "2026-12-01" } }), created: { n: "2026-12-01T23:30:00.000Z" } };
    expect(
      calendarRange(index, { range: "day", date: "2026-12-02" }, at("2026-12-02", MONDAY, "Europe/Paris")).days[0]!.notes.count,
    ).toBe(1);
    expect(calendarRange(index, { range: "day", date: "2026-12-01" }, at("2026-12-02", MONDAY, "UTC")).days[0]!.notes.count).toBe(
      1,
    );
  });

  it("leaves templates out of everything", () => {
    const index = indexOf({
      notes: { "Templates/daily": "2026-12-01" },
      tasks: { "Templates/task": { state: "todo", week: "2026-W49", due: "2026-12-01" } },
      templates: "Templates",
    });
    const got = calendarRange(index, { range: "week", date: "2026-12-01" }, at("2026-12-01"));
    expect(got.days.every((d) => !d.marks.length && !d.notes.count && !d.tasks.length)).toBe(true);
    expect(got.week!.noDay).toEqual([]);
  });
});

describe("a month", () => {
  const index = indexOf({
    tasks: {
      Picked: { state: "done", week: "2026-W49", day: "2026-12-01" },
      Open: { state: "todo", week: "2026-W49", day: "2026-12-03" },
      Next: { state: "todo", week: "2026-W50", day: "2026-12-08" },
      Past: { state: "done", week: "2026-W48" },
      Due: { state: "todo", due: "2026-12-15" },
    },
    events: { Party: { start: "2026-12-12T19:00Z" } },
  });

  it("holds no picked task on any day, and a count on each week", () => {
    const got = calendarRange(index, { range: "month", date: "2026-12-10" }, at("2026-12-02"));
    expect([got.first, got.last]).toEqual(["2026-11-30", "2027-01-03"]);
    expect(got.days).toHaveLength(35);
    expect(got.days.flatMap((d) => d.tasks)).toEqual([]);
    expect(dayOf(got, "2026-12-15").marks.map((m) => m.name)).toEqual(["Due"]);
    expect(dayOf(got, "2026-12-12").events.map((e) => e.name)).toEqual(["Party"]);
    expect(got.week).toBeUndefined();
    expect(got.weeks!.map((w) => [w.week, w.when, w.planned, w.done])).toEqual([
      ["2026-W49", "this", 2, 1],
      ["2026-W50", "coming", 1, undefined],
      ["2026-W51", "coming", 0, undefined],
      ["2026-W52", "coming", 0, undefined],
      ["2026-W53", "coming", 0, undefined],
    ]);
  });

  it("says how a past week went", () => {
    const got = calendarRange(index, { range: "month", date: "2026-11-10" }, at("2026-12-02"));
    const w48 = got.weeks!.find((w) => w.week === "2026-W48")!;
    expect([w48.when, w48.planned, w48.done]).toEqual(["past", 1, 1]);
  });
});

describe("weeks start on", () => {
  it("changing it changes which days the week holds", () => {
    const index = indexOf({ events: { Sunday29: { start: "2026-11-29" }, Sunday6: { start: "2026-12-06" } } });
    const monday = calendarRange(index, { range: "week", date: "2026-12-01" }, at("2026-12-01", MONDAY));
    const sunday = calendarRange(index, { range: "week", date: "2026-12-01" }, at("2026-12-01", SUNDAY));
    expect([monday.first, monday.last]).toEqual(["2026-11-30", "2026-12-06"]);
    expect([sunday.first, sunday.last]).toEqual(["2026-11-29", "2026-12-05"]);
    expect(monday.days.flatMap((d) => d.marks.map((m) => m.name))).toEqual(["Sunday6"]);
    expect(sunday.days.flatMap((d) => d.marks.map((m) => m.name))).toEqual(["Sunday29"]);
    /* The label is the same either way: only the days change. */
    expect([monday.week!.week, sunday.week!.week]).toEqual(["2026-W49", "2026-W49"]);
  });

  it("a month's grid follows it too", () => {
    expect(rangeDays("month", "2026-12-10", MONDAY)).toEqual({ first: "2026-11-30", last: "2027-01-03" });
    expect(rangeDays("month", "2026-12-10", SUNDAY)).toEqual({ first: "2026-11-29", last: "2027-01-02" });
  });
});

describe("an event that repeats", () => {
  it("is its occurrences over the days asked, from one series", () => {
    const review: NoteEvent = { start: "2026-11-02T17:30Z", end: "2026-11-02T18:00Z", repeat: "weekly", skip: ["2026-12-14"] };
    const got = calendarRange(indexOf({ events: { Review: review } }), { range: "month", date: "2026-12-10" }, at("2026-12-02"));
    const on = got.days.filter((d) => d.events.length).map((d) => [d.day, d.events[0]!.occurrence, d.events[0]!.name]);
    expect(on).toEqual([
      ["2026-11-30", "2026-11-30", "Review"],
      ["2026-12-07", "2026-12-07", "Review"],
      ["2026-12-21", "2026-12-21", "Review"],
      ["2026-12-28", "2026-12-28", "Review"],
    ]);
    expect(got.days.find((d) => d.day === "2026-12-07")!.events[0]!.series).toEqual(review);
  });

  it("keeps its wall clock in the vault's zone across a week with a clock change", () => {
    /* Europe/Paris leaves summer time on Sunday 25 October 2026: nine o'clock stays nine o'clock. */
    const daily: NoteEvent = { start: "2026-10-19T09:00+02:00", end: "2026-10-19T09:30+02:00", repeat: "daily" };
    const paris = at("2026-10-21", MONDAY, "Europe/Paris");
    const got = calendarRange(indexOf({ events: { Standup: daily } }), { range: "week", date: "2026-10-21" }, paris);
    expect(got.days.map((d) => d.day)).toEqual([
      "2026-10-19",
      "2026-10-20",
      "2026-10-21",
      "2026-10-22",
      "2026-10-23",
      "2026-10-24",
      "2026-10-25",
    ]);
    const clock = (ms: number) =>
      new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" }).format(ms);
    expect(got.days.map((d) => clock(d.events[0]!.at!.start))).toEqual(Array(7).fill("09:00"));
    /* The Sunday is a 25-hour day, so 09:00 there is an hour later in UTC than on the Saturday. */
    expect(got.days[6]!.events[0]!.event.start).toBe("2026-10-25T09:00+01:00");
  });

  it("an event across midnight is on both of its days", () => {
    const got = calendarRange(
      indexOf({ events: { Late: { start: "2026-12-01T23:30Z", end: "2026-12-02T00:30Z" } } }),
      { range: "week", date: "2026-12-01" },
      at("2026-12-01"),
    );
    expect(got.days.filter((d) => d.events.length).map((d) => d.day)).toEqual(["2026-12-01", "2026-12-02"]);
  });
});

describe("today's calendar, drawn from the answer", () => {
  afterEach(() => setZone(null));

  const listing: Listing = {
    notes: ["ship", "pay", "left", "done", "trip", "call", "review", "idea", "launch", "old"],
    titles: { ship: "Ship it", pay: "Pay", trip: "Trip", idea: "An idea", launch: "Launch" },
    tasks: {
      ship: { state: "in-progress", start: "2026-11-27", due: "2026-12-02", week: "2026-W49", day: "2026-12-03" },
      pay: { state: "todo", due: "2026-12-09" },
      left: { state: "todo", week: "2026-W49", day: "2026-11-30" },
      done: { state: "done", week: "2026-W49", day: "2026-11-30" },
      old: { state: "todo", start: "2026-12-04" },
    },
    events: {
      trip: { start: "2026-11-28", end: "2026-12-01" },
      call: { start: "2026-12-01T09:00Z", end: "2026-12-01T10:00Z", where: "https://meet.example.com/a" },
      review: { start: "2026-11-02T17:30Z", end: "2026-11-02T18:00Z", repeat: "weekly" },
    },
    created: { idea: madeOn("2026-12-02"), launch: madeOn("2026-12-01") },
    outside: [{ id: "abc", uid: "u1", title: "Standup", calendar: "Work", read: null, event: { start: "2026-12-02T09:30Z" } }],
  };
  const all = new Set(CAL_KINDS);

  it.each([
    ["a week", "2026-11-30", "2026-12-06"],
    ["a run of days across two weeks", "2026-12-03", "2026-12-09"],
    ["a month's grid", "2026-11-30", "2027-01-03"],
  ])("loses nothing itemsOf drew from the listing: %s", (_, first, last) => {
    setZone("UTC");
    const answer = calendarDays({ ...listing, projects: { launch: { state: "active" } } }, first, last, at("2026-12-02"));
    expect(itemsOfDays(answer, all, first, last)).toEqual(itemsOf(listing, all, first, last));
  });

  it("keeps what is switched off and what a filter leaves out, out", () => {
    setZone("UTC");
    const answer = calendarDays(listing, "2026-11-30", "2026-12-06", at("2026-12-02"));
    const shown = new Set(["event"] as const);
    const keep = (name: string) => name !== "call";
    expect(itemsOfDays(answer, shown, "2026-11-30", "2026-12-06", keep)).toEqual(
      itemsOf(listing, shown, "2026-11-30", "2026-12-06", keep),
    );
  });
});
