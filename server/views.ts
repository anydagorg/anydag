/**
 * The vault's kept views (#731): `.anydag/views.json`, read through `src/note/keptview.ts` — the
 * page's own reader — and **changed only by a compare-and-set** (`writeRawIf` under the file's
 * sha1), as the tag list is (`tags.ts`).
 *
 * **A file that is not there reads as empty text**, so there is always a `base` to send back: the
 * sha1 of nothing says "there was no file", and a write under it is refused once there is one.
 * Reading writes nothing — only keeping, renaming or removing a view does, so a vault nobody kept a
 * view in never grows the file.
 */

import { keptViewsOf, type KeptView } from "../src/note/keptview";
import { Unreadable } from "./tags";
import { Conflict, sha1, VIEWS_FILE } from "./vault";

type Raw = Record<string, unknown>;

interface Store {
  readRaw(rel: string): Buffer | null;
  writeRawIf(rel: string, bytes: Uint8Array, expect: string | null): boolean;
}

/** The file as it is: its text (`""` for none) and the sha1 a write sends back. */
function current(vault: Store): { there: boolean; text: string; base: string } {
  const bytes = vault.readRaw(VIEWS_FILE);
  return { there: !!bytes, text: bytes?.toString("utf8") ?? "", base: sha1(bytes ?? Buffer.alloc(0)) };
}

/** The file's object, or the refusal for one too broken to change without losing what a person wrote. */
function objectIn(text: string): Raw {
  if (!text.trim()) return {};
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Unreadable("`.anydag/views.json` is not JSON: put it right, or remove it, and try again");
  }
  if (!data || typeof data !== "object" || Array.isArray(data))
    throw new Unreadable("`.anydag/views.json` is not an object of views: put it right, or remove it, and try again");
  return data as Raw;
}

/** The kept views by name and the file's `base`; `problem` says why a file that is there holds none. */
export function readViews(vault: Store): { views: KeptView[]; base: string; problem?: string } {
  const { text, base } = current(vault);
  try {
    objectIn(text);
  } catch (e) {
    return { views: [], base, problem: (e as Error).message };
  }
  return { views: keptViewsOf(text), base };
}

const bytesOf = (raw: Raw): Uint8Array => new Uint8Array(Buffer.from(`${JSON.stringify(raw, null, 2)}\n`, "utf8"));

/**
 * Change the views **only while the file is the one the caller read**: `base` is its sha1, and any
 * other is a `Conflict` carrying the file as it is now, with nothing written. `edit` is handed the
 * file's object and answers whether it changed anything; nothing changed writes nothing.
 */
export function writeViews(vault: Store, base: string, edit: (raw: Raw) => boolean): boolean {
  const was = current(vault);
  if (was.base !== base) throw new Conflict(was.base, was.text);
  const raw = objectIn(was.text);
  if (!edit(raw)) return false;
  if (vault.writeRawIf(VIEWS_FILE, bytesOf(raw), was.there ? was.base : null)) return true;
  const now = current(vault);
  throw new Conflict(now.base, now.text);
}

/**
 * A change the server makes on its own — a project or a tag was renamed — read again and made again
 * when the file moved underneath it. A file that does not read is left as it is: the rename it follows
 * has already happened.
 */
export function followViews(vault: Store, edit: (raw: Raw) => boolean): boolean {
  for (let i = 0; i < 4; i++) {
    try {
      return writeViews(vault, current(vault).base, edit);
    } catch (e) {
      if (e instanceof Unreadable) return false;
      if (!(e instanceof Conflict)) throw e;
    }
  }
  return false;
}
