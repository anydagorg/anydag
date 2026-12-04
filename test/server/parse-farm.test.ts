/**
 * The farm a big cold read is parsed on (#657, `server/parse-farm.ts`): helpers that parse batches
 * and answer, end when the reads that held them are done, a batch parsed here when its helper fails,
 * and a helper stuck on a batch ended before the server would end the worker. The helpers here are
 * stand-ins speaking the helpers' protocol; `index-off-thread.test.ts` farms with the real grammar.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterAll, afterEach, describe, expect, it } from "vitest";

import { Farm, farmWidth, HELPER } from "../../server/parse-farm";
import type { Doc, Parse, Question } from "../../server/parsing";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-parse-farm-"));

/** A stand-in helper: each text's length and the pid that parsed it — or, by `mode`, it dies or never answers. */
function helper(mode: "parses" | "dies" | "sticks"): string {
  const file = path.join(dir, `${mode}.mjs`);
  fs.writeFileSync(
    file,
    `if (!process.argv.includes(${JSON.stringify(HELPER)})) process.exit(2);
process.on("message", (m) => {
  if (${JSON.stringify(mode)} === "dies") process.exit(3);
  if (${JSON.stringify(mode)} === "sticks") for (;;) {}
  const docs = {};
  for (const [k, t] of Object.entries(m.texts)) docs[k] = { length: t.length, by: process.pid, question: m.question };
  process.send({ job: m.job, docs });
});
process.on("disconnect", () => process.exit(0));
`,
  );
  return file;
}

/** What a batch failed over to: parsed here, said so. */
const here: Parse = (texts) => Object.fromEntries(Object.entries(texts).map(([k, t]) => [k, { length: t.length, by: "here" }]));
const local: Record<Question, Parse> = { index: here, corpus: here };

const texts = (from: number, n: number): Record<string, string> =>
  Object.fromEntries(Array.from({ length: n }, (_, i) => [`n${from + i}.md`, "x".repeat(from + i)]));

const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

async function gone(pids: number[]): Promise<void> {
  const until = Date.now() + 10_000;
  while (pids.some(alive)) {
    if (Date.now() > until) throw new Error(`still running: ${pids.filter(alive).join(", ")}`);
    await new Promise((r) => setTimeout(r, 20));
  }
}

/* The suite shares a process between files (`isolate: false`): every farm is ended here. */
const farms: Farm[] = [];
const made = (file: string, width: number, deadlineMs?: number): Farm => {
  const f = new Farm(file, width, local, deadlineMs);
  farms.push(f);
  return f;
};
afterEach(() => {
  for (const f of farms.splice(0)) {
    f.kill();
    f.close();
  }
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("how many processes parse", () => {
  it("is ANYDAG_GRAMMAR_WORKERS when it is set, else the cores but one, at most four", () => {
    expect(farmWidth({ ANYDAG_GRAMMAR_WORKERS: "1" })).toBe(1);
    expect(farmWidth({ ANYDAG_GRAMMAR_WORKERS: "3" })).toBe(3);
    const auto = farmWidth({});
    expect(auto).toBe(Math.max(1, Math.min(4, os.availableParallelism() - 1)));
    for (const nonsense of ["0", "-2", "many", ""]) expect(farmWidth({ ANYDAG_GRAMMAR_WORKERS: nonsense })).toBe(auto);
  });

  it("one is the worker alone: nothing is farmed", () => {
    expect(made(helper("parses"), 1).open).toBe(false);
    expect(made(helper("parses"), 2).open).toBe(true);
  });
});

describe("the farm", () => {
  it("parses every batch on its helpers, and ends them once the reads that held them are done", async () => {
    const farm = made(helper("parses"), 3);
    farm.hold();
    farm.hold();
    const batches = Array.from({ length: 12 }, (_, i) => texts(i * 10, 10));
    const docs = await Promise.all(batches.map((b, i) => farm.parse(i % 2 ? "corpus" : "index", b)));
    const pids = farm.pids;
    expect(pids).toHaveLength(3);
    docs.forEach((d, i) => {
      expect(Object.keys(d)).toEqual(Object.keys(batches[i]!));
      for (const [k, doc] of Object.entries(d) as [string, Doc][]) {
        expect(doc.length).toBe(batches[i]![k]!.length);
        expect(pids).toContain(doc.by);
        expect(doc.question).toBe(i % 2 ? "corpus" : "index");
      }
    });
    // Spread over all of them, not queued on one.
    expect(new Set(docs.flatMap((d) => Object.values(d).map((x) => x.by))).size).toBe(3);
    expect(farm.farmed).toBe(12);
    farm.release();
    expect(farm.pids).toHaveLength(3); // another read still holds them
    farm.release();
    expect(farm.pids).toHaveLength(0);
    await gone(pids);
  });

  it("parses here what was out with a helper that died, and answers all the same", async () => {
    const farm = made(helper("dies"), 2);
    farm.hold();
    const docs = await Promise.all([farm.parse("index", texts(0, 5)), farm.parse("index", texts(5, 5))]);
    expect(docs.flatMap((d) => Object.values(d).map((x) => x.by))).toEqual(Array(10).fill("here"));
    expect(docs[1]!["n7.md"]).toEqual({ length: 7, by: "here" });
    expect(farm.fellBack).toBe(2);
    // Helpers that cannot run are not started again for every batch: the rest is parsed here.
    const rest = await Promise.all(Array.from({ length: 20 }, (_, i) => farm.parse("index", texts(10 + i, 1))));
    expect(rest.flatMap((d) => Object.values(d).map((x) => x.by))).toEqual(Array(20).fill("here"));
    expect(farm.started).toBeLessThanOrEqual(4);
    farm.release();
  });

  it("ends a helper stuck on a batch, and fails the batch as the worker's deadline would (#9)", async () => {
    const farm = made(helper("sticks"), 2, 300);
    farm.hold();
    const asked = farm.parse("index", texts(0, 3));
    const [pid] = farm.pids;
    const t = Date.now();
    await expect(asked).rejects.toThrow(/longer than .* on a batch of texts/);
    expect(Date.now() - t).toBeLessThan(5000);
    await gone([pid!]);
    farm.release();
  });

  it("lets go of what is out when nothing holds it any more", async () => {
    const farm = made(helper("sticks"), 2, 60_000);
    farm.hold();
    const asked = farm.parse("index", texts(0, 3));
    const pids = farm.pids;
    farm.release();
    await expect(asked).rejects.toThrow(/let go of/);
    // Caught in its loop it would never hear its channel close: it is killed.
    await gone(pids);
  });
});
