/**
 * A calendar file — the format every calendar publishes at an address (`.ics`, RFC 5545) — read
 * into the events it holds, for the other calendars a person adds (#738).
 *
 * **What it reads is untrusted.** The bytes come from a host somebody else runs, so this reads
 * defensively and draws nothing: every value is a string kept as text, cut to a length, with the
 * control characters taken out; a line that does not parse is skipped, never thrown; a file is at
 * most `MAX_EVENTS` events, and the rest are not read. Nothing here runs, loads or follows anything
 * the file says — a `URL:` or an `ATTACH:` is not even kept.
 *
 * **Only what the calendar draws is kept**: the event's id (`UID`), its title (`SUMMARY`), its place
 * (`LOCATION`), when it starts and ends (`DTSTART`, `DTEND` or `DURATION`), how it repeats (`RRULE`,
 * `RDATE`, `EXDATE`), and which occurrence of a series it replaces (`RECURRENCE-ID`). A cancelled
 * event is read so that it can take its occurrence away, and is never drawn. Guests, alarms,
 * descriptions and attachments are left where they are (decision C2.0).
 *
 * **A time is a wall clock and a zone.** A `TZID` the engine knows is used as it is; a Windows name
 * (`W. Europe Standard Time`, what Outlook publishes) is read through `WINDOWS`; one it still does not
 * know falls back to the offset the file's own `VTIMEZONE` gives for its standard time — right for
 * half the year where clocks change, and the most a file read without a zone database can say. A time
 * with no zone is floating: read in the calendar's `X-WR-TIMEZONE` when it names one, else in the
 * viewer's zone. `src/calendar/repeat.ts` turns a series into its days.
 *
 * No browser, no React, no `@/` aliases: the local server imports this.
 */

import { validZone, type Wall } from "../note/zone";

/** The most events read from one file; the rest are not. */
export const MAX_EVENTS = 20_000;
/** The longest title or place kept, in characters. */
const TEXT_MAX = 500;
/** The longest id kept. */
const UID_MAX = 300;
/** The most dates one `RDATE` or `EXDATE` list adds, together, to one event. */
const MAX_DATES = 2_000;

/** A day, all day: `YYYY-MM-DD`. */
export interface IcsDay {
  day: string;
}

/**
 * A moment as the file wrote it: a wall clock and the zone it is read in — `UTC` for a time written
 * with `Z`, an IANA name or a fixed offset (`+01:00`) for one with a `TZID`, `null` for a floating
 * time, which is read in the viewer's zone.
 */
export interface IcsTime {
  wall: Wall;
  zone: string | null;
}

export type IcsWhen = IcsDay | IcsTime;

export const isIcsDay = (w: IcsWhen): w is IcsDay => "day" in w;

/** How long an event lasts when it says so with `DURATION`: whole days, then milliseconds. */
export interface Span {
  days: number;
  ms: number;
}

type Freq = "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";

/** A weekday as a rule names it, `0` for Sunday, with its place in the month or year: `-1FR` is `{day: 5, nth: -1}`. */
export interface ByDay {
  day: number;
  nth?: number;
}

/** An `RRULE`, the parts the common calendars publish. `odd` is a part this does not read. */
export interface Rule {
  freq: Freq;
  interval: number;
  count?: number;
  until?: IcsWhen;
  byDay?: ByDay[];
  byMonthDay?: number[];
  byMonth?: number[];
  bySetPos?: number[];
  /** The day a week starts on for `WEEKLY`, `1` (Monday) unless it says. */
  weekStart: number;
  /** It names a part this does not read (`BYWEEKNO`, `BYHOUR`, a `FREQ` under a day): only its first occurrence is drawn. */
  odd?: true;
}

export interface IcsEvent {
  uid: string;
  title: string;
  where?: string;
  start: IcsWhen;
  end?: IcsWhen;
  duration?: Span;
  rule?: Rule;
  rdates: IcsWhen[];
  exdates: IcsWhen[];
  /** The occurrence of the series with this `uid` that this one replaces. */
  recurrence?: IcsWhen;
  cancelled?: true;
}

export interface IcsCalendar {
  /** `X-WR-CALNAME`: what the calendar calls itself, the name it is given when the person gives none. */
  name?: string;
  events: IcsEvent[];
}

/** Whether `text` is a calendar file at all: its first line, past any blank lines and a byte-order mark, opens one. */
export function looksLikeCalendar(text: string): boolean {
  return /^﻿?\s*BEGIN:VCALENDAR\s*$/im.test(
    text
      .slice(0, 2048)
      .split(/\r?\n/)
      .find((l) => l.trim()) ?? "",
  );
}

/* -- lines ------------------------------------------------------------------------------------- */

interface Line {
  name: string;
  params: Record<string, string>;
  value: string;
}

/** The file's logical lines: a line that starts with a space or a tab carries on the one before it. */
function unfold(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.replace(/^﻿/, "").split(/\r\n|\n|\r/)) {
    if ((raw.startsWith(" ") || raw.startsWith("\t")) && out.length) out[out.length - 1] += raw.slice(1);
    else if (raw) out.push(raw);
  }
  return out;
}

/** The index of the first `ch` outside double quotes, from `from`; `-1` when there is none. */
function unquoted(s: string, ch: string, from = 0): number {
  let quoted = false;
  for (let i = from; i < s.length; i++) {
    if (s[i] === '"') quoted = !quoted;
    else if (s[i] === ch && !quoted) return i;
  }
  return -1;
}

/** `NAME;PARAM=VALUE;…:value`, or `undefined` when it is not a content line. */
function lineOf(raw: string): Line | undefined {
  const colon = unquoted(raw, ":");
  if (colon <= 0) return undefined;
  const head = raw.slice(0, colon);
  const parts: string[] = [];
  for (let at = 0; at <= head.length; ) {
    const semi = unquoted(head, ";", at);
    const end = semi < 0 ? head.length : semi;
    parts.push(head.slice(at, end));
    at = end + 1;
  }
  const params: Record<string, string> = {};
  for (const p of parts.slice(1)) {
    const eq = p.indexOf("=");
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, "");
  }
  return { name: parts[0]!.toUpperCase(), params, value: raw.slice(colon + 1) };
}

/* -- values ------------------------------------------------------------------------------------ */

/** A `TEXT` value as a person reads it: escapes undone, control characters out, cut to `max`. */
export function textOf(value: string, max = TEXT_MAX): string {
  const plain = value.replace(/\\([nN,;\\])/g, (_, c: string) => (c === "n" || c === "N" ? " " : c));
  const clean = plain.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

const pad = (n: number, width = 2) => String(n).padStart(width, "0");

/** A real calendar date from its three numbers, or `undefined`. */
function dayFrom(y: number, m: number, d: number): string | undefined {
  if (m < 1 || m > 12 || d < 1 || d > 31) return undefined;
  const at = new Date(0);
  at.setUTCFullYear(y, m - 1, d);
  if (at.getUTCMonth() !== m - 1) return undefined;
  return `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
}

const DATE = /^(\d{4})(\d{2})(\d{2})$/;
const DATE_TIME = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/;

/** One `DATE` or `DATE-TIME` value, read in `zone` when it carries no `Z`. */
function whenFrom(value: string, zone: string | null, dateOnly: boolean): IcsWhen | undefined {
  const v = value.trim().toUpperCase();
  const d = DATE.exec(v);
  if (d) {
    const day = dayFrom(Number(d[1]), Number(d[2]), Number(d[3]));
    return day ? { day } : undefined;
  }
  if (dateOnly) return undefined;
  const t = DATE_TIME.exec(v);
  if (!t) return undefined;
  const [year, month, dd, hour, minute, second] = t.slice(1, 7).map(Number) as [number, number, number, number, number, number];
  if (!dayFrom(year, month, dd) || hour > 23 || minute > 59 || second > 60) return undefined;
  return { wall: { year, month, day: dd, hour, minute, second: Math.min(second, 59) }, zone: t[7] ? "UTC" : zone };
}

/** Every value of a list property (`EXDATE:a,b`), in the zone its `TZID` names. */
function whensOf(line: Line, zones: Zones): IcsWhen[] {
  const zone = zones.of(line.params.TZID);
  const dateOnly = line.params.VALUE?.toUpperCase() === "DATE";
  const out: IcsWhen[] = [];
  for (const v of line.value.split(",")) {
    const w = whenFrom(v, zone, dateOnly);
    if (w) out.push(w);
  }
  return out;
}

const DURATION = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/;

/** A `DURATION`, when it is one and is not negative. */
export function spanOf(value: string): Span | undefined {
  const m = DURATION.exec(value.trim().toUpperCase());
  if (!m || m[1] === "-" || value.trim().toUpperCase() === "P" || /T$/.test(value.trim())) return undefined;
  const n = (i: number) => Number(m[i] ?? 0);
  return { days: n(2) * 7 + n(3), ms: ((n(4) * 60 + n(5)) * 60 + n(6)) * 1000 };
}

/* -- zones ------------------------------------------------------------------------------------- */

/**
 * The Windows names Outlook and Exchange publish, for the zones most people are in, mapped to the
 * IANA name the engine knows (CLDR's `windowsZones`, its first territory).
 */
const WINDOWS: Readonly<Record<string, string>> = {
  "Dateline Standard Time": "Etc/GMT+12",
  "Hawaiian Standard Time": "Pacific/Honolulu",
  "Alaskan Standard Time": "America/Anchorage",
  "Pacific Standard Time": "America/Los_Angeles",
  "US Mountain Standard Time": "America/Phoenix",
  "Mountain Standard Time": "America/Denver",
  "Central America Standard Time": "America/Guatemala",
  "Central Standard Time": "America/Chicago",
  "Central Standard Time (Mexico)": "America/Mexico_City",
  "Canada Central Standard Time": "America/Regina",
  "SA Pacific Standard Time": "America/Bogota",
  "Eastern Standard Time": "America/New_York",
  "Atlantic Standard Time": "America/Halifax",
  "Pacific SA Standard Time": "America/Santiago",
  "Newfoundland Standard Time": "America/St_Johns",
  "E. South America Standard Time": "America/Sao_Paulo",
  "Argentina Standard Time": "America/Buenos_Aires",
  UTC: "Etc/UTC",
  "GMT Standard Time": "Europe/London",
  "Greenwich Standard Time": "Atlantic/Reykjavik",
  "Morocco Standard Time": "Africa/Casablanca",
  "W. Europe Standard Time": "Europe/Berlin",
  "Central Europe Standard Time": "Europe/Budapest",
  "Romance Standard Time": "Europe/Paris",
  "Central European Standard Time": "Europe/Warsaw",
  "W. Central Africa Standard Time": "Africa/Lagos",
  "GTB Standard Time": "Europe/Bucharest",
  "E. Europe Standard Time": "Europe/Chisinau",
  "Egypt Standard Time": "Africa/Cairo",
  "South Africa Standard Time": "Africa/Johannesburg",
  "FLE Standard Time": "Europe/Kiev",
  "Israel Standard Time": "Asia/Jerusalem",
  "Turkey Standard Time": "Europe/Istanbul",
  "Arab Standard Time": "Asia/Riyadh",
  "Russian Standard Time": "Europe/Moscow",
  "E. Africa Standard Time": "Africa/Nairobi",
  "Iran Standard Time": "Asia/Tehran",
  "Arabian Standard Time": "Asia/Dubai",
  "Pakistan Standard Time": "Asia/Karachi",
  "India Standard Time": "Asia/Kolkata",
  "Nepal Standard Time": "Asia/Katmandu",
  "Bangladesh Standard Time": "Asia/Dhaka",
  "SE Asia Standard Time": "Asia/Bangkok",
  "China Standard Time": "Asia/Shanghai",
  "Singapore Standard Time": "Asia/Singapore",
  "W. Australia Standard Time": "Australia/Perth",
  "Taipei Standard Time": "Asia/Taipei",
  "Tokyo Standard Time": "Asia/Tokyo",
  "Korea Standard Time": "Asia/Seoul",
  "Cen. Australia Standard Time": "Australia/Adelaide",
  "AUS Eastern Standard Time": "Australia/Sydney",
  "E. Australia Standard Time": "Australia/Brisbane",
  "New Zealand Standard Time": "Pacific/Auckland",
};

/** What a `TZID` means, given the file's own `VTIMEZONE` offsets and its `X-WR-TIMEZONE`. */
interface Zones {
  of(tzid: string | undefined): string | null;
}

/** `+0100` as the engine names a fixed offset, `+01:00`; `undefined` when it is not one. */
function offsetZone(value: string): string | undefined {
  const m = /^([+-])(\d{2})(\d{2})(?:\d{2})?$/.exec(value.trim());
  if (!m || Number(m[2]) > 14 || Number(m[3]) > 59) return undefined;
  const zone = `${m[1]}${m[2]}:${m[3]}`;
  return validZone(zone) ? zone : undefined;
}

/** The IANA name a `TZID` means, by its own name, a trailing `Area/City`, or Windows'. */
function knownZone(tzid: string): string | undefined {
  const name = tzid.trim();
  if (validZone(name)) return name;
  const tail = /([A-Za-z_]+\/[A-Za-z_+-]+(?:\/[A-Za-z_+-]+)?)$/.exec(name)?.[1];
  if (tail && validZone(tail)) return tail;
  const windows = WINDOWS[name];
  return windows && validZone(windows) ? windows : undefined;
}

function zonesOf(standard: ReadonlyMap<string, string>, floating: string | null): Zones {
  const cache = new Map<string, string | null>();
  return {
    of(tzid) {
      if (tzid === undefined) return floating;
      let z = cache.get(tzid);
      if (z === undefined) {
        z = knownZone(tzid) ?? standard.get(tzid) ?? floating;
        cache.set(tzid, z);
      }
      return z;
    },
  };
}

/* -- rules ------------------------------------------------------------------------------------- */

const WEEKDAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
const FREQS: readonly Freq[] = ["DAILY", "WEEKLY", "MONTHLY", "YEARLY"];
/** The parts of a rule that change nothing this draws, read or not. */
const HARMLESS = new Set(["FREQ", "INTERVAL", "COUNT", "UNTIL", "BYDAY", "BYMONTHDAY", "BYMONTH", "BYSETPOS", "WKST"]);

/** A list of whole numbers each in `[-limit, limit]` and not zero, or `undefined` when one is not. */
function numbersOf(value: string, limit: number): number[] | undefined {
  const out: number[] = [];
  for (const part of value.split(",")) {
    const n = Number(part);
    if (!/^[+-]?\d{1,3}$/.test(part) || n === 0 || Math.abs(n) > limit) return undefined;
    out.push(n);
  }
  return out;
}

function byDayOf(value: string): ByDay[] | undefined {
  const out: ByDay[] = [];
  for (const part of value.split(",")) {
    const m = /^([+-]?\d{1,2})?(SU|MO|TU|WE|TH|FR|SA)$/.exec(part);
    if (!m) return undefined;
    const nth = m[1] === undefined ? undefined : Number(m[1]);
    if (nth === 0 || (nth !== undefined && Math.abs(nth) > 53)) return undefined;
    out.push(nth === undefined ? { day: WEEKDAYS.indexOf(m[2]!) } : { day: WEEKDAYS.indexOf(m[2]!), nth });
  }
  return out;
}

/** Read one `KEY=value` part of a rule into `rule`; `false` when it is malformed. */
function rulePart(rule: Rule, key: string, value: string, zone: string | null): boolean {
  switch (key) {
    case "INTERVAL": {
      const n = Number(value);
      rule.interval = n;
      return /^\d{1,4}$/.test(value) && n >= 1;
    }
    case "COUNT": {
      const n = Number(value);
      rule.count = n;
      return /^\d{1,6}$/.test(value) && n >= 1;
    }
    case "UNTIL":
      rule.until = whenFrom(value, zone, false);
      return !!rule.until;
    case "BYDAY":
      rule.byDay = byDayOf(value);
      return !!rule.byDay;
    case "BYMONTHDAY":
      rule.byMonthDay = numbersOf(value, 31);
      return !!rule.byMonthDay;
    case "BYMONTH":
      rule.byMonth = numbersOf(value, 12);
      return !!rule.byMonth && rule.byMonth.every((m) => m > 0);
    case "BYSETPOS":
      rule.bySetPos = numbersOf(value, 366);
      return !!rule.bySetPos;
    case "WKST":
      rule.weekStart = WEEKDAYS.indexOf(value);
      return rule.weekStart >= 0;
    default:
      return true;
  }
}

/** An `RRULE`'s value, or `undefined` when it is malformed — then the event is drawn once. */
export function ruleOf(value: string, zone: string | null): Rule | undefined {
  const parts = new Map<string, string>();
  for (const p of value.toUpperCase().split(";")) {
    const eq = p.indexOf("=");
    if (eq > 0) parts.set(p.slice(0, eq).trim(), p.slice(eq + 1).trim());
  }
  const freq = parts.get("FREQ");
  if (!freq) return undefined;
  const rule: Rule = { freq: "DAILY", interval: 1, weekStart: 1 };
  if (!FREQS.includes(freq as Freq)) return { ...rule, odd: true };
  rule.freq = freq as Freq;
  for (const [key, v] of parts) {
    if (!rulePart(rule, key, v, zone)) return undefined;
    if (!HARMLESS.has(key)) rule.odd = true;
  }
  return rule;
}

/* -- components -------------------------------------------------------------------------------- */

/** An event's lines, gathered until its `END:VEVENT`. */
type Raw = Line[];

/** The one line of a property a component may have once; the first wins. */
const first = (raw: Raw, name: string): Line | undefined => raw.find((l) => l.name === name);

/** The first moment a property names, or `undefined`. */
const whenIn = (line: Line | undefined, zones: Zones): IcsWhen | undefined => (line ? whensOf(line, zones)[0] : undefined);

/** How long the event lasts: its `DTEND` in the start's form, else its `DURATION`. */
function lengthIn(raw: Raw, zones: Zones, event: IcsEvent): void {
  const end = whenIn(first(raw, "DTEND"), zones);
  if (end && isIcsDay(end) === isIcsDay(event.start)) {
    event.end = end;
    return;
  }
  const span = first(raw, "DURATION");
  const duration = span ? spanOf(span.value) : undefined;
  if (duration) event.duration = duration;
}

/** How the event repeats: its rule, the dates it adds and the dates it takes out. */
function repeatsIn(raw: Raw, zones: Zones, event: IcsEvent): void {
  const rule = first(raw, "RRULE");
  const read = rule ? ruleOf(rule.value, isIcsDay(event.start) ? null : event.start.zone) : undefined;
  if (read) event.rule = read;
  for (const l of raw) {
    const list = l.name === "RDATE" ? event.rdates : l.name === "EXDATE" ? event.exdates : null;
    if (list && list.length < MAX_DATES) list.push(...whensOf(l, zones));
  }
}

function eventOf(raw: Raw, zones: Zones): IcsEvent | undefined {
  const start = whenIn(first(raw, "DTSTART"), zones);
  if (!start) return undefined;
  const uid = textOf(first(raw, "UID")?.value ?? "", UID_MAX);
  const event: IcsEvent = { uid, title: textOf(first(raw, "SUMMARY")?.value ?? "") || "Busy", start, rdates: [], exdates: [] };
  const where = textOf(first(raw, "LOCATION")?.value ?? "");
  if (where) event.where = where;
  lengthIn(raw, zones, event);
  repeatsIn(raw, zones, event);
  const recurrence = whenIn(first(raw, "RECURRENCE-ID"), zones);
  if (recurrence) event.recurrence = recurrence;
  if (first(raw, "STATUS")?.value.trim().toUpperCase() === "CANCELLED") event.cancelled = true;
  return event;
}

/** What the file's own `VTIMEZONE`s say each `TZID` is in standard time: a fixed offset, the fallback. */
function standardOffsets(lines: readonly Line[]): Map<string, string> {
  const out = new Map<string, string>();
  let tzid: string | undefined;
  let inStandard = false;
  for (const l of lines) {
    if (l.name === "BEGIN" && l.value.toUpperCase() === "VTIMEZONE") tzid = undefined;
    else if (l.name === "TZID" && !inStandard) tzid = l.value.trim();
    else if (l.name === "BEGIN" && l.value.toUpperCase() === "STANDARD") inStandard = true;
    else if (l.name === "END" && l.value.toUpperCase() === "STANDARD") inStandard = false;
    else if (inStandard && l.name === "TZOFFSETTO" && tzid && !out.has(tzid)) {
      const z = offsetZone(l.value);
      if (z) out.set(tzid, z);
    }
  }
  return out;
}

/** Each `VEVENT`'s own lines, not those of a component inside it (an alarm). */
function eventBlocks(lines: readonly Line[]): Raw[] {
  const out: Raw[] = [];
  let current: Raw | null = null;
  let depth = 0;
  for (const l of lines) {
    const component = l.value.trim().toUpperCase();
    if (l.name === "BEGIN" && component === "VEVENT" && !current) {
      current = [];
      depth = 0;
    } else if (current && l.name === "BEGIN") depth++;
    else if (current && l.name === "END" && depth > 0) depth--;
    else if (current && l.name === "END" && component === "VEVENT") {
      out.push(current);
      current = null;
      if (out.length >= MAX_EVENTS) break;
    } else if (current && depth === 0) current.push(l);
  }
  return out;
}

/** A calendar file's events, read as far as they can be: what does not parse is left out. */
export function readCalendar(text: string): IcsCalendar {
  const lines = unfold(text)
    .map(lineOf)
    .filter((l): l is Line => !!l);
  const header = (name: string) => lines.find((l) => l.name === name)?.value;
  const wrZone = header("X-WR-TIMEZONE")?.trim();
  const floating = wrZone ? (knownZone(wrZone) ?? null) : null;
  const zones = zonesOf(standardOffsets(lines), floating);
  const events: IcsEvent[] = [];
  for (const raw of eventBlocks(lines)) {
    const e = eventOf(raw, zones);
    if (e) events.push(e);
  }
  const name = textOf(header("X-WR-CALNAME") ?? "", 80);
  return name ? { name, events } : { events };
}
