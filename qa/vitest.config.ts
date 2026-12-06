/**
 * The QA suite (`qa/`) alone: `npm run qa`. The unit suite's config (`vitest.config.ts`), which runs
 * these files too — its run count, seed, setup files and workers — with only `qa/**` included. The
 * nightly and a release run it with `QA_RUNS=10000 QA_SEED=random` (`qa/README.md`).
 */
import { defineConfig } from "vitest/config";

import base from "../vitest.config";

export default defineConfig({
  ...base,
  test: { ...base.test, include: ["qa/**/*.test.ts"] },
});
