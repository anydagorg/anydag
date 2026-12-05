/**
 * An event: a note that says `kind: event` (#735), or — written before it — a note with a `start:`
 * that is not a task.
 *
 * The task decision a second time. A task is a note that says `kind: task`; an event is a note that
 * says `kind: event` and has a `start:`, an `end:` and a `where:` — so it has the block editor for
 * its description, references, backlinks, search, share and export because it is a note. Every
 * writer here that makes an event writes the kind (`eventChangeFor`), and a note with a `start:` and
 * no kind — every event written before #735 — is still read as one, so a vault's calendar is what it
 * was until somebody converts it (#722).
 *
 * **All day is a date and a time is a time.** `start: 2026-10-12` is an all-day event and there is
 * no `all-day:` key, because a second key that could disagree with the first is a question two
 * parsers would have to answer alike for ever. An all-day `end:` is the last day, inclusive; a timed
 * one is the moment it stops. A time carries its offset — every writer this app owns writes one —
 * and one written by hand without is read as that time in the zone of whoever is viewing. **An event
 * across days is one event**: one file, one entry in the index and in a route's answer, drawn on
 * each day it touches.
 *
 * **A place is a line**, `where:`: an address, shown as written, or a link, which opens (`whereLink`
 * says which; only `http` and `https` are links, so nothing in a file can make the page run a
 * `javascript:` URL).
 *
 * **"Here" is the reader's zone, `zone.ts`'s**: the account's choice in Settings, or the
 * machine's when there is none. Every function below that turns a moment into a day or a clock
 * reading, or back, reads it there — never through `Date`'s local getters, which know only the
 * machine's — unless it is handed a zone, as the server does with the vault's.
 *
 * **The task decides first.** A note that says `kind: task` is a task, and a `start:` on it is the
 * task's start date (`taskOf`); it is never also an event. Nor is a project (#719): its kind decides.
 *
 * **One parser reads an event**, this one, imported by the page, the server and the CLI, and held to
 * `test/fixtures/events.json`. It checks the *form* of a value and never the order of two: whether `09:00+02:00` is before `04:00-05:00` is arithmetic the
 * calendar does in the viewer's zone (`src/calendar/`), and a second place deciding it would be a
 * second answer.
 *
 * No browser, no React, no `@/` aliases: the local server imports this through `src/refs/extract.ts`.
 */
import { type FrontRead, readFront } from "./front";
import { cleanTitle } from "./format";
import { keptOfFront } from "./kept";
import { kindOfFront } from "./kind";
import { remindOfFront } from "./remind";
import { seriesOf, type Series } from "./repeat";
import { scalarOf } from "./scalar";
import { dueOf, withKeys } from "./task";
import { instantOf, offsetOf, wallOf } from "./zone";

/**
 * What an event is, off its frontmatter: `start`, `end` when it has one in the same form, and `where`
 * when it says where — an address or a link, trimmed, as written. One that repeats has its series'
 * three lines too (`repeat.ts`, #736): the rule, the day it stops and the days it skips.
 */
export interface NoteEvent extends Partial<Series> {
  start: string;
  end?: string;
  where?: string;
  /** How long before its start it reminds, `30m` (`remind.ts`, #737). */
  remind?: string;
  /** Kept from another calendar (`kept.ts`, #739): that calendar's name and the outside event's id. */
  from?: string;
  uid?: string;
}

/**
 * What a write asks for: a key left out stays as it is, `null` takes its line out. `kind` is set by
 * `eventChangeFor` when a write makes a note an event or a plain note again; a caller names it only
 * to say otherwise.
 */
export interface EventChange {
  kind?: "event" | null;
  start?: string | null;
  end?: string | null;
  where?: string | null;
}

/**
 * How long a new event with a time and no end lasts: an hour, a working number (C5.0). What the
 * calendar draws for a timed event that has no `end:`, and the `end:` every writer here gives a new
 * one that was given none.
 */
export const EVENT_LENGTH_MS = 3_600_000;

/**
 * A time as a person or an agent writes one. The separator may be a `T`, a `t` or one space; the
 * seconds are optional; the offset is `Z` or `±HH:MM`, and `±HHMM` and `±HH` are read as the same.
 */
const TIME = /^(\d{4}-\d{2}-\d{2})[Tt ](\d{2}):(\d{2})(?::(\d{2}))?([Zz]|[+-]\d{2}(?::?\d{2})?)?$/;

/**
 * A `start:` or `end:` value, written the one way both parsers write it — or `undefined` when it is
 * neither a real calendar date nor a real time.
 *
 * Lenient in spelling only, `stateOf`'s rule: the separator and the offset's punctuation. An hour
 * is `00` to `23` (so `24:00` is not a time), an offset at most fourteen hours either way, which is
 * as far from UTC as any place on earth keeps its clocks.
 */
export function whenOf(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const s = raw.trim();
  const day = dueOf(s);
  if (day) return day;
  const m = TIME.exec(s);
  if (!m) return undefined;
  const [, date, hh, mm, ss, zone] = m;
  if (!dueOf(date) || Number(hh) > 23 || Number(mm) > 59 || (ss !== undefined && Number(ss) > 59)) return undefined;
  const time = `${date}T${hh}:${mm}${ss !== undefined ? `:${ss}` : ""}`;
  if (zone === undefined) return time;
  if (zone === "Z" || zone === "z") return `${time}Z`;
  const digits = zone.slice(1).replace(":", "");
  const [oh, om] = [digits.slice(0, 2), digits.length > 2 ? digits.slice(2) : "00"];
  if (Number(oh) > 14 || Number(om) > 59 || (Number(oh) === 14 && Number(om) > 0)) return undefined;
  return `${time}${zone[0]}${oh}:${om}`;
}

/** Whether a value `whenOf` returned is a date — all day — rather than a time. */
export const isDay = (when: string): boolean => when.length === 10;

/** Whether a time says where in the world it was: an offset, or `Z`. */
export const hasOffset = (when: string): boolean => /(?:Z|[+-]\d{2}:\d{2})$/.test(when);

/** Whether an event lasts whole days — its `start:` is a date. */
export const allDay = (event: NoteEvent): boolean => isDay(event.start);

/** A `where:` value: the place, trimmed, or `undefined` for none — a blank line or a value that is not a string. */
export function whereOf(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const s = raw.trim();
  return s ? s : undefined;
}

/**
 * The address a `where:` opens, or `undefined` when it is an address to read rather than a link:
 * one word, no spaces, that parses as an absolute `http:` or `https:` URL. Nothing else opens, so a
 * file cannot make the page follow a `javascript:` or `file:` URL.
 */
export function whereLink(where: string): string | undefined {
  if (!/^https?:\/\/\S+$/i.test(where)) return undefined;
  try {
    const url = new URL(where);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : undefined;
  } catch {
    return undefined;
  }
}

/** The event a note's text describes, or `undefined` for a note that is not one. */
export function eventOf(text: string): NoteEvent | undefined {
  return eventOfFront(readFront(text));
}

/**
 * The kinds whose `start:` is not an event's: a note that says one is never an event. `note` is the
 * line *Turn into a note* leaves where taking `kind:` out would make a `start:` read as an event (#721).
 */
const OTHER_KINDS: ReadonlySet<string | undefined> = new Set(["task", "project", "note"]);

/** {@link eventOf} over a frontmatter read once (`readFront`). */
export function eventOfFront(front: FrontRead): NoteEvent | undefined {
  const data = front.data;
  if (!data || typeof data !== "object" || Array.isArray(data)) return undefined;
  /* A task's or a project's `start:` is its own (#719): a note of another kind is never an event. */
  if (OTHER_KINDS.has(kindOfFront(front))) return undefined;
  const fields = data as { start?: unknown; end?: unknown; where?: unknown; repeat?: unknown; until?: unknown; skip?: unknown };
  const start = whenOf(fields.start);
  if (!start) return undefined;
  const end = whenOf(fields.end);
  const where = whereOf(fields.where);
  return {
    start,
    ...(end && isDay(end) === isDay(start) ? { end } : {}),
    ...(where ? { where } : {}),
    ...seriesOf(fields),
    ...remindOfFront(data),
    ...keptOfFront(data),
  };
}

/** The frontmatter lines an event's write sets, in the order a new one is added: the kind first. */
const EVENT_KEYS = ["kind", "start", "end", "where"] as const;

/**
 * `change` with the kind it implies, `taskChangeFor`'s twin: a `start` given to a note that is no
 * event and no task makes it one, so `kind: event` is written with it; a `start` taken out of a note
 * that says `kind: event` takes that line out too. An event written before #735 — a `start:` and no
 * kind — that is moved keeps having no kind line: only the lines asked for change. A change that names
 * `kind` itself is left as it is.
 */
function eventChangeFor(text: string, change: EventChange): EventChange {
  if ("kind" in change) return change;
  const front = readFront(text);
  const kind = kindOfFront(front);
  /* A plain note — no kind, or the `kind: note` *Turn into* writes (#721) — given a start is an event. */
  if (typeof change.start === "string" && (kind === undefined || kind === "note") && !eventOfFront(front))
    return { kind: "event", ...change };
  if (change.start === null && kind === "event") return { kind: null, ...change };
  return change;
}

/**
 * `text` with its frontmatter's `kind:`, `start:`, `end:` and `where:` set as `change` asks, with the
 * kind it implies (`eventChangeFor`) — `withTask`'s rule: one line each, and every other byte as it
 * was. A `where:` is written as every YAML reads it back (`scalarOf`, the tags writer's rule), so a
 * place holding `: ` or reading as a number is a JSON string.
 */
export function withEvent(text: string, change: EventChange): string {
  const asked = eventChangeFor(text, change);
  const lines: Record<string, string | null> = {};
  for (const key of EVENT_KEYS) {
    if (!(key in asked)) continue;
    const v = asked[key];
    lines[key] = v === null || v === undefined ? null : key === "where" ? scalarOf(String(v).trim()) : String(v);
  }
  return withKeys(text, lines, EVENT_KEYS);
}

/**
 * The whole text of a new event, the one way the page, the server and every agent write one, so an
 * event made through MCP and one made on the page are the same bytes: its title, `kind: event`, the
 * start, the end — an hour on from a timed start that was given none (`EVENT_LENGTH_MS`, in `zone`)
 * — and the place, then `body` under the block. A start with no time is all day, and is given no end.
 */
export function eventText(
  fields: { title: string; start: string; end?: string | null; where?: string | null },
  body = "",
  zone?: string,
): string {
  const title = cleanTitle(fields.title) ?? fields.title;
  const end = fields.end ?? (isDay(fields.start) ? null : timeOf(momentOf(fields.start).getTime() + EVENT_LENGTH_MS, zone));
  const where = fields.where ? whereOf(fields.where) : undefined;
  return withEvent(`---\ntitle: ${scalarOf(title)}\n---\n${body}`, {
    kind: "event",
    start: fields.start,
    ...(end ? { end } : {}),
    ...(where ? { where } : {}),
  });
}

/* -- writing a time --------------------------------------------------------------------------- */

const pad = (n: number, w = 2) => String(Math.abs(n)).padStart(w, "0");

/** A day as a `start:` writes it, `YYYY-MM-DD`: the day it is here — or in `zone` — at `at`. */
export function dayOf(at: Date | number, zone?: string): string {
  const w = wallOf(at, zone);
  return `${pad(w.year, 4)}-${pad(w.month)}-${pad(w.day)}`;
}

/** The offset clocks here — or in `zone` — keep at `at`: `+02:00`, which a summer and a winter date differ in. */
export function offsetAt(at: Date | number, zone?: string): string {
  const east = offsetOf(at, zone);
  return `${east < 0 ? "-" : "+"}${pad(Math.floor(Math.abs(east) / 60))}:${pad(Math.abs(east) % 60)}`;
}

/**
 * A moment as every writer here writes a time: the wall clock here at `at`, to the minute, and the
 * offset it keeps then — `2026-10-03T09:00+02:00`. The page, the CLI and the calendar all write
 * through this, which is what "a time carries its offset" means in practice. The server names the
 * vault's `zone`, which is not the machine's.
 */
export function timeOf(at: Date | number, zone?: string): string {
  const w = wallOf(at, zone);
  return `${dayOf(at, zone)}T${pad(w.hour)}:${pad(w.minute)}${offsetAt(at, zone)}`;
}

/**
 * The moment a value names, as a `Date`. A date is its midnight here; a time with an offset is that
 * instant; a time without one is that wall-clock time here — taken apart by hand, because ECMAScript
 * reads one with no offset in the machine's zone and a date alone as UTC, and neither is "here".
 */
export function momentOf(when: string): Date {
  if (isDay(when)) {
    const [y, m, d] = when.split("-").map(Number) as [number, number, number];
    return new Date(instantOf({ year: y, month: m, day: d }));
  }
  if (hasOffset(when)) return new Date(when);
  const [date, clock] = when.split("T") as [string, string];
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const [hh, mm, ss] = clock.split(":").map(Number) as [number, number, number | undefined];
  return new Date(instantOf({ year: y, month: m, day: d, hour: hh, minute: mm, second: ss ?? 0 }));
}

/**
 * Whatever a person or an agent types for a moment, as a value to write — `whenOf`'s spelling, with
 * the offset here added to a time that has none. `undefined` when it is not a date or a time. The
 * CLI's `--start` and `--end`, and the page's fields, go through this: a writer supplies the offset.
 */
export function withZone(raw: string): string | undefined {
  const when = whenOf(raw);
  if (!when || isDay(when) || hasOffset(when)) return when;
  return `${when}${offsetAt(momentOf(when))}`;
}

/**
 * Where a new event starts when nobody says: the next whole hour on the clock here, `EVENT_LENGTH_MS` long —
 * what New event, *Make it an event* and `anydag event new` with no `--start` all write.
 */
export function nextHourEvent(now: Date = new Date()): { start: string; end: string } {
  const w = wallOf(now);
  const at = instantOf({ year: w.year, month: w.month, day: w.day, hour: w.hour + 1 });
  return { start: timeOf(at), end: timeOf(at + EVENT_LENGTH_MS) };
}
