/**
 * An outside event kept in the vault (#739): the two lines read and written (`src/note/kept.ts`), and
 * which kept file stands for which outside event (`src/calendar/kept.ts`) — the same time, moved, gone,
 * a series, and a calendar not added on this machine.
 */
import { describe, expect, it } from "vitest";

import { keptText, matchKept, type OutsideOne, sameTime, type Tie, tieKey, tiesAsked } from "../src/calendar/kept";
import { eventOf, type NoteEvent } from "../src/note/event";
import { keptOf, keptOfFront, withKept } from "../src/note/kept";

describe("the two lines", () => {
  it("are read when both are strings that are not blank, trimmed", () => {
    expect(keptOfFront({ from: " Work ", uid: " abc@x " })).toEqual({ from: "Work", uid: "abc@x" });
    expect(keptOfFront({ from: "Work" })).toEqual({});
    expect(keptOfFront({ from: "Work", uid: "  " })).toEqual({});
    expect(keptOfFront({ from: "Work", uid: 12345 })).toEqual({});
    expect(keptOfFront(["from", "uid"])).toEqual({});
    expect(keptOfFront(null)).toEqual({});
  });

  it("are part of the event a note describes, and of nothing else", () => {
    const text = "---\nkind: event\nstart: 2026-12-08\nfrom: Work\nuid: abc\n---\n";
    expect(eventOf(text)).toEqual({ start: "2026-12-08", from: "Work", uid: "abc" });
    expect(keptOf(text)).toEqual({ from: "Work", uid: "abc" });
    expect(eventOf("---\nkind: task\nstart: 2026-12-08\nfrom: Work\nuid: abc\n---\n")).toBeUndefined();
  });

  it("are written after the event's last line, uid after from, every other byte kept", () => {
    const text = "---\ntitle: Review\nkind: event\nstart: 2026-12-08T10:00+01:00\nwhere: Room 4\ntags: [a]\n---\nBody.\n";
    expect(withKept(text, { from: "Work", uid: "abc" })).toBe(
      "---\ntitle: Review\nkind: event\nstart: 2026-12-08T10:00+01:00\nwhere: Room 4\nfrom: Work\nuid: abc\ntags: [a]\n---\nBody.\n",
    );
  });

  it("are replaced in place, and both taken out by null", () => {
    const text = "---\nkind: event\nfrom: Old\nstart: 2026-12-08\nuid: x\n---\n";
    expect(withKept(text, { from: "Work", uid: "z9" })).toBe("---\nkind: event\nfrom: Work\nstart: 2026-12-08\nuid: z9\n---\n");
    expect(withKept(text, null)).toBe("---\nkind: event\nstart: 2026-12-08\n---\n");
  });

  it("keep a CRLF block's line endings and a byte-order mark", () => {
    const text = "﻿---\r\nkind: event\r\nstart: 2026-12-08\r\n---\r\nBody.\r\n";
    expect(withKept(text, { from: "Work", uid: "abc" })).toBe(
      "﻿---\r\nkind: event\r\nstart: 2026-12-08\r\nfrom: Work\r\nuid: abc\r\n---\r\nBody.\r\n",
    );
  });

  it("quote a value YAML would read as something else", () => {
    const text = withKept("---\nkind: event\nstart: 2026-12-08\n---\n", { from: "2026", uid: "a: b" });
    expect(text).toContain('from: "2026"\nuid: "a: b"\n');
    expect(keptOf(text)).toEqual({ from: "2026", uid: "a: b" });
  });
});

describe("a new kept event", () => {
  it("is its title, kind, times and place as the outside event has them, then from and uid", () => {
    const text = keptText(
      { title: "Design review", start: "2026-12-08T10:00+01:00", end: "2026-12-08T11:00+01:00", where: "Room 4" },
      { from: "Work", uid: "abc@x" },
    );
    expect(text).toBe(
      "---\ntitle: Design review\nkind: event\nstart: 2026-12-08T10:00+01:00\nend: 2026-12-08T11:00+01:00\nwhere: Room 4\nfrom: Work\nuid: abc@x\n---\n",
    );
  });

  it("is given no end where the outside event had none, so the two are the same time", () => {
    const text = keptText({ title: "Standup", start: "2026-12-08T09:00Z" }, { from: "Work", uid: "s" });
    expect(eventOf(text)).toEqual({ start: "2026-12-08T09:00Z", from: "Work", uid: "s" });
  });
});

describe("sameTime", () => {
  it("compares moments, not spellings", () => {
    expect(sameTime({ start: "2026-12-08T09:00Z" }, { start: "2026-12-08T10:00+01:00" })).toBe(true);
    expect(sameTime({ start: "2026-12-08T09:00:30Z" }, { start: "2026-12-08T09:00Z" })).toBe(true);
    expect(sameTime({ start: "2026-12-08T09:00Z" }, { start: "2026-12-08T09:30Z" })).toBe(false);
  });

  it("tells an end, all day from timed, and a one-day end from none", () => {
    expect(sameTime({ start: "2026-12-08T09:00Z", end: "2026-12-08T10:00Z" }, { start: "2026-12-08T09:00Z" })).toBe(false);
    expect(sameTime({ start: "2026-12-08" }, { start: "2026-12-08T00:00Z" })).toBe(false);
    expect(sameTime({ start: "2026-12-08", end: "2026-12-08" }, { start: "2026-12-08" })).toBe(true);
    expect(sameTime({ start: "2026-12-08", end: "2026-12-09" }, { start: "2026-12-08" })).toBe(false);
  });
});

describe("matchKept", () => {
  const kept: NoteEvent = { start: "2026-12-08T09:00Z", end: "2026-12-08T10:00Z", from: "Work", uid: "abc" };
  const events: Record<string, NoteEvent> = { review: kept, lunch: { start: "2026-12-08T12:00Z" } };
  const outside: OutsideOne[] = [
    { calendar: "Work", uid: "abc", start: "2026-12-08T09:00Z", end: "2026-12-08T10:00Z", key: "o1" },
    { calendar: "Work", uid: "other", start: "2026-12-08T11:00Z", key: "o2" },
    { calendar: "Home", uid: "abc", start: "2026-12-08T09:00Z", key: "o3" },
  ];
  const ties = (tie: Tie) => new Map([[tieKey({ from: "Work", uid: "abc" }), tie]]);

  it("asks about each kept pair once", () => {
    expect(tiesAsked({ ...events, copy: kept })).toEqual([{ from: "Work", uid: "abc" }]);
  });

  it("draws one row for a kept file and its outside event at the same time", () => {
    const got = matchKept(events, outside, ties({ state: "here", event: { title: "Review", ...outside[0]! } }));
    expect(got.rows.get("review")).toEqual({ state: "same", calendar: "Work" });
    /* Only the same calendar's event with that id: another calendar's with the same id is its own. */
    expect([...got.hidden]).toEqual(["o1"]);
    expect(got.rows.has("lunch")).toBe(false);
  });

  it("draws a moved event's row at its new time, and leaves its outside event out wherever it is", () => {
    const moved = { title: "Review", start: "2026-12-09T14:00Z", end: "2026-12-09T15:00Z" };
    const there: OutsideOne[] = [{ calendar: "Work", uid: "abc", start: moved.start, end: moved.end, key: "o9" }];
    const got = matchKept(events, there, ties({ state: "here", event: moved }));
    expect(got.rows.get("review")).toEqual({
      state: "moved",
      calendar: "Work",
      now: { start: "2026-12-09T14:00Z", end: "2026-12-09T15:00Z" },
    });
    expect([...got.hidden]).toEqual(["o9"]);
    /* Moved out of the days shown: still moved, never gone — the tie is read over the whole calendar. */
    expect(matchKept(events, [], ties({ state: "here", event: moved })).rows.get("review")?.state).toBe("moved");
  });

  it("says an event gone from its calendar is gone, and keeps the file's row", () => {
    const got = matchKept(events, outside, ties({ state: "gone" }));
    expect(got.rows.get("review")).toEqual({ state: "gone", calendar: "Work" });
    expect(got.hidden.size).toBe(0);
  });

  it("leaves a file whose calendar is not added here a plain event, with no row and nothing left out", () => {
    for (const map of [ties({ state: "absent" }), new Map<string, Tie>()]) {
      const got = matchKept(events, outside, map);
      expect(got.rows.size).toBe(0);
      expect(got.hidden.size).toBe(0);
    }
  });

  it("matches a kept occurrence of a series at its own start only", () => {
    const series: OutsideOne[] = [
      { calendar: "Work", uid: "abc", start: "2026-12-01T09:00Z", key: "w1" },
      { calendar: "Work", uid: "abc", start: "2026-12-08T10:00+01:00", key: "w2" },
      { calendar: "Work", uid: "abc", start: "2026-12-15T09:00Z", key: "w3" },
    ];
    const got = matchKept(events, series, ties({ state: "repeats" }));
    expect(got.rows.get("review")).toEqual({ state: "same", calendar: "Work" });
    expect([...got.hidden]).toEqual(["w2"]);
    /* None at its start in view: a plain event, the series drawn whole. */
    const none = matchKept(events, [series[0]!], ties({ state: "repeats" }));
    expect(none.rows.size).toBe(0);
    expect(none.hidden.size).toBe(0);
  });
});
