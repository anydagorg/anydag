/**
 * An outside event kept in the vault (#739, decision C2.4): asking how kept events' outside events
 * stand, keeping one, and taking the offer to move a kept file to its outside event's time.
 *
 * Load-bearing:
 * - **A refresh never writes to the vault.** `/api/calendars/kept` reads the copies the app already has
 *   and answers; it writes nothing anywhere. The file changes only through `/__board/event/kept`, the
 *   person's yes, which carries the `base` the offer was drawn from — a stale one is a 409.
 * - **`from:` is the calendar's name, never its address**: the address stays in the app's home
 *   (`server/calendars.ts`), and nothing here reads or answers it.
 * - **Keeping twice makes one file**: an event already kept answers the file that keeps it.
 */

import type { Hono } from "hono";

import { keptText, sameTime, tieKey, type TiedEvent, type Times } from "../../src/calendar/kept";
import { eventOf, hasOffset, isDay, momentOf, timeOf, withEvent, type NoteEvent } from "../../src/note/event";
import { CalendarRefused } from "../calendars";
import type { Session } from "../context";
import { placed } from "../frontmatter";
import { bodyAs, err, mustRead } from "../http";
import { KeepBody, FollowBody, TIES_MAX, TiesBody } from "../schema/kept";
import { Conflict } from "../vault";
import { createTitled, zoneOf } from "./docs";

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** A calendar's refusal as the route's, as `/api/calendars` says it. */
function refusing<T>(work: () => T): T {
  try {
    return work();
  } catch (e) {
    if (e instanceof CalendarRefused) throw err(e.status, e.message, { code: e.problem });
    throw e;
  }
}

/**
 * An outside time as a file of this vault writes one (`src/note/event.ts`): a date as it is, and a
 * time as its wall clock in the vault's zone with that zone's offset — a time the calendar wrote with
 * no offset is read in that zone.
 */
function local(key: "start" | "end", when: string, zone: string): string {
  if (isDay(when)) return when;
  if (hasOffset(when)) return timeOf(momentOf(when), zone);
  return placed(key, when, zone);
}

/** An outside event's times, spelt as this vault writes them. */
function localTimes(t: Times, zone: string): Times {
  return { start: local("start", t.start, zone), ...(t.end ? { end: local("end", t.end, zone) } : {}) };
}

/** The pairs a body asks about: each a `{from, uid}` of two strings, at most `TIES_MAX`. */
function pairsOf(raw: unknown): { from: string; uid: string }[] {
  if (!Array.isArray(raw) || raw.length > TIES_MAX) throw err(400, `\`kept\` is a list of at most ${TIES_MAX} \`{from, uid}\``);
  return raw.map((p) => {
    const { from, uid } = (p ?? {}) as { from?: unknown; uid?: unknown };
    if (typeof from !== "string" || typeof uid !== "string") throw err(400, "each of `kept` is `{from, uid}`, two strings");
    return { from, uid };
  });
}

/** The note in the vault that keeps `event` already, when one does: same calendar, same id, and — a series — same start. */
function keptAlready(
  events: Readonly<Record<string, NoteEvent>>,
  from: string,
  uid: string,
  start: string,
  series: boolean,
): string | undefined {
  for (const [name, e] of Object.entries(events))
    if (e.from === from && e.uid === uid && (!series || sameTime({ start: e.start }, { start }))) return name;
  return undefined;
}

export function keptRoutes(app: Hono, s: Session): void {
  app.post("/api/calendars/kept", async (c) => {
    const b = await bodyAs(c, TiesBody);
    const seen = new Map<string, unknown>();
    const kept = pairsOf(b.kept).map((p) => {
      const key = tieKey(p);
      if (!seen.has(key)) seen.set(key, { ...p, ...s.calendars.tie(p.from, p.uid) });
      return seen.get(key);
    });
    return c.json({ kept });
  });

  app.post("/__board/event/keep", async (c) => {
    const b = await bodyAs(c, KeepBody);
    const id = str(b.calendar);
    const uid = typeof b.uid === "string" ? b.uid : "";
    if (!id || !uid) throw err(400, "send the `calendar`'s id and the event's `uid`");
    const start = typeof b.start === "string" ? b.start : undefined;
    const { calendar, event, series } = refusing(() => s.calendars.occurrence(id, uid, start));
    const tree = await s.vault.tree();
    const had = keptAlready(tree.events, calendar, uid, event.start, series);
    if (had) return c.json({ name: had, id: await s.vault.peekId(had, "note"), event: tree.events[had] ?? null, made: false });
    const at: TiedEvent = { ...event, ...localTimes(event, zoneOf(s)) };
    const folder = str(b.folder).replace(/^\/+|\/+$/g, "");
    const name = await createTitled(s, folder ? `${folder}/event` : "event", keptText(at, { from: calendar, uid }));
    const v = await mustRead(s.vault, name, "note");
    return c.json({ name, id: await s.vault.peekId(name, "note"), event: eventOf(v.text) ?? null, made: true });
  });

  app.post("/__board/event/kept", async (c) => {
    const b = await bodyAs(c, FollowBody);
    const name = str(b.name);
    if (!name || typeof b.base !== "string") throw err(400, "send the note's `name` and the `base` it was read at");
    const current = await mustRead(s.vault, name, "note");
    if (b.base !== current.base) throw new Conflict(current.base, current.text);
    const event = eventOf(current.text);
    if (!event?.from || !event.uid) throw err(400, `\`${name}\` was not kept from another calendar`);
    const tie = s.calendars.tie(event.from, event.uid);
    switch (tie.state) {
      case "absent":
        throw err(400, `No calendar called ${event.from} is added on this machine: \`${name}\` stays as it is.`, {
          code: "absent",
        });
      case "gone":
        throw err(404, `The event is gone from ${event.from}: \`${name}\` stays as it is.`, { code: "gone" });
      case "repeats":
        throw err(400, `The event repeats in ${event.from}: \`${name}\` is one occurrence of it, and has no time to follow.`, {
          code: "repeats",
        });
      case "here":
        break;
      default:
        return assertNever(tie);
    }
    if (sameTime(event, tie.event)) return c.json({ name, event, changed: false });
    const now = localTimes(tie.event, zoneOf(s));
    const next = withEvent(current.text, { start: now.start, end: now.end ?? null });
    await s.vault.write(name, "note", next, current.base);
    return c.json({ name, event: eventOf(next) ?? null, changed: true });
  });
}

function assertNever(x: never): never {
  throw new Error(`not a tie: ${JSON.stringify(x)}`);
}
