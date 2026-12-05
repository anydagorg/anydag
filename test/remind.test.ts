import { describe, expect, it } from "vitest";

import { beginsAt, dueReminders, GRACE_MS, keptFired, LOOK_MS, occurrencesOf, remindersOf, startsIn } from "@/calendar/remind";
import { eventOf, type NoteEvent, withEvent } from "@/note/event";
import { remindMs, remindOf, remindProblem, withRemind } from "@/note/remind";

/**
 * A reminder on an event (#737): the `remind:` line, read and written (`src/note/remind.ts`), and
 * when it is due (`src/calendar/remind.ts`), held to a fake clock — `now` is an argument, never the
 * machine's.
 */

const MIN = 60_000;
const at = (iso: string) => Date.parse(iso);

describe("reading the line", () => {
  it.each([
    ["30m", "30m"],
    ["1h", "1h"],
    ["1d", "1d"],
    ["0m", "0m"],
    [" 30 M ", "30m"],
    ["010m", "10m"],
  ])("`%s` is `%s`", (raw, want) => {
    expect(remindOf(raw)).toBe(want);
    expect(remindProblem(raw)).toBeUndefined();
  });

  it.each([["soon"], ["30"], ["30 minutes"], ["-5m"], ["1.5h"], ["1w"], ["12345m"], [""]])("`%s` is no reminder", (raw) => {
    expect(remindOf(raw)).toBeUndefined();
    expect(remindProblem(raw)).toMatch(/is not a time before the start: write a number and m, h or d/);
  });

  it("a value that is not a string is no reminder, and says so without a crash", () => {
    for (const raw of [30, null, undefined, true, ["30m"], { m: 30 }]) {
      expect(remindOf(raw)).toBeUndefined();
      expect(remindProblem(raw)).toMatch(/^that value is not a time/);
    }
  });

  it("counts minutes, hours and days", () => {
    expect(remindMs("30m")).toBe(30 * MIN);
    expect(remindMs("2h")).toBe(120 * MIN);
    expect(remindMs("1d")).toBe(24 * 60 * MIN);
  });

  it("is part of an event, and of nothing else", () => {
    expect(eventOf("---\nkind: event\nstart: 2026-12-04T09:00Z\nremind: 30m\n---\n")).toEqual({
      start: "2026-12-04T09:00Z",
      remind: "30m",
    });
    /* A value that does not read: the event, with no reminder. */
    expect(eventOf("---\nkind: event\nstart: 2026-12-04\nremind: soon\n---\n")).toEqual({ start: "2026-12-04" });
    expect(eventOf("---\nkind: event\nstart: 2026-12-04\nremind: 30\n---\n")).toEqual({ start: "2026-12-04" });
    expect(eventOf("---\nremind: 30m\n---\n")).toBeUndefined();
    expect(eventOf("---\nkind: task\nstart: 2026-12-04\nremind: 30m\n---\n")).toBeUndefined();
  });
});

describe("writing the line", () => {
  it("goes after the event's last line: its place, its end, or its start", () => {
    expect(withRemind("---\nkind: event\nstart: 2026-12-04\nwhere: Fez\ntitle: Trip\n---\n", "1d")).toBe(
      "---\nkind: event\nstart: 2026-12-04\nwhere: Fez\nremind: 1d\ntitle: Trip\n---\n",
    );
    expect(withRemind("---\nstart: 2026-12-04T09:00Z\nend: 2026-12-04T10:00Z\ntags: [a]\n---\n", "10m")).toBe(
      "---\nstart: 2026-12-04T09:00Z\nend: 2026-12-04T10:00Z\nremind: 10m\ntags: [a]\n---\n",
    );
    expect(withRemind("---\nstart: 2026-12-04\nid: x\n---\nBody\n", "1h")).toBe(
      "---\nstart: 2026-12-04\nremind: 1h\nid: x\n---\nBody\n",
    );
  });

  it("replaces one line, writes it as it is read, and takes it out with null", () => {
    const text = "---\nkind: event\nstart: 2026-12-04\nremind: 30m # soon\n---\n";
    expect(withRemind(text, " 2 H")).toBe("---\nkind: event\nstart: 2026-12-04\nremind: 2h\n---\n");
    expect(withRemind(text, null)).toBe("---\nkind: event\nstart: 2026-12-04\n---\n");
  });

  it("leaves the other writer's lines alone: an event moved keeps its reminder", () => {
    const text = "---\nkind: event\nstart: 2026-12-04T09:00Z\nremind: 30m\n---\n";
    expect(withEvent(text, { start: "2026-12-05T09:00Z" })).toBe(
      "---\nkind: event\nstart: 2026-12-05T09:00Z\nremind: 30m\n---\n",
    );
  });
});

/** The vault's events, by name. */
const events = (all: Record<string, NoteEvent>) => all;

describe("when a reminder is due", () => {
  const call = events({ Call: { start: "2026-12-04T09:00Z", remind: "30m" } });

  it("is due its time before the start, once, and not before", () => {
    const before = dueReminders(call, at("2026-12-04T08:29Z"), "UTC");
    expect(before.due).toEqual([]);
    expect(before.ahead).toBe(true);
    expect(before.next).toBe(at("2026-12-04T08:30Z"));

    const now = at("2026-12-04T08:30Z");
    const due = dueReminders(call, now, "UTC");
    expect(due.due.map((r) => [r.name, r.at, r.begins])).toEqual([["Call", now, at("2026-12-04T09:00Z")]]);
    /* Fired: the same moment shows nothing again. */
    expect(dueReminders(call, now + 5_000, "UTC", new Set(due.due.map((r) => r.id))).due).toEqual([]);
  });

  it("is still shown to a page opened late, until the event starts — and never after", () => {
    expect(dueReminders(call, at("2026-12-04T08:50Z"), "UTC").due).toHaveLength(1);
    expect(dueReminders(call, at("2026-12-04T09:00Z"), "UTC").due).toEqual([]);
    expect(dueReminders(call, at("2026-12-04T12:00Z"), "UTC").due).toEqual([]);
  });

  it("a reminder at the start has a minute's grace", () => {
    const now = events({ Now: { start: "2026-12-04T09:00Z", remind: "0m" } });
    expect(dueReminders(now, at("2026-12-04T09:00Z") + 20_000, "UTC").due).toHaveLength(1);
    expect(dueReminders(now, at("2026-12-04T09:00Z") + GRACE_MS, "UTC").due).toEqual([]);
  });

  it("an all-day event reminds before the start of its day in the zone", () => {
    const trip = events({ Trip: { start: "2026-12-05", end: "2026-12-07", remind: "1h" } });
    const [r] = remindersOf(trip, at("2026-12-01T00:00Z"), at("2026-12-10T00:00Z"), "Asia/Tokyo");
    /* Midnight in Tokyo is 15:00 UTC the day before; an hour earlier is 14:00. */
    expect(r!.begins).toBe(at("2026-12-04T15:00Z"));
    expect(r!.at).toBe(at("2026-12-04T14:00Z"));
    expect(beginsAt("2026-12-05", "UTC")).toBe(at("2026-12-05T00:00Z"));
  });

  it("a time written with no offset is that wall clock in the zone", () => {
    expect(beginsAt("2026-12-04T09:00", "Africa/Casablanca")).toBe(at("2026-12-04T09:00Z"));
    expect(beginsAt("2026-12-04T09:00", "Asia/Tokyo")).toBe(at("2026-12-04T00:00Z"));
  });

  it("a moved event reminds at its new time, as another reminder", () => {
    const fired = new Set(dueReminders(call, at("2026-12-04T08:30Z"), "UTC").due.map((r) => r.id));
    const moved = events({ Call: { start: "2026-12-04T10:00Z", remind: "30m" } });
    expect(dueReminders(moved, at("2026-12-04T08:31Z"), "UTC", fired).due).toEqual([]);
    expect(dueReminders(moved, at("2026-12-04T09:30Z"), "UTC", fired).due.map((r) => r.name)).toEqual(["Call"]);
  });

  it("an event gone from the list — trashed — has no reminder", () => {
    expect(dueReminders(events({}), at("2026-12-04T08:30Z"), "UTC")).toEqual({ due: [], next: undefined, ahead: false });
  });

  it("an event with no reminder is never due", () => {
    const plain = events({ Lunch: { start: "2026-12-04T12:00Z" } });
    expect(dueReminders(plain, at("2026-12-04T11:59Z"), "UTC")).toEqual({ due: [], next: undefined, ahead: false });
  });

  it("looks again at the next reminder, or a minute on when that is further", () => {
    const far = events({ Far: { start: "2026-12-10T09:00Z", remind: "1d" } });
    const now = at("2026-12-04T08:00Z");
    expect(dueReminders(far, now, "UTC").next).toBe(now + LOOK_MS);
  });

  it("an event that happens once is its one occurrence, or none outside the range", () => {
    const once = { start: "2026-12-04T09:00Z" };
    expect(occurrencesOf(once, at("2026-12-04T00:00Z"), at("2026-12-05T00:00Z"), "UTC").map((o) => o.date)).toEqual([
      "2026-12-04",
    ]);
    expect(occurrencesOf(once, at("2026-12-05T00:00Z"), at("2026-12-06T00:00Z"), "UTC")).toEqual([]);
  });

  /* A weekly call on Fridays at nine, Casablanca (UTC+0 since tzdata 2026c), reminding a quarter of an hour before. */
  const weekly = events({
    Review: { start: "2026-12-04T09:00Z", end: "2026-12-04T09:30Z", repeat: "weekly", skip: ["2026-12-25"], remind: "15m" },
  });

  it("a weekly series reminds before each occurrence, once each", () => {
    for (const day of ["2026-12-04", "2026-12-11", "2026-12-18", "2027-01-01"]) {
      const now = at(`${day}T08:45Z`);
      const { due } = dueReminders(weekly, now, "UTC");
      expect(due.map((r) => [r.name, r.date, r.at])).toEqual([["Review", day, now]]);
      expect(due[0]!.id).toContain(`@${day}@`);
      expect(dueReminders(weekly, now + 30_000, "UTC", new Set(due.map((r) => r.id))).due).toEqual([]);
    }
    /* The day before an occurrence, the next look is its reminder's moment, at most a minute on. */
    const eve = at("2026-12-10T08:45Z");
    expect(dueReminders(weekly, eve, "UTC").next).toBe(eve + LOOK_MS);
    expect(dueReminders(weekly, at("2026-12-11T08:44:30Z"), "UTC").next).toBe(at("2026-12-11T08:45Z"));
  });

  it("one occurrence fired leaves the next week's to fire", () => {
    const first = dueReminders(weekly, at("2026-12-04T08:45Z"), "UTC").due.map((r) => r.id);
    const next = dueReminders(weekly, at("2026-12-11T08:50Z"), "UTC", new Set(first)).due;
    expect(next.map((r) => r.date)).toEqual(["2026-12-11"]);
  });

  it("a skipped date never reminds, nor a date after `until`", () => {
    expect(dueReminders(weekly, at("2026-12-25T08:45Z"), "UTC").due).toEqual([]);
    expect(dueReminders(weekly, at("2026-12-25T08:50Z"), "UTC").due).toEqual([]);
    const ending = events({ Review: { start: "2026-12-04T09:00Z", repeat: "weekly", until: "2026-12-11", remind: "15m" } });
    expect(dueReminders(ending, at("2026-12-11T08:45Z"), "UTC").due).toHaveLength(1);
    expect(dueReminders(ending, at("2026-12-18T08:45Z"), "UTC")).toEqual({ due: [], next: undefined, ahead: false });
  });

  it("a series' occurrence keeps its wall clock across a change of the clocks", () => {
    /* Weekly at nine in Paris: nine at +01:00 in winter, nine at +02:00 once summer time starts. */
    const paris = events({ Call: { start: "2027-03-19T09:00+01:00", repeat: "weekly", remind: "10m" } });
    const { due } = dueReminders(paris, at("2027-04-02T06:50Z"), "Europe/Paris");
    expect(due.map((r) => [r.date, r.begins])).toEqual([["2027-04-02", at("2027-04-02T07:00Z")]]);
  });

  it("orders several by when each is due", () => {
    const two = events({
      B: { start: "2026-12-04T09:00Z", remind: "1h" },
      A: { start: "2026-12-04T09:00Z", remind: "10m" },
    });
    expect(dueReminders(two, at("2026-12-04T08:55Z"), "UTC").due.map((r) => r.name)).toEqual(["B", "A"]);
  });
});

describe("what is kept, and the words", () => {
  it("forgets an id a day after its moment", () => {
    const now = at("2026-12-04T12:00Z");
    expect(keptFired({ a: now - 3_600_000, b: now - 2 * 86_400_000, c: "x" as unknown as number }, now)).toEqual({
      a: now - 3_600_000,
    });
  });

  it("says in how long it starts", () => {
    const now = at("2026-12-04T08:30Z");
    expect(startsIn(at("2026-12-04T09:00Z"), now)).toBe("in 30 minutes");
    expect(startsIn(at("2026-12-04T08:31Z"), now)).toBe("in 1 minute");
    expect(startsIn(at("2026-12-04T09:30Z"), now)).toBe("in 1 hour");
    expect(startsIn(at("2026-12-07T08:30Z"), now)).toBe("in 3 days");
    expect(startsIn(now, now)).toBe("now");
  });
});
