/**
 * When an event's reminder is due (#737, decision C2.2): the arithmetic, and none of the noticing.
 *
 * **One pure function, {@link dueReminders}**, from (the vault's events, now, the zone) to the
 * reminders to show now and when to look again. The page's hook (`useReminders.ts`) calls it on every
 * change to the event list and when its timer rings, so moving an event moves its reminder and
 * trashing one takes it away with nothing to cancel. Held to a fake clock in `test/remind.test.ts`.
 *
 * **Once per occurrence.** A reminder's id is the event's name, the occurrence's date and the moment
 * it is due, so each occurrence fires once; a move or a new `remind:` is another moment and so another
 * reminder. **Written against a series' occurrences** ({@link occurrencesOf}, which asks `occurrences`
 * in `src/note/series.ts`, #736): an event that repeats reminds once per occurrence, each counted from
 * its own start, and a skipped date or one past `until:` is no occurrence, so it never reminds.
 *
 * **Only while the app is open, and never late**: a reminder is shown from its moment until its event
 * starts (a minute's grace for one that is due at the start), so a page opened a few minutes after a
 * reminder was due still shows it, and one opened after the event began shows nothing — the rule the
 * issue names as the simplest. Nothing is kept to show a reminder missed while the app was closed.
 *
 * No React, no DOM: the hook owns the timer, the storage and the notification.
 */
import { dayOf, hasOffset, isDay, type NoteEvent } from "../note/event";
import { remindMs } from "../note/remind";
import { type Occurrence, occurrences } from "../note/series";
import { instantOf } from "../note/zone";

/** How long after its moment a reminder due at its event's start (`remind: 0m`) may still be shown. */
export const GRACE_MS = 60_000;

/** The longest wait between two looks: a timer set for days drifts across a sleeping laptop. */
export const LOOK_MS = 60_000;

/** How far past now one look works reminders out: a day, which every look a minute apart covers again. */
const AHEAD_MS = 86_400_000;

/** How far ahead a reminder still counts as one to ask the browser's permission for. */
const YEAR_MS = 366 * AHEAD_MS;

/** One reminder of one occurrence of an event. */
export interface Reminder {
  /** `name@date@moment`: what is kept so each occurrence fires once. */
  id: string;
  /** The event's note. */
  name: string;
  /** The occurrence's date, the day its series puts it on (`series.ts`): the start's day for one event. */
  date: string;
  /** The occurrence's `start:` value, as the file (or its repeat) gives it. */
  start: string;
  /** Its `end:`, when it has one. */
  end?: string;
  /** When the occurrence starts, epoch milliseconds, in the zone. */
  begins: number;
  /** When the reminder is due: `begins` less the event's `remind:`. */
  at: number;
}

/**
 * The moment a `start:` value names in `zone`: a date is its midnight there — an all-day event's
 * reminder is counted from the start of its day — a time with an offset the instant it names, and one
 * without that wall-clock time there.
 */
export function beginsAt(start: string, zone: string): number {
  if (isDay(start)) {
    const [y, m, d] = start.split("-").map(Number) as [number, number, number];
    return instantOf({ year: y, month: m, day: d }, zone);
  }
  if (hasOffset(start)) return Date.parse(start);
  const [date, clock] = start.split("T") as [string, string];
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const [hh, mm, ss] = clock.split(":").map(Number) as [number, number, number | undefined];
  return instantOf({ year: y, month: m, day: d, hour: hh, minute: mm, second: ss ?? 0 }, zone);
}

/**
 * An event's occurrences that begin from `from` to `to`, epoch milliseconds, in `zone`: a series'
 * from `occurrences` (`src/note/series.ts`, #736) — never a skipped date or one after `until:` — and an
 * event that happens once, its one start or nothing. `limit` caps how many, earliest first.
 */
export function occurrencesOf(event: NoteEvent, from: number, to: number, zone: string, limit?: number): Occurrence[] {
  return occurrences(event, dayOf(from, zone), dayOf(to, zone), zone, limit).filter((o) => {
    const begins = beginsAt(o.start, zone);
    return begins >= from && begins <= to;
  });
}

/**
 * Every reminder of `events` whose occurrence starts from `from` to `to` and its reminder's length on,
 * by when it is due: each one due up to `to` is among them. An event with no `remind:` has none.
 */
export function remindersOf(events: Readonly<Record<string, NoteEvent>>, from: number, to: number, zone: string): Reminder[] {
  const out: Reminder[] = [];
  for (const [name, event] of Object.entries(events)) {
    if (!event.remind) continue;
    const before = remindMs(event.remind);
    for (const { date, start, end } of occurrencesOf(event, from, to + before, zone)) {
      const begins = beginsAt(start, zone);
      const at = begins - before;
      const id = `${name}@${date}@${new Date(at).toISOString()}`;
      out.push({ id, name, date, start, ...(end ? { end } : {}), begins, at });
    }
  }
  return out.sort((a, b) => a.at - b.at || a.name.localeCompare(b.name));
}

/** What to do now: the reminders to show, and when to look again (`undefined`: nothing ahead). */
export interface Due {
  due: Reminder[];
  /** Epoch milliseconds of the next look: the next reminder's moment, or `LOOK_MS` on, the sooner. */
  next: number | undefined;
  /** Whether any reminder is still ahead — what makes a browser ask for its permission (once). */
  ahead: boolean;
}

/**
 * The reminders due at `now` that have not fired — due, not yet past their event's start (or the
 * grace after a reminder at the start), and not in `fired` — and when to look again.
 */
export function dueReminders(
  events: Readonly<Record<string, NoteEvent>>,
  now: number,
  zone: string,
  fired: ReadonlySet<string> = new Set(),
): Due {
  const due: Reminder[] = [];
  let soonest: number | undefined;
  /* Every occurrence that has not begun, or began within the grace, with its reminder due by a day on. */
  for (const r of remindersOf(events, now - GRACE_MS, now + AHEAD_MS, zone)) {
    if (fired.has(r.id)) continue;
    if (r.at <= now) {
      if (now < Math.max(r.begins, r.at + GRACE_MS)) due.push(r);
    } else if (soonest === undefined || r.at < soonest) soonest = r.at;
  }
  const ahead = soonest !== undefined || laterReminder(events, now, zone);
  return { due, next: ahead ? Math.min(soonest ?? Number.POSITIVE_INFINITY, now + LOOK_MS) : undefined, ahead };
}

/** Whether any event with a reminder has an occurrence that begins within a year from now. */
function laterReminder(events: Readonly<Record<string, NoteEvent>>, now: number, zone: string): boolean {
  return Object.values(events).some((e) => !!e.remind && occurrencesOf(e, now, now + YEAR_MS, zone, 1).length > 0);
}

/** Fired ids kept, without those whose moment is more than a day gone: nothing old can fire again. */
export function keptFired(fired: Readonly<Record<string, number>>, now: number): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [id, at] of Object.entries(fired)) if (typeof at === "number" && at > now - 86_400_000) out[id] = at;
  return out;
}

/** In how long an occurrence starts, in words: `in 30 minutes`, `in 1 hour`, `now`. */
export function startsIn(begins: number, now: number): string {
  const minutes = Math.round((begins - now) / 60_000);
  if (minutes <= 0) return "now";
  if (minutes < 60) return `in ${minutes} minute${minutes === 1 ? "" : "s"}`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `in ${hours} hour${hours === 1 ? "" : "s"}`;
  const days = Math.round(hours / 24);
  return `in ${days} days`;
}
