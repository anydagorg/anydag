import fs from "node:fs";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";

/**
 * Undo and Redo pressed while a panel edit is on its way to the file (#603).
 *
 * The panel writes a body a quarter second after the last keystroke, and the edit is in the
 * history only once that write is answered. An Undo pressed in between read the version from before
 * the panel's edit, took back the entry *before* it, and the panel's write then landed as a new
 * entry and cleared the redo stack: one press lost two edits and neither could be redone. Every
 * answer to a patch is held here for a moment, so the press is always early, as on a slow machine.
 * Each check reads the bytes.
 *
 * One board per test: the suite runs in parallel and these write to disk.
 */

/* AI is off by default (#1066): these checks use it. */
test.use({ ai: true });

const BOARD = `---
title: Undo panel
---

\`\`\`prompt {#ask x=400 y=0 w=420}
A caption
\`\`\`
`;

let name = "";
let file = "";
test.beforeEach(({}, info) => {
  name = `e2e-undo-panel-${info.testId}`;
  file = path.join(BOARDS, `${name}.board.md`);
  fs.writeFileSync(file, BOARD);
});
test.afterEach(() => fs.rmSync(file, { force: true }));

const read = () => fs.readFileSync(file, "utf8");
const x = (): number => Number(/\{#ask x=(-?\d+)/.exec(read())?.[1] ?? Number.NaN);
const undo = (page: Page) => page.locator("[data-dag-dock] [data-dag-undo]");
const redo = (page: Page) => page.locator("[data-dag-dock] [data-dag-redo]");
const box = (page: Page) => page.locator("[data-dag-body]");

async function open(page: Page) {
  await page.goto(`/?board=${name}`);
  await page.evaluate(() => localStorage.setItem("dag:library", "0"));
  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
}

/** The card nudged once — the earlier edit, the entry the bug took back — then its panel open. */
async function nudgedThenPanel(page: Page): Promise<string> {
  /* The head, not the middle: the middle is the card's own text box, which keeps the keys. */
  await page.locator('[data-dag-item="ask"] .dag-prompt__head').click();
  await page.keyboard.press("ArrowRight");
  await expect.poll(x, { timeout: 5_000 }).not.toBe(400);
  await expect(undo(page)).toBeEnabled();
  /* The nudge's run is sealed after its answer; the panel's edit is an entry of its own. */
  await page.waitForTimeout(450);
  const moved = read();
  await page.keyboard.press("Enter");
  await expect(box(page)).toHaveValue("A caption");
  return moved;
}

/** Every patch's answer waits a moment, so a press right after a keystroke is before it. */
async function slowPatches(page: Page): Promise<void> {
  await page.route("**/__board/patch*", async (route) => {
    const answer = await route.fetch();
    await new Promise((r) => setTimeout(r, 300));
    await route.fulfill({ response: answer });
  });
}

test("undo after a panel edit takes back that edit, and redo brings it back", async ({ page }) => {
  await open(page);
  const moved = await nudgedThenPanel(page);
  await slowPatches(page);

  await box(page).click();
  await box(page).press("End");
  await page.keyboard.type("!");
  await undo(page).click();

  await expect.poll(read, { timeout: 5_000 }).toBe(moved);
  await expect(redo(page)).toBeEnabled();
  await expect(undo(page)).toBeEnabled();
  await redo(page).click();
  await expect.poll(read, { timeout: 5_000 }).toContain("A caption!");
  /* And the nudge is still the entry under it. */
  await undo(page).click();
  await expect.poll(read, { timeout: 5_000 }).toBe(moved);
  await undo(page).click();
  await expect.poll(read, { timeout: 5_000 }).toBe(BOARD);
});

test("ctrl+Z pressed as the panel is left, before its write is answered, takes back only the panel's edit", async ({ page }) => {
  await open(page);
  const moved = await nudgedThenPanel(page);
  await slowPatches(page);

  await box(page).click();
  await box(page).press("End");
  await page.keyboard.type("!");
  /* Escape sends what was typed and gives the board the keys; ctrl+Z follows before the answer. */
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+z");

  await expect.poll(read, { timeout: 5_000 }).toBe(moved);
  await expect(redo(page)).toBeEnabled();
  await redo(page).click();
  await expect.poll(read, { timeout: 5_000 }).toContain("A caption!");
});

test("redo pressed while a panel edit is pending keeps the panel's edit", async ({ page }) => {
  await open(page);
  const moved = await nudgedThenPanel(page);
  /* The nudge undone, so there is something for Redo to bring back over the edit. */
  await undo(page).click();
  await expect.poll(read, { timeout: 5_000 }).toBe(BOARD);
  await slowPatches(page);

  await box(page).click();
  await box(page).press("End");
  await page.keyboard.type("!");
  await redo(page).click();

  /* The edit is a new one, so it ends the redo stack: Redo has nothing to put back, and what was
     typed stays — before, the nudge was put back over it. */
  await expect.poll(read, { timeout: 5_000 }).toContain("A caption!");
  await expect.poll(x, { timeout: 5_000 }).toBe(400);
  expect(read()).not.toBe(moved);
  await expect(redo(page)).toBeDisabled();
  await undo(page).click();
  await expect.poll(read, { timeout: 5_000 }).toBe(BOARD);
});
