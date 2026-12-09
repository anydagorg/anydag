/**
 * J-SYNC — **phase 2** (#840): sync is tested after the QA baseline (#814), so this file is not in the
 * gate. `vitest.config.ts` leaves `qa/phase2/` out unless `QA_PHASE2=1`:
 *
 *   QA_PHASE2=1 npm run qa -- qa/phase2
 *
 * The convergence harness (`api/test/converge.test.ts`, which keeps its own seed counts) on the four
 * seeds of 1,000 fresh ones that broke its third rule: a `dag:` link to an id no file carries, after
 * a rename of the file that carried it.
 */
import { afterAll, beforeAll, describe, expect } from "vitest";

import { describeFailure, runSeed } from "../../api/test/harness/run";
import { type Harness, harness } from "../../api/test/helpers";
import { finding } from "../finding";

let h: Harness;
beforeAll(async () => {
  h = await harness("pglite");
}, 60_000);
afterAll(async () => {
  await h?.close();
});

describe("findings", () => {
  for (const seed of [20170, 20259, 20590, 20633]) {
    finding("F-09", 819, `sync seed ${seed}: renames on two devices leave every linked id on a file`, async () => {
      const r = await runSeed(h, seed);
      expect(r.failures, describeFailure(r)).toEqual([]);
    });
  }
});
