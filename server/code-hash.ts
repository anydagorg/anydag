/**
 * The code that made what a cache in the app's home keeps, hashed: a row cut by other code is not
 * trusted, so a new build reads again rather than answering with an old one's results. `parse.sqlite`
 * names the file this is bundled into — the grammar's worker in a build; `fronts.sqlite` the listing's
 * worker, which the server's own bundle names too when it lists inline.
 *
 * Plain Node only: it is bundled into both workers.
 */

import { createHash } from "node:crypto";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const hashes = new Map<string, string>();

/** `file`'s bytes hashed, read once; `"unknown"` when it cannot be read. */
export function hashOf(file: string): string {
  let h = hashes.get(file);
  if (h === undefined) {
    try {
      h = createHash("sha1").update(fs.readFileSync(file)).digest("hex").slice(0, 16);
    } catch {
      h = "unknown";
    }
    hashes.set(file, h);
  }
  return h;
}

/** The file this is bundled into, hashed. */
export function codeHash(): string {
  return hashOf(fileURLToPath(import.meta.url));
}
