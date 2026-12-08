/**
 * A watcher that may have missed changes says so (#1067). On Linux a full inotify queue drops what
 * comes next, and `@parcel/watcher` skips the overflow it is told of without a word, so `server/watch.ts`
 * takes a burst as large as a queue that overflowed comes out as to mean one did: the store drops its
 * kept listing, the feed says `missed` (the page's `dag:resume`) and the raw channel wakes sync's scan.
 *
 * The first test is the issue's own: the store in a process of its own (`overflow-child.ts`), stopped
 * with `SIGSTOP` while 20,000 notes are written beside it, then let go. The second holds what the store
 * does with a burst, in this process: said at once, and once more after `MISSED_MS` if it came again.
 */
import "./sqlite-shim";
import { type ChildProcess, spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";

import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

// @ts-expect-error — a plain `.mjs` with no types, as every script beside it
import { defines } from "../../server/build.mjs";
import type { Change } from "../../server/vault";
import { OVERFLOW_AT, queueSize } from "../../server/watch";
import { EVENT_MS, EVENT_TEST_MS, makeEnv, sweepTemps, until, type Env } from "./helpers";

const linux = process.platform === "linux";
/* Twice the queue at the least: each note is two kernel events, its making and its write. */
const NOTES = Math.max(20_000, queueSize());

describe.skipIf(!linux)("a full inotify queue (#1067)", { timeout: EVENT_TEST_MS + 60_000 }, () => {
  let bundle: string;
  const made: string[] = [];
  let child: ChildProcess | null = null;

  beforeAll(async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-overflow-"));
    made.push(dir);
    bundle = path.join(dir, "child.mjs");
    const watcher = createRequire(import.meta.url).resolve("@parcel/watcher");
    const { build } = await import("esbuild");
    await build({
      entryPoints: [path.resolve(__dirname, "overflow-child.ts")],
      bundle: true,
      platform: "node",
      format: "esm",
      target: "node22",
      outfile: bundle,
      // `server/build.mjs`'s banner: a bundled CommonJS dependency's `require` needs one.
      banner: { js: "import{createRequire as __acr}from'node:module';const require=__acr(import.meta.url);" },
      define: defines(),
      /* The native module stays outside, by its path here: the bundle is in a folder with no node_modules. */
      plugins: [
        {
          name: "watcher",
          setup: (b) => b.onResolve({ filter: /^@parcel\/watcher$/ }, () => ({ path: watcher, external: true })),
        },
      ],
      logLevel: "warning",
    });
  });

  afterEach(() => {
    if (child && child.exitCode === null) {
      child.kill("SIGCONT");
      child.kill("SIGKILL");
    }
    child = null;
    for (const dir of made.splice(1)) fs.rmSync(dir, { recursive: true, force: true });
  });
  afterAll(() => {
    for (const dir of made.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
  });

  it("is said by the store when it overflowed while the process was stopped", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-vault-"));
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-home-"));
    made.push(root, home);
    fs.mkdirSync(path.join(root, "bulk"));
    fs.writeFileSync(path.join(root, "plan.md"), "# Plan\n");

    const proc = spawn(process.execPath, [bundle, root, home], { stdio: ["pipe", "pipe", "inherit"] });
    child = proc;
    const lines: Record<string, unknown>[] = [];
    readline.createInterface({ input: proc.stdout! }).on("line", (l) => lines.push(JSON.parse(l)));
    const said = (key: string, value?: unknown) => lines.find((l) => key in l && (value === undefined || l[key] === value));

    expect((await until(() => said("ready"), EVENT_MS, "the child watching"))!.ready).toBe(1);
    proc.kill("SIGSTOP");
    for (let i = 0; i < NOTES; i++) fs.writeFileSync(path.join(root, "bulk", `n${i}.md`), `# Note ${i}\n`);
    /* Written in place, after the queue is full: no event of it reaches the watcher. */
    fs.writeFileSync(path.join(root, "plan.md"), "# Plan, again\n");
    proc.kill("SIGCONT");

    await until(() => said("said", "missed"), EVENT_MS, "the feed saying changes were missed");
    await until(() => said("said", "raw"), EVENT_MS, "the raw channel saying changes were missed");
    proc.stdin!.write("list\n");
    const listed = await until(() => said("notes"), EVENT_MS, "a listing");
    expect(listed.notes).toBe(NOTES + 1);
    proc.stdin!.end();
  });
});

describe("a burst the size of a full queue", { timeout: EVENT_TEST_MS }, () => {
  let env: Env;
  afterEach(async () => {
    await env.cleanup();
    sweepTemps();
  });

  it.skipIf(!linux)(
    "drops the kept listing and is said on the feed and the raw channel, at most once in two seconds",
    async () => {
      env = makeEnv();
      fs.writeFileSync(path.join(env.root, "plan.md"), "# Plan\n");
      await env.vault.watch();
      const events: { change: Change; at: number }[] = [];
      const stop = await env.vault.subscribe((change) => events.push({ change, at: performance.now() }));
      let raw = 0;
      const off = await env.vault.subscribeRaw(
        () => {},
        () => raw++,
      );
      try {
        await env.vault.tree();
        const missed = () => events.filter((e) => e.change.type === "missed");
        /* Half as many again as it takes: one event the watcher drops (#992) must not leave it short, and
           what is left over after the count is said is too few to be said a second time. */
        const size = Math.ceil(OVERFLOW_AT! * 1.5);
        const burst = (from: number) => {
          for (let i = from; i < from + size; i++) fs.writeFileSync(path.join(env.root, `n${i}.md`), "");
        };

        burst(0);
        await until(() => missed().length === 1, EVENT_MS, "the burst said as missed");
        expect(raw).toBe(1);
        const walks = env.vault.walks;
        await env.vault.tree();
        expect(env.vault.walks).toBe(walks + 1);

        /* Again at once: said only once the two seconds are over. */
        burst(size);
        await until(() => missed().length === 2, EVENT_MS, "the second burst said as missed");
        const [first, second] = missed();
        expect(second!.at - first!.at).toBeGreaterThanOrEqual(1_900);
        expect(raw).toBe(2);
      } finally {
        stop();
        off();
      }
    },
  );
});
