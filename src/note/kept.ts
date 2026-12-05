/**
 * An outside event kept in the vault (#739, decision C2.4): two lines on an event, `from:` — the
 * name of the other calendar it came from — and `uid:`, the outside event's own id.
 *
 * **Its own module, beside `event.ts`**, `remind.ts`'s shape: the event's reader gains one line
 * (`eventOfFront` spreads {@link keptOfFront}) and its writer none; the two lines are written by
 * {@link withKept}, after whatever else a write set.
 *
 * **`from:` is a name, never an address.** A calendar's address is the person's secret and is kept on
 * this machine alone (`server/calendars.ts`, #738); a vault is synced, shared and exported, so it holds
 * only what Settings calls the calendar. On a machine where no calendar of that name is added the file
 * is a plain event at the time it holds — nothing here reads more than the two strings.
 *
 * **Both or neither.** An event is tied to an outside one when both lines read: a non-blank string
 * each. One alone, or a value that is not a string, ties it to nothing, and the lines are the
 * author's — the task's rule for a value that is not what its key holds.
 *
 * Which outside event a file is tied to, whether it moved and whether it is gone is the calendar's
 * question, answered by `src/calendar/kept.ts`; nothing here asks another calendar anything.
 *
 * No browser, no React, no `@/` aliases: the server and the CLI bundle this.
 */
import { readFront } from "./front";
import { scalarOf } from "./scalar";
import { withKeys } from "./task";

/** What ties an event to the outside event it was kept from. */
export interface Kept {
  /** The other calendar's name, as Settings calls it. */
  from: string;
  /** The outside event's own id: its calendar file's `UID`. */
  uid: string;
}

/** A `from:` or `uid:` value: a string, trimmed, or `undefined` for a blank one or a value that is not a string. */
function keptValueOf(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const s = raw.trim();
  return s ? s : undefined;
}

/** The tie a frontmatter's data carries, as the part of an event it adds: `{from, uid}`, or nothing. */
export function keptOfFront(data: unknown): Partial<Kept> {
  if (!data || typeof data !== "object" || Array.isArray(data)) return {};
  const fields = data as { from?: unknown; uid?: unknown };
  const from = keptValueOf(fields.from);
  const uid = keptValueOf(fields.uid);
  return from && uid ? { from, uid } : {};
}

/** The tie a note's text carries, or `undefined` for none. */
export function keptOf(text: string): Kept | undefined {
  const got = keptOfFront(readFront(text).data);
  return got.from && got.uid ? { from: got.from, uid: got.uid } : undefined;
}

/** The lines the two go after, the nearest first: a reminder (#737), a series' last (#736), an event's own. */
const AFTER = ["remind", "skip", "until", "repeat", "where", "end", "start"] as const;

/**
 * `text` with its frontmatter's `from:` and `uid:` set to `kept`, or both taken out for `null` — two
 * lines, and every other byte as it was (`withKeys`). New lines go after the event's last line, `from`
 * first, so a file reads in the order the event's page says it. Each value is written as every YAML
 * reads it back (`scalarOf`), so a calendar called `2026` or an id holding `: ` stays a string.
 */
export function withKept(text: string, kept: Kept | null): string {
  const data = readFront(text).data as Record<string, unknown> | null | undefined;
  const has = (key: string) => !!data && typeof data === "object" && !Array.isArray(data) && key in data;
  const after = AFTER.find(has);
  const lines = kept === null ? { from: null, uid: null } : { from: scalarOf(kept.from.trim()), uid: scalarOf(kept.uid.trim()) };
  return withKeys(text, lines, ["from", "uid"], after ? { from: after, uid: "from" } : { uid: "from" });
}
