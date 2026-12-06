/**
 * The words and the choices of an event's line (#745, decision C4.0): how it repeats and what it
 * skips, how long before it reminds, the menus those two open, and a time of day as a person types
 * one. Plain strings: no DOM and no React, held by `test/calendar-event-line.test.ts`.
 *
 * **One clock everywhere** (C5.0): a time is typed in the 24-hour clock the calendar draws, and
 * written back as it draws it, `09:30`. No browser field, whose clock is the machine's.
 */
import { remindMs } from "../note/remind";
import type { NoteEvent } from "../note/event";
import { dayWords } from "./model";

/**
 * A time of day as typed, as `HH:MM` — `9`, `09`, `930`, `0930`, `9:30`, `9.30`, `9h30`, `17h` — or
 * `undefined` when it is no time of a 24-hour clock.
 */
export function timeTyped(raw: string): string | undefined {
  const s = raw.trim().toLowerCase().replace(/\s+/g, "");
  const m = /^(\d{1,2})(?:[:.h](\d{2})?)?$/.exec(s) ?? /^(\d{1,2})(\d{2})$/.exec(s);
  if (!m) return undefined;
  const hour = Number(m[1]);
  const minute = Number(m[2] ?? 0);
  if (hour > 23 || minute > 59) return undefined;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/** One row of a menu of words: what it writes, `null` taking the line out, and what it says. */
export interface Choice {
  value: string | null;
  label: string;
}

const REPEATS: readonly Choice[] = [
  { value: null, label: "Does not repeat" },
  { value: "daily", label: "Daily" },
  { value: "weekdays", label: "Every weekday" },
  { value: "weekly", label: "Weekly" },
  { value: "every 2 weeks", label: "Every 2 weeks" },
  { value: "monthly", label: "Monthly" },
  { value: "yearly", label: "Yearly" },
];

const REMINDS: readonly Choice[] = [
  { value: null, label: "No reminder" },
  { value: "0m", label: "At the start" },
  { value: "5m", label: "5 min before" },
  { value: "10m", label: "10 min before" },
  { value: "30m", label: "30 min before" },
  { value: "1h", label: "1 h before" },
  { value: "1d", label: "1 day before" },
];

/** A menu's rows, with the file's own value a row of its own when it is none of them. */
const withOwn = (rows: readonly Choice[], now: string | undefined, said: (value: string) => string): readonly Choice[] =>
  !now || rows.some((r) => r.value === now) ? rows : [...rows, { value: now, label: said(now) }];

const capital = (s: string): string => s[0]!.toUpperCase() + s.slice(1);

/** The repeat menu's rows, `now` the file's `repeat:`. */
export const repeatChoices = (now: string | undefined): readonly Choice[] => withOwn(REPEATS, now, capital);

const UNIT: Readonly<Record<string, (n: number) => string>> = {
  m: (n) => `${n} min`,
  h: (n) => `${n} h`,
  d: (n) => `${n} ${n === 1 ? "day" : "days"}`,
};

/** How long before the start, in words: `30 min before`, `At the start`. */
export function beforeWords(remind: string): string {
  if (remindMs(remind) === 0) return "At the start";
  return `${UNIT[remind.slice(-1)]!(Number(remind.slice(0, -1)))} before`;
}

/** The reminder menu's rows, `now` the file's `remind:`. */
export const remindChoices = (now: string | undefined): readonly Choice[] => withOwn(REMINDS, now, beforeWords);

/** An event's reminder on its line: `Reminder 30 min before`, `Reminder at the start`; nothing for none. */
export function remindWords(remind: string | undefined): string {
  if (!remind) return "";
  const words = beforeWords(remind);
  return `Reminder ${words === "At the start" ? "at the start" : words}`;
}

/** The most skipped days a line names; past that it counts them. */
const NAMED = 2;

/** The days a series skips, on its line: `Not on Fri, Dec 25`, `Skips 4 dates`; nothing for none. */
export function skipWords(event: NoteEvent, thisYear?: string): string {
  const skip = event.repeat ? (event.skip ?? []) : [];
  if (!skip.length) return "";
  if (skip.length > NAMED) return `Skips ${skip.length} dates`;
  return `Not on ${skip.map((d) => dayWords(d, thisYear)).join(" and ")}`;
}
