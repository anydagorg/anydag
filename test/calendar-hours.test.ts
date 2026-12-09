import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  DEEPEST,
  HOURS_AT_LEAST,
  hoursNeeded,
  isOver,
  type Kept,
  nowOn,
  pickedOn,
  stackDay,
  stripOf,
  stripRows,
  STRIP_LINES,
} from "@/calendar/hours";
import { CAL_KINDS, type CalItem, type CalKind, daysFrom, itemsOf, layoutOf, LAYOUTS } from "@/calendar/model";
import { calendarDays, type RangeIndex } from "@/calendar/range";
import { currentZone, setZone } from "@/note/zone";

/**
 * The Hours layout's arithmetic (#743): the hours a range needs, one day's events stacked, the line of
 * now, what is over, and the strip. In one zone and at one fixed moment — Friday 4 December 2026,
 * 11:36 — with nothing drawn and no clock read.
 */

const WEEK = daysFrom("2026-11-30", "2026-12-06");
const TODAY = "2026-12-04";
const NOW = Date.parse("2026-12-04T11:36:00Z");

let zone = "";
beforeAll(() => {
  zone = currentZone();
  setZone("UTC");
});
afterAll(() => setZone(zone));

/** A listing of events, each `[start, end?]`, and of tasks. */
function index(events: Record<string, [string, string?]>, more: Partial<RangeIndex> = {}): RangeIndex {
  return {
    notes: [...Object.keys(events), ...Object.keys(more.tasks ?? {}), ...Object.keys(more.projects ?? {})],
    events: Object.fromEntries(Object.entries(events).map(([n, [start, end]]) => [n, { start, ...(end ? { end } : {}) }])),
    ...more,
  };
}

const items = (events: Record<string, [string, string?]>): CalItem[] =>
  itemsOf(index(events), new Set<CalKind>(CAL_KINDS), WEEK[0]!, WEEK[6]!);

/** An event on `day` from `from` to `to`, as `HH:MM`. */
const on = (from: string, to: string, day = TODAY): [string, string] => [`${day}T${from}:00Z`, `${day}T${to}:00Z`];

describe("the hours a range needs", () => {
  it("is 09:00 to 18:00 when there is no event", () => {
    expect(HOURS_AT_LEAST).toEqual({ from: 9, to: 18 });
    expect(hoursNeeded([], WEEK)).toEqual({ from: 9, to: 18 });
  });

  it("runs to 21:00 when the week's last event ends there", () => {
    const got = items({ lunch: on("13:00", "14:00", "2026-12-01"), dinner: on("19:30", "21:00", "2026-12-03") });
    expect(hoursNeeded(got, WEEK)).toEqual({ from: 9, to: 21 });
  });

  it("never narrows below 09:00 to 18:00, and widens to whole hours", () => {
    expect(hoursNeeded(items({ a: on("11:00", "11:30") }), WEEK)).toEqual({ from: 9, to: 18 });
    expect(hoursNeeded(items({ a: on("07:30", "08:00"), b: on("17:00", "18:15") }), WEEK)).toEqual({ from: 7, to: 19 });
  });

  it("takes only the days asked, and an event across midnight on each of its days", () => {
    const got = items({ late: ["2026-12-01T23:00:00Z", "2026-12-02T01:00:00Z"] });
    expect(hoursNeeded(got, ["2026-12-01"])).toEqual({ from: 9, to: 24 });
    expect(hoursNeeded(got, ["2026-12-02"])).toEqual({ from: 0, to: 18 });
    expect(hoursNeeded(got, ["2026-12-03"])).toEqual({ from: 9, to: 18 });
  });

  it("is not widened by an event all day, or a day long", () => {
    const got = items({ trip: ["2026-12-01", "2026-12-03"], long: ["2026-12-01T06:00:00Z", "2026-12-03T22:00:00Z"] });
    expect(hoursNeeded(got, WEEK)).toEqual({ from: 9, to: 18 });
  });
});

describe("events that overlap", () => {
  const span = { from: 9, to: 18 };
  /* One line of a name at about 600px over nine hours. */
  const LINE = 17;
  const placed = (events: Record<string, [string, string?]>, line = LINE) =>
    stackDay(items(events), TODAY, span, line).map((p) => [p.item.name, p.top, p.length, p.depth, p.col, p.of, p.room]);

  it("draws two at 10:00 and 10:30 one over the other, the later set in, the earlier's name above it", () => {
    expect(placed({ acme: on("10:00", "10:45"), globex: on("10:30", "11:15") })).toEqual([
      ["acme", 60, 45, 0, 0, 1, 30],
      ["globex", 90, 45, 1, 0, 1, 45],
    ]);
  });

  it("puts two that start too close to be stacked side by side, so both names show", () => {
    expect(placed({ a: on("10:00", "11:00"), b: on("10:00", "10:30"), c: on("10:10", "11:00") })).toEqual([
      ["a", 60, 60, 0, 0, 3, 60],
      ["b", 60, 30, 0, 1, 3, 30],
      ["c", 70, 50, 0, 2, 3, 50],
    ]);
    /* The same two half an hour apart on a short window with a long day, where a line is 50 minutes. */
    expect(placed({ acme: on("10:00", "10:45"), globex: on("10:30", "11:15") }, 50).map((p) => [p[3], p[4], p[5]])).toEqual([
      [0, 0, 2],
      [0, 1, 2],
    ]);
  });

  it("keeps events that do not overlap where they are, and sets one in over a long one again once it is free", () => {
    expect(
      placed({ all: on("09:00", "17:00"), b: on("10:00", "11:00"), c: on("14:00", "15:00"), d: on("17:00", "17:30") }).map(
        (p) => [p[0], p[3]],
      ),
    ).toEqual([
      ["all", 0],
      ["b", 1],
      ["c", 1],
      ["d", 0],
    ]);
  });

  it("sets a chain in only so far, then takes an indent nothing still going has", () => {
    const chain = Object.fromEntries(
      [0, 1, 2, 3, 4].map((i) => {
        const at = 10 * 60 + i * 30;
        const hm = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
        return [`e${i}`, on(hm(at), hm(at + 45))];
      }),
    );
    const depths = placed(chain).map((p) => p[3]);
    expect(depths).toEqual([0, 1, 2, 3, 0]);
    expect(Math.max(...(depths as number[]))).toBe(DEEPEST);
  });

  it("draws a short event a line tall, never below the last hour, and overlapping what that covers", () => {
    expect(placed({ end: on("17:55", "18:00") })).toEqual([["end", 523, 17, 0, 0, 1, 17]]);
    expect(placed({ a: on("10:00", "10:05"), b: on("10:20", "11:00") })).toEqual([
      ["a", 60, 17, 0, 0, 1, 17],
      ["b", 80, 40, 0, 0, 1, 40],
    ]);
  });
});

describe("the line of now", () => {
  const span = { from: 9, to: 18 };

  it("is on today, where the clock is", () => {
    expect(nowOn(TODAY, TODAY, NOW, span)).toBe(2 * 60 + 36);
    expect(WEEK.filter((d) => nowOn(d, TODAY, NOW, span) !== null)).toEqual([TODAY]);
  });

  it("is on no day of a week that does not hold today", () => {
    const next = daysFrom("2026-12-07", "2026-12-13");
    expect(next.map((d) => nowOn(d, TODAY, NOW, span))).toEqual(next.map(() => null));
  });

  it("is not drawn once the clock is outside the hours", () => {
    expect(nowOn(TODAY, TODAY, Date.parse("2026-12-04T08:59:00Z"), span)).toBeNull();
    expect(nowOn(TODAY, TODAY, Date.parse("2026-12-04T18:01:00Z"), span)).toBeNull();
    expect(nowOn(TODAY, TODAY, Date.parse("2026-12-04T18:00:00Z"), span)).toBe(9 * 60);
  });
});

describe("what is over", () => {
  const over = (events: Record<string, [string, string?]>) => items(events).map((i) => [i.name, isOver(i, TODAY, NOW)]);

  it("is a timed event once its end has come, and an all-day one once its last day has passed", () => {
    expect(
      over({ standup: on("09:00", "09:15"), brunch: on("11:00", "12:30"), trip: ["2026-12-01", "2026-12-03"], today: [TODAY] }),
    ).toEqual([
      ["trip", true],
      ["today", false],
      ["standup", true],
      ["brunch", false],
    ]);
  });
});

describe("the strip", () => {
  const listing = index(
    { trip: ["2026-12-01", "2026-12-02"], meeting: on("10:00", "11:00") },
    {
      tasks: {
        fix: { state: "todo", due: "2026-12-01" },
        room: { state: "done", day: "2026-12-03" },
        talk: { state: "in-progress", day: TODAY },
      },
      projects: { launch: { state: "active", milestones: [{ name: "Beta closes", date: "2026-12-02" }] } },
    },
  );
  const answer = calendarDays(listing, WEEK[0]!, WEEK[6]!, { today: TODAY, weekStart: 1, zone: "UTC" });
  const kept: Kept = { shown: new Set(CAL_KINDS), inScope: () => true, project: () => true };
  const said = (e: ReturnType<typeof stripOf>[number]) => [e.word, e.item?.name ?? e.project?.title, e.first, e.last, e.overdue];

  it("holds each mark once over its days, then the tasks picked for each day, and no timed event", () => {
    expect(stripOf(answer.days, kept).map(said)).toEqual([
      ["", "trip", "2026-12-01", "2026-12-02", false],
      ["Due", "fix", "2026-12-01", "2026-12-01", true],
      ["Milestone", "Beta closes, launch", "2026-12-02", "2026-12-02", false],
      ["", "room", "2026-12-03", "2026-12-03", false],
      ["", "talk", TODAY, TODAY, false],
    ]);
  });

  it("leaves out what Display and the filters leave out", () => {
    const none: Kept = { shown: new Set<CalKind>(["event"]), inScope: (n) => n !== "trip", project: () => false };
    expect(stripOf(answer.days, none)).toEqual([]);
  });

  it("packs into lines, a mark over days one bar, and past the last says how many more a day holds", () => {
    const one = stripRows(stripOf(answer.days, kept), WEEK);
    expect(one.more).toEqual([]);
    expect(one.bars.find((b) => b.item.item?.name === "trip")).toMatchObject({ col: 1, span: 2, lane: 0 });

    const busy = index(
      {},
      { tasks: Object.fromEntries([1, 2, 3, 4, 5, 6].map((i) => [`t${i}`, { state: "todo" as const, day: TODAY }])) },
    );
    const full = calendarDays(busy, WEEK[0]!, WEEK[6]!, { today: TODAY, weekStart: 1, zone: "UTC" });
    const rows = stripRows(stripOf(full.days, kept), WEEK);
    expect(rows.lines).toBe(STRIP_LINES);
    expect(rows.bars).toHaveLength(STRIP_LINES - 1);
    expect(rows.more).toEqual([0, 0, 0, 0, 3, 0, 0]);
  });

  it("gives a day's side its picked tasks and its notes, of the kinds shown", () => {
    const day = answer.days.find((d) => d.day === TODAY)!;
    expect(pickedOn(day, kept).tasks.map((t) => t.name)).toEqual(["talk"]);
    expect(pickedOn(day, { shown: new Set(), inScope: () => true })).toEqual({ day: TODAY, tasks: [], notes: [] });
  });
});

describe("the layout of a range", () => {
  it("is List or Hours for a week and for a day, List until somebody chooses", () => {
    expect(LAYOUTS).toEqual({ week: ["list", "hours"], day: ["list", "hours"] });
    expect([layoutOf(null), layoutOf("hours"), layoutOf("rows")]).toEqual(["list", "hours", "list"]);
  });
});
