/**
 * The Hours layout of a day and a week (#743; decisions C3.2, C4.0, C4.1 and C4.2): its arithmetic,
 * and none of its drawing (`src/ui/CalendarHours.tsx`).
 *
 * - **The hours drawn are the hours the range needs** (`hoursNeeded`): from the first event in the
 *   range to the last, in whole hours, and never less than 09:00 to 18:00. They are fitted to the
 *   window, so nothing here knows a height but the one it is told: how many minutes one line of a name
 *   takes at the size the page is.
 * - **Two events that overlap are drawn one over the other, the later one set in** (`stackDay`). Where
 *   two start too close for the earlier's name to show above the later one, they stand side by side.
 * - **A strip above** holds each day's marks and the tasks picked for it (`stripOf`, `stripRows`).
 * - **In a day**, the tasks picked for it and the notes made on it are the side's (`pickedOn`).
 * - **The line of now is on today only** (`nowOn`), and **what is over is quiet** (`isOver`).
 *
 * Days are strings in the zone of whoever is looking, and a moment is a number the caller passes:
 * no clock is read here. No browser, no React.
 */
import { wallOf } from "../note/zone";
import { dayItem, markItem } from "./bridge";
import { type CalItem, type CalKind, cutDay, DAY_MINUTES, lanes, type Bar } from "./model";
import type { DayHolds, Mark, PlanTask } from "./range";

/* -- the hours -------------------------------------------------------------------------------- */

/** The hours always drawn, whatever the range holds (C4.2). */
export const HOURS_AT_LEAST = { from: 9, to: 18 } as const;

/** The hours a grid draws: whole hours of the clock, `from` 0 to `to` 24. */
export interface HourSpan {
  from: number;
  to: number;
}

/**
 * The hours the days need: from the first timed event on any of them to the last, widened to whole
 * hours, and never less than {@link HOURS_AT_LEAST}. An event across midnight is cut at it, so each of
 * its days needs its own part. All-day events are the strip's and widen nothing.
 */
export function hoursNeeded(items: readonly CalItem[], days: readonly string[]): HourSpan {
  let from = HOURS_AT_LEAST.from * 60;
  let to = HOURS_AT_LEAST.to * 60;
  for (const day of days)
    for (const c of cutDay(items, day)) {
      from = Math.min(from, c.top);
      to = Math.max(to, c.top + c.length);
    }
  return { from: Math.floor(from / 60), to: Math.min(DAY_MINUTES / 60, Math.ceil(to / 60)) };
}

/* -- one day's events ------------------------------------------------------------------------- */

/** How many times an event is set in before the next one takes an earlier indent again. */
export const DEEPEST = 3;

/** An event placed in a day's grid. */
export interface Stacked {
  item: CalItem;
  /** Minutes from the grid's first hour to its top, and how tall it is drawn, in minutes. */
  top: number;
  length: number;
  /** How many times it is set in, over the events it overlaps. */
  depth: number;
  /** Which of `of` columns it takes, beside events that start too close to be stacked. */
  col: number;
  of: number;
  /** The minutes from its top that nothing drawn later covers: the room its words have. */
  room: number;
  before: boolean;
  after: boolean;
}

interface Placing extends Omit<Stacked, "room"> {
  group: number;
}

/** The indent a group takes over the events still going where it starts: one more than the deepest. */
function indent(active: readonly Placing[]): number {
  if (!active.length) return 0;
  const next = Math.max(...active.map((p) => p.depth)) + 1;
  if (next <= DEEPEST) return next;
  /* A long chain of overlaps: back to an indent nothing still going has, or the deepest. */
  const taken = new Set(active.map((p) => p.depth));
  for (let d = 0; d <= DEEPEST; d++) if (!taken.has(d)) return d;
  return DEEPEST;
}

/** One day's events cut to the window, each at least one line tall and never below its last hour. */
function inWindow(
  items: readonly CalItem[],
  day: string,
  span: HourSpan,
  line: number,
): Omit<Placing, "depth" | "col" | "of" | "group">[] {
  const total = (span.to - span.from) * 60;
  return cutDay(items, day).map((c) => {
    const at = c.top - span.from * 60;
    const top = Math.max(0, Math.min(at, total - line));
    const bottom = Math.min(total, Math.max(at + c.length, top + line));
    return { item: c.item, top, length: bottom - top, before: c.before, after: c.after };
  });
}

/**
 * One day's timed events, placed to be drawn one over the other (C4.0): in the order they start, each
 * **set in** once more than the events it overlaps, and drawn over them, so the earlier one's name
 * stays above it. `line` is how many minutes one line of a name takes as the grid is drawn: two that
 * start closer than that cannot be stacked without covering a name, so they share the width side by
 * side. An event shorter than a line is drawn a line tall, and overlaps what that covers.
 */
export function stackDay(items: readonly CalItem[], day: string, span: HourSpan, line: number): Stacked[] {
  const one = Math.max(1, Math.min(line, (span.to - span.from) * 60));
  const cuts = inWindow(items, day, span, one);
  const done: Placing[] = [];
  let group = 0;
  for (let i = 0; i < cuts.length; group++) {
    /* The group: this event and each next one that starts within a line of the one before it. */
    let end = i + 1;
    while (end < cuts.length && cuts[end]!.top - cuts[end - 1]!.top < one) end++;
    const first = cuts[i]!.top;
    const depth = indent(done.filter((p) => p.top + p.length > first));
    const columns: number[] = [];
    const members = cuts.slice(i, end).map((c) => {
      let col = columns.findIndex((bottom) => bottom <= c.top);
      if (col < 0) col = columns.length;
      columns[col] = c.top + c.length;
      return { ...c, depth, col, of: 1, group };
    });
    for (const m of members) m.of = columns.length;
    done.push(...members);
    i = end;
  }
  return done.map(({ group: mine, ...p }) => {
    const bottom = p.top + p.length;
    const cover = done.find((q) => q.group > mine && q.top < bottom);
    return { ...p, room: (cover ? cover.top : bottom) - p.top };
  });
}

/* -- now -------------------------------------------------------------------------------------- */

/**
 * Where the line of now is in `day`'s grid, in minutes from its first hour — on `today` only, and
 * only while the clock is inside the hours drawn: the hours are the events', never the clock's (C4.2).
 */
export function nowOn(day: string, today: string, now: number, span: HourSpan): number | null {
  if (day !== today) return null;
  const at = wallOf(now);
  const minute = at.hour * 60 + at.minute;
  if (minute < span.from * 60 || minute > span.to * 60) return null;
  return minute - span.from * 60;
}

/** Whether an event is over (C4.1): a timed one once its end has come, an all-day one once its last day has passed. */
export function isOver(item: CalItem, today: string, now: number): boolean {
  if (item.kind !== "event") return false;
  return item.at ? item.at.end <= now : item.last < today;
}

/* -- the strip -------------------------------------------------------------------------------- */

/** The word before a mark's title, which tells a deadline from a milestone without a hue; an event's mark says none. */
export const MARK_WORD: Readonly<Record<Mark["kind"], "Due" | "Starts" | "Milestone" | "Target" | "">> = {
  deadline: "Due",
  start: "Starts",
  milestone: "Milestone",
  target: "Target",
  event: "",
};

/** One thing in the strip above the hours: a mark, or a task picked for its day. */
export type StripEntry = {
  key: string;
  first: string;
  last: string;
  /** Whether it is a mark — what is fixed, drawn outlined — rather than a task picked for a day. */
  mark: boolean;
  word: (typeof MARK_WORD)[Mark["kind"]];
  /** A deadline past, its task not finished: said in a heavy word. */
  overdue: boolean;
} & (
  | { item: CalItem; project?: undefined }
  /* A project's milestone or target: the project's own note, with what the mark says. */
  | { item?: undefined; project: { name: string; title: string; milestone?: string } }
);

/** What the strip keeps: the kinds Display shows, and its project and tag — for a note, and for a project's own marks. */
export interface Kept {
  shown: ReadonlySet<CalKind>;
  inScope(name: string): boolean;
  project(name: string): boolean;
}

function markEntry(m: Mark, kept: Kept): StripEntry | undefined {
  const base = { first: m.first, last: m.last, mark: true, word: MARK_WORD[m.kind], overdue: m.kind === "deadline" && m.overdue };
  if (m.kind === "milestone" || m.kind === "target") {
    if (!kept.project(m.name)) return undefined;
    const title = m.kind === "milestone" ? `${m.milestone}, ${m.title}` : m.title;
    return {
      ...base,
      key: `${m.kind}:${m.name}:${m.first}:${title}`,
      project: { name: m.name, title, ...(m.kind === "milestone" ? { milestone: m.milestone } : {}) },
    };
  }
  const got = markItem(m);
  if (!got) return undefined;
  const [key, item] = got;
  return kept.shown.has(item.kind) && kept.inScope(item.name) ? { ...base, key: `${key}:${m.first}`, item } : undefined;
}

/** A task picked for a day, as the strip holds it. */
const pickEntry = (t: PlanTask, day: string): StripEntry => ({
  key: `pick:${t.name}:${day}`,
  first: day,
  last: day,
  mark: false,
  word: "",
  overdue: false,
  item: dayItem(t, day),
});

/**
 * What the strip holds over `days` of the range answer (C2.0): **its marks** — a deadline, a start, a
 * project's milestone or target, an event all day — each once, over the days it covers, the earlier
 * first and the longer first; then **the tasks picked for each day**, in the answer's order. A picked
 * task is where the answer puts it: once its day has passed unfinished, it is the side's again.
 */
export function stripOf(days: readonly DayHolds[], kept: Kept): StripEntry[] {
  const marks = new Map<string, StripEntry>();
  for (const d of days)
    for (const m of d.marks) {
      const entry = markEntry(m, kept);
      if (entry && !marks.has(entry.key)) marks.set(entry.key, entry);
    }
  const ordered = [...marks.values()].sort((a, b) => a.first.localeCompare(b.first) || b.last.localeCompare(a.last));
  const picks = kept.shown.has("task")
    ? days.flatMap((d) => d.tasks.filter((t) => kept.inScope(t.name)).map((t) => pickEntry(t, d.day)))
    : [];
  return [...ordered, ...picks];
}

/** How many lines a week's strip shows before a day says how many more it holds. */
export const STRIP_LINES = 4;

/** A week's strip, packed into lines. */
export interface StripRows {
  bars: Bar<StripEntry>[];
  /** For each day, how many of its entries are past the lines shown; empty when all are shown. */
  more: number[];
  /** How many lines it takes, the line of counts with them. */
  lines: number;
}

/**
 * The strip as lines across `days`, a mark over several days being one bar across them. Past
 * {@link STRIP_LINES} lines the last says, for each day, how many more it holds, so a busy day never
 * pushes the hours off the window.
 */
export function stripRows(entries: readonly StripEntry[], days: readonly string[]): StripRows {
  const bars = lanes(entries, days);
  const deep = Math.max(0, ...bars.map((b) => b.lane + 1));
  if (deep <= STRIP_LINES) return { bars, more: [], lines: deep };
  const last = STRIP_LINES - 1;
  return {
    bars: bars.filter((b) => b.lane < last),
    more: days.map((_, i) => bars.filter((b) => b.lane >= last && b.col <= i && i < b.col + b.span).length),
    lines: STRIP_LINES,
  };
}

/* -- a day's side ----------------------------------------------------------------------------- */

/** What a day's side adds in Hours (C4.0): the tasks picked for the day, and the notes made on it. */
export interface Picked {
  day: string;
  tasks: PlanTask[];
  notes: DayHolds["notes"]["list"];
}

export function pickedOn(d: DayHolds, kept: Pick<Kept, "shown" | "inScope">): Picked {
  return {
    day: d.day,
    tasks: kept.shown.has("task") ? d.tasks.filter((t) => kept.inScope(t.name)) : [],
    notes: kept.shown.has("note") ? d.notes.list.filter((n) => kept.inScope(n.name)) : [],
  };
}
