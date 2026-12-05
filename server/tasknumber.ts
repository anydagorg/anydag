/**
 * The vault's task numbers (#716, T2.1): `#31`, one count for the whole vault, never reused, minted
 * when something first becomes a task.
 *
 * **The count is kept in the vault**, in `.anydag/tasks.json` — `{"last": 31}`, the highest number
 * ever handed out — so it travels with the folder and syncs, and survives the task that held the
 * highest number being trashed and its trash expiring. It is not the only witness: a number is also
 * never below one a task in the vault already carries (written by hand, or arrived by sync), so a lost
 * or older count file cannot hand out a number that is in use.
 *
 * **Two writers cannot mint the same number.** Every mint reads the file, adds one, and writes it
 * back with `writeRawIf` under the sha1 it read, all in one synchronous run: inside this process no
 * other request can step in between, and another process writing the file in between makes the
 * write fail and the mint start again. The page and an agent through MCP both reach this one server.
 *
 * **Opening a vault writes nothing**: the file is written only by a mint, which only a person or
 * an agent making or numbering a task causes — never a listing, an index or a read.
 */

import { createHash } from "node:crypto";

import type { Task } from "../src/note/task";

/* `vault.ts`'s, restated so the sync merge can read a count without the vault module behind it. */
const sha1 = (bytes: Uint8Array): string => createHash("sha1").update(bytes).digest("hex");

/** Where the count is kept, inside the vault. */
export const TASKS_FILE = ".anydag/tasks.json";

/** What a mint needs of the vault: its raw bytes, written only while they are what was read. */
export interface CountStore {
  readRaw(rel: string): Buffer | null;
  writeRawIf(rel: string, bytes: Uint8Array, expect: string | null): boolean;
}

/** The count's file could not be changed: it kept changing underneath, or it is not JSON. */
export class CountRefused extends Error {}

/** The highest number the count file has handed out; `0` for none, or for a file that says no number. */
export function lastOf(text: string | null | undefined): number {
  if (!text) return 0;
  try {
    const data = JSON.parse(text) as unknown;
    const last = data && typeof data === "object" && !Array.isArray(data) ? (data as { last?: unknown }).last : undefined;
    return typeof last === "number" && Number.isSafeInteger(last) && last > 0 ? last : 0;
  } catch {
    return 0;
  }
}

/** The highest number any task in `tasks` carries; `0` for none. */
export function highestIn(tasks: Readonly<Record<string, Pick<Task, "number">>>): number {
  let top = 0;
  for (const t of Object.values(tasks)) if (t.number && t.number > top) top = t.number;
  return top;
}

/**
 * Raise the count to at least `floor`, then hand out `count` numbers above it: what `last` becomes is
 * written in the same compare-and-set as it is read. `floor` is the highest number the caller saw
 * in the vault (`highestIn`), so a number in use is never handed out again.
 *
 * The rest of the file's keys are kept as they were, so a later version's additions survive an
 * older one minting.
 */
export function mintNumbers(store: CountStore, floor: number, count = 1): number[] {
  for (let i = 0; i < 8; i++) {
    const cur = store.readRaw(TASKS_FILE);
    let raw: Record<string, unknown> = {};
    if (cur && cur.toString("utf8").trim()) {
      try {
        const data = JSON.parse(cur.toString("utf8")) as unknown;
        if (data && typeof data === "object" && !Array.isArray(data)) raw = data as Record<string, unknown>;
      } catch {
        /* A file somebody broke: it is rewritten with the count put right, which is all it holds. */
      }
    }
    const from = Math.max(lastOf(cur?.toString("utf8")), floor);
    const out = Array.from({ length: count }, (_, k) => from + 1 + k);
    raw.last = from + count;
    const bytes = new Uint8Array(Buffer.from(`${JSON.stringify(raw, null, 2)}\n`, "utf8"));
    if (store.writeRawIf(TASKS_FILE, bytes, cur ? sha1(cur) : null)) return out;
  }
  throw new CountRefused("the vault's task count (`.anydag/tasks.json`) kept changing underneath; try again");
}

/** One number: {@link mintNumbers} for one task. */
export const mintNumber = (store: CountStore, floor: number): number => mintNumbers(store, floor, 1)[0]!;

/**
 * Keep the count at or above `numbers` — the numbers of tasks about to leave the vault for the trash,
 * which may have been written by hand and never counted. Writes nothing when the count is above them
 * already, which it is for every number this app minted.
 */
export function keepCounted(store: CountStore, numbers: readonly number[]): void {
  const top = Math.max(0, ...numbers);
  if (top === 0 || lastOf(store.readRaw(TASKS_FILE)?.toString("utf8")) >= top) return;
  mintNumbers(store, top, 0);
}
