/**
 * The QA suite (`qa/`): property and sequence tests over the product's promises, run apart from the
 * gate. `npm run qa`. Same aliases, switches and workers as the unit suite; only the files differ.
 * A test named `F-nn` is `it.fails`: it shows a finding of qa/findings.md and turns red once it is fixed.
 */
import { defineConfig } from "vitest/config";

import base from "../vitest.config";

export default defineConfig({
  ...base,
  test: { ...base.test, include: ["qa/**/*.test.ts"], setupFiles: [] },
});
