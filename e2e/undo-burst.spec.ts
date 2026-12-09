import fs from "node:fs";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";

/**
 * Undo and Redo pressed again before the last one's answer (#413).
 *
 * Undo is a version of the file put back through `/__board/put`, and the page holds that version
 * only once the answer is in. A second press chosen before then read the version from before the
 * first, took the mismatch for another writer, and dropped the whole stack: a double-click on the
 * dock's Undo took one step back and left both buttons disabled. Every answer to a put is held
 * here for a moment, so the second click of a double-click is always early, as it is on a slow
 * machine. Each check reads the bytes.
 *
 * One board per test: the suite runs in parallel and these write to disk.
 */

const BOARD = `---
title: Undo burst
---

\`\`\`md {#one x=0 y=0 w=320}
Move me.
\`\`\`
`;

let name = "";
let file = "";
test.beforeEach(({}, info) => {
  name = `e2e-undo-burst-${info.testId}`;
  file = path.join(BOARDS, `${name}.board.md`);
  fs.writeFileSync(file, BOARD);
});
test.afterEach(() => fs.rmSync(file, { force: true }));

const x = (): number => Number(/\{#one x=(-?\d+)/.exec(fs.readFileSync(file, "utf8"))?.[1] ?? Number.NaN);
const undo = (page: Page) => page.locator("[data-dag-undo]");
const redo = (page: Page) => page.locator("[data-dag-redo]");

async function open(page: Page) {
  await page.goto(`/?board=${name}`);
  await page.evaluate(() => localStorage.setItem("dag:library", "0"));
  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
}

/** Five nudges, each its own write and its own undo entry; the places x went through, first to last. */
async function fiveSteps(page: Page): Promise<number[]> {
  await page.locator('[data-dag-item="one"]').click();
  const at = [x()];
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press("ArrowRight");
    await expect.poll(x, { timeout: 5_000 }).not.toBe(at[at.length - 1]);
    at.push(x());
    /* The run is sealed once the write's answer is in; the next press is a new entry after it. */
    await expect(undo(page)).toBeEnabled();
    await page.waitForTimeout(450);
  }
  return at;
}

/** Every put's answer waits a moment, so the second click of a double-click is sent before it. */
async function slowPuts(page: Page): Promise<void> {
  await page.route("**/__board/put*", async (route) => {
    const answer = await route.fetch();
    await new Promise((r) => setTimeout(r, 300));
    await route.fulfill({ response: answer });
  });
}

test("a double-click on Undo takes two steps back and keeps the rest; on Redo, two forward", async ({ page }) => {
  await open(page);
  const at = await fiveSteps(page);
  await slowPuts(page);

  await undo(page).dblclick();
  await expect.poll(x, { timeout: 5_000 }).toBe(at[3]);
  await expect(undo(page)).toBeEnabled();
  await expect(redo(page)).toBeEnabled();

  /* The three left, one click at a time, back to where it started. */
  for (const want of [at[2], at[1], at[0]]) {
    await undo(page).click();
    await expect.poll(x, { timeout: 5_000 }).toBe(want);
  }
  await expect(undo(page)).toBeDisabled();

  await redo(page).dblclick();
  await expect.poll(x, { timeout: 5_000 }).toBe(at[2]);
  await expect(undo(page)).toBeEnabled();
  await expect(redo(page)).toBeEnabled();
  /* And what is left of the redo stack is still reachable. */
  await redo(page).click();
  await expect.poll(x, { timeout: 5_000 }).toBe(at[3]);
});

test("ctrl+Z pressed five times with no pause undoes all five", async ({ page }) => {
  await open(page);
  const at = await fiveSteps(page);
  await slowPuts(page);

  for (let i = 0; i < 5; i++) await page.keyboard.press("Control+z");
  await expect.poll(x, { timeout: 10_000 }).toBe(at[0]);
  await expect(undo(page)).toBeDisabled();
  await expect(redo(page)).toBeEnabled();
});
