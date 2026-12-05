/**
 * When an event's reminder is due (#737, decision C2.2): the arithmetic, and none of the noticing.
 *
 * **One pure function, {@link dueReminders}**, from (the vault's events, now, the zone) to the
 * reminders to show now and when to look again. The page's hook (`useReminders.ts`) calls it on every
 * change to the event list and when its timer rings, so moving an event moves its reminder and
 * trashing one takes it away with nothing to cancel. Held to a fake clock in `test/remind.test.ts`.
 *
 * **Once per occurrence.** A reminder's id is the event's name and the moment it is due, so it fires
 * once; a move or a new `remind:` is another moment and so another reminder. **Written against a
 * list of occurrences** ({@link occurrencesOf}): today the one start, and once an event repeats (#736)
 * its expansion over the range asked, so each occurrence reminds once without this file knowing how.
 *
 * **Only while the app is open, and never late**: a reminder is shown from its moment until its event
 * starts (a minute's grace for one that is due at the start), so a page opened a few minutes after a
 * reminder was due still shows it, and one opened after the event began shows nothing — the rule the
 * issue names as the simplest. Nothing is kept to show a reminder missed while the app was closed.
 *
 * No React, no DOM: the hook owns the timer, the storage and the notification.
 */
import { hasOffset, isDay, type NoteEvent } from "../note/event";
import { remindMs } from "../note/remind";
import { instantOf } from "../note/zone";

/** How long after its moment a reminder due at its event's start (`remind: 0m`) may still be shown. */
export const GRACE_MS = 60_000;

/** The longest wait between two looks: a timer set for days drifts across a sleeping laptop. */
export const LOOK_MS = 60_000;

/** One reminder of one occurrence of an event. */
export interface Reminder {
  /** `name@moment`: what is kept so it fires once. */
  id: string;
  /** The event's note. */
  name: string;
  /** The occurrence's `start:` value, as the file (or its repeat) gives it. */
  start: string;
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
 * The starts of an event's occurrences that begin from `from` to `to`, epoch milliseconds, in `zone`.
 * An event happens once, so it is its own start or nothing. **The one place a repeat (#736) plugs in**:
 * its expansion over the range goes here, and every reminder of it follows.
 */
export function occurrencesOf(event: NoteEvent, from: number, to: number, zone: string): string[] {
  const begins = beginsAt(event.start, zone);
  return begins >= from && begins <= to ? [event.start] : [];
}

/**
 * Every reminder of `events` whose occurrence starts from `from` to `to`, by when it is due. An event
 * with no `remind:` has none.
 */
export function remindersOf(events: Readonly<Record<string, NoteEvent>>, from: number, to: number, zone: string): Reminder[] {
  const out: Reminder[] = [];
  for (const [name, event] of Object.entries(events)) {
    if (!event.remind) continue;
    const before = remindMs(event.remind);
    for (const start of occurrencesOf(event, from, to + before, zone)) {
      const begins = beginsAt(start, zone);
      const at = begins - before;
      out.push({ id: `${name}@${new Date(at).toISOString()}`, name, start, begins, at });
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
  /* Every occurrence that has not begun, or began within the grace. */
  for (const r of remindersOf(events, now - GRACE_MS, Number.MAX_SAFE_INTEGER, zone)) {
    if (fired.has(r.id)) continue;
    if (r.at <= now) {
      if (now < Math.max(r.begins, r.at + GRACE_MS)) due.push(r);
    } else if (soonest === undefined || r.at < soonest) soonest = r.at;
  }
  const ahead = soonest !== undefined;
  return { due, next: ahead ? Math.min(soonest!, now + LOOK_MS) : undefined, ahead };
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
