/**
 * The watcher's starts and stops take turns (#1048): over a real `@parcel/watcher`, a subscription
 * asked for while the process's last one is let go of still hears.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { burst, DRAIN_MS, subscribe } from "../../server/watch";
import { EVENT_MS, EVENT_TEST_MS, until } from "./helpers";

const made: string[] = [];
const folder = (): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-watch-"));
  made.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of made.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

/** Write a file in `dir` and wait for the watcher's callback to be called. */
async function hears(dir: string, heard: () => number, round: number): Promise<void> {
  fs.writeFileSync(path.join(dir, "a.md"), "a");
  await until(heard, EVENT_MS, `a change in round ${round}`);
}

/* Without the turns about four rounds in five are deaf, so twenty leave no room for luck. */
const ROUNDS = 20;

describe("a subscription asked for while the last one goes", { timeout: EVENT_TEST_MS }, () => {
  it("hears its folder", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const last = await subscribe(folder(), () => {}, {});
      const dir = folder();
      let n = 0;
      const going = last.unsubscribe();
      const next = await subscribe(dir, () => n++, {});
      await going;
      await hears(dir, () => n, round);
      await next.unsubscribe();
    }
  });

  it("hears its folder when the one that goes is one that failed", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const dir = folder();
      let n = 0;
      const failing = subscribe(path.join(dir, "not there"), () => {}, {});
      const next = subscribe(dir, () => n++, {});
      await expect(failing).rejects.toThrow();
      const sub = await next;
      await hears(dir, () => n, round);
      await sub.unsubscribe();
    }
  });
});

/* What a queue that overflowed comes out as (#1067): `most` events or more said within `DRAIN_MS`. */
describe("a burst", () => {
  it("is as many events as a full queue's share, said within the drain's time", () => {
    let now = 0;
    const full = burst(100, () => now);
    expect(full(60)).toBe(false);
    now += DRAIN_MS / 2;
    expect(full(40)).toBe(true);
  });

  it("is not events spread past the drain's time, and counts afresh after each", () => {
    let now = 0;
    const full = burst(100, () => now);
    for (let i = 0; i < 10; i++) {
      expect(full(60)).toBe(false);
      now += DRAIN_MS + 1;
    }
    expect(full(100)).toBe(true);
    expect(full(99)).toBe(false);
    expect(full(1)).toBe(true);
  });
});
