import { it } from "vitest";

/**
 * A test that shows a finding of qa/findings.md: expected to fail while the bug is there, so the
 * suite stays green and turns red the day it is fixed. `QA_SHOW=1 npm run qa -- -t F-` runs them as
 * plain tests, to read what each one actually got.
 */
export const finding = process.env.QA_SHOW ? it : it.fails;
