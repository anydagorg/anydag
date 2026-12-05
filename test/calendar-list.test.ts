/**
 * A day as a list, and a week as seven of them (#742): `src/calendar/list.ts` over the range
 * answer's days, with today, the moment and the zone handed in — nothing here reads the time.
 *
 * 2026-12-08 is a Tuesday, in 2026-W50: Monday 7 to Sunday 13 December.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { dayList, emptyWords, notesWords, WEEK_COLUMN_MIN, weekShape, type DayList, type ListAsk } from "../src/calendar/list";
import { CAL_KINDS, type CalKind } from "../src/calendar/model";
import { calendarDays, type RangeIndex } from "../src/calendar/range";
import type { NoteEvent } from "../src/note/event";
import type { Project } from "../src/note/project";
import type { Task } from "../src/note/task";
import { setZone } from "../src/note/zone";

const TODAY = "2026-12-08";
const NOW = Date.parse("2026-12-08T11:00:00Z");

beforeEach(() => setZone("UTC"));
afterEach(() => setZone(null));

function indexOf(parts: {
  tasks?: Record<string, Task>;
  events?: Record<string, NoteEvent>;
  projects?: Record<string, Project>;
  made?: Record<string, string>;
  titles?: Record<string, string>;
  outside?: RangeIndex["outside"];
}): RangeIndex {
  const created: Record<string, string> = {};
  for (const [name, day] of Object.entries(parts.made ?? {})) created[name] = `${day}T12:00:00.000Z`;
  return {
    notes: [parts.tasks, parts.events, parts.projects, parts.made].flatMap((r) => Object.keys(r ?? {})),
    titles: parts.titles ?? {},
    tasks: parts.tasks ?? {},
    events: parts.events ?? {},
    projects: parts.projects ?? {},
    created,
    outside: parts.outside ?? [],
  };
}

function listed(index: RangeIndex, day: string, ask: Partial<ListAsk> = {}): DayList {
  const answer = calendarDays(index, day, day, { today: TODAY, weekStart: 1, zone: "UTC" });
  return dayList(answer.days[0]!, {
    today: TODAY,
    now: NOW,
    shown: new Set(CAL_KINDS),
    inScope: () => true,
    project: () => true,
    projectOf: () => undefined,
    ...ask,
  });
}

const timed = (start: string, end: string, day = TODAY): NoteEvent => ({ start: `${day}T${start}Z`, end: `${day}T${end}Z` });
const names = (rows: DayList["marks"]) => rows.map((r) => r.name);

describe("the shape of a week", () => {
  it("is seven columns while each has about 120 pixels, and its days down the page under that", () => {
    expect(WEEK_COLUMN_MIN).toBe(120);
    expect(weekShape(840)).toBe("columns");
    expect(weekShape(839)).toBe("bands");
    expect(weekShape(366)).toBe("bands");
  });
});

describe("what a day holds, in its order", () => {
  const index = indexOf({
    tasks: {
      Report: { state: "todo", due: TODAY },
      Write: { state: "todo", week: "2026-W50", day: TODAY, number: 31 },
    },
    events: {
      Late: timed("15:00:00", "15:30:00"),
      Early: timed("09:00:00", "09:30:00"),
      Fair: { start: TODAY },
    },
    projects: { Site: { state: "active", target: TODAY } },
    made: { Minutes: TODAY, Idea: TODAY },
  });

  it("marks, then events by time, then tasks, then the notes behind their count", () => {
    const d = listed(index, TODAY);
    expect(d.marks.map((r) => r.word)).toEqual(["Target", "All day", "Due"]);
    expect(names(d.marks)).toEqual(["Site", "Fair", "Report"]);
    expect(d.events.map((r) => [r.time, r.name])).toEqual([
      ["09:00", "Early"],
      ["15:00", "Late"],
    ]);
    expect(d.tasks.map((r) => [r.state, r.number, r.name])).toEqual([["todo", "#31", "Write"]]);
    expect(names(d.notes).sort()).toEqual(["Idea", "Minutes"]);
    expect(notesWords(d.notes.length)).toBe("2 notes made");
    expect(notesWords(1)).toBe("1 note made");
  });

  it("leaves out a kind switched off, and a project's date only by the filters", () => {
    const d = listed(index, TODAY, { shown: new Set<CalKind>(["task"]) });
    expect(names(d.marks)).toEqual(["Site", "Report"]);
    expect([d.events, d.notes]).toEqual([[], []]);
    expect(names(listed(index, TODAY, { project: () => false }).marks)).toEqual(["Fair", "Report"]);
  });

  it("says an empty day so, and a gone one without a yet", () => {
    expect(emptyWords(TODAY, TODAY)).toBe("Nothing yet");
    expect(emptyWords("2026-12-09", TODAY)).toBe("Nothing yet");
    expect(emptyWords("2026-12-07", TODAY)).toBe("Nothing");
  });
});

describe("what is past goes quiet", () => {
  it("an event that ended an hour ago is quiet; one under way and one not started are not", () => {
    const d = listed(
      indexOf({
        events: {
          Over: timed("09:00:00", "10:00:00"),
          Running: timed("10:30:00", "11:30:00"),
          Next: timed("14:00:00", "15:00:00"),
        },
      }),
      TODAY,
    );
    expect(d.events.map((r) => [r.name, r.quiet])).toEqual([
      ["Over", true],
      ["Running", false],
      ["Next", false],
    ]);
  });

  it("an all-day event is over once its last day has gone", () => {
    const index = indexOf({ events: { Trip: { start: "2026-12-07", end: TODAY }, Gone: { start: "2026-12-07" } } });
    expect(listed(index, "2026-12-07").marks.map((r) => [r.name, r.quiet])).toEqual([
      ["Gone", true],
      ["Trip", false],
    ]);
  });

  it("a finished task is quiet and said by its mark; a deadline passed unfinished says Overdue", () => {
    const index = indexOf({
      tasks: { Shipped: { state: "done", due: "2026-12-07" }, Owed: { state: "todo", due: "2026-12-07" } },
    });
    const marks = listed(index, "2026-12-07").marks;
    expect(marks.find((r) => r.name === "Shipped")).toMatchObject({ quiet: true, state: "done", overdue: false });
    const owed = marks.find((r) => r.name === "Owed")!;
    expect(owed).toMatchObject({ quiet: false, overdue: true, fact: "Overdue" });
    expect(owed.state).toBeUndefined();
  });

  it("a deadline over several days says when it is due on the days before, and Overdue only on its day", () => {
    const index = indexOf({ tasks: { Draft: { state: "todo", start: "2026-12-09", due: "2026-12-11" } } });
    expect(listed(index, "2026-12-09").marks[0]).toMatchObject({ word: "Due Fri 11", overdue: false });
    expect(listed(index, "2026-12-11").marks[0]).toMatchObject({ word: "Due" });
  });
});

describe("the one fact a row says", () => {
  const fact = (event: NoteEvent) => listed(indexOf({ events: { E: event } }), TODAY).events[0]!.fact;

  it("is the place, or how long", () => {
    expect(fact({ ...timed("12:00:00", "12:30:00"), where: "Room 4" })).toBe("Room 4");
    expect(fact(timed("12:00:00", "12:30:00"))).toBe("30 min");
    expect(fact(timed("12:00:00", "13:00:00"))).toBe("1 h");
    expect(fact(timed("12:00:00", "21:00:00"))).toBe("to 21:00");
  });

  it("is a task's project", () => {
    const index = indexOf({ tasks: { T: { state: "todo", week: "2026-W50", day: TODAY } } });
    expect(listed(index, TODAY, { projectOf: () => "Site" }).tasks[0]!.fact).toBe("Site");
  });

  it("is the other calendar's name for an event that is not the vault's, which says it is outside", () => {
    const index = indexOf({
      outside: [{ id: "w", uid: "u", title: "Standup", calendar: "Work", read: null, event: timed("12:00:00", "12:15:00") }],
    });
    const row = listed(index, TODAY).events[0]!;
    expect(row.fact).toBe("Work");
    expect(row.item.outside?.calendar).toBe("Work");
  });
});
