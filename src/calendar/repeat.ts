/**
 * The days a calendar file's events fall on, between two days: its repeats worked out (#738).
 *
 * An outside calendar's repeats are read whatever their rule (decision C2.1), at least the rules the
 * common calendars publish: a day, a week, a month or a year apart, every so many, so many times or
 * until a day; on named weekdays, the nth weekday of a month (`3TH`, `-1FR`), named days of the
 * month (`15`, `-1`), named months, and the nth of what a period holds (`BYSETPOS`). A date taken
 * out (`EXDATE`), a date added (`RDATE`) and an occurrence moved or cancelled on its own
 * (`RECURRENCE-ID`) are kept to. A rule with a part this does not read (`BYWEEKNO`, `BYHOUR`, an
 * hourly one) is drawn on its first day only.
 *
 * **A repeat keeps its wall clock in its own zone**: a weekly 09:00 in Paris is 09:00 in Paris on
 * both sides of a clock change, so a day is stepped on the calendar and the moment is found after.
 *
 * **It is bounded**, because the rule is a stranger's: at most `MAX_PERIODS` periods are stepped
 * through for one event, and at most `MAX_OCCURRENCES` occurrences answered for one range.
 *
 * What it answers is the event's `start` and `end` in the vault's own spelling (`src/note/event.ts`):
 * a day is all day and its `end` the last day, inclusive; a time carries `Z`, or no offset when the
 * file wrote a floating time, which is read in the viewer's zone as a hand-written one is.
 *
 * No browser, no React, no `@/` aliases: the local server imports this.
 */

import { instantOf, utc, wallOf } from "../note/zone";
import { type ByDay, type IcsEvent, type IcsTime, type IcsWhen, isIcsDay, type Rule } from "./ics";

/** The most periods — days, weeks, months or years — stepped through for one event. */
const MAX_PERIODS = 50_000;
/** The most occurrences one range answers, all calendars' together. */
export const MAX_OCCURRENCES = 5_000;

const DAY = 86_400_000;

/** One occurrence, in the vault's spelling. */
export interface Occurrence {
  uid: string;
  title: string;
  where?: string;
  start: string;
  end?: string;
}

/* -- days -------------------------------------------------------------------------------------- */

const pad = (n: number, width = 2) => String(n).padStart(width, "0");

function dayAt(ms: number): string {
  const at = new Date(ms);
  return `${pad(at.getUTCFullYear(), 4)}-${pad(at.getUTCMonth() + 1)}-${pad(at.getUTCDate())}`;
}

const ymd = (day: string): [number, number, number] => [
  Number(day.slice(0, 4)),
  Number(day.slice(5, 7)),
  Number(day.slice(8, 10)),
];
const noon = (day: string): number => utc(...ymd(day), 12);
const plusDays = (day: string, n: number): string => dayAt(noon(day) + n * DAY);
const daysApart = (a: string, b: string): number => Math.round((noon(b) - noon(a)) / DAY);
const weekdayOf = (day: string): number => new Date(noon(day)).getUTCDay();
const monthLength = (y: number, m: number): number => new Date(utc(y, m + 1, 0, 12)).getUTCDate();
const dayOfMonth = (y: number, m: number, d: number): string => `${pad(y, 4)}-${pad(m)}-${pad(d)}`;

/* -- moments ----------------------------------------------------------------------------------- */

/** The moment a time names; a floating one is read as if in UTC, which only its arithmetic sees. */
const instant = (t: IcsTime): number => instantOf(t.wall, t.zone ?? "UTC");
const dayOfTime = (t: IcsTime): string => dayOfMonth(t.wall.year, t.wall.month, t.wall.day);
export const dayOfWhen = (w: IcsWhen): string => (isIcsDay(w) ? w.day : dayOfTime(w));

/** A moment as the vault writes it: `Z` for a zoned one, no offset for a floating one. */
function spell(ms: number, zone: string | null): string {
  if (zone !== null) return `${new Date(ms).toISOString().slice(0, 19)}Z`;
  const w = wallOf(ms, "UTC");
  return `${dayOfMonth(w.year, w.month, w.day)}T${pad(w.hour)}:${pad(w.minute)}:${pad(w.second)}`;
}

/** What a date taken out or moved is matched by: its day, or its moment. */
const keyOf = (w: IcsWhen): string => (isIcsDay(w) ? `d:${w.day}` : `t:${instant(w)}`);

/* -- the days a rule gives ---------------------------------------------------------------------- */

/** The days of a month that `byDay` names: every Thursday, or the third, or the last Friday. */
function weekdaysIn(y: number, m: number, byDay: readonly ByDay[]): number[] {
  const length = monthLength(y, m);
  const out: number[] = [];
  for (const { day, nth } of byDay) {
    const firstOne = ((day - weekdayOf(dayOfMonth(y, m, 1)) + 7) % 7) + 1;
    const all: number[] = [];
    for (let d = firstOne; d <= length; d += 7) all.push(d);
    if (nth === undefined) out.push(...all);
    else {
      const pick = nth > 0 ? all[nth - 1] : all[all.length + nth];
      if (pick !== undefined) out.push(pick);
    }
  }
  return out;
}

/** The days of a month a monthly or yearly rule gives, before `BYSETPOS`. */
function daysInMonth(rule: Rule, y: number, m: number, startDay: number): number[] {
  const length = monthLength(y, m);
  const byMonthDay = rule.byMonthDay?.map((d) => (d > 0 ? d : length + 1 + d)).filter((d) => d >= 1 && d <= length);
  const byDay = rule.byDay ? weekdaysIn(y, m, rule.byDay) : undefined;
  if (byMonthDay && byDay) return byMonthDay.filter((d) => byDay.includes(d));
  if (byMonthDay) return byMonthDay;
  if (byDay) return byDay;
  return startDay <= length ? [startDay] : [];
}

/** `BYSETPOS`: the nth of what a period gives, counted from either end. */
function setPositions(days: string[], pos: readonly number[] | undefined): string[] {
  if (!pos) return days;
  const out = new Set<string>();
  for (const p of pos) {
    const d = p > 0 ? days[p - 1] : days[days.length + p];
    if (d) out.add(d);
  }
  return [...out].sort();
}

const unique = (days: string[]): string[] => [...new Set(days)].sort();

/** The days the `n`th period after the one `start` is in gives, in order. */
function period(rule: Rule, start: string, n: number): string[] {
  const [y, m, d] = ymd(start);
  const inMonths = (months: number[]) => (rule.byMonth ? months.filter((mm) => rule.byMonth!.includes(mm)) : months);
  switch (rule.freq) {
    case "DAILY": {
      const day = plusDays(start, n);
      const [yy, mm, dd] = ymd(day);
      if (rule.byMonth && !rule.byMonth.includes(mm)) return [];
      if (rule.byDay && !rule.byDay.some((b) => b.day === weekdayOf(day))) return [];
      if (rule.byMonthDay && !daysInMonth({ ...rule, byDay: undefined }, yy, mm, dd).includes(dd)) return [];
      return [day];
    }
    case "WEEKLY": {
      const weekFirst = plusDays(start, -((weekdayOf(start) - rule.weekStart + 7) % 7) + 7 * n);
      const wanted = rule.byDay?.map((b) => b.day) ?? [weekdayOf(start)];
      const days = Array.from({ length: 7 }, (_, i) => plusDays(weekFirst, i)).filter(
        (day) => wanted.includes(weekdayOf(day)) && (!rule.byMonth || rule.byMonth.includes(ymd(day)[1])),
      );
      return setPositions(days, rule.bySetPos);
    }
    case "MONTHLY": {
      const index = y * 12 + (m - 1) + n;
      const [yy, mm] = [Math.floor(index / 12), (index % 12) + 1];
      if (!inMonths([mm]).length) return [];
      return setPositions(unique(daysInMonth(rule, yy, mm, d).map((dd) => dayOfMonth(yy, mm, dd))), rule.bySetPos);
    }
    case "YEARLY": {
      const yy = y + n;
      const months = rule.byMonth ?? [m];
      const days = months.flatMap((mm) => daysInMonth(rule, yy, mm, d).map((dd) => dayOfMonth(yy, mm, dd)));
      return setPositions(unique(days), rule.bySetPos);
    }
  }
}

/* -- one event --------------------------------------------------------------------------------- */

/** How long an event is: in days when it is all day, else in milliseconds. */
function lengthOf(e: IcsEvent): number {
  if (isIcsDay(e.start)) {
    if (e.end && isIcsDay(e.end)) return Math.max(1, daysApart(e.start.day, e.end.day));
    return e.duration ? Math.max(1, e.duration.days + (e.duration.ms > 0 ? 1 : 0)) : 1;
  }
  if (e.end && !isIcsDay(e.end)) return Math.max(0, instant(e.end) - instant(e.start));
  return e.duration ? e.duration.days * DAY + e.duration.ms : 0;
}

/** An occurrence on `day`, at the start's own clock, as the vault writes it. */
function occurrenceOn(e: IcsEvent, day: string, length: number): Occurrence {
  const base: Occurrence = { uid: e.uid, title: e.title, start: day, ...(e.where ? { where: e.where } : {}) };
  if (isIcsDay(e.start)) return length > 1 ? { ...base, end: plusDays(day, length - 1) } : base;
  const [year, month, dd] = ymd(day);
  const start = instant({ wall: { ...e.start.wall, year, month, day: dd }, zone: e.start.zone });
  const out: Occurrence = { ...base, start: spell(start, e.start.zone) };
  if (length > 0) out.end = spell(start + length, e.start.zone);
  return out;
}

/** Whether `day`'s occurrence is past the rule's `UNTIL`. */
function pastUntil(e: IcsEvent, rule: Rule, day: string): boolean {
  if (!rule.until) return false;
  if (isIcsDay(rule.until) || isIcsDay(e.start)) return day > dayOfWhen(rule.until);
  const [year, month, dd] = ymd(day);
  return instant({ wall: { ...e.start.wall, year, month, day: dd }, zone: e.start.zone }) > instant(rule.until);
}

/** The key a day's occurrence is taken out or replaced by: its day and, timed, its moment. */
function keysOn(e: IcsEvent, day: string): string[] {
  if (isIcsDay(e.start)) return [`d:${day}`];
  const [year, month, dd] = ymd(day);
  return [`d:${day}`, keyOf({ wall: { ...e.start.wall, year, month, day: dd }, zone: e.start.zone })];
}

/**
 * The first period worth stepping from to reach `lo`: none skipped when the rule counts, since its
 * count starts at the first; otherwise the whole periods before `lo`, in steps of the interval.
 */
function skipTo(rule: Rule, start: string, lo: string): number {
  if (rule.count !== undefined || lo <= start) return 0;
  const [y, m] = ymd(start);
  const [ly, lm] = ymd(lo);
  const apart = {
    DAILY: daysApart(start, lo),
    WEEKLY: Math.floor(daysApart(start, lo) / 7),
    MONTHLY: (ly - y) * 12 + (lm - m),
    YEARLY: ly - y,
  }[rule.freq];
  return Math.max(0, Math.floor((apart - 1) / rule.interval)) * rule.interval;
}

/** The fewest days a period of each kind is: how far on the `n`th period starts, at the least. */
const LEAST_DAYS: Readonly<Record<Rule["freq"], number>> = { DAILY: 1, WEEKLY: 7, MONTHLY: 28, YEARLY: 365 };

/** Add to `days` the days `rule` gives after the event's first, through `hi`, its count and its `UNTIL` kept to. */
function ruleDays(e: IcsEvent, rule: Rule, lo: string, hi: string, days: Set<string>): void {
  const start = dayOfWhen(e.start);
  /* Past the end of the series: its `UNTIL`, its count, or the range asked about. */
  const over = (day: string, count: number) =>
    pastUntil(e, rule, day) || (rule.count !== undefined && count >= rule.count) || day > hi;
  let count = 1;
  for (let n = skipTo(rule, start, lo), steps = 0; steps < MAX_PERIODS; n += rule.interval, steps++) {
    /* A period that cannot start before `hi` gives nothing to draw, even when it gives no day at all. */
    if (plusDays(start, n * LEAST_DAYS[rule.freq] - 7) > hi) return;
    for (const day of period(rule, start, n)) {
      if (day <= start) continue;
      if (over(day, count)) return;
      days.add(day);
      count++;
    }
  }
}

/** The days a series falls on from its first through `hi`, its rule, `RDATE`s and `EXDATE`s kept to. */
function seriesDays(e: IcsEvent, lo: string, hi: string, gone: ReadonlySet<string>): string[] {
  const start = dayOfWhen(e.start);
  const days = new Set<string>([start]);
  const rule = e.rule && !e.rule.odd ? e.rule : undefined;
  if (rule) ruleDays(e, rule, lo, hi, days);
  for (const r of e.rdates) days.add(dayOfWhen(r));
  return [...days].filter((day) => !keysOn(e, day).some((k) => gone.has(k))).sort();
}

/** The keys each series' occurrences are taken out by: its `EXDATE`s, and the occurrences moved on their own. */
function goneByUid(events: readonly IcsEvent[]): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  const add = (uid: string, w: IcsWhen) => {
    let set = out.get(uid);
    if (!set) out.set(uid, (set = new Set()));
    set.add(keyOf(w));
  };
  for (const e of events) {
    if (e.recurrence) add(e.uid, e.recurrence);
    else for (const x of e.exdates) add(e.uid, x);
  }
  return out;
}

/**
 * Every occurrence of `events` that touches the days `from` to `to`, give or take a day either side
 * — a day here is the event's own, and the viewer's zone may put it on the next — soonest first.
 */
export function occurrences(events: readonly IcsEvent[], from: string, to: string): Occurrence[] {
  const gone = goneByUid(events);
  const lo = plusDays(from, -1);
  const hi = plusDays(to, 1);
  const out: Occurrence[] = [];
  for (const e of events) {
    if (e.cancelled) continue;
    const length = lengthOf(e);
    /* How many days past its first it reaches: an all-day length counts its first, a time may cross midnight. */
    const reach = isIcsDay(e.start) ? length - 1 : Math.ceil(length / DAY);
    const days = e.recurrence ? [dayOfWhen(e.start)] : seriesDays(e, plusDays(lo, -reach), hi, gone.get(e.uid) ?? new Set());
    for (const day of days) {
      if (day > hi || plusDays(day, reach) < lo) continue;
      out.push(occurrenceOn(e, day, length));
      if (out.length >= MAX_OCCURRENCES) return out.sort((a, b) => a.start.localeCompare(b.start));
    }
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}
