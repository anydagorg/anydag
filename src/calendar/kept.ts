/**
 * An outside event kept in the vault, and the outside event it was kept from (#739, decision C2.4):
 * which file is tied to which, whether the outside one moved, and whether it is gone — **one pure
 * function**, {@link matchKept}, that the calendar draws from and `event_list` reports from.
 *
 * The file says `from:` (the calendar's name) and `uid:` (the outside event's id; `src/note/kept.ts`).
 * The server answers, for each pair, how that event stands in the calendar's last copy — a {@link Tie},
 * read over the whole calendar and not only the days in view, so an event moved to next month is
 * *moved*, never *gone*:
 *
 * - **`absent`**: no calendar of that name is added on this machine, or none has been read. The file
 *   is a plain event at the time it holds; nothing says anything is wrong.
 * - **`gone`**: the calendar is here and no longer has the event. The file stays, and its row says so.
 * - **`here`**: the event, with its time now. **One row is drawn, not two**: the outside one is left
 *   out and the file's row stands for both. When the times differ, the row is drawn at the outside
 *   time and offers to update the file — **whose bytes do not change until that offer is taken**.
 * - **`repeats`**: the outside event is a series, whose occurrences share its id. A file kept from one
 *   occurrence stands for the occurrence at its own start, and that one alone is left out; a series has
 *   no single time to have moved from, so there is no offer.
 *
 * No browser, no React, no `@/` aliases: the server imports this.
 */
import { isDay, momentOf, withEvent, type NoteEvent } from "../note/event";
import { cleanTitle } from "../note/format";
import { type Kept, withKept } from "../note/kept";
import { scalarOf } from "../note/scalar";

/** A start and maybe an end, in the vault's spelling. */
export interface Times {
  start: string;
  end?: string;
}

/** An outside event as the server answers a tie: its title, its place and its time now. */
export interface TiedEvent extends Times {
  title: string;
  where?: string;
}

/** How the outside event a file is kept from stands, in its calendar's last copy. */
export type Tie = { state: "absent" } | { state: "gone" } | { state: "here"; event: TiedEvent } | { state: "repeats" };

/** What a kept file's row says: the outside event as it is, moved (and where to), or gone. */
export type KeptRow =
  | { state: "same"; calendar: string }
  | { state: "moved"; calendar: string; now: Times }
  | { state: "gone"; calendar: string };

/** One outside occurrence on the calendar: its calendar's name, its id, its times, and the key it is drawn under. */
export interface OutsideOne extends Times {
  calendar: string;
  uid: string;
  key: string;
}

/** The key a tie is asked and answered by: the calendar's name and the event's id together. */
export const tieKey = (k: Kept): string => JSON.stringify([k.from, k.uid]);

/** The minute a time names, or the day a date is: what two times are compared by. */
function pointOf(when: string): string {
  return isDay(when) ? when : String(Math.floor(momentOf(when).getTime() / 60_000));
}

/** An all-day end on its start's own day says nothing a missing one does not. */
function endOf(t: Times): string | undefined {
  return t.end !== undefined && isDay(t.start) && t.end === t.start ? undefined : t.end;
}

/**
 * Whether two events are at the same time: both all day on the same days, or both timed and starting
 * and ending in the same minute. Compared as moments, never as spellings, so `09:00Z` and
 * `10:00+01:00` are the same time.
 */
export function sameTime(a: Times, b: Times): boolean {
  if (isDay(a.start) !== isDay(b.start)) return false;
  if (pointOf(a.start) !== pointOf(b.start)) return false;
  const [x, y] = [endOf(a), endOf(b)];
  if (x === undefined || y === undefined) return x === y;
  return isDay(x) === isDay(y) && pointOf(x) === pointOf(y);
}

/** `event` at the time its outside event is now (#739): where a moved kept event's row is drawn. Every other line is the file's. */
export function movedTo(event: NoteEvent, now: Times): NoteEvent {
  const out: NoteEvent = { ...event, start: now.start };
  if (now.end) out.end = now.end;
  else delete out.end;
  return out;
}

/** The ties a listing's events ask about: each `{from, uid}` once. */
export function tiesAsked(events: Readonly<Record<string, NoteEvent>>): Kept[] {
  const out = new Map<string, Kept>();
  for (const e of Object.values(events))
    if (e.from && e.uid) out.set(tieKey({ from: e.from, uid: e.uid }), { from: e.from, uid: e.uid });
  return [...out.values()];
}

/**
 * One kept file against its tie: the row it is drawn with, or none, and the outside occurrences of its
 * event (`theirs`, the same calendar's and id) it stands for.
 */
function keptRowOf(event: NoteEvent, tie: Tie, theirs: readonly OutsideOne[]): { row?: KeptRow; stands: OutsideOne[] } {
  const calendar = event.from!;
  switch (tie.state) {
    case "absent":
      return { stands: [] };
    case "gone":
      return { row: { state: "gone", calendar }, stands: [] };
    case "here": {
      const now: Times = { start: tie.event.start, ...(tie.event.end ? { end: tie.event.end } : {}) };
      return { row: sameTime(event, now) ? { state: "same", calendar } : { state: "moved", calendar, now }, stands: [...theirs] };
    }
    case "repeats": {
      /* An occurrence of a series is the file's when it starts when the file does. */
      const mine = theirs.filter((o) => sameTime({ start: o.start }, { start: event.start }));
      return mine.length ? { row: { state: "same", calendar }, stands: mine } : { stands: [] };
    }
    default:
      return assertNever(tie);
  }
}

/**
 * Which kept files stand for which outside events: each kept file's row, by name, and the keys of the
 * outside occurrences left out because a file stands for them. A file whose tie is not in `ties` — not
 * answered yet, or answered `absent` — has no row and leaves nothing out: it is a plain event.
 */
export function matchKept(
  events: Readonly<Record<string, NoteEvent>>,
  outside: readonly OutsideOne[],
  ties: ReadonlyMap<string, Tie>,
): { rows: Map<string, KeptRow>; hidden: Set<string> } {
  const rows = new Map<string, KeptRow>();
  const hidden = new Set<string>();
  const byTie = new Map<string, OutsideOne[]>();
  for (const o of outside) {
    const key = tieKey({ from: o.calendar, uid: o.uid });
    byTie.set(key, [...(byTie.get(key) ?? []), o]);
  }
  for (const [name, event] of Object.entries(events)) {
    if (!event.from || !event.uid) continue;
    const key = tieKey({ from: event.from, uid: event.uid });
    const tie = ties.get(key);
    if (!tie) continue;
    const { row, stands } = keptRowOf(event, tie, byTie.get(key) ?? []);
    if (row) rows.set(name, row);
    for (const o of stands) hidden.add(o.key);
  }
  return { rows, hidden };
}

function assertNever(x: never): never {
  throw new Error(`not a tie: ${JSON.stringify(x)}`);
}

/**
 * The whole text of an outside event kept in the vault, the one way every writer makes one: its title,
 * `kind: event`, its start, its end and its place as the outside calendar has them — no end is added
 * where it had none, so the file and its event are the same time — then `from:` and `uid:`.
 */
export function keptText(event: TiedEvent, kept: Kept, body = ""): string {
  const title = cleanTitle(event.title) ?? event.title;
  const text = withEvent(`---\ntitle: ${scalarOf(title)}\n---\n${body}`, {
    kind: "event",
    start: event.start,
    ...(event.end ? { end: event.end } : {}),
    ...(event.where ? { where: event.where } : {}),
  });
  return withKept(text, kept);
}
