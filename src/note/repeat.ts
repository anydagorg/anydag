/**
 * An event that repeats: three lines in its file (#736, C2.1).
 *
 *     repeat: weekly
 *     until: 2027-03-26
 *     skip: [2026-12-25]
 *
 * **`repeat:` is a few words a person reads and writes by hand**: `daily`, `weekdays`, `weekly`,
 * `every 2 weeks` (any whole number of weeks), `monthly` or `yearly`. Not the calendar standard's
 * `rrule:`, which says anything and which nobody writes by hand — so it cannot say *the third
 * Thursday*, and that is the accepted cost. **`until:`** is the last day it can fall on, included.
 * **`skip:`** is the days it does not happen: a date a person crossed out, or one that became a file
 * of its own when it was moved alone.
 *
 * **One file is the series.** Its occurrences are worked out for the days somebody asks about
 * (`series.ts`) and never written anywhere, so a weekly call is one file and not one a week.
 *
 * `until:` and `skip:` belong to a series: on an event that does not repeat they are the author's
 * lines, kept and unread, as every key this format does not read is.
 *
 * No browser, no React, no `@/` aliases: the server and the CLI bundle this.
 */
import { dueOf, withKeys } from "./task";

/** How a series steps: by a day, by a weekday, by `n` weeks, by a month or by a year. */
type Every = "day" | "weekday" | "week" | "month" | "year";

/** A `repeat:` value taken apart: what it steps by, and how many — `n` is above 1 only for weeks. */
export interface Rule {
  every: Every;
  n: number;
}

/** The words a `repeat:` can say, each as it is written back. */
const WORDS: Readonly<Record<string, Every>> = {
  daily: "day",
  weekdays: "weekday",
  weekly: "week",
  monthly: "month",
  yearly: "year",
};

/** The most weeks apart a series can step: a hundred years' worth, past which a number is a typo. */
const MOST_WEEKS = 5218;

/**
 * A `repeat:` value as it is written — `weekly`, `every 3 weeks` — or `undefined` when it is none
 * of the words. Lenient in spelling only, as every reader of a frontmatter word here is: case, the
 * space around and between the words, and `week` for `weeks`. `every 1 week` is `weekly`.
 */
export function repeatOf(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const s = raw.trim().toLowerCase().replace(/\s+/g, " ");
  if (s in WORDS) return s;
  const m = /^every (\d{1,4}) weeks?$/.exec(s);
  if (!m) return undefined;
  const n = Number(m[1]);
  if (n < 1 || n > MOST_WEEKS) return undefined;
  return n === 1 ? "weekly" : `every ${n} weeks`;
}

/** What a `repeat:` value `repeatOf` returned steps by. */
export function ruleOf(repeat: string): Rule {
  const word = WORDS[repeat];
  if (word) return { every: word, n: 1 };
  return { every: "week", n: Number(/\d+/.exec(repeat)?.[0] ?? 1) };
}

/** An `until:` value: a calendar date, as a task's `due:` is one — `undefined` for anything else. */
export const untilOf = (raw: unknown): string | undefined => dueOf(raw);

/**
 * A `skip:` value: the dates in it, each a calendar date, earliest first and each once. A list —
 * `[2026-12-25, 2027-01-01]` or a block of `- ` lines — or one date alone. An entry that is not a
 * date is dropped; a list with none is no skip.
 */
export function skipOf(raw: unknown): string[] | undefined {
  const entries = Array.isArray(raw) ? raw : [raw];
  const days = [...new Set(entries.map(dueOf).filter((d): d is string => d !== undefined))].sort();
  return days.length ? days : undefined;
}

/** A series as an event's reader reports it: the rule, and its end and its skipped days when it has them. */
export interface Series {
  repeat: string;
  until?: string;
  skip?: string[];
}

/** The series a frontmatter mapping says, or `undefined` when its `repeat:` is none of the words. */
export function seriesOf(data: { repeat?: unknown; until?: unknown; skip?: unknown }): Series | undefined {
  const repeat = repeatOf(data.repeat);
  if (!repeat) return undefined;
  const until = untilOf(data.until);
  const skip = skipOf(data.skip);
  return { repeat, ...(until ? { until } : {}), ...(skip ? { skip } : {}) };
}

/** What a write asks of a series: a key left out stays as it is, `null` takes its line out. */
export interface SeriesChange {
  repeat?: string | null;
  until?: string | null;
  skip?: readonly string[] | null;
}

/** The lines a series is, in the order a new one is added: after the event's own. */
const SERIES_KEYS = ["repeat", "until", "skip"] as const;

/**
 * `text` with its frontmatter's `repeat:`, `until:` and `skip:` set as `change` asks — `withKeys`'
 * rule: one line each, every other byte as it was. `skip` is written as a flow list of its dates,
 * earliest first and each once, `skip: [2026-12-25, 2027-01-01]`; an empty one takes the line out.
 * The values are written as given, so a caller hands what `repeatOf` and `untilOf` return.
 */
export function withSeries(text: string, change: SeriesChange): string {
  const lines: Record<string, string | null> = {};
  for (const key of SERIES_KEYS) {
    if (!(key in change)) continue;
    const v = change[key];
    if (key === "skip") {
      const days = v ? skipOf(v) : undefined;
      lines.skip = days ? `[${days.join(", ")}]` : null;
    } else lines[key] = v === null || v === undefined ? null : String(v);
  }
  return withKeys(text, lines, SERIES_KEYS);
}

/** `text` with `day` added to its series' `skip:`, every date already there kept. */
export function withSkipped(text: string, skip: readonly string[] | undefined, day: string): string {
  return withSeries(text, { skip: [...(skip ?? []), day] });
}
