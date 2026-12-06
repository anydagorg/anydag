import { it } from "vitest";

/**
 * A test that shows a filed finding (`qa/findings.md`): an `it.fails`, so it passes while the bug is
 * there and goes red the day it is fixed — the fix then turns it into a plain `it` in the same pull
 * request. Its name says the finding and the issue it is filed as: `F-07 (#817) …`.
 *
 * `QA_SHOW=1 npm run qa -- -t F-` runs every finding as a plain test, to read what each one got.
 */
export function finding(id: string, issue: number, what: string, fn: () => unknown): void {
  const test = process.env.QA_SHOW ? it : it.fails;
  test(`${id} (#${issue}) ${what}`, fn as () => void);
}
