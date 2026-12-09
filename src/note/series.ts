/**
 * A series' occurrences: the days an event that repeats falls on, worked out for the days somebody
 * asks about and never stored (#736, C2.1). `occurrences` is the one place it is done — the calendar,
 * `event_list` and the route that moves one occurrence alone all call it — and it draws nothing.
 *
 * **Every occurrence keeps the series' wall clock, in the vault's time zone.** A weekly call at nine
 * is at nine the week the clocks change too, so its offset is that day's (`offsetAt`), and an hour
 * no clock showed — two-thirty on a spring-forward night — is read an hour on, `instantOf`'s rule.
 * A time written with no offset stays a wall-clock time with none.
 *
 * **The first occurrence is the start**, whatever the rule, and the rest step from it:
 *
 * - `daily` and `every N weeks` by a fixed number of days;
 * - `weekdays` to each Monday to Friday after the start;
 * - `monthly` to the start's day of each month — **the month's last day in a month too short for
 *   it**, so a series on 31 January falls on 28 or 29 February and on 31 March;
 * - `yearly` to the start's day of each year — **29 February falls on 28 February** in a year that
 *   has none.
 *
 * Each step is counted from the start, never from the occurrence before, which is what lets a short
 * month not drag every later one back. **It jumps to the range**: the first step that can touch it
 * is worked out by arithmetic, so a range a year away from a series ten years old costs what the
 * range holds, not the ten years before it.
 *
 * An occurrence's **date** is the day the rule puts it on — what `skip:` names and what `until:`
 * (included) is compared with. An `until:` before the start is therefore a series with no occurrence
 * at all: such a file written by hand reads that way, and every writer refuses to make one
 * ({@link untilProblem}, #818).
 *
 * No browser, no React, no `@/` aliases: the server and the CLI bundle this.
 */
import { hasOffset, isDay, offsetAt, timeOf, withEvent, type NoteEvent } from "./event";
import { ruleOf, withSeries } from "./repeat";
import { instantOf, utc, wallOf } from "./zone";

/** One occurrence: the day the rule puts it on, and its start and end written as the series' are. */
export interface Occurrence {
  date: string;
  start: string;
  end?: string;
}

/** The most occurrences one call answers: a daily series over three years. */
const MOST_OCCURRENCES = 1100;

const DAY_MS = 86_400_000;
const pad = (n: number, w = 2) => String(n).padStart(w, "0");

/** A day's number since 1970-01-01, on the calendar, where no clock changes. */
const dayNumber = (day: string): number =>
  Math.round(utc(Number(day.slice(0, 4)), Number(day.slice(5, 7)), Number(day.slice(8, 10))) / DAY_MS);

/** The day a number names, `YYYY-MM-DD`. */
function dayAt(n: number): string {
  const at = new Date(n * DAY_MS);
  return `${pad(at.getUTCFullYear(), 4)}-${pad(at.getUTCMonth() + 1)}-${pad(at.getUTCDate())}`;
}

/** How many days month `m` (1 to 12) of year `y` has. */
const daysIn = (y: number, m: number): number => new Date(utc(y, m + 1, 0)).getUTCDate();

/** A wall-clock time of day. */
interface Clock {
  hour: number;
  minute: number;
  second: number;
}

/** A moment as a clock in `zone` reads it: its day, and its time of day. A time with no offset is that wall clock already. */
function wallIn(when: string, zone: string): { day: string } & Clock {
  if (hasOffset(when)) {
    const w = wallOf(new Date(when), zone);
    return { day: `${pad(w.year, 4)}-${pad(w.month)}-${pad(w.day)}`, hour: w.hour, minute: w.minute, second: w.second };
  }
  const [day, clock] = when.split("T") as [string, string];
  const [hour, minute, second] = clock.split(":").map(Number) as [number, number, number | undefined];
  return { day, hour, minute, second: second ?? 0 };
}

/** The instant a clock in `zone` shows `clock` on `day` — `instantOf`'s, an hour on in a gap. */
const instantOn = (day: string, clock: Clock, zone: string): number =>
  instantOf(
    {
      year: Number(day.slice(0, 4)),
      month: Number(day.slice(5, 7)),
      day: Number(day.slice(8, 10)),
      hour: clock.hour,
      minute: clock.minute,
      second: clock.second,
    },
    zone,
  );

/**
 * A time on `day` at `clock` in `zone`, written in the form of `like`: with seconds when it has them,
 * and with that day's offset when it has one — read through `instantOf`, so an hour a clock change
 * skipped is written as the hour the clocks show. With no offset it is the wall clock as it is.
 */
function timeOn(day: string, clock: Clock, like: string, zone: string): string {
  const seconds = /T\d{2}:\d{2}:\d{2}/.test(like);
  const hhmm = (c: Clock) => `${pad(c.hour)}:${pad(c.minute)}${seconds ? `:${pad(c.second)}` : ""}`;
  if (!hasOffset(like)) return `${day}T${hhmm(clock)}`;
  const at = instantOn(day, clock, zone);
  const w = wallOf(at, zone);
  return `${pad(w.year, 4)}-${pad(w.month)}-${pad(w.day)}T${hhmm(w)}${offsetAt(at, zone)}`;
}

/** The value `when` names moved by `days` along the calendar, its time of day kept on the clock in `zone`. */
function moved(when: string, days: number, zone: string): string {
  if (isDay(when)) return dayAt(dayNumber(when) + days);
  const w = wallIn(when, zone);
  return timeOn(dayAt(dayNumber(w.day) + days), w, when, zone);
}

/** An event's shape, read once: the day it starts on, how many days on it ends, and its clocks. */
interface Shape {
  base: number;
  /** Days from the start's day to the end's, `0` with no end. */
  span: number;
  start?: Clock;
  end?: Clock;
}

function shapeOf(event: NoteEvent, zone: string): Shape {
  if (isDay(event.start)) {
    const base = dayNumber(event.start);
    const last = event.end && isDay(event.end) ? dayNumber(event.end) : base;
    return { base, span: Math.max(0, last - base) };
  }
  const start = wallIn(event.start, zone);
  const base = dayNumber(start.day);
  if (!event.end || isDay(event.end)) return { base, span: 0, start };
  const end = wallIn(event.end, zone);
  return { base, span: Math.max(0, dayNumber(end.day) - base), start, end };
}

/**
 * The day number of the series' `k`th step, `0` being the start, for every rule but `weekdays`, which
 * is not a fixed step and is walked instead.
 */
function step(rule: ReturnType<typeof ruleOf>, base: number, k: number): number {
  if (rule.every === "day") return base + k;
  if (rule.every === "week") return base + 7 * rule.n * k;
  const day = dayAt(base);
  const [y, m, d] = [Number(day.slice(0, 4)), Number(day.slice(5, 7)), Number(day.slice(8, 10))];
  if (rule.every === "month") {
    const months = y * 12 + (m - 1) + k;
    const [year, month] = [Math.floor(months / 12), (months % 12) + 1];
    return dayNumber(`${pad(year, 4)}-${pad(month)}-${pad(Math.min(d, daysIn(year, month)))}`);
  }
  /* A year: 29 February is 28 February in a year without it. */
  return dayNumber(`${pad(y + k, 4)}-${pad(m)}-${pad(Math.min(d, daysIn(y + k, m)))}`);
}

/** The first step whose day can be `lo` or later — by arithmetic, never by walking the steps before it. */
function firstStep(rule: ReturnType<typeof ruleOf>, base: number, lo: number): number {
  if (lo <= base) return 0;
  if (rule.every === "day") return lo - base;
  if (rule.every === "week") return Math.ceil((lo - base) / (7 * rule.n));
  const [a, b] = [dayAt(base), dayAt(lo)];
  const months = (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));
  /* The step in `lo`'s own month or year may fall before it; the loop passes over that one. */
  return rule.every === "month" ? Math.max(0, months) : Math.max(0, Math.floor(months / 12));
}

/** The occurrence on `date`, written in the series' own form. */
function occurrenceOn(event: NoteEvent, shape: Shape, date: number, zone: string): Occurrence {
  const day = dayAt(date);
  if (!shape.start) {
    const end = event.end ? { end: dayAt(date + shape.span) } : {};
    return { date: day, start: day, ...end };
  }
  const start = timeOn(day, shape.start, event.start, zone);
  if (!shape.end || !event.end) return { date: day, start };
  return { date: day, start, end: timeOn(dayAt(date + shape.span), shape.end, event.end, zone) };
}

/**
 * The occurrences of `event` that touch the days `first` to `last` (inclusive, `YYYY-MM-DD`, in
 * `zone`): those whose date is on or before `last` and whose end's day is on or after `first`. An event
 * that does not repeat is its one occurrence, when it touches them. Skipped dates and dates after
 * `until:` are none. At most `limit` are answered, earliest first.
 */
export function occurrences(
  event: NoteEvent,
  first: string,
  last: string,
  zone: string,
  limit: number = MOST_OCCURRENCES,
): Occurrence[] {
  const shape = shapeOf(event, zone);
  const [from, to] = [dayNumber(first), dayNumber(last)];
  if (to < from || limit < 1) return [];
  if (!event.repeat)
    return shape.base <= to && shape.base + shape.span >= from ? [occurrenceOn(event, shape, shape.base, zone)] : [];
  const end = Math.min(to, event.until ? dayNumber(event.until) : to);
  const skip = new Set(event.skip ?? []);
  const out: Occurrence[] = [];
  /* An occurrence that starts `span` days before the range still reaches into it. */
  for (const date of datesOf(ruleOf(event.repeat), shape.base, from - shape.span, end)) {
    if (out.length >= limit) break;
    if (!skip.has(dayAt(date))) out.push(occurrenceOn(event, shape, date, zone));
  }
  return out;
}

/**
 * The day a series starts on in `zone`: the day of its first occurrence, and so the first day its
 * `until` may name. A date is its own day; a time is that clock there.
 */
function startDay(event: NoteEvent, zone: string): string {
  return isDay(event.start) ? event.start : wallIn(event.start, zone).day;
}

/**
 * Why a series' `until` is before the day it starts, in words — or `undefined` when it holds. A
 * series' first occurrence is its start and a date after `until` is no occurrence, so the two that way
 * round leave a file that is on no day at all (#818). **Reading one is not refused**: a file written
 * by hand with them that way is a series with no occurrence, as it always was; it is every writer that
 * refuses to make one. The event route, the MCP tools and the page say this sentence.
 */
export function untilProblem(event: NoteEvent, zone: string): string | undefined {
  if (!event.repeat || !event.until) return undefined;
  const first = startDay(event, zone);
  if (event.until >= first) return undefined;
  return `\`${event.until}\` is before the series starts, \`${first}\`: a series stops on its first day or after`;
}

/** Whether a day's number is a Monday to Friday: 1970-01-01, day 0, was a Thursday. */
const isWeekday = (d: number): boolean => {
  const weekday = (((d + 4) % 7) + 7) % 7;
  return weekday >= 1 && weekday <= 5;
};

/**
 * The days a series' rule puts it on from `lo` to `end`, earliest first: the start, then each step
 * — reached by `firstStep`'s arithmetic, never by walking the steps before `lo`. `weekdays` walks
 * the range's own days.
 */
function* datesOf(rule: ReturnType<typeof ruleOf>, base: number, lo: number, end: number): Generator<number> {
  if (rule.every !== "weekday") {
    for (let k = firstStep(rule, base, lo); ; k++) {
      const date = step(rule, base, k);
      if (date > end) return;
      if (date >= lo) yield date;
    }
  }
  if (base >= lo && base <= end) yield base;
  for (let d = Math.max(base + 1, lo); d <= end; d++) if (isWeekday(d)) yield d;
}

/**
 * What a series' file says after one of its occurrences was moved and the answer was *All*: the
 * series' `start` and `end` moved as the occurrence on `date` was moved to `next`, each keeping its
 * clock in `zone` — and its `until:` and `skip:` moved the same number of days, so every occurrence
 * follows and none is lost off its end. Only the lines that change are in the answer.
 */
export function seriesMoved(
  event: NoteEvent,
  date: string,
  next: { start: string; end: string | null },
  zone: string,
): { start: string; end: string | null; until?: string; skip?: string[] } {
  const dayOfStart = (when: string): number => dayNumber(isDay(when) ? when : wallIn(when, zone).day);
  /* From the occurrence back to the series' first: the moved occurrence, carried there. */
  const gap = dayOfStart(event.start) - dayNumber(date);
  const start = moved(next.start, gap, zone);
  const end = next.end ? moved(next.end, gap, zone) : null;
  const days = dayOfStart(next.start) - dayNumber(date);
  if (!days) return { start, end };
  return {
    start,
    end,
    ...(event.until ? { until: moved(event.until, days, zone) } : {}),
    ...(event.skip ? { skip: event.skip.map((d) => moved(d, days, zone)) } : {}),
  };
}

/**
 * The text of the file one occurrence becomes when it is moved or changed alone — the answer *This
 * one*: the series' text, every line of it and its body, without `repeat:`, `until:` and `skip:`,
 * starting and ending at `at`. The series is given the date in its `skip:` by a second write.
 */
export function detachedText(text: string, at: { start: string; end: string | null }): string {
  return withEvent(withSeries(text, { repeat: null, until: null, skip: null }), { start: at.start, end: at.end });
}

/** The instant a time names: its own when it has an offset, else that wall clock in `zone`. */
function instantIn(when: string, zone: string): number {
  if (hasOffset(when)) return Date.parse(when);
  const w = wallIn(when, zone);
  return instantOn(w.day, w, zone);
}

/**
 * The end an occurrence moved to `start` has when nobody said one: as long as it was — whole days
 * for an all-day one, the same time for a timed one — or none, when it had none or changed form.
 */
export function endKept(occurrence: { start: string; end?: string }, start: string, zone: string): string | null {
  const end = occurrence.end;
  if (!end || isDay(start) !== isDay(occurrence.start)) return null;
  if (isDay(start)) return dayAt(dayNumber(start) + dayNumber(end) - dayNumber(occurrence.start));
  return timeOf(instantIn(start, zone) + instantIn(end, zone) - instantIn(occurrence.start, zone), zone);
}
