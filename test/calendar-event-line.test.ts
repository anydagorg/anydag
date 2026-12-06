import { describe, expect, test } from "vitest";

import { remindChoices, remindWords, repeatChoices, skipWords, timeTyped } from "@/calendar/eventLine";

describe("a time as typed, in the 24-hour clock", () => {
  test.each([
    ["9", "09:00"],
    ["09", "09:00"],
    ["930", "09:30"],
    ["0930", "09:30"],
    ["9:30", "09:30"],
    ["9.30", "09:30"],
    ["9h30", "09:30"],
    ["17h", "17:00"],
    [" 23:59 ", "23:59"],
    ["0:00", "00:00"],
  ])("%s is %s", (raw, want) => expect(timeTyped(raw)).toBe(want));

  test.each(["", "24:00", "9:60", "9:3", "5pm", "noon", "12345", "-1"])("%s is no time", (raw) =>
    expect(timeTyped(raw)).toBeUndefined(),
  );
});

describe("an event's line", () => {
  test("offers no repeat and the six words, and the file's own when it is another", () => {
    expect(repeatChoices(undefined).map((c) => c.value)).toEqual([
      null,
      "daily",
      "weekdays",
      "weekly",
      "every 2 weeks",
      "monthly",
      "yearly",
    ]);
    expect(repeatChoices("every 3 weeks").at(-1)).toEqual({ value: "every 3 weeks", label: "Every 3 weeks" });
  });

  test("says a reminder in words, and offers the file's own", () => {
    expect(remindWords(undefined)).toBe("");
    expect(remindWords("0m")).toBe("Reminder at the start");
    expect(remindWords("30m")).toBe("Reminder 30 min before");
    expect(remindWords("2d")).toBe("Reminder 2 days before");
    expect(remindChoices("45m").at(-1)).toEqual({ value: "45m", label: "45 min before" });
    expect(remindChoices("30m")).toHaveLength(7);
  });

  test("names the dates a series skips, and counts many", () => {
    const series = { start: "2026-12-04", repeat: "weekly" };
    expect(skipWords(series, "2026")).toBe("");
    expect(skipWords({ ...series, skip: ["2026-12-25"] }, "2026")).toBe("Not on Fri, Dec 25");
    expect(skipWords({ ...series, skip: ["2026-12-11", "2026-12-25", "2027-01-01"] }, "2026")).toBe("Skips 3 dates");
    expect(skipWords({ start: "2026-12-04", skip: ["2026-12-25"] }, "2026")).toBe("");
  });
});
