import { describe, expect, it } from "vitest";

import { draggedOver, minuteIn, pressedAt, readAs, readTyped, retimed, timeTyped, typedEvent } from "@/calendar/typed";

/**
 * What is typed into an event's row (#746, C5.2): a time typed first is its time, with none the
 * event is all day. A time needs a colon, on the 24-hour clock.
 */

const at = (hours: number, minutes = 0) => hours * 60 + minutes;

describe("a leading time", () => {
  it.each([
    ["16:30 Dentist", at(16, 30), "Dentist"],
    ["9:00 Standup", at(9), "Standup"],
    ["09:00 Standup", at(9), "Standup"],
    ["0:00 Midnight", 0, "Midnight"],
    ["23:59 Last minute", at(23, 59), "Last minute"],
    ["  16:30   Dentist  ", at(16, 30), "Dentist"],
    ["16:30 - Dentist", at(16, 30), "Dentist"],
    ["16:30 – Dentist", at(16, 30), "Dentist"],
    ["16:30 3 things", at(16, 30), "3 things"],
    ["16:30 -1 on the door", at(16, 30), "-1 on the door"],
    ["16:30 Call at 17:00", at(16, 30), "Call at 17:00"],
  ])("%j is a time and a name", (words, from, name) => {
    expect(readTyped(words)).toEqual({ time: { from }, name });
  });

  it.each([
    ["14:00-15:30 Review", at(14), at(15, 30)],
    ["14:00 - 15:30 Review", at(14), at(15, 30)],
    ["14:00–15:30 Review", at(14), at(15, 30)],
    ["14:00—15:30 Review", at(14), at(15, 30)],
    ["23:00-24:00 Review", at(23), at(24)],
    ["23:00-01:00 Review", at(23), at(1)],
  ])("%j is a time with an end", (words, from, to) => {
    expect(readTyped(words)).toEqual({ time: { from, to }, name: "Review" });
  });

  it.each([
    "3 things to buy",
    "9.30 Standup",
    "9h30 Standup",
    "9am Standup",
    "9 Standup",
    "1630 Dentist",
    "16:3 Dentist",
    "116:30 Dentist",
    "25:00 Dentist",
    "24:00 Dentist",
    "12:60 Dentist",
    "16:30pm Dentist",
    "16:30: Dentist",
    "14:00-25:00 Review",
    "14:00-24:30 Review",
    "Dentist 16:30",
    "-16:30 Dentist",
    "Dentist",
  ])("%j is a name", (words) => {
    expect(readTyped(words)).toEqual({ name: words });
  });

  it("alone is a time and no name", () => {
    expect(readTyped("16:30")).toEqual({ time: { from: at(16, 30) }, name: "" });
    expect(readTyped("14:00-15:30 ")).toEqual({ time: { from: at(14), to: at(15, 30) }, name: "" });
    expect(readTyped("14:00 - ")).toEqual({ time: { from: at(14) }, name: "" });
  });
});

describe("the event a row makes", () => {
  const paris = (words: string, day = "2031-03-12", last = day) => typedEvent(words, day, last, "Europe/Paris");

  it("is timed on the row's day, lasting the hour a new one does, written with the zone's offset", () => {
    expect(paris("16:30 Dentist")).toEqual({ title: "Dentist", start: "2031-03-12T16:30+01:00", end: null });
    expect(paris("9:00 Standup", "2031-07-01")).toEqual({ title: "Standup", start: "2031-07-01T09:00+02:00", end: null });
  });

  it("is all day with no time", () => {
    expect(paris("3 things to buy")).toEqual({ title: "3 things to buy", start: "2031-03-12", end: null });
  });

  it("is in the zone it is read in", () => {
    expect(typedEvent("16:30 Dentist", "2031-03-12", "2031-03-12", "America/New_York")).toEqual({
      title: "Dentist",
      start: "2031-03-12T16:30-04:00",
      end: null,
    });
    expect(typedEvent("0:15 Flight", "2031-01-01", "2031-01-01", "Asia/Kolkata")?.start).toBe("2031-01-01T00:15+05:30");
  });

  it("ends when it was said to, the next day where that is not after the start", () => {
    expect(paris("14:00-15:30 Review")?.end).toBe("2031-03-12T15:30+01:00");
    expect(paris("23:00-01:00 Party")?.end).toBe("2031-03-13T01:00+01:00");
    expect(paris("23:00-24:00 Party")?.end).toBe("2031-03-13T00:00+01:00");
    expect(paris("9:00-9:00 All round")?.end).toBe("2031-03-13T09:00+01:00");
  });

  it("runs through the row's last day when it was drawn over several", () => {
    expect(paris("Retreat", "2031-03-12", "2031-03-14")).toEqual({ title: "Retreat", start: "2031-03-12", end: "2031-03-14" });
    expect(paris("9:00 Retreat", "2031-03-12", "2031-03-14")).toEqual({
      title: "Retreat",
      start: "2031-03-12T09:00+01:00",
      end: "2031-03-14T10:00+01:00",
    });
    expect(paris("18:00-12:00 Retreat", "2031-03-12", "2031-03-14")?.end).toBe("2031-03-14T12:00+01:00");
  });

  it("keeps its length where the clock skips the hours typed", () => {
    /* Paris goes from 02:00 to 03:00 on 30 March 2031. */
    expect(paris("2:30-3:00 Night shift", "2031-03-30")).toEqual({
      title: "Night shift",
      start: "2031-03-30T03:30+02:00",
      end: "2031-03-30T04:00+02:00",
    });
    expect(paris("1:00-4:00 Night shift", "2031-03-30")?.end).toBe("2031-03-30T04:00+02:00");
  });

  it("is the same read for find and run's words as for the row's: one parser, so the time is taken off once", () => {
    expect(paris("16:30 Vet", "2031-03-11")).toEqual({ title: "Vet", start: "2031-03-11T16:30+01:00", end: null });
    expect(readAs("16:30 Vet")).toBe("16:30 – 17:30");
    /* What is left of the words when their first keys were lost is a name, never a time. */
    expect(paris("30 Vet", "2031-03-11")).toEqual({ title: "30 Vet", start: "2031-03-11", end: null });
  });

  it("is nothing without a name: a row left empty, or holding only a time, makes no file", () => {
    for (const words of ["", "   ", "16:30", "14:00-15:30 ", "16:30 - "]) expect(paris(words)).toBeNull();
  });
});

describe("what the row reads back", () => {
  it("is all day until a time is first", () => {
    expect(readAs("")).toBe("All day, or a time first");
    expect(readAs("Dentist")).toBe("All day");
    expect(readAs("Retreat", "Fri, Mar 14")).toBe("All day, to Fri, Mar 14");
  });

  it("is the hours it would take", () => {
    expect(readAs("16:30 Dentist")).toBe("16:30 – 17:30");
    expect(readAs("14:00-15:30 ")).toBe("14:00 – 15:30");
    expect(readAs("23:00-24:00 Late")).toBe("23:00 – 24:00");
    expect(readAs("23:30 Late")).toBe("23:30 – 00:30 next day");
    expect(readAs("23:00-01:00 Late")).toBe("23:00 – 01:00 next day");
    expect(readAs("9:00 Retreat", "Fri, Mar 14")).toBe("09:00 – 10:00, to Fri, Mar 14");
  });
});

describe("a drag over empty hours", () => {
  it("is read off the column the hours are drawn in", () => {
    const box = { top: 100, height: 600 };
    const hours = { from: 8, to: 18 };
    expect(minuteIn(box, 100, hours)).toBe(at(8));
    expect(minuteIn(box, 460, hours)).toBe(at(14));
    expect(minuteIn(box, 700, hours)).toBe(at(18));
    expect(minuteIn(box, 40, hours)).toBe(at(8));
  });

  it("covers the nearest quarters, whichever way it went, at least one", () => {
    expect(draggedOver(at(14, 2), at(15, 28))).toEqual({ from: at(14), to: at(15, 30) });
    expect(draggedOver(at(15, 30), at(14))).toEqual({ from: at(14), to: at(15, 30) });
    expect(draggedOver(at(14), at(14, 3))).toEqual({ from: at(14), to: at(14, 15) });
    expect(draggedOver(at(23, 59), at(24))).toEqual({ from: at(23, 45), to: at(24) });
  });

  it("started by a press is the quarter pressed", () => {
    expect(pressedAt(at(14, 14))).toEqual({ from: at(14) });
    expect(pressedAt(at(14, 59))).toEqual({ from: at(14, 45) });
    expect(pressedAt(at(24))).toEqual({ from: at(23, 45) });
  });

  it("is typed at the front of the row, as it would be by hand, keeping the name", () => {
    expect(timeTyped({ from: at(14), to: at(15, 30) })).toBe("14:00-15:30 ");
    expect(timeTyped({ from: at(9) })).toBe("09:00 ");
    expect(timeTyped({ from: at(23), to: at(24) })).toBe("23:00-24:00 ");
    expect(retimed("", { from: at(14), to: at(15, 30) })).toBe("14:00-15:30 ");
    expect(retimed("10:00 Dentist", { from: at(14) })).toBe("14:00 Dentist");
    expect(readTyped(retimed("Dentist", { from: at(23), to: at(24) }))).toEqual({
      time: { from: at(23), to: at(24) },
      name: "Dentist",
    });
  });
});
