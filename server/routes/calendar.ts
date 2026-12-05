/**
 * What a day, a week or a month holds (#740): `GET /__board/calendar`. The answer is
 * `src/calendar/range.ts`'s `calendarRange`, the page's own, worked out over the listing the server
 * keeps (`Vault.tree()`, the index) — no file is read to answer it. This reads the three things only
 * the server knows here: today in the vault's time zone (`zoneOf`), the person's *Weeks start on* when
 * the caller does not say one, and the other calendars' copies (#738) over the days asked.
 */

import type { Hono } from "hono";

import { calendarRange, type OutsideIn, RANGES, type RangeKind, rangeDays } from "../../src/calendar/range";
import { todayIn } from "../../src/note/plan";
import { dueOf } from "../../src/note/task";
import { plusDays, weekStartOf } from "../../src/note/week";
import type { Session } from "../context";
import { err } from "../http";
import { zoneOf } from "./docs";
import { planNow } from "./week";

/** The other calendars' occurrences from `first` to `last` and a day either side, as the answer holds them. */
function outsideOver(s: Session, first: string, last: string): OutsideIn[] {
  const shown = new Map(s.calendars.list().map((c) => [c.id, c]));
  return s.calendars.events(plusDays(first, -1), plusDays(last, 1)).map((o) => ({
    id: o.calendar,
    uid: o.uid,
    title: o.title,
    calendar: shown.get(o.calendar)?.name ?? "Another calendar",
    read: shown.get(o.calendar)?.read ?? null,
    ...(o.where ? { where: o.where } : {}),
    event: { start: o.start, ...(o.end ? { end: o.end } : {}) },
  }));
}

export function calendarRangeRoutes(app: Hono, s: Session): void {
  app.get("/__board/calendar", async (c) => {
    const rawRange = c.req.query("range");
    const range = (rawRange === undefined || rawRange === "" ? "week" : rawRange) as RangeKind;
    if (!RANGES.includes(range)) throw err(400, `\`${rawRange}\` is not a range: ask for day, week or month`);
    const rawStart = c.req.query("weekStart");
    if (rawStart !== undefined && rawStart !== "" && !/^[0-6]$/.test(rawStart))
      throw err(400, `\`${rawStart}\` is not a day of the week: 0 is Sunday, 6 Saturday`);
    const zone = zoneOf(s);
    const today = todayIn(zone);
    const weekStart = rawStart === undefined || rawStart === "" ? planNow(s).weekStart : weekStartOf(rawStart);
    const rawDate = c.req.query("date");
    const date = rawDate === undefined || rawDate === "" || rawDate === "today" ? today : dueOf(rawDate);
    if (!date) throw err(400, `\`${rawDate}\` is not a date: write it YYYY-MM-DD`);
    const tree = await s.vault.tree();
    /* A day's and a week's answer say what next week holds, so its outside events are asked for too. */
    const over = rangeDays(range === "month" ? "month" : "week", date, weekStart);
    const outside = outsideOver(s, over.first, range === "month" ? over.last : plusDays(over.last, 7));
    return c.json(
      calendarRange({ ...tree, templates: s.vault.templatesFolder(), outside }, { range, date }, { today, weekStart, zone }),
    );
  });
}
