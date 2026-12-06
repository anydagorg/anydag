/**
 * How many generated cases a property runs: its share of `QA_RUNS` — 100 in the gate, 10,000 in the
 * nightly and a release (`qa/README.md`, *Run counts and seeds*). A share under 1 is for a property
 * whose one case is slow, so the fast tier stays around half a minute; each says why it has one.
 */
export function runs(share = 1): number {
  return Math.max(1, Math.round(Number(process.env.QA_RUNS || 100) * share));
}

/**
 * A property's time limit: a minute at the gate's count, and 200 ms a case past it — 33 minutes at
 * 10,000 runs, where the nightly job's own limit is the one that counts. A shrink can take as long as
 * the run that found the case.
 */
export const LIMIT = Math.max(60_000, runs() * 200);
