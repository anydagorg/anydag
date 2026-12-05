/** Reading a calendar file another calendar publishes (#738): the parser, defensively, and the repeats. */
import { afterEach, describe, expect, it } from "vitest";

import { looksLikeCalendar, MAX_EVENTS, readCalendar, ruleOf, spanOf, textOf } from "../src/calendar/ics";
import { MAX_OCCURRENCES, occurrences } from "../src/calendar/repeat";
import { setZone } from "../src/note/zone";

const cal = (...lines: string[]) => ["BEGIN:VCALENDAR", "VERSION:2.0", ...lines, "END:VCALENDAR"].join("\r\n");
const ev = (...lines: string[]) => ["BEGIN:VEVENT", ...lines, "END:VEVENT"];
const starts = (text: string, from: string, to: string) => occurrences(readCalendar(text).events, from, to).map((o) => o.start);

afterEach(() => setZone(null));

describe("readCalendar", () => {
  it("reads an event's id, title, place and times, and the calendar's own name", () => {
    const got = readCalendar(
      cal(
        "X-WR-CALNAME:Work",
        ...ev("UID:a@x", "SUMMARY:Stand-up\\, daily", "LOCATION:Room 4", "DTSTART:20261203T090000Z", "DTEND:20261203T093000Z"),
      ),
    );
    expect(got.name).toBe("Work");
    expect(got.events).toHaveLength(1);
    expect(occurrences(got.events, "2026-12-01", "2026-12-31")).toEqual([
      { uid: "a@x", title: "Stand-up, daily", where: "Room 4", start: "2026-12-03T09:00:00Z", end: "2026-12-03T09:30:00Z" },
    ]);
  });

  it("reads LF, CRLF and folded lines, and a byte-order mark", () => {
    const text = `﻿BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:1\nSUMMARY:A long\n  title\nDTSTART;VALUE=DATE:20261203\nEND:VEVENT\nEND:VCALENDAR\n`;
    expect(readCalendar(text).events[0]?.title).toBe("A long title");
    expect(looksLikeCalendar(text)).toBe(true);
    expect(looksLikeCalendar("<html><body>Sign in</body></html>")).toBe(false);
    expect(looksLikeCalendar("")).toBe(false);
  });

  it("keeps an all-day event's last day inclusive", () => {
    const text = cal(...ev("UID:t", "SUMMARY:Trip", "DTSTART;VALUE=DATE:20261203", "DTEND;VALUE=DATE:20261206"));
    expect(occurrences(readCalendar(text).events, "2026-12-01", "2026-12-31")).toEqual([
      { uid: "t", title: "Trip", start: "2026-12-03", end: "2026-12-05" },
    ]);
    const one = cal(...ev("UID:o", "SUMMARY:Holiday", "DTSTART;VALUE=DATE:20261225", "DTEND;VALUE=DATE:20261226"));
    expect(occurrences(readCalendar(one).events, "2026-12-01", "2026-12-31")[0]).toEqual({
      uid: "o",
      title: "Holiday",
      start: "2026-12-25",
    });
  });

  it("reads a time in its TZID, a Windows name, or the file's own VTIMEZONE offset", () => {
    const text = cal(
      "BEGIN:VTIMEZONE",
      "TZID:Custom Zone",
      "BEGIN:STANDARD",
      "TZOFFSETTO:+0300",
      "END:STANDARD",
      "END:VTIMEZONE",
      ...ev("UID:p", "SUMMARY:Paris", "DTSTART;TZID=Europe/Paris:20260710T090000", "DURATION:PT1H"),
      ...ev("UID:w", "SUMMARY:Outlook", 'DTSTART;TZID="W. Europe Standard Time":20260110T090000', "DURATION:PT1H"),
      ...ev("UID:c", "SUMMARY:Custom", "DTSTART;TZID=Custom Zone:20260110T090000"),
    );
    const got = occurrences(readCalendar(text).events, "2026-01-01", "2026-12-31");
    expect(got.find((o) => o.uid === "p")).toMatchObject({ start: "2026-07-10T07:00:00Z", end: "2026-07-10T08:00:00Z" });
    expect(got.find((o) => o.uid === "w")?.start).toBe("2026-01-10T08:00:00Z");
    expect(got.find((o) => o.uid === "c")?.start).toBe("2026-01-10T06:00:00Z");
  });

  it("keeps a floating time floating, unless the calendar names its zone", () => {
    expect(starts(cal(...ev("UID:f", "DTSTART:20261203T090000")), "2026-12-01", "2026-12-31")).toEqual(["2026-12-03T09:00:00"]);
    expect(
      starts(cal("X-WR-TIMEZONE:America/New_York", ...ev("UID:f", "DTSTART:20261203T090000")), "2026-12-01", "2026-12-31"),
    ).toEqual(["2026-12-03T14:00:00Z"]);
  });

  it("skips what does not parse, and never throws on what a stranger wrote", () => {
    const text = cal(
      ...ev("UID:nostart", "SUMMARY:No start"),
      ...ev("UID:bad", "DTSTART:2026-13-45"),
      ...ev("UID:feb", "DTSTART;VALUE=DATE:20260230"),
      "garbage line with no colon",
      ...ev("UID:ok", "DTSTART;VALUE=DATE:20261203", "RRULE:FREQ=WEEKLY;INTERVAL=0"),
    );
    const got = readCalendar(text).events;
    expect(got.map((e) => e.uid)).toEqual(["ok"]);
    expect(got[0]?.rule).toBeUndefined();
    for (const junk of ["", "BEGIN:VCALENDAR", "BEGIN:VEVENT\nDTSTART:", ":::;;;", "\u0000".repeat(100)])
      expect(() => readCalendar(junk)).not.toThrow();
  });

  it("keeps a title as text: control characters out, and cut to a length", () => {
    expect(textOf("a\u0007b\u202ec")).toBe("a b c");
    expect(textOf("x".repeat(600))).toHaveLength(500);
    const text = cal(...ev("UID:x", 'SUMMARY:<img src=x onerror="alert(1)">', "DTSTART;VALUE=DATE:20261203"));
    expect(readCalendar(text).events[0]?.title).toBe('<img src=x onerror="alert(1)">');
  });

  it("reads at most MAX_EVENTS events", () => {
    const many = cal(...Array.from({ length: MAX_EVENTS + 5 }, (_, i) => ev(`UID:${i}`, "DTSTART;VALUE=DATE:20261203")).flat());
    expect(readCalendar(many).events).toHaveLength(MAX_EVENTS);
  });

  it("leaves an alarm inside an event out of the event", () => {
    const text = cal(
      ...ev(
        "UID:a",
        "SUMMARY:Outer",
        "DTSTART;VALUE=DATE:20261203",
        "BEGIN:VALARM",
        "SUMMARY:Inner",
        "TRIGGER:-PT15M",
        "END:VALARM",
      ),
    );
    expect(readCalendar(text).events.map((e) => e.title)).toEqual(["Outer"]);
  });
});

describe("rules and durations", () => {
  it("reads a duration, and refuses a negative or empty one", () => {
    expect(spanOf("PT1H30M")).toEqual({ days: 0, ms: 5_400_000 });
    expect(spanOf("P1W")).toEqual({ days: 7, ms: 0 });
    expect(spanOf("P1DT2H")).toEqual({ days: 1, ms: 7_200_000 });
    expect(spanOf("-PT1H")).toBeUndefined();
    expect(spanOf("P")).toBeUndefined();
  });

  it("reads a rule, and marks one with a part it does not read", () => {
    expect(ruleOf("FREQ=MONTHLY;BYDAY=-1FR;INTERVAL=2", null)).toMatchObject({
      freq: "MONTHLY",
      interval: 2,
      byDay: [{ day: 5, nth: -1 }],
    });
    expect(ruleOf("FREQ=YEARLY;BYWEEKNO=20", null)?.odd).toBe(true);
    expect(ruleOf("FREQ=HOURLY", null)?.odd).toBe(true);
    expect(ruleOf("FREQ=WEEKLY;BYDAY=XX", null)).toBeUndefined();
    expect(ruleOf("INTERVAL=2", null)).toBeUndefined();
  });
});

describe("occurrences", () => {
  it("draws a weekly event on each of its days, and keeps its wall clock across a clock change", () => {
    const text = cal(...ev("UID:w", "DTSTART;TZID=Europe/Paris:20261019T090000", "DURATION:PT1H", "RRULE:FREQ=WEEKLY;COUNT=3"));
    expect(starts(text, "2026-10-01", "2026-11-30")).toEqual([
      "2026-10-19T07:00:00Z",
      "2026-10-26T08:00:00Z",
      "2026-11-02T08:00:00Z",
    ]);
  });

  it("reads the weekdays rule Google and Outlook publish", () => {
    const text = cal(...ev("UID:d", "DTSTART;VALUE=DATE:20261130", "RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;UNTIL=20261206"));
    expect(starts(text, "2026-11-01", "2026-12-31")).toEqual([
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
    ]);
  });

  it("reads every other week, from the week it starts in", () => {
    const text = cal(...ev("UID:b", "DTSTART;VALUE=DATE:20261202", "RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=WE"));
    expect(starts(text, "2026-12-01", "2026-12-31")).toEqual(["2026-12-02", "2026-12-16", "2026-12-30"]);
  });

  it("reads the third Thursday, the last Friday and a day of the month", () => {
    const third = cal(...ev("UID:t", "DTSTART;VALUE=DATE:20261015", "RRULE:FREQ=MONTHLY;BYDAY=3TH"));
    expect(starts(third, "2026-10-01", "2027-01-31")).toEqual(["2026-10-15", "2026-11-19", "2026-12-17", "2027-01-21"]);
    const last = cal(...ev("UID:l", "DTSTART;VALUE=DATE:20261030", "RRULE:FREQ=MONTHLY;BYDAY=-1FR;COUNT=3"));
    expect(starts(last, "2026-10-01", "2027-03-31")).toEqual(["2026-10-30", "2026-11-27", "2026-12-25"]);
    const outlook = cal(...ev("UID:o", "DTSTART;VALUE=DATE:20261015", "RRULE:FREQ=MONTHLY;BYDAY=TH;BYSETPOS=3;COUNT=2"));
    expect(starts(outlook, "2026-10-01", "2027-03-31")).toEqual(["2026-10-15", "2026-11-19"]);
    const lastDay = cal(...ev("UID:e", "DTSTART;VALUE=DATE:20260131", "RRULE:FREQ=MONTHLY;BYMONTHDAY=-1;COUNT=3"));
    expect(starts(lastDay, "2026-01-01", "2026-12-31")).toEqual(["2026-01-31", "2026-02-28", "2026-03-31"]);
  });

  it("skips a month without the day, as the standard says", () => {
    const text = cal(...ev("UID:m", "DTSTART;VALUE=DATE:20260131", "RRULE:FREQ=MONTHLY;COUNT=3"));
    expect(starts(text, "2026-01-01", "2026-12-31")).toEqual(["2026-01-31", "2026-03-31", "2026-05-31"]);
  });

  it("reads a birthday every year, and a named month's nth weekday", () => {
    const birthday = cal(...ev("UID:y", "DTSTART;VALUE=DATE:19900310", "RRULE:FREQ=YEARLY"));
    expect(starts(birthday, "2026-01-01", "2027-12-31")).toEqual(["2026-03-10", "2027-03-10"]);
    const mothers = cal(...ev("UID:md", "DTSTART;VALUE=DATE:20260510", "RRULE:FREQ=YEARLY;BYMONTH=5;BYDAY=2SU"));
    expect(starts(mothers, "2026-01-01", "2027-12-31")).toEqual(["2026-05-10", "2027-05-09"]);
  });

  it("takes out an EXDATE, adds an RDATE, and moves or cancels one occurrence", () => {
    const text = cal(
      ...ev(
        "UID:s",
        "SUMMARY:Series",
        "DTSTART:20261201T090000Z",
        "RRULE:FREQ=DAILY;COUNT=5",
        "EXDATE:20261202T090000Z",
        "RDATE:20261210T090000Z",
      ),
      ...ev("UID:s", "SUMMARY:Moved", "RECURRENCE-ID:20261203T090000Z", "DTSTART:20261203T150000Z"),
      ...ev("UID:s", "RECURRENCE-ID:20261204T090000Z", "DTSTART:20261204T090000Z", "STATUS:CANCELLED"),
    );
    const got = occurrences(readCalendar(text).events, "2026-12-01", "2026-12-31");
    expect(got.map((o) => `${o.start} ${o.title}`)).toEqual([
      "2026-12-01T09:00:00Z Series",
      "2026-12-03T15:00:00Z Moved",
      "2026-12-05T09:00:00Z Series",
      "2026-12-10T09:00:00Z Series",
    ]);
  });

  it("draws a rule with a part it does not read on its first day only", () => {
    const text = cal(...ev("UID:h", "DTSTART:20261201T090000Z", "RRULE:FREQ=HOURLY;COUNT=5"));
    expect(starts(text, "2026-12-01", "2026-12-31")).toEqual(["2026-12-01T09:00:00Z"]);
  });

  it("answers only the range, an old daily series included, and at most MAX_OCCURRENCES", () => {
    const old = cal(...ev("UID:o", "DTSTART;VALUE=DATE:19700101", "RRULE:FREQ=DAILY"));
    expect(starts(old, "2026-12-01", "2026-12-03")).toEqual([
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
    ]);
    const many = cal(...ev("UID:m", "DTSTART;VALUE=DATE:20260101", "RRULE:FREQ=DAILY"));
    const lots = Array.from({ length: 20 }, () => many).join("\r\n");
    expect(occurrences(readCalendar(lots).events, "2026-01-01", "2026-12-31")).toHaveLength(MAX_OCCURRENCES);
  });

  it("leaves a cancelled event out", () => {
    expect(starts(cal(...ev("UID:c", "DTSTART;VALUE=DATE:20261203", "STATUS:CANCELLED")), "2026-12-01", "2026-12-31")).toEqual(
      [],
    );
  });
});
