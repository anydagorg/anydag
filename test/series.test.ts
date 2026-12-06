import { describe, expect, it } from "vitest";

import { eventOf, type NoteEvent } from "@/note/event";
import { repeatOf, seriesOf, skipOf, withSeries, withSkipped } from "@/note/repeat";
import { detachedText, occurrences, seriesMoved, untilProblem } from "@/note/series";

/**
 * An event that repeats (#736): the three lines read and written, and a series' occurrences worked
 * out for a range — the rule for each word, the short month, 29 February, a clock change, `until:`,
 * `skip:`, and a range far from the start answered without walking to it.
 */

const dates = (event: NoteEvent, first: string, last: string, zone = "UTC") =>
  occurrences(event, first, last, zone).map((o) => o.date);

describe("reading a series", () => {
  it.each([
    ["daily", "daily"],
    [" Weekly ", "weekly"],
    ["WEEKDAYS", "weekdays"],
    ["every 2 weeks", "every 2 weeks"],
    ["Every  3   Weeks", "every 3 weeks"],
    ["every 1 week", "weekly"],
    ["every 2 week", "every 2 weeks"],
    ["monthly", "monthly"],
    ["yearly", "yearly"],
    ["every 0 weeks", undefined],
    ["every 2 days", undefined],
    ["fortnightly", undefined],
    ["FREQ=WEEKLY", undefined],
    [3, undefined],
  ])("%j is %j", (raw, want) => {
    expect(repeatOf(raw)).toBe(want);
  });

  it("reads `skip:` as dates, earliest first and once, dropping what is not one", () => {
    expect(skipOf(["2026-12-25", "2026-12-18", "2026-12-25", "soon", "2026-02-30"])).toEqual(["2026-12-18", "2026-12-25"]);
    expect(skipOf("2026-12-25")).toEqual(["2026-12-25"]);
    expect(skipOf([])).toBeUndefined();
    expect(skipOf("never")).toBeUndefined();
  });

  it("reads `until:` and `skip:` only on a series", () => {
    expect(seriesOf({ until: "2027-03-26", skip: ["2026-12-25"] })).toBeUndefined();
    expect(seriesOf({ repeat: "weekly", until: "2027-03-26", skip: ["2026-12-25"] })).toEqual({
      repeat: "weekly",
      until: "2027-03-26",
      skip: ["2026-12-25"],
    });
    expect(seriesOf({ repeat: "weekly", until: "next year" })).toEqual({ repeat: "weekly" });
  });

  it("is part of the event its file is", () => {
    const text =
      "---\ntitle: Weekly review\nkind: event\nstart: 2026-12-04T17:30+00:00\nend: 2026-12-04T18:00+00:00\nrepeat: weekly\nuntil: 2027-03-26\nskip: [2026-12-25]\n---\n";
    expect(eventOf(text)).toEqual({
      start: "2026-12-04T17:30+00:00",
      end: "2026-12-04T18:00+00:00",
      repeat: "weekly",
      until: "2027-03-26",
      skip: ["2026-12-25"],
    });
    /* A task's `repeat:` is the author's: repeating tasks are not this format's (T2.0). */
    expect(eventOf("---\nkind: task\nstart: 2026-12-04\nrepeat: weekly\n---\n")).toBeUndefined();
  });
});

describe("writing a series", () => {
  const event = "---\ntitle: Review\nkind: event\nstart: 2026-12-04\n---\nBody\n";

  it("adds its lines after the event's, and takes them out", () => {
    const made = withSeries(event, { repeat: "weekly", until: "2027-03-26", skip: ["2026-12-25"] });
    expect(made).toBe(
      "---\ntitle: Review\nkind: event\nstart: 2026-12-04\nrepeat: weekly\nuntil: 2027-03-26\nskip: [2026-12-25]\n---\nBody\n",
    );
    expect(withSeries(made, { repeat: null, until: null, skip: null })).toBe(event);
  });

  it("writes `skip:` as a flow list, earliest first and once; an empty one is no line", () => {
    const made = withSeries(event, { repeat: "weekly", skip: ["2027-01-01", "2026-12-25", "2027-01-01"] });
    expect(made).toContain("skip: [2026-12-25, 2027-01-01]\n");
    expect(withSkipped(made, eventOf(made)!.skip, "2026-12-18")).toContain("skip: [2026-12-18, 2026-12-25, 2027-01-01]\n");
    expect(withSeries(made, { skip: [] })).not.toContain("skip:");
  });

  it("rewrites a block list in place and keeps the CRLF it had", () => {
    const crlf = "---\r\nkind: event\r\nstart: 2026-12-04\r\nrepeat: weekly\r\nskip:\r\n  - 2026-12-25\r\ntags: [a]\r\n---\r\n";
    expect(withSkipped(crlf, eventOf(crlf)!.skip, "2027-01-01")).toBe(
      "---\r\nkind: event\r\nstart: 2026-12-04\r\nrepeat: weekly\r\nskip: [2026-12-25, 2027-01-01]\r\ntags: [a]\r\n---\r\n",
    );
  });
});

describe("a series' occurrences", () => {
  it("`weekly` on a Friday falls on every Friday of a month, from one file", () => {
    const event = { start: "2026-12-04T17:30+00:00", end: "2026-12-04T18:00+00:00", repeat: "weekly" };
    expect(occurrences(event, "2027-01-01", "2027-01-31", "UTC")).toEqual(
      ["01", "08", "15", "22", "29"].map((d) => ({
        date: `2027-01-${d}`,
        start: `2027-01-${d}T17:30+00:00`,
        end: `2027-01-${d}T18:00+00:00`,
      })),
    );
  });

  it("starts on the start, never before it", () => {
    expect(dates({ start: "2026-12-04", repeat: "daily" }, "2026-11-28", "2026-12-06")).toEqual([
      "2026-12-04",
      "2026-12-05",
      "2026-12-06",
    ]);
  });

  it("stops on `until:`, the date included", () => {
    const event = { start: "2026-12-04", repeat: "weekly", until: "2026-12-25" };
    expect(dates(event, "2026-12-01", "2027-01-31")).toEqual(["2026-12-04", "2026-12-11", "2026-12-18", "2026-12-25"]);
    expect(dates({ ...event, until: "2026-12-24" }, "2026-12-01", "2027-01-31")).toEqual([
      "2026-12-04",
      "2026-12-11",
      "2026-12-18",
    ]);
  });

  it("leaves out the dates in `skip:`", () => {
    const event = { start: "2026-12-04", repeat: "weekly", skip: ["2026-12-11", "2026-12-12"] };
    expect(dates(event, "2026-12-01", "2026-12-31")).toEqual(["2026-12-04", "2026-12-18", "2026-12-25"]);
  });

  it("`every 2 weeks` steps a fortnight", () => {
    expect(dates({ start: "2026-12-04", repeat: "every 2 weeks" }, "2026-12-01", "2027-01-31")).toEqual([
      "2026-12-04",
      "2026-12-18",
      "2027-01-01",
      "2027-01-15",
      "2027-01-29",
    ]);
  });

  it("`weekdays` is the start, then Monday to Friday", () => {
    /* 2026-12-05 is a Saturday: the start is the first occurrence whatever day it is. */
    expect(dates({ start: "2026-12-05", repeat: "weekdays" }, "2026-12-01", "2026-12-15")).toEqual([
      "2026-12-05",
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
      "2026-12-14",
      "2026-12-15",
    ]);
    expect(dates({ start: "2026-12-07", repeat: "weekdays" }, "2026-12-12", "2026-12-14")).toEqual(["2026-12-14"]);
  });

  it("`monthly` on the 31st falls on the month's last day in a shorter month", () => {
    const event = { start: "2026-01-31T09:00+01:00", repeat: "monthly" };
    expect(dates(event, "2026-01-01", "2026-05-31", "Europe/Paris")).toEqual([
      "2026-01-31",
      "2026-02-28",
      "2026-03-31",
      "2026-04-30",
      "2026-05-31",
    ]);
    /* Counted from the start, never from the month before: a short month drags no later one back. */
    expect(dates({ start: "2027-12-31", repeat: "monthly" }, "2028-02-01", "2028-03-31")).toEqual(["2028-02-29", "2028-03-31"]);
  });

  it("`yearly` on 29 February falls on 28 February in a year without one", () => {
    expect(dates({ start: "2024-02-29", repeat: "yearly" }, "2024-01-01", "2029-12-31")).toEqual([
      "2024-02-29",
      "2025-02-28",
      "2026-02-28",
      "2027-02-28",
      "2028-02-29",
      "2029-02-28",
    ]);
  });

  it("keeps its local hour across Europe's clock changes", () => {
    /* Paris goes to summer time on 29 March 2026 and back on 25 October. */
    const event = { start: "2026-03-20T09:00+01:00", end: "2026-03-20T10:00+01:00", repeat: "weekly" };
    expect(occurrences(event, "2026-03-25", "2026-04-05", "Europe/Paris")).toEqual([
      { date: "2026-03-27", start: "2026-03-27T09:00+01:00", end: "2026-03-27T10:00+01:00" },
      { date: "2026-04-03", start: "2026-04-03T09:00+02:00", end: "2026-04-03T10:00+02:00" },
    ]);
    expect(occurrences(event, "2026-10-21", "2026-10-31", "Europe/Paris").map((o) => o.start)).toEqual([
      "2026-10-23T09:00+02:00",
      "2026-10-30T09:00+01:00",
    ]);
  });

  it("keeps its local hour across the United States' clock changes", () => {
    /* New York goes to summer time on 8 March 2026 and back on 1 November. */
    const event = { start: "2026-03-02T09:00-05:00", end: "2026-03-02T09:30-05:00", repeat: "weekly" };
    expect(occurrences(event, "2026-03-01", "2026-03-15", "America/New_York")).toEqual([
      { date: "2026-03-02", start: "2026-03-02T09:00-05:00", end: "2026-03-02T09:30-05:00" },
      { date: "2026-03-09", start: "2026-03-09T09:00-04:00", end: "2026-03-09T09:30-04:00" },
    ]);
    expect(occurrences(event, "2026-10-26", "2026-11-08", "America/New_York").map((o) => o.start)).toEqual([
      "2026-10-26T09:00-04:00",
      "2026-11-02T09:00-05:00",
    ]);
  });

  it("reads an hour the clocks skipped an hour on, as the clocks do", () => {
    const event = { start: "2026-03-22T02:30+01:00", repeat: "weekly" };
    expect(occurrences(event, "2026-03-29", "2026-03-29", "Europe/Paris")[0]!.start).toBe("2026-03-29T03:30+02:00");
  });

  it("keeps a time written with no offset a wall-clock time", () => {
    expect(occurrences({ start: "2026-03-27T09:00", repeat: "weekly" }, "2026-04-01", "2026-04-05", "Europe/Paris")).toEqual([
      { date: "2026-04-03", start: "2026-04-03T09:00" },
    ]);
  });

  it("answers an occurrence that started before the range and reaches into it", () => {
    const trip = { start: "2026-12-04", end: "2026-12-06", repeat: "weekly" };
    expect(occurrences(trip, "2026-12-13", "2026-12-13", "UTC")).toEqual([
      { date: "2026-12-11", start: "2026-12-11", end: "2026-12-13" },
    ]);
    const night = { start: "2026-12-04T23:00+00:00", end: "2026-12-05T01:00+00:00", repeat: "weekly" };
    expect(dates(night, "2026-12-12", "2026-12-12")).toEqual(["2026-12-11"]);
  });

  it("is the one occurrence of an event that does not repeat, when it touches the range", () => {
    expect(dates({ start: "2026-12-04" }, "2026-12-01", "2026-12-31")).toEqual(["2026-12-04"]);
    expect(dates({ start: "2026-12-04" }, "2027-01-01", "2027-01-31")).toEqual([]);
  });

  it("answers a range a year away from a series ten years old", () => {
    const event = { start: "2016-12-02T08:00+01:00", end: "2016-12-02T08:15+01:00", repeat: "weekly" };
    const got = occurrences(event, "2027-12-01", "2027-12-31", "Europe/Paris");
    expect(got.map((o) => o.start)).toEqual([
      "2027-12-03T08:00+01:00",
      "2027-12-10T08:00+01:00",
      "2027-12-17T08:00+01:00",
      "2027-12-24T08:00+01:00",
      "2027-12-31T08:00+01:00",
    ]);
    for (const repeat of ["monthly", "yearly", "every 3 weeks", "daily", "weekdays"])
      expect(occurrences({ ...event, repeat }, "2027-12-01", "2027-12-31", "Europe/Paris").length).toBeGreaterThan(0);
  });

  it("jumps to the range rather than walking every occurrence since the start", () => {
    /* A daily series from the year 1 asked about the year 9000: three million steps to walk, none to jump. */
    const t = performance.now();
    for (const repeat of ["daily", "weekdays", "weekly", "monthly", "yearly"])
      expect(occurrences({ start: "0001-01-01", repeat }, "9000-01-01", "9000-01-31", "UTC").length).toBeGreaterThan(0);
    expect(performance.now() - t).toBeLessThan(100);
  });

  it("answers at most `limit`", () => {
    expect(occurrences({ start: "2026-01-01", repeat: "daily" }, "2026-01-01", "2030-12-31", "UTC", 10)).toHaveLength(10);
  });
});

describe("moving an occurrence", () => {
  const event: NoteEvent = {
    start: "2026-12-04T17:30+00:00",
    end: "2026-12-04T18:00+00:00",
    repeat: "weekly",
    until: "2027-03-26",
    skip: ["2026-12-25"],
  };

  it("*All* moves the series as the occurrence moved, its `until:` and `skip:` with it", () => {
    expect(
      seriesMoved(event, "2026-12-11", { start: "2026-12-12T09:00+00:00", end: "2026-12-12T09:30+00:00" }, "Europe/London"),
    ).toEqual({
      start: "2026-12-05T09:00+00:00",
      end: "2026-12-05T09:30+00:00",
      until: "2027-03-27",
      skip: ["2026-12-26"],
    });
  });

  it("*All* on the same day changes only the times", () => {
    expect(seriesMoved(event, "2026-12-18", { start: "2026-12-18T16:00+00:00", end: null }, "UTC")).toEqual({
      start: "2026-12-04T16:00+00:00",
      end: null,
    });
  });

  it("*All* keeps the series' hour across a clock change", () => {
    const paris = { start: "2026-03-20T09:00+01:00", end: "2026-03-20T10:00+01:00", repeat: "weekly" };
    /* The occurrence on 3 April, in summer time, moved an hour later. */
    expect(
      seriesMoved(paris, "2026-04-03", { start: "2026-04-03T10:00+02:00", end: "2026-04-03T11:00+02:00" }, "Europe/Paris"),
    ).toEqual({ start: "2026-03-20T10:00+01:00", end: "2026-03-20T11:00+01:00" });
  });

  it("*This one* is the series' file without its series, at the occurrence's times", () => {
    const text =
      "---\ntitle: Weekly review\nkind: event\nstart: 2026-12-04T17:30+00:00\nend: 2026-12-04T18:00+00:00\nwhere: Room 4\nrepeat: weekly\nuntil: 2027-03-26\nskip: [2026-12-25]\n---\nAgenda.\n";
    expect(detachedText(text, { start: "2026-12-11T18:00+00:00", end: "2026-12-11T18:30+00:00" })).toBe(
      "---\ntitle: Weekly review\nkind: event\nstart: 2026-12-11T18:00+00:00\nend: 2026-12-11T18:30+00:00\nwhere: Room 4\n---\nAgenda.\n",
    );
  });
});

describe("an until before the start", () => {
  it("is refused in words, the day a time falls on read in the zone", () => {
    expect(untilProblem({ start: "2026-12-07", repeat: "weekly", until: "2026-12-07" }, "UTC")).toBeUndefined();
    expect(untilProblem({ start: "2026-12-07", repeat: "weekly", until: "2026-11-01" }, "UTC")).toBe(
      "`2026-11-01` is before the series starts, `2026-12-07`: a series stops on its first day or after",
    );
    /* A time with an offset is read on the clock the series is read in, as its occurrences are. */
    expect(untilProblem({ start: "2026-12-07T23:30-05:00", repeat: "daily", until: "2026-12-07" }, "Asia/Tokyo")).toMatch(
      /before the series starts, `2026-12-08`/,
    );
    expect(untilProblem({ start: "2026-12-07T23:30-05:00", repeat: "daily", until: "2026-12-08" }, "Asia/Tokyo")).toBeUndefined();
    /* Only a series has a stop to be before its start. */
    expect(untilProblem({ start: "2026-12-07", until: "2026-11-01" }, "UTC")).toBeUndefined();
    expect(untilProblem({ start: "2026-12-07", repeat: "weekly" }, "UTC")).toBeUndefined();
    /* A file written that way still reads as the series it says: on no day at all. */
    expect(
      occurrences({ start: "2026-12-07", repeat: "weekly", until: "2026-11-01" }, "2026-11-01", "2027-01-31", "UTC"),
    ).toEqual([]);
  });
});
