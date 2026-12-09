import fs from "node:fs";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";

/**
 * A cancelled pointer gesture writes nothing (#598).
 *
 * `pointercancel` is the browser taking the pointer away — a touch scroll, a pinch's second finger,
 * a pen out of range — and the gesture it ends was never let go. Each check presses, drags past the
 * slop, dispatches the cancel with the button still down, and reads the bytes: the file is the one
 * written before the press, and the painting has gone back. The release that follows is a no-op.
 *
 * A note and a diagram, at 1:1 so a screen distance is a board distance.
 */

const BOARD = `---
title: Cancel me
---

\`\`\`md {#one x=0 y=0 w=320}
The first item.
\`\`\`

\`\`\`arch {#stack x=640 y=0}
service api "API" icon=server
\`\`\`
`;

let name = "";
let file = "";
test.beforeEach(({}, info) => {
  name = `e2e-cancel-${info.testId}`;
  file = path.join(BOARDS, `${name}.board.md`);
  fs.writeFileSync(file, BOARD);
});
test.afterEach(() => fs.rmSync(file, { force: true }));

const read = () => fs.readFileSync(file, "utf8");

async function open(page: Page) {
  await page.goto(`/?board=${name}`);
  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
  await page.locator(".dag-viewport").focus();
  await page.keyboard.press("0");
  await page.mouse.move(800, 600);
  await page.mouse.wheel(0, 1);
  await expect(page.locator(".dag-viewport")).toHaveAttribute("data-zoom", "1");
}

const cancel = (page: Page) => page.evaluate(() => window.dispatchEvent(new PointerEvent("pointercancel", { bubbles: true })));

/** Press at a point, drag well past the slop, and cancel with the button still down. */
async function dragThenCancel(page: Page, x: number, y: number, dx: number, dy: number) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 8 });
  await cancel(page);
}

/**
 * Nothing was written, given time to have been. A wrong write is not always quick: a cancelled
 * connect that links inserts a new `edges` fence, and that landed two seconds after the cancel —
 * a shorter wait passed on the code with the bug.
 */
async function unchanged(page: Page) {
  await page.waitForTimeout(3_000);
  expect(read()).toBe(BOARD);
}

const centre = (b: { x: number; y: number; width: number; height: number }) => ({
  x: b.x + b.width / 2,
  y: b.y + b.height / 2,
});

test("a cancelled item drag writes nothing and puts the item back", async ({ page }) => {
  await open(page);
  const card = page.locator('[data-dag-item="one"]');
  const before = (await card.boundingBox())!;
  await dragThenCancel(page, before.x + 30, before.y + 10, 160, 80);
  /* Settled: the painting went back the moment the cancel landed. */
  await expect.poll(async () => Math.round((await card.boundingBox())!.x)).toBe(Math.round(before.x));
  expect(Math.round((await card.boundingBox())!.y)).toBe(Math.round(before.y));
  await page.mouse.up();
  await unchanged(page);
});

test("a cancelled resize writes nothing and puts the box back", async ({ page }) => {
  await open(page);
  const card = page.locator('[data-dag-item="one"]');
  const before = (await card.boundingBox())!;
  await page.mouse.click(before.x + 30, before.y + 10);
  const h = centre((await page.locator('[data-dag-handle="e"]').boundingBox())!);
  await dragThenCancel(page, h.x, h.y, 120, 0);
  await expect.poll(async () => Math.round((await card.boundingBox())!.width)).toBe(Math.round(before.width));
  await page.mouse.up();
  await unchanged(page);
});

test("a cancelled connect writes no link and clears the line", async ({ page }) => {
  await open(page);
  const one = (await page.locator('[data-dag-item="one"]').boundingBox())!;
  await page.mouse.click(one.x + 30, one.y + 10);
  const from = centre((await page.locator('[data-dag-item="one"] [data-dag-connect="e"]').boundingBox())!);
  const to = centre((await page.locator('[data-dag-item="stack"] [data-dag-node="api"]').boundingBox())!);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
  /* Armed: the card under the pointer is marked as what a release would link to. */
  await expect(page.locator("[data-dag-drop]")).toHaveCount(1);
  await cancel(page);
  await expect(page.locator("html[data-dag-connecting]")).toHaveCount(0);
  await expect(page.locator("[data-dag-drop]")).toHaveCount(0);
  await page.mouse.up();
  await unchanged(page);
});

test("a released item drag still writes", async ({ page }) => {
  await open(page);
  const before = (await page.locator('[data-dag-item="one"]').boundingBox())!;
  await page.mouse.move(before.x + 30, before.y + 10);
  await page.mouse.down();
  await page.mouse.move(before.x + 190, before.y + 10, { steps: 8 });
  await page.mouse.up();
  await expect.poll(read, { timeout: 5_000 }).toContain("{#one x=160 y=0 w=320}");
});

test("a released connect still links", async ({ page }) => {
  await open(page);
  const one = (await page.locator('[data-dag-item="one"]').boundingBox())!;
  await page.mouse.click(one.x + 30, one.y + 10);
  const from = centre((await page.locator('[data-dag-item="one"] [data-dag-connect="e"]').boundingBox())!);
  const to = centre((await page.locator('[data-dag-item="stack"] [data-dag-node="api"]').boundingBox())!);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
  await expect.poll(read, { timeout: 5_000 }).toContain("one --> stack.api");
});
