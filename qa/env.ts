/**
 * The QA suite's run count and seed (`qa/README.md`, *Run counts and seeds*), resolved once, in the
 * vitest config, and handed to every test file through `test.env`:
 *
 *  - `QA_RUNS` — the count each property takes its share of (`qa/runs.ts`): 100 when unset, the
 *    gate's; 10,000 in the nightly and a release.
 *  - `QA_SEED` — a whole number, or `random`. Unset, it is the gate's fixed seed, so a pull request
 *    never fails on a case its change did not reach. `random` draws one here and prints it, so a
 *    nightly's failure is run again with `QA_SEED=<that number>`; fast-check also prints the seed and
 *    the shrunk counterexample of any property that fails.
 */

/** The gate's seed. Any number does; changing it changes every case the gate runs. */
const GATE_SEED = 827;

function seedOf(raw: string | undefined): number {
  if (raw === undefined || raw === "") return GATE_SEED;
  if (raw === "random") return Math.floor(Math.random() * 2 ** 31);
  const n = Number(raw);
  if (!Number.isSafeInteger(n)) throw new Error(`QA_SEED must be a whole number or "random", not ${JSON.stringify(raw)}`);
  return n;
}

export function qaEnv(): { QA_RUNS: string; QA_SEED: string } {
  const runs = process.env.QA_RUNS || "100";
  if (!/^\d+$/.test(runs) || Number(runs) < 1)
    throw new Error(`QA_RUNS must be a whole number above 0, not ${JSON.stringify(runs)}`);
  const seed = String(seedOf(process.env.QA_SEED));
  /* Only under vitest: knip loads the config too, and has no cases to replay. */
  if (process.env.VITEST) console.log(`qa: QA_RUNS=${runs} QA_SEED=${seed} — the same two run the same cases again`);
  return { QA_RUNS: runs, QA_SEED: seed };
}
