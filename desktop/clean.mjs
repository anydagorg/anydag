/**
 * The smoke run's cleanup, apart from `smoke.mjs` so it can be tested (`test/desktop-clean.test.ts`).
 *
 * When the app exits, something it started — a helper process, the server child's last writes — can
 * still be writing into the temp home, and `rmSync` finds the folder not empty (`ENOTEMPTY`, #1030).
 * Node retries that itself with `maxRetries`; a folder still there after the retries is a warning on
 * the log, never the smoke's verdict, which was decided before the cleanup began.
 */
import fs from "node:fs";

/** Remove each folder, retrying a busy one; returns the folders left behind, each already warned of. */
export function cleanUp(dirs, { rm = fs.rmSync, warn = console.warn } = {}) {
  const left = [];
  for (const dir of dirs) {
    try {
      rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch (error) {
      left.push(dir);
      warn(`smoke: could not remove ${dir} (${error?.code ?? error}); left behind`);
    }
  }
  return left;
}
