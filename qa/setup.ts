/**
 * Every property of the suite starts from one seed, the one `qa/vitest.config.ts` resolved from
 * `QA_SEED` (fixed in the gate, drawn at random in the nightly). A `setupFiles` entry, so no test has
 * to pass it and none can forget to.
 */
import fc from "fast-check";

fc.configureGlobal({ seed: Number(process.env.QA_SEED) });
