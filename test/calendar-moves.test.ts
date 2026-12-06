/**
 * What the calendar's drags and the keys that move something mean (#747): the change each makes, the
 * words it says, what it refuses and why, and what the change writes into the file's own text.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { CalItem } from "../src/calendar/model";
import { eventOf, type NoteEvent } from "../src/note/event";
import { projectOf } from "../src/note/project";
import { taskOf, type Task } from "../src/note/task";
import { weekHolding } from "../src/note/week";
import { setZone } from "../src/note/zone";
import { CAL_KEYS } from "../src/ui/calendarKeys";
import {
  applyChange,
  calDrop,
  calKey,
  calToggle,
  isMove,
  taskIn,
  type CalHeld,
  type CalVerdict,
  type KeyAsk,
} from "../src/ui/calendarMoves";
import { TASK_KEYS } from "../src/ui/taskKeys";

const NOW = { today: "2026-12-02", weekStart: 1 };
const WEEK = weekHolding(NOW.today, 1);
const NEXT = weekHolding("2026-12-09", 1);
const APPLY = { weekStart: 1, stamp: "2026-12-02 10:00", zone: "UTC" };

beforeAll(() => setZone("UTC"));
afterAll(() => setZone(null));

const task = (over: Partial<Task> = {}): Task => ({ state: "todo", ...over }) as Task;

const event = (over: NoteEvent, item: Partial<CalItem> = {}): CalHeld => ({
  is: "event",
  item: {
    kind: "event",
    name: "call",
    title: "Call",
    first: over.start.slice(0, 10),
    last: over.start.slice(0, 10),
    allDay: over.start.length === 10,
    event: over,
    ...item,
  },
});

const timed = () => event({ start: "2026-12-03T09:00+00:00", end: "2026-12-03T10:00+00:00" });

const pick = (over: Partial<Task> = {}): CalHeld => ({
  is: "pick",
  name: "a",
  title: "A",
  day: "2026-12-03",
  task: task({ week: WEEK, day: "2026-12-03", ...over }),
});
const side = (over: Partial<Task> = {}): CalHeld => ({
  is: "side",
  name: "a",
  title: "A",
  week: WEEK,
  task: task({ week: WEEK, ...over }),
});
const dates = (over: Partial<Task>): CalHeld => ({
  is: "dates",
  item: {
    kind: "task",
    name: "d",
    title: "D",
    first: over.start ?? over.due!,
    last: over.due ?? over.start!,
    allDay: true,
    task: task(over),
    as: over.due ? "deadline" : undefined,
  },
});
const milestone: CalHeld = { is: "project", name: "launch", title: "Launch", milestone: "Beta", day: "2026-12-04" };

const ask = { now: NOW, from: "2026-12-03" };
const keys: KeyAsk = {
  now: NOW,
  day: "2026-12-03",
  hours: true,
  first: "2026-11-30",
  last: "2026-12-06",
  sideWeek: { week: WEEK, first: "2026-11-30" },
};

const change = (v: CalVerdict) => {
  if (!isMove(v)) throw new Error(v ? v.refused : "nothing");
  return v.change;
};
const lines = (v: CalVerdict) => {
  const c = change(v);
  if (c.kind !== "event") throw new Error(c.kind);
  return c.lines;
};
const refusal = (v: CalVerdict) => (v && !isMove(v) ? v.refused : undefined);

describe("an event dragged", () => {
  it("to another day keeps its time; back where it was is nothing", () => {
    expect(lines(calDrop(timed(), { at: "day", day: "2026-12-05" }, ask))).toEqual({
      start: "2026-12-05T09:00+00:00",
      end: "2026-12-05T10:00+00:00",
    });
    expect(calDrop(timed(), { at: "day", day: "2026-12-03" }, ask)).toBeNull();
  });

  it("in Hours takes the hour it is dropped on, to the quarter, from where it was held", () => {
    const at = { ...ask, fromMinute: 9 * 60 + 20 };
    expect(lines(calDrop(timed(), { at: "time", day: "2026-12-04", minute: 11 * 60 + 33 }, at)).start).toBe(
      "2026-12-04T11:15+00:00",
    );
    /* Carried less than half a quarter, it has not moved along the day. */
    expect(calDrop(timed(), { at: "time", day: "2026-12-03", minute: 9 * 60 + 25 }, at)).toBeNull();
    const odd = event({ start: "2026-12-03T09:10+00:00" });
    expect(lines(calDrop(odd, { at: "time", day: "2026-12-04", minute: 9 * 60 + 20 }, at))).toEqual({
      start: "2026-12-04T09:10+00:00",
      end: null,
    });
  });

  it("all day, dropped on an hour, is an hour from that quarter", () => {
    expect(lines(calDrop(event({ start: "2026-12-03" }), { at: "time", day: "2026-12-04", minute: 14 * 60 + 14 }, ask))).toEqual({
      start: "2026-12-04T14:00+00:00",
      end: "2026-12-04T15:00+00:00",
    });
  });

  it("by its lower edge changes its end, never before a quarter after its start", () => {
    const got = calDrop(timed(), { at: "pull", edge: "end", day: "2026-12-03", minute: 11 * 60 + 8 }, ask);
    expect(lines(got)).toEqual({ start: "2026-12-03T09:00+00:00", end: "2026-12-03T11:15+00:00" });
    expect(got).toMatchObject({ said: "Call now ends Thu, Dec 3, 11:15" });
    expect(lines(calDrop(timed(), { at: "pull", edge: "end", day: "2026-12-03", minute: 8 * 60 }, ask)).end).toBe(
      "2026-12-03T09:15+00:00",
    );
  });

  it("from another calendar, or kept and tied to one, is not moved by drag or by key", () => {
    const outside = event({ start: "2026-12-03" }, { outside: { calendar: "Work", read: null, id: "w", uid: "u" } });
    const tied = event({ start: "2026-12-03" }, { kept: { state: "same", calendar: "Work" } as CalItem["kept"] });
    for (const held of [outside, tied]) {
      expect(refusal(calDrop(held, { at: "day", day: "2026-12-05" }, ask))).toContain("Work");
      for (const key of ["earlier", "later", "quarterLater", "endLater"] as const)
        expect(refusal(calKey(held, key, keys))).toContain("Work");
    }
    const gone = event({ start: "2026-12-03" }, { kept: { state: "gone", calendar: "Work" } as CalItem["kept"] });
    expect(isMove(calKey(gone, "later", keys))).toBe(true);
  });

  it("is not planned for a week", () => {
    expect(refusal(calDrop(timed(), { at: "side", week: WEEK }, ask))).toContain("not planned for a week");
    expect(refusal(calDrop(timed(), { at: "week", week: NEXT }, ask))).toContain("not planned for a week");
  });
});

describe("a task dragged", () => {
  it("from the side to a day is picked for it, deciding one in Inbox", () => {
    expect(change(calDrop(side({ state: "inbox" }), { at: "day", day: "2026-12-04" }, ask))).toMatchObject({
      kind: "plan",
      name: "a",
      change: { day: "2026-12-04", state: "todo" },
    });
  });

  it("dropped on an hour takes the day and no hour", () => {
    const got = change(calDrop(side(), { at: "time", day: "2026-12-04", minute: 600 }, ask));
    expect(got).toMatchObject({ kind: "plan", change: { day: "2026-12-04" } });
    expect(Object.keys((got as { change: object }).change)).toEqual(["day"]);
  });

  it("from a day back to the side loses its day and keeps its week", () => {
    const got = calDrop(pick(), { at: "side", week: WEEK }, ask);
    expect(change(got)).toMatchObject({ change: { week: WEEK, day: null } });
    expect(got).toMatchObject({ said: "Put back with no day: A" });
    expect(calDrop(side(), { at: "side", week: WEEK }, ask)).toBeNull();
  });

  it("onto Next week, or a month's week, is planned for that week", () => {
    const got = calDrop(pick(), { at: "week", week: NEXT }, ask);
    expect(change(got)).toMatchObject({ change: { week: NEXT, day: null } });
    expect(got).toMatchObject({ said: "Planned for next week: A" });
    expect(refusal(calDrop(pick(), { at: "week", week: weekHolding("2026-11-18", 1) }, ask))).toContain("ended");
  });

  it("is not picked for a day that has gone, and a finished one is reopened first", () => {
    expect(refusal(calDrop(side(), { at: "day", day: "2026-12-01" }, ask))).toContain("a day that has gone");
    expect(refusal(calDrop(side({ state: "done" }), { at: "day", day: "2026-12-04" }, ask))).toContain("reopen it first");
  });

  it("by its deadline changes the due date, keeping the span from its start", () => {
    expect(change(calDrop(dates({ due: "2026-12-03" }), { at: "day", day: "2026-12-05" }, ask))).toMatchObject({
      kind: "dates",
      dates: { due: "2026-12-05" },
    });
    const span = calDrop(dates({ start: "2026-12-01", due: "2026-12-03" }), { at: "day", day: "2026-12-04" }, ask);
    expect(change(span)).toMatchObject({ dates: { start: "2026-12-02", due: "2026-12-04" } });
    expect(span).toMatchObject({ said: "D: due Fri, Dec 4" });
  });
});

describe("a project's date dragged", () => {
  it("changes the project's date to that day; a week takes none", () => {
    expect(change(calDrop(milestone, { at: "day", day: "2026-12-08" }, ask))).toEqual({
      kind: "project",
      name: "launch",
      milestone: "Beta",
      from: "2026-12-04",
      to: "2026-12-08",
    });
    expect(refusal(calDrop(milestone, { at: "week", week: NEXT }, ask))).toContain("a day");
    expect(calDrop(milestone, { at: "day", day: "2026-12-04" }, ask)).toBeNull();
  });
});

describe("the keys that move", () => {
  it("Shift with an arrow moves anything a day", () => {
    expect(lines(calKey(timed(), "later", keys)).start).toBe("2026-12-04T09:00+00:00");
    expect(change(calKey(dates({ due: "2026-12-03" }), "earlier", keys))).toMatchObject({ dates: { due: "2026-12-02" } });
    expect(change(calKey(milestone, "later", keys))).toMatchObject({ to: "2026-12-05" });
    expect(change(calKey(pick(), "later", keys))).toMatchObject({ change: { day: "2026-12-04" } });
  });

  it("takes a pick back to the side before today, and gives a side task the week's first day to come", () => {
    const today = { is: "pick", name: "a", title: "A", day: NOW.today, task: task({ week: WEEK, day: NOW.today }) } as const;
    expect(change(calKey(today, "earlier", keys))).toMatchObject({ change: { week: WEEK, day: null } });
    expect(change(calKey(side(), "later", keys))).toMatchObject({ change: { day: NOW.today } });
    const later: KeyAsk = { ...keys, sideWeek: { week: NEXT, first: "2026-12-07" } };
    expect(change(calKey(side({ week: NEXT }), "later", later))).toMatchObject({ change: { day: "2026-12-07" } });
    expect(refusal(calKey(side(), "earlier", keys))).toContain("no day yet");
  });

  it("moves an event a quarter in Hours, and with Alt its end", () => {
    expect(lines(calKey(timed(), "quarterEarlier", keys))).toEqual({
      start: "2026-12-03T08:45+00:00",
      end: "2026-12-03T09:45+00:00",
    });
    expect(lines(calKey(timed(), "endLater", keys))).toEqual({ start: "2026-12-03T09:00+00:00", end: "2026-12-03T10:15+00:00" });
    const short = event({ start: "2026-12-03T09:00+00:00", end: "2026-12-03T09:15+00:00" });
    expect(refusal(calKey(short, "endEarlier", keys))).toContain("at least a quarter");
    expect(refusal(calKey(timed(), "quarterLater", { ...keys, hours: false }))).toContain("Hours");
    expect(refusal(calKey(event({ start: "2026-12-03" }), "quarterLater", keys))).toContain("no hour");
  });

  it("answers no quarter on a task: it has no hour", () => {
    expect(calKey(pick(), "quarterLater", keys)).toBeNull();
    expect(calKey(dates({ due: "2026-12-03" }), "endLater", keys)).toBeNull();
  });

  it("W and T mean on a task here what they mean in Tasks", () => {
    expect(change(calToggle(side(), "today", NOW))).toMatchObject({ change: { day: NOW.today } });
    expect(change(calToggle(dates({ due: "2026-12-03" }), "week", NOW))).toMatchObject({ change: { week: WEEK } });
    expect(calToggle(timed(), "week", NOW)).toBeNull();
    expect(taskIn(milestone)).toBeUndefined();
  });

  it("takes no key a task already answers for something else", () => {
    const caps = (cap: string) => cap.split(" ").filter((c) => c.length === 1);
    const mine = Object.values(CAL_KEYS).flatMap((k) => caps(k.cap));
    /* The walk is the same key in both; a board's arrows (#732) are the cards', where no calendar is. */
    const tasks = Object.entries(TASK_KEYS).flatMap(([id, k]) => (id === "walk" || id === "across" ? [] : caps(k.cap)));
    expect(mine.filter((c) => tasks.includes(c))).toEqual([]);
  });
});

describe("a change in the file", () => {
  const file = (front: string) => `---\n${front}\n---\n\nBody.\n`;

  it("writes an event's two lines and nothing else, and refuses a file that has moved on", () => {
    const text = file("kind: event\nstart: 2026-12-03T09:00+00:00\nend: 2026-12-03T10:00+00:00 # booked\nwhere: Room 2");
    const c = change(calDrop(timed(), { at: "day", day: "2026-12-05" }, ask));
    const got = applyChange(text, c, APPLY)!;
    expect(eventOf(got)).toMatchObject({ start: "2026-12-05T09:00+00:00", end: "2026-12-05T10:00+00:00", where: "Room 2" });
    expect(got).toContain("Body.");
    expect(applyChange(got, c, APPLY)).toBeNull();
  });

  it("gives a task its day and its week, with the log's line for the state", () => {
    const text = file(`kind: task\nstate: inbox\nweek: ${WEEK}`);
    const got = applyChange(text, change(calDrop(side({ state: "inbox" }), { at: "day", day: "2026-12-04" }, ask)), APPLY)!;
    expect(taskOf(got)).toMatchObject({ state: "todo", week: WEEK, day: "2026-12-04" });
    expect(got).toContain("2026-12-02 10:00");
    expect(got).toContain("Inbox to Todo");
  });

  it("takes a task's day off and leaves its week", () => {
    const text = file(`kind: task\nstate: todo\nweek: ${WEEK}\nday: 2026-12-03`);
    const got = applyChange(text, change(calDrop(pick(), { at: "side", week: WEEK }, ask)), APPLY)!;
    expect(taskOf(got)).toMatchObject({ week: WEEK });
    expect(taskOf(got)!.day).toBeUndefined();
  });

  it("moves one milestone's date, the others and the target as they were", () => {
    const text = file("kind: project\ntarget: 2026-12-20\nmilestones:\n  - Beta, 2026-12-04\n  - Launch, 2026-12-18");
    const c = change(calDrop(milestone, { at: "day", day: "2026-12-08" }, ask));
    const got = applyChange(text, c, APPLY)!;
    expect(got).toBe(text.replace("Beta, 2026-12-04", "Beta, 2026-12-08"));
    expect(applyChange(got, c, APPLY)).toBeNull();
    const target = change(
      calDrop({ is: "project", name: "launch", title: "Launch", day: "2026-12-20" }, { at: "day", day: "2026-12-21" }, ask),
    );
    expect(projectOf(applyChange(text, target, APPLY)!)!.target).toBe("2026-12-21");
  });

  it("moves a whole series as its occurrence was moved", () => {
    const series: NoteEvent = {
      start: "2026-12-01T09:00+00:00",
      end: "2026-12-01T10:00+00:00",
      repeat: "daily",
      skip: ["2026-12-02"],
    };
    const held = event({ start: "2026-12-03T09:00+00:00", end: "2026-12-03T10:00+00:00" }, { series, occurrence: "2026-12-03" });
    const text = file(
      "kind: event\nstart: 2026-12-01T09:00+00:00\nend: 2026-12-01T10:00+00:00\nrepeat: daily\nskip: [2026-12-02]",
    );
    const got = applyChange(text, change(calKey(held, "later", keys)), APPLY)!;
    expect(eventOf(got)).toMatchObject({ start: "2026-12-02T09:00+00:00", repeat: "daily", skip: ["2026-12-03"] });
  });
});
