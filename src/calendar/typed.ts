/**
 * What is typed into an event's row (#746, decision C5.2): **a time typed first is its time**, and
 * with none the event is all day. `16:30 Dentist` and `9:00 Standup` are timed; `3 things to buy`
 * is a name.
 *
 * **A time needs a colon**, on the 24-hour clock: `H:MM` or `HH:MM`, and after it optionally a dash
 * and the time it ends, which may be `24:00`, the day's last edge. `9.30`, `9am` and `1630` are
 * words of the name, since a name can start with a number. A time that no clock shows (`25:00`) is
 * words too, and so is one with nothing between it and the next word. Where the end is not after the
 * start, it is the next day's.
 *
 * Also here: the arithmetic of a drag over empty hours, which writes its times into the row the same
 * way they are typed. No browser, no React; the zone is the caller's, the viewer's when unsaid.
 */
import { timeOf } from "../note/event";
import { currentZone, instantOf } from "../note/zone";
import { addDays, calendarDate, clockOf, DAY_MINUTES, HOUR, minutesAt, snapMinute } from "./model";

/** A time of day typed first: minutes from midnight, and where it ends when that was said too. */
export interface TypedTime {
  from: number;
  to?: number;
}

/** A row's words, taken apart. */
export interface Typed {
  time?: TypedTime;
  /** What is left once the time is off the front: the event's title, empty when nothing is. */
  name: string;
}

const LEAD = /^(\d{1,2}):(\d{2})(?:\s*[-–—]\s*(\d{1,2}):(\d{2}))?(?=\s|$)/;
/* A dash set between the time and the name, as people write it: `16:30 - Dentist`. */
const BETWEEN = /^\s*(?:[-–—](?=\s|$))?/;

/** Minutes of the day for a clock reading, or `undefined` for one no clock shows. `edge` allows `24:00`. */
function minuteOf(hh: string, mm: string, edge: boolean): number | undefined {
  const h = Number(hh);
  const m = Number(mm);
  if (edge && h === 24 && m === 0) return DAY_MINUTES;
  return h > 23 || m > 59 ? undefined : h * 60 + m;
}

function timeIn(match: RegExpExecArray): TypedTime | undefined {
  const [, h, m, endH, endM] = match;
  const from = minuteOf(h!, m!, false);
  if (from === undefined) return undefined;
  if (endH === undefined) return { from };
  const to = minuteOf(endH, endM!, true);
  return to === undefined ? undefined : { from, to };
}

export function readTyped(words: string): Typed {
  const text = words.trim();
  const match = LEAD.exec(text);
  const time = match ? timeIn(match) : undefined;
  if (!match || !time) return { name: text };
  return { time, name: text.slice(match[0].length).replace(BETWEEN, "").trim() };
}

/** The event a row makes: its title and its `start:` and `end:`. */
export interface TypedEvent {
  title: string;
  start: string;
  /** `null` was not said: a day alone has no end, and a time lasts the hour a new event does. */
  end: string | null;
}

/** A day and a minute of it as an instant in `zone`. Minute 1440 is the next midnight. */
function instantAt(day: string, minute: number, zone: string): number {
  const at = calendarDate(day);
  return instantOf(
    {
      year: at.getUTCFullYear(),
      month: at.getUTCMonth() + 1,
      day: at.getUTCDate(),
      hour: Math.floor(minute / 60),
      minute: minute % 60,
    },
    zone,
  );
}

/** When a timed event that starts at `from` ends, or `null` for the hour it lasts unsaid. */
function endOf(time: TypedTime, from: number, day: string, last: string, zone: string): number | null {
  const several = last > day;
  if (time.to === undefined) return several ? instantAt(last, time.from, zone) + HOUR : null;
  const over = !several && time.to <= time.from;
  const to = instantAt(over ? addDays(day, 1) : last, time.to, zone);
  /* A clock that jumps forward can put both ends in the hour it skips: the end keeps the length typed. */
  return to > from ? to : from + (((time.to - time.from + DAY_MINUTES) % DAY_MINUTES) * 60_000 || HOUR);
}

/**
 * What `words` make on `day` — through `last`, when the row was drawn over several days — or `null`
 * when there is no name to make anything of: a row left empty, or holding only a time, makes no file.
 */
export function typedEvent(words: string, day: string, last: string = day, zone: string = currentZone()): TypedEvent | null {
  const { time, name } = readTyped(words);
  if (!name) return null;
  const through = last > day ? last : day;
  if (!time) return { title: name, start: day, end: through > day ? through : null };
  const from = instantAt(day, time.from, zone);
  const to = endOf(time, from, day, through, zone);
  return { title: name, start: timeOf(from, zone), end: to === null ? null : timeOf(to, zone) };
}

/** What a row's words would make, as the line under it reads them back. `lastWords` names a last day. */
export function readAs(words: string, lastWords?: string): string {
  const { time, name } = readTyped(words);
  const through = lastWords ? `, to ${lastWords}` : "";
  if (!time) return name ? `All day${through}` : `All day${through}, or a time first`;
  const to = time.to ?? time.from + HOUR / 60_000;
  const over = !lastWords && (to <= time.from || to > DAY_MINUTES) ? " next day" : "";
  return `${clockOf(time.from)} – ${clockOf(to % DAY_MINUTES || DAY_MINUTES)}${over}${through}`;
}

/* -- a drag over empty hours ------------------------------------------------------------------ */

/** What a drag over the hours moves by, in minutes. */
const QUARTER = 15;

/** The minute of the day a point down a column of `hours` (whole hours of the clock) is at. */
export const minuteIn = (box: { top: number; height: number }, y: number, hours: { from: number; to: number }): number =>
  hours.from * 60 +
  (minutesAt({ left: 0, width: 0, top: box.top, height: box.height }, { x: 0, y }, "y") / DAY_MINUTES) *
    (hours.to - hours.from) *
    60;

/** Where a press on the hours starts: the quarter it is in. */
export const pressedAt = (minute: number): TypedTime => ({
  from: Math.min(DAY_MINUTES - QUARTER, snapMinute(minute, QUARTER)),
});

/** The hours a drag from one minute to another covers: each end the nearest quarter, at least one apart. */
export function draggedOver(a: number, b: number): Required<TypedTime> {
  const near = (m: number) => Math.max(0, Math.min(DAY_MINUTES, Math.round(m / QUARTER) * QUARTER));
  const from = Math.min(DAY_MINUTES - QUARTER, near(Math.min(a, b)));
  return { from, to: Math.max(from + QUARTER, near(Math.max(a, b))) };
}

/** A time as it is typed at the front of a row: `14:00-15:30 `, or `14:00 ` with no end. */
export const timeTyped = ({ from, to }: TypedTime): string => `${clockOf(from)}${to === undefined ? "" : `-${clockOf(to)}`} `;

/** A row's words with another time at the front: the name is kept. */
export const retimed = (words: string, time: TypedTime): string => `${timeTyped(time)}${readTyped(words).name}`;
