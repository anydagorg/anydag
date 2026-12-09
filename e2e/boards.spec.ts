import fs from "node:fs";
import path from "node:path";

import { BOARDS, findIn, openFind, openSearch } from "./boards";
import { expect, test, type Page } from "./fixture";
import { frontTitle } from "./more";

/**
 * Choosing a board, now that find and run is the one field (#676) and Search is a page (#677).
 *
 * What is still this app's: the page header's title opens Search, the sidebar's *Search* row and
 * `space O` open find and run, a keyword finds the file by its name without its separators
 * remembered, Enter opens the row left standing, and a search that finds nothing offers to make
 * it. The list itself — the tree, the folders, the current row's fill — is the sidebar's now, and
 * `sidebar.spec.ts` and `search.spec.ts` hold their halves.
 *
 * Each test writes its own board into `boards/`, as `edit.spec.ts` and `navigate.spec.ts` do: the
 * suite runs in parallel against one directory, so a search has to be for a name no other worker
 * could have created.
 */

const DIR = BOARDS;

const BOARD = `---
title: Findable
---

\`\`\`md {#one}
The only item.
\`\`\`
`;

let name = "";
let file = "";
test.beforeEach(({}, info) => {
  name = `e2e-scratch-${info.testId}`;
  file = path.join(DIR, `${name}.board.md`);
  fs.writeFileSync(file, BOARD);
});
test.afterEach(() => fs.rmSync(file, { force: true }));

async function open(page: Page, board = "demo") {
  await page.goto(`/?board=${board}`);
  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
}

test("a board's name is its tab's, its controls a corner over the canvas, and find and run is the field", {
  tag: "@smoke",
}, async ({ page }) => {
  await open(page);
  /* No bar above the canvas (#1150): the tab names the board, and the corner holds Export and More. */
  await expect(frontTitle(page)).not.toHaveText("");
  await expect(page.locator(".dag-toolbar")).toHaveCount(0);
  await expect(page.locator('[data-dag-corner="corner"] [data-dag-page-more]')).toBeVisible();

  await openFind(page);
  /* With nothing typed it is the recent files, not the vault: the tree is the sidebar's. */
  await expect(page.locator("[data-dag-find]")).toBeVisible();
  await expect(page.locator("[data-dag-find-input]")).toBeFocused();
});

test("a keyword finds the file, and Enter opens the row it left standing", { tag: "@smoke" }, async ({ page }) => {
  await open(page);
  /* Two words, in an order the file name does not use: each has to be found on its own for the
     search to be usable by someone who half remembers a name. */
  const input = await findIn(page, `${name.slice(-6)} scratch`);
  await expect(page.locator(`[data-dag-find-file="${name}"]`)).toHaveCount(1);

  await input.press("Enter");
  await expect(page).toHaveURL(new RegExp(`board=${name}`));
  await expect(page.locator('[data-dag-item="one"]')).toContainText("The only item.");
  await expect(page.locator("[data-dag-find]")).toHaveCount(0);
});

test("a search that finds nothing says so, on the page the field opens", async ({ page }) => {
  await open(page);
  await openSearch(page, `zzz-no-such-board-${name.slice(-6)}`);

  await expect(page.locator("[data-dag-hits-empty]")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("[data-dag-hits-empty]")).toContainText("Nothing matches");
});

test("the chord opens find and run, and a click outside puts it away", async ({ page }) => {
  await open(page);

  /* `space O` opens the field (#676), whose last row is the Search page. */
  await page.locator(".dag-viewport").click({ position: { x: 20, y: 20 } });
  await page.keyboard.press("Space");
  await page.keyboard.press("o");
  await expect(page.locator("[data-dag-find]")).toBeVisible();

  /* The scrim, not the card: a press inside stops there. */
  await page.locator("[data-dag-find]").click({ position: { x: 8, y: 8 } });
  await expect(page.locator("[data-dag-find]")).toHaveCount(0);
});

test("with no board in the URL there is no board, and Home says what to do about it", async ({ page }) => {
  await page.goto("/");

  /* The fallback used to be `boards[0]` — whichever file sorted first, which on this checkout is
     somebody's reference fixture. Nothing is open now, and nothing is drawn: Home is a page (#675). */
  await expect(page.locator("[data-dag-welcome]")).toBeVisible();
  await expect(page.locator(".dag-item")).toHaveCount(0);
  /* The tab says where you are; Home has no controls of its own, its cards are the page (#1150). */
  await expect(frontTitle(page)).toHaveText("Home");
  await expect(page.locator("[data-dag-pageheader]")).toHaveCount(0);
});

test("start drawing makes a board and opens it", async ({ page }) => {
  await page.goto("/");
  await page.locator("[data-dag-welcome-new]").click();

  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
  /* The server numbers a name it finds taken, so this is `Untitled` or `Untitled <n>` — which is
     also why the check is on the URL rather than on a file this test could name in advance. */
  await expect(page).toHaveURL(/board=Untitled/);
  await expect(page.locator("[data-dag-welcome]")).toHaveCount(0);

  const made = new URL(page.url()).searchParams.get("board")!;
  expect(fs.existsSync(path.join(DIR, `${made}.board.md`))).toBe(true);
  fs.rmSync(path.join(DIR, `${made}.board.md`), { force: true });
});
