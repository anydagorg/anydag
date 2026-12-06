import { describe, expect, test } from "vitest";

import { allEdit, asksScope, editedFront, firstDate, occurrenceMeant, thisEdit } from "@/calendar/eventEdit";

const weekly = {
  start: "2026-12-04T17:30:00+01:00",
  end: "2026-12-04T18:00:00+01:00",
  repeat: "weekly",
  skip: ["2026-12-25"],
};
const zone = "Europe/Paris";
const next = { start: "2026-12-05T09:00:00+01:00", end: "2026-12-05T09:45:00+01:00" };

describe("what asks this one or all", () => {
  test("a series' time, place and reminder; never its rule, nor an event that does not repeat", () => {
    expect(asksScope(weekly, next)).toBe(true);
    expect(asksScope(weekly, { where: "Online" })).toBe(true);
    expect(asksScope(weekly, { remind: null })).toBe(true);
    expect(asksScope(weekly, { repeat: "daily" })).toBe(false);
    expect(asksScope(weekly, { until: "2027-01-01" })).toBe(false);
    expect(asksScope({ start: "2026-12-04" }, next)).toBe(false);
  });
});

describe("this one, on a series' own page", () => {
  test("is the occurrence it was opened on", () => {
    expect(occurrenceMeant(weekly, zone, "2026-12-06", "2026-12-18")?.date).toBe("2026-12-18");
  });

  test("else the next from today, and a series that is over its first", () => {
    expect(occurrenceMeant(weekly, zone, "2026-12-06")?.date).toBe("2026-12-11");
    expect(occurrenceMeant(weekly, zone, "2026-12-06", "2026-12-19")?.date).toBe("2026-12-11");
    expect(occurrenceMeant({ ...weekly, until: "2026-12-11" }, zone, "2027-03-01")?.date).toBe("2026-12-04");
    /* A series that starts years from today means its first, not nothing. */
    expect(
      occurrenceMeant(
        { ...weekly, start: "2031-03-07T09:00Z", end: "2031-03-07T10:00Z", until: "2031-03-28" },
        "UTC",
        "2026-12-06",
      )?.date,
    ).toBe("2031-03-07");
  });

  test("carries a change of the series' times to that occurrence", () => {
    const at = occurrenceMeant(weekly, zone, "2026-12-06", "2026-12-18")!;
    expect(thisEdit(weekly, at, next, zone)).toEqual({
      start: "2026-12-19T09:00:00+01:00",
      end: "2026-12-19T09:45:00+01:00",
    });
    expect(thisEdit(weekly, at, { where: "Online" }, zone)).toEqual({ where: "Online" });
  });
});

describe("all", () => {
  test("moves the series as the occurrence was moved, its skipped days with it", () => {
    const moved = { start: "2026-12-19T09:00:00+01:00", end: "2026-12-19T09:45:00+01:00" };
    expect(allEdit(weekly, "2026-12-18", moved, zone)).toMatchObject({
      start: "2026-12-05T09:00:00+01:00",
      end: "2026-12-05T09:45:00+01:00",
      skip: ["2026-12-26"],
    });
    expect(allEdit(weekly, "2026-12-18", { remind: "1h" }, zone)).toEqual({ remind: "1h" });
  });

  test("from the page, the series' first day is the date moved from", () => {
    expect(firstDate(weekly, zone)).toBe("2026-12-04");
    expect(allEdit(weekly, firstDate(weekly, zone), next, zone)).toMatchObject({ ...next, skip: ["2026-12-26"] });
  });
});

describe("the frontmatter a page writes", () => {
  test("changes only the lines asked for", () => {
    const front = "---\nkind: event\nstart: 2026-12-04\n---\n";
    expect(editedFront(front, { repeat: "weekly" })).toBe("---\nkind: event\nstart: 2026-12-04\nrepeat: weekly\n---\n");
    expect(editedFront(front, { remind: "1d" })).toBe("---\nkind: event\nstart: 2026-12-04\nremind: 1d\n---\n");
    const series = "---\nkind: event\nstart: 2026-12-04\nrepeat: weekly\nuntil: 2027-01-01\n---\n";
    expect(editedFront(series, { repeat: null, until: null, skip: null })).toBe(front);
  });
});
