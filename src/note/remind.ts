/**
 * A reminder on an event (#737, decision C2.2): one line, `remind: 30m`, how long before its start the
 * app says so — `m` minutes, `h` hours, `d` days. An all-day event's start is the start of its day.
 *
 * **Its own module, beside `event.ts`**, so the event's reader gains one line (`eventOfFront` spreads
 * {@link remindOfFront}) and its writer none: the line is written by {@link withRemind}, after
 * whatever else a write set. A repeating event (#736) reminds once per occurrence; that is the
 * scheduler's arithmetic (`src/calendar/remind.ts`), never this file's.
 *
 * **A value that does not read is no reminder, and says why in words** ({@link remindProblem}): the
 * route and the MCP tools refuse one with that sentence, and a file written by hand with one is read
 * as an event with no reminder — the task's rule for a value that is not what its key holds.
 *
 * No browser, no React, no `@/` aliases: the server and the CLI bundle this.
 */
import { readFront } from "./front";
import { scalarOf } from "./scalar";
import { withKeys } from "./task";

/** A reminder as a person or an agent writes one: a whole number and a unit, a space between allowed. */
const REMIND = /^(\d{1,4}) ?([mhd])$/i;

/** How long each unit is, in milliseconds. */
const UNIT_MS = { m: 60_000, h: 3_600_000, d: 86_400_000 } as const;

/**
 * A `remind:` value written the one way every writer writes it — `30m`, the unit in lower case and no
 * space — or `undefined` when it is not one. Lenient in spelling only: `30 M` is `30m`.
 */
export function remindOf(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const m = REMIND.exec(raw.trim());
  if (!m) return undefined;
  return `${Number(m[1])}${m[2]!.toLowerCase()}`;
}

/** How long before the start a reminder `remindOf` returned is, in milliseconds. */
export function remindMs(remind: string): number {
  const unit = remind.slice(-1) as keyof typeof UNIT_MS;
  return Number(remind.slice(0, -1)) * UNIT_MS[unit];
}

/**
 * Why a `remind:` value is no reminder, in a sentence a person can act on — or `undefined` when it
 * reads. What the route and the MCP tools refuse a bad one with.
 */
export function remindProblem(raw: unknown): string | undefined {
  if (remindOf(raw) !== undefined) return undefined;
  const said = typeof raw === "string" ? `\`${raw.trim()}\`` : "that value";
  return `${said} is not a time before the start: write a number and m, h or d — 10m, 1h or 1d.`;
}

/** The reminder a frontmatter's data carries, as the part of an event it adds: `{remind}`, or nothing. */
export function remindOfFront(data: unknown): { remind?: string } {
  if (!data || typeof data !== "object" || Array.isArray(data)) return {};
  const remind = remindOf((data as { remind?: unknown }).remind);
  return remind ? { remind } : {};
}

/** The lines a reminder's line goes after, the nearest first: an event's own, a series' last (#736). */
const AFTER = ["skip", "until", "repeat", "where", "end", "start"] as const;

/**
 * `text` with its frontmatter's `remind:` set to `remind`, or taken out for `null` — one line, and
 * every other byte as it was (`withKeys`). A new line goes after the event's last line (a series'
 * `skip`, `until` or `repeat`, its place, its end, its start), so a file reads in the order the
 * event's page says it. The value is written as
 * `remindOf` spells it; a caller checks it first ({@link remindProblem}).
 */
export function withRemind(text: string, remind: string | null): string {
  const data = readFront(text).data as Record<string, unknown> | null | undefined;
  const has = (key: string) => !!data && typeof data === "object" && !Array.isArray(data) && key in data;
  const after = AFTER.find(has);
  const value = remind === null ? null : scalarOf(remindOf(remind) ?? remind);
  return withKeys(text, { remind: value }, ["remind"], after ? { remind: after } : {});
}
