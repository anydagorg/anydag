/**
 * A task's week (#720): `week: 2026-W49` is an ISO week label, and in a vault whose weeks start on
 * Sunday or Saturday it means the week that holds that ISO week's Monday (`src/note/week.ts`).
 */
import { describe, expect, it } from "vitest";

import {
  inWeek,
  isoMonday,
  isoWeekOf,
  plusDays,
  plusWeeks,
  weekDays,
  weekHolding,
  weekOf,
  weekStartOf,
  weeksBetween,
} from "../src/note/week";

const SUNDAY = 0;
const MONDAY = 1;
const SATURDAY = 6;

describe("weekOf", () => {
  it("reads a label as the file writes it, lenient in spelling only", () => {
    expect(weekOf("2026-W49")).toBe("2026-W49");
    expect(weekOf(" 2026-w49 ")).toBe("2026-W49");
    expect(weekOf("2026W49")).toBe("2026-W49");
    expect(weekOf("2026-W9")).toBe("2026-W09");
  });

  it("refuses a week the year does not have, and anything that is not a label", () => {
    expect(weekOf("2026-W53")).toBe("2026-W53"); // 2026 ends on a Thursday: it has 53
    expect(weekOf("2027-W53")).toBeUndefined();
    expect(weekOf("2026-W00")).toBeUndefined();
    expect(weekOf("2026-W54")).toBeUndefined();
    expect(weekOf("0000-W01")).toBeUndefined();
    expect(weekOf("2026-12-04")).toBeUndefined();
    expect(weekOf(49)).toBeUndefined();
    expect(weekOf(null)).toBeUndefined();
  });
});

describe("the ISO week", () => {
  it("is the week of the Thursday, across a year's end", () => {
    expect(isoWeekOf("2026-12-04")).toBe("2026-W49");
    expect(isoWeekOf("2026-11-30")).toBe("2026-W49");
    expect(isoWeekOf("2026-12-06")).toBe("2026-W49");
    expect(isoWeekOf("2027-01-01")).toBe("2026-W53");
    expect(isoWeekOf("2027-01-04")).toBe("2027-W01");
    expect(isoWeekOf("2024-12-30")).toBe("2025-W01");
    expect(isoMonday("2026-W49")).toBe("2026-11-30");
    expect(isoMonday("2025-W01")).toBe("2024-12-30");
  });
});

describe("weekDays and weekHolding, for each day a week can start on", () => {
  it("Monday: exactly ISO's week", () => {
    expect(weekDays("2026-W49", MONDAY)).toEqual({ first: "2026-11-30", last: "2026-12-06" });
  });

  it("Sunday: the Sunday before the Monday to the Saturday after", () => {
    expect(weekDays("2026-W49", SUNDAY)).toEqual({ first: "2026-11-29", last: "2026-12-05" });
    expect(weekHolding("2026-11-29", SUNDAY)).toBe("2026-W49");
    expect(weekHolding("2026-12-06", SUNDAY)).toBe("2026-W50");
  });

  it("Saturday: the Saturday two days before the Monday to the Friday after", () => {
    expect(weekDays("2026-W49", SATURDAY)).toEqual({ first: "2026-11-28", last: "2026-12-04" });
    expect(weekHolding("2026-11-28", SATURDAY)).toBe("2026-W49");
    expect(weekHolding("2026-12-05", SATURDAY)).toBe("2026-W50");
  });

  it("every day of a week holds that week's label, and every start has one week per label", () => {
    for (const start of [SUNDAY, MONDAY, SATURDAY, 2, 3, 4, 5]) {
      for (let w = plusWeeks("2025-W50", 0), i = 0; i < 10; w = plusWeeks(w, 1), i++) {
        const { first, last } = weekDays(w, start);
        expect(plusDays(first, 6)).toBe(last);
        for (let d = first; d <= last; d = plusDays(d, 1)) {
          expect(weekHolding(d, start)).toBe(w);
          expect(inWeek(d, w, start)).toBe(true);
        }
        expect(inWeek(plusDays(first, -1), w, start)).toBe(false);
        expect(inWeek(plusDays(last, 1), w, start)).toBe(false);
        /* The week holds the ISO Monday that names it. */
        expect(inWeek(isoMonday(w), w, start)).toBe(true);
      }
    }
  });

  it("changing the start moves which days a week holds, and loses no week", () => {
    const label = "2026-W49";
    const days = [SUNDAY, MONDAY, SATURDAY].map((start) => weekDays(label, start));
    expect(new Set(days.map((d) => d.first)).size).toBe(3);
    /* The same label, read back under each start, from its own days. */
    for (const start of [SUNDAY, MONDAY, SATURDAY]) expect(weekHolding(weekDays(label, start).first, start)).toBe(label);
  });
});

describe("the arithmetic", () => {
  it("counts and steps weeks across a year with 53", () => {
    expect(weeksBetween("2026-W49", "2026-W51")).toBe(2);
    expect(weeksBetween("2026-W52", "2027-W01")).toBe(2);
    expect(weeksBetween("2026-W49", "2026-W48")).toBe(-1);
    expect(plusWeeks("2026-W52", 1)).toBe("2026-W53");
    expect(plusWeeks("2026-W53", 1)).toBe("2027-W01");
  });

  it("reads Settings' week start, Monday for anything else", () => {
    expect(weekStartOf("0")).toBe(0);
    expect(weekStartOf(6)).toBe(6);
    expect(weekStartOf(undefined)).toBe(1);
    expect(weekStartOf("7")).toBe(1);
    expect(weekStartOf("monday")).toBe(1);
  });
});
