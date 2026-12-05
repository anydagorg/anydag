/**
 * The other calendars' routes (#738). This machine's, so about no vault: they answer with none open.
 * Everything they answer is `Shown`, never an address (`server/calendars.ts`), and a refusal is one of
 * its `PROBLEMS`, whose sentences name no part of one.
 */

import type { Context, Hono } from "hono";

import { CalendarRefused, RANGE_MAX_DAYS } from "../calendars";
import type { Session } from "../context";
import { bodyAs, err } from "../http";
import { AddCalendarBody, ReadCalendarBody, RemoveCalendarBody } from "../schema/calendars";
import { dueOf } from "../../src/note/task";

/** A calendar's refusal as the route's: its status, its sentence, and its problem as the `code`. */
async function refusing<T>(work: () => T | Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (e) {
    if (e instanceof CalendarRefused) throw err(e.status, e.message, { code: e.problem });
    throw e;
  }
}

const idOf = (raw: unknown): string => (typeof raw === "string" ? raw : "");

function rangeOf(c: Context): { from: string; to: string } {
  const from = dueOf(c.req.query("from") ?? "");
  const to = dueOf(c.req.query("to") ?? "");
  if (!from || !to) throw err(400, "`from` and `to` are days: YYYY-MM-DD");
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
  if (days < 0 || days > RANGE_MAX_DAYS) throw err(400, `\`from\` to \`to\` is at most ${RANGE_MAX_DAYS} days, forwards`);
  return { from, to };
}

export function calendarRoutes(app: Hono, s: Session): void {
  app.get("/api/calendars", (c) => c.json({ calendars: s.calendars.list() }));

  app.post("/api/calendars/add", async (c) => {
    const b = await bodyAs(c, AddCalendarBody);
    if ((b.address === undefined) === (b.text === undefined))
      throw err(400, "send `address` or `text`, and not both", { code: "address" });
    const calendar = await refusing(() =>
      b.text !== undefined ? s.calendars.addFile(b.name, b.text) : s.calendars.addAddress(b.name, b.address),
    );
    return c.json({ calendar });
  });

  app.post("/api/calendars/read", async (c) => {
    const b = await bodyAs(c, ReadCalendarBody);
    if (b.id === undefined) return c.json({ calendars: await s.calendars.refresh() });
    await refusing(() => s.calendars.readOne(idOf(b.id)));
    return c.json({ calendars: s.calendars.list() });
  });

  app.post("/api/calendars/remove", async (c) => {
    const b = await bodyAs(c, RemoveCalendarBody);
    await refusing(() => s.calendars.remove(idOf(b.id)));
    return c.json({ calendars: s.calendars.list() });
  });

  app.get("/api/calendars/events", (c) => {
    const { from, to } = rangeOf(c);
    return c.json({ events: s.calendars.events(from, to), calendars: s.calendars.list() });
  });
}
