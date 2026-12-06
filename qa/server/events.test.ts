/**
 * J-EVENTS — an event and its repeats through the routes (SM-EVENT in qa/state-machines.md): what
 * must be refused is refused with nothing written, and *this one* never leaves two copies of a day.
 */
import { finding } from "../finding";
import { afterEach, describe, expect, it } from "vitest";

import { server, type Server } from "./harness";

let s: Server;
afterEach(async () => {
  await s?.close();
});

const SERIES = "---\ntitle: Standup\nkind: event\nstart: 2026-12-07T09:00\nend: 2026-12-07T09:15\nrepeat: weekly\n---\nNotes.\n";
async function setup() {
  s = server();
  s.write("Standup", SERIES);
  return s;
}

describe("events", () => {
  it("refuses an event whose input does not hold, writing nothing", async () => {
    await setup();
    const bad = [
      { start: "2026-12-10T15:00", end: "2026-12-10T14:00" },
      { repeat: "every 0 weeks" },
      { repeat: "fortnightly" },
      { until: "2026-13-45" },
      { skip: ["2026-02-30"] },
      { start: "tomorrow" },
      { remind: "-5 minutes" },
    ];
    const got: Record<string, number> = {};
    for (const b of bad) {
      const r = await s.post("/__board/event", { name: "Standup", ...b });
      got[JSON.stringify(b)] = r.status;
      expect(s.text("Standup"), JSON.stringify(b)).toBe(SERIES);
    }
    expect(
      Object.values(got).every((x) => x === 400),
      JSON.stringify(got),
    ).toBe(true);
  });

  it("refuses *this one* on a day the series is not on, or skipped", async () => {
    await setup();
    expect(
      (await s.post("/__board/event/occurrence", { name: "Standup", date: "2026-12-08", start: "2026-12-08T10:00" })).status,
    ).toBe(400);
    const one = await s.post("/__board/event/occurrence", { name: "Standup", date: "2026-12-14", start: "2026-12-15T10:00" });
    expect(one.status, JSON.stringify(one.body)).toBe(200);
    const again = await s.post("/__board/event/occurrence", { name: "Standup", date: "2026-12-14", start: "2026-12-16T10:00" });
    expect(again.status).toBe(400);
  });
});

describe("two writers", () => {
  it("two *this one* moves of one day at once leave one copy, the other a 409", async () => {
    await setup();
    const answers = await Promise.all([
      s.post("/__board/event/occurrence", { name: "Standup", date: "2026-12-14", start: "2026-12-15T10:00" }),
      s.post("/__board/event/occurrence", { name: "Standup", date: "2026-12-14", start: "2026-12-16T10:00" }),
    ]);
    const list = (await s.get("/__board/list")).body;
    const made = Object.keys(list.events ?? {}).filter((n) => n !== "Standup");
    expect({ statuses: answers.map((r) => r.status).sort(), made: made.length }).toEqual({ statuses: [200, 409], made: 1 });
  });
});

const eventsOn = async (day: string) =>
  ((await s.get(`/__board/calendar?range=day&date=${day}`)).body.days as { events: { name: string }[] }[]).flatMap((d) =>
    d.events.map((e) => e.name),
  );

describe("findings", () => {
  finding("F-08 an `until` before the series starts is refused, not written", async () => {
    await setup();
    expect(await eventsOn("2026-12-07")).toContain("Standup");
    const r = await s.post("/__board/event", { name: "Standup", until: "2026-11-01" });
    /* Actual: 200, written, and the event is on no day at all — not even the day it starts. */
    expect({ status: r.status, on: await eventsOn("2026-12-07") }).toEqual({ status: 400, on: ["Standup"] });
  });
});
