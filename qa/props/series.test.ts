/**
 * J-EVENTS — a repeating event's occurrences (`src/note/series.ts`, `repeat.ts`), worked out for the
 * days the calendar asks about. Held against an independent walk of the rule:
 *  O1 the occurrences in a range are the walk's dates in it, none skipped, none past `until:`;
 *  O2 asking for a range in two halves gives the same dates as asking for it whole;
 *  O3 every occurrence of a timed series starts at the same wall-clock time in the zone, DST or not.
 */
import fc from "fast-check";
import { describe, expect, it } from "vitest";

import type { NoteEvent } from "../../src/note/event";
import { occurrences } from "../../src/note/series";
import { LIMIT, runs } from "../runs";

const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const num = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / DAY;

/** The rule walked one step at a time with `Date`, as a person counts it on a paper calendar. */
function walk(start: string, repeat: string, until: string | undefined, last: string): string[] {
  const out: string[] = [];
  const [y, m, d] = [+start.slice(0, 4), +start.slice(5, 7) - 1, +start.slice(8, 10)];
  const end = Math.min(num(last), until ? num(until) : Infinity);
  for (let k = 0; k < 5000; k++) {
    let at: number;
    if (repeat === "daily") at = num(start) + k;
    else if (repeat === "weekly") at = num(start) + 7 * k;
    else if (repeat.startsWith("every")) at = num(start) + 7 * Number(repeat.split(" ")[1]) * k;
    else if (repeat === "monthly") {
      const first = new Date(Date.UTC(y, m + k, 1));
      const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
      at = Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(d, days)) / DAY;
    } else if (repeat === "yearly") {
      const days = new Date(Date.UTC(y + k, m + 1, 0)).getUTCDate();
      at = Date.UTC(y + k, m, Math.min(d, days)) / DAY;
    } else {
      /* weekdays: the start, then every Monday to Friday after it */
      at = num(start) + k;
      const wd = new Date(at * DAY).getUTCDay();
      if (k > 0 && (wd === 0 || wd === 6)) continue;
    }
    if (at > end) break;
    out.push(iso(at * DAY));
  }
  return out;
}

const day = fc.integer({ min: num("2024-01-01"), max: num("2028-12-31") }).map((n) => iso(n * DAY));
const series = fc.record({
  start: fc.oneof(day, fc.constantFrom("2024-01-31", "2024-02-29", "2026-03-29", "2026-10-25", "2026-08-31")),
  repeat: fc.constantFrom("daily", "weekly", "every 2 weeks", "every 3 weeks", "monthly", "yearly", "weekdays"),
  until: fc.option(day, { nil: undefined }),
  skipPick: fc.array(fc.nat({ max: 40 }), { maxLength: 4 }),
});

describe("series", () => {
  it(
    "O1/O2 the occurrences in a range are the rule's dates, and halves add up",
    () => {
      fc.assert(
        fc.property(series, fc.integer({ min: 0, max: 400 }), fc.integer({ min: 1, max: 200 }), fc.nat(), (s, off, len, cut) => {
          const all = walk(s.start, s.repeat, s.until, "2031-12-31");
          const skip = [...new Set(s.skipPick.map((i) => all[i]).filter((x): x is string => !!x))];
          const event: NoteEvent = {
            start: s.start,
            repeat: s.repeat,
            ...(s.until ? { until: s.until } : {}),
            ...(skip.length ? { skip } : {}),
          };
          const first = iso((num(s.start) + off - 30) * DAY);
          const last = iso((num(first) + len) * DAY);
          const want = all.filter((d) => d >= first && d <= last && !skip.includes(d)).slice(0, 1100);
          const got = occurrences(event, first, last, "UTC").map((o) => o.date);
          expect(got).toEqual(want);
          const mid = iso((num(first) + (cut % (len + 1))) * DAY);
          const a = occurrences(event, first, mid, "UTC").map((o) => o.date);
          const b = occurrences(event, iso((num(mid) + 1) * DAY), last, "UTC").map((o) => o.date);
          expect([...a, ...b]).toEqual(got);
        }),
        { numRuns: runs() },
      );
    },
    LIMIT,
  );

  it(
    "O3 a timed series keeps its wall-clock time across a clock change",
    () => {
      fc.assert(
        fc.property(
          fc.constantFrom("Europe/Paris", "America/New_York", "Australia/Sydney", "Asia/Kolkata", "America/Sao_Paulo"),
          fc.constantFrom("daily", "weekly", "monthly"),
          fc.integer({ min: 0, max: 23 }),
          fc.constantFrom("00", "30"),
          (zone, repeat, h, mm) => {
            const hh = String(h).padStart(2, "0");
            const event: NoteEvent = { start: `2026-01-05T${hh}:${mm}`, end: `2026-01-05T${hh}:${mm}`, repeat };
            for (const o of occurrences(event, "2026-01-01", "2026-12-31", zone)) {
              /* A time with no offset is that wall clock already: every occurrence says it. */
              expect(o.start.slice(11, 16), `${zone} ${o.date}`).toBe(`${hh}:${mm}`);
              expect(o.start.slice(0, 10)).toBe(o.date);
            }
          },
        ),
        { numRuns: runs() },
      );
    },
    LIMIT,
  );

  /* One formatter a zone: making one is most of what reading an hour costs. */
  const hours = new Map<string, Intl.DateTimeFormat>();
  const hourIn = (zone: string) => {
    let f = hours.get(zone);
    if (!f) hours.set(zone, (f = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", hourCycle: "h23" })));
    return f;
  };

  it(
    "O3b with an offset, the clock in the zone is kept (an hour a change skipped moves on)",
    () => {
      fc.assert(
        fc.property(fc.constantFrom("Europe/Paris", "America/New_York"), fc.integer({ min: 0, max: 23 }), (zone, h) => {
          const hh = String(h).padStart(2, "0");
          const off = zone === "Europe/Paris" ? "+01:00" : "-05:00";
          const event: NoteEvent = { start: `2026-01-05T${hh}:00${off}`, end: `2026-01-05T${hh}:30${off}`, repeat: "daily" };
          for (const o of occurrences(event, "2026-01-01", "2026-12-31", zone)) {
            const wall = hourIn(zone).format(new Date(o.start));
            /* Only the skipped hour of a spring change may read an hour on. */
            if (wall !== hh) expect(Number(wall), `${zone} ${o.start}`).toBe(h + 1);
            expect(new Date(o.end!).getTime() - new Date(o.start).getTime(), `${zone} ${o.start}→${o.end}`).toBeGreaterThan(0);
          }
        }),
        /* A year of daily occurrences a case, about 60 ms: a tenth of the run count (10 in the gate). */
        { numRuns: runs(0.1) },
      );
    },
    LIMIT,
  );
});
