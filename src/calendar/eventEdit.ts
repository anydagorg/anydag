/**
 * A change made on an event's line, on its card or its page (#745): which changes of a series ask
 * *this one* or *all*, and what each answer writes. Plain arithmetic and strings: no DOM and no
 * React, held by `test/calendar-event-edit.test.ts`.
 */
import { withEvent, type EventChange, type NoteEvent } from "../note/event";
import { withRemind } from "../note/remind";
import { withSeries, type SeriesChange } from "../note/repeat";
import { occurrences, seriesMoved, type Occurrence } from "../note/series";
import { addDays } from "./model";

/** What an event's line writes: its own lines, its series' and its reminder's. */
export type EventEdit = EventChange & SeriesChange & { remind?: string | null };

/**
 * Whether a change to `event` asks *this one* or *all*: it repeats, and what changes is a time, the
 * place or the reminder. Its rule, the day it stops and the days it skips are every occurrence's.
 */
export const asksScope = (event: NoteEvent, change: EventEdit): boolean =>
  !!event.repeat && ["start", "end", "where", "remind"].some((k) => k in change);

/** Before any date a person writes, so a range from it starts at a series' own first day. */
const EVER = "0001-01-01";

/** How far ahead a series is looked through for its next occurrence: past a yearly one's step. */
const AHEAD = 800;

/**
 * The occurrence *this one* means on a series' own page, which is the whole file: the one it was
 * opened on (`asked`), when the series still has it; else the next from `today`; else — a series
 * that is over — its first.
 */
export function occurrenceMeant(series: NoteEvent, zone: string, today: string, asked?: string): Occurrence | undefined {
  if (asked) {
    const one = occurrences(series, asked, asked, zone).find((o) => o.date === asked);
    if (one) return one;
  }
  const next = occurrences(series, today, addDays(today, AHEAD), zone).find((o) => o.date >= today);
  if (next) return next;
  /* None from today on: a series that starts later, or is over, means its first. */
  const first = firstDate(series, zone);
  return occurrences(series, first, addDays(first, AHEAD), zone, 1)[0];
}

/**
 * A change made to a series' own times, carried to the occurrence `at`: as many days on, at the new
 * clock, and as long — `seriesMoved` read the other way, from the series' first to the occurrence.
 */
function onOccurrence(
  series: NoteEvent,
  at: Occurrence,
  next: { start: string; end: string | null },
  zone: string,
): { start: string; end: string | null } {
  const { start, end } = seriesMoved({ start: at.start }, firstDate(series, zone), next, zone);
  return { start, end };
}

/**
 * What *All* writes on the series' file for a change made to the occurrence on `date`: its times
 * carried back to the series' first, with the days it stops and skips moved as far (`seriesMoved`);
 * a place or a reminder as it is. From the series' own page, `date` is the series' first day.
 */
export function allEdit(series: NoteEvent, date: string, change: EventEdit, zone: string): EventEdit {
  if (typeof change.start !== "string") return change;
  return { ...change, ...seriesMoved(series, date, { start: change.start, end: change.end ?? null }, zone) };
}

/** A series' first day, which is the date its page's *All* is a change to. */
export const firstDate = (series: NoteEvent, zone: string): string =>
  occurrences({ ...series, repeat: undefined }, EVER, "9999-12-31", zone, 1)[0]!.date;

/** What *This one* sends for a change made to the series' own times on its page, about the occurrence `at`. */
export function thisEdit(series: NoteEvent, at: Occurrence, change: EventEdit, zone: string): EventEdit {
  if (typeof change.start !== "string") return change;
  return { ...change, ...onOccurrence(series, at, { start: change.start, end: change.end ?? null }, zone) };
}

/** A note's frontmatter with a change from its line made to it: only the lines asked for change. */
export function editedFront(front: string, change: EventEdit): string {
  const timed = withSeries(withEvent(front, change), change);
  return change.remind === undefined ? timed : withRemind(timed, change.remind);
}
