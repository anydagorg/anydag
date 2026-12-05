/**
 * A task's week (#720, T3.0): `week: 2026-W49`, the week it is planned for.
 *
 * **The line is an ISO week label, and the week it names is the vault's.** A week here starts on the
 * day *Weeks start on* says in Settings (`dag:week-start`, `0` Sunday to `6` Saturday, Monday when
 * nobody said). `2026-W49` means **the week that holds ISO week 49's Monday** — with Monday weeks,
 * exactly ISO's week; with Sunday weeks, the Sunday before that Monday to the Saturday after; with
 * Saturday weeks, the Saturday two days before it to the Friday after. Every week of every start has
 * exactly one Monday, so each holds exactly one label, and the label never changes when the setting
 * does: only which seven days the week holds. That is the whole rule, and it is here once —
 * {@link weekDays} one way, {@link weekHolding} the other — held by `test/week.test.ts` for all three
 * starts.
 *
 * Days are `YYYY-MM-DD` calendar squares and every step is on the calendar in UTC, never twenty-four
 * hours added to a moment (*Things that will bite*). No imports, no browser, no `@/` aliases: the
 * server and the CLI bundle this through `src/note/task.ts`.
 */

/** A week label as the file writes it: four digits, `-W`, two digits. */
const LABEL = /^(\d{4})-?[Ww](\d{1,2})$/;

const pad = (n: number, w = 2) => String(n).padStart(w, "0");

/** A day as a `Date` at noon UTC: a calendar square, read with UTC getters. */
function square(day: string): Date {
  const at = new Date(0);
  at.setUTCFullYear(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));
  at.setUTCHours(12, 0, 0, 0);
  return at;
}

const dayText = (at: Date): string => `${pad(at.getUTCFullYear(), 4)}-${pad(at.getUTCMonth() + 1)}-${pad(at.getUTCDate())}`;

/** `day` moved `n` days along the calendar. */
export function plusDays(day: string, n: number): string {
  const at = square(day);
  at.setUTCDate(at.getUTCDate() + n);
  return dayText(at);
}

/** `0` Sunday to `6` Saturday, as `Date.getDay` numbers them. */
const weekdayOf = (day: string): number => square(day).getUTCDay();

/** A week start as Settings keeps it — `0` to `6` — or Monday, `1`, for anything else. */
export function weekStartOf(raw: unknown): number {
  const n = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : raw;
  return typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 6 ? n : 1;
}

/** The ISO week label of `day`: the week of the Thursday in its Monday-to-Sunday week. */
export function isoWeekOf(day: string): string {
  const thursday = plusDays(day, 3 - ((weekdayOf(day) + 6) % 7));
  const year = Number(thursday.slice(0, 4));
  const jan1 = `${pad(year, 4)}-01-01`;
  const days = Math.round((square(thursday).getTime() - square(jan1).getTime()) / 86_400_000);
  return `${pad(year, 4)}-W${pad(Math.floor(days / 7) + 1)}`;
}

/** The Monday of ISO week `week` of `year`, with no check that the year has it. */
function mondayOf(year: number, week: number): string {
  const jan4 = `${pad(year, 4)}-01-04`;
  return plusDays(jan4, -((weekdayOf(jan4) + 6) % 7) + (week - 1) * 7);
}

/**
 * A `week:` value written as the file writes it, `2026-W49`, or `undefined` when it names no ISO
 * week. Lenient in spelling only — case, a missing hyphen, one digit (`2026-w9` is `2026-W09`) — and
 * strict in meaning: week 53 of a year with 52 is no week, nor is week 0. Year 1 is the floor, as
 * for a date.
 */
export function weekOf(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const m = LABEL.exec(raw.trim());
  if (!m) return undefined;
  const year = Number(m[1]);
  const week = Number(m[2]);
  if (year < 1 || week < 1) return undefined;
  const label = `${pad(year, 4)}-W${pad(week)}`;
  return isoWeekOf(mondayOf(year, week)) === label ? label : undefined;
}

/** The Monday ISO week `week` (a label {@link weekOf} accepted) starts on. */
export function isoMonday(week: string): string {
  return mondayOf(Number(week.slice(0, 4)), Number(week.slice(week.indexOf("W") + 1)));
}

/**
 * The days the week `week` holds when weeks start on `weekStart`: the week that holds its ISO
 * Monday. `first` is the day it starts on, `last` six days later.
 */
export function weekDays(week: string, weekStart: number): { first: string; last: string } {
  const monday = isoMonday(week);
  const first = plusDays(monday, -((1 - weekStart + 7) % 7));
  return { first, last: plusDays(first, 6) };
}

/** The label of the week that holds `day`, when weeks start on `weekStart`: the ISO week of its one Monday. */
export function weekHolding(day: string, weekStart: number): string {
  const first = plusDays(day, -((weekdayOf(day) - weekStart + 7) % 7));
  return isoWeekOf(plusDays(first, (1 - weekStart + 7) % 7));
}

/** Whether `day` is one of the days `week` holds, when weeks start on `weekStart`. */
export function inWeek(day: string, week: string, weekStart: number): boolean {
  const { first, last } = weekDays(week, weekStart);
  return day >= first && day <= last;
}

/** How many weeks from `a` to `b`, negative when `b` is earlier. */
export function weeksBetween(a: string, b: string): number {
  return Math.round((square(isoMonday(b)).getTime() - square(isoMonday(a)).getTime()) / (7 * 86_400_000));
}

/** The week `n` weeks on from `week`. */
export function plusWeeks(week: string, n: number): string {
  return isoWeekOf(plusDays(isoMonday(week), n * 7));
}
