import fs from "node:fs";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";

/**
 * The canvas's right-click menu (#1222): one on the paper, one on an item, and the same two from the
 * menu key and Shift+F10. Which rows there are for what is under the pointer is `menuRows.ts`,
 * held by `test/canvas-menu.test.ts`; what only a page can say is here — where the menu opens, what it
 * selects, that each row reaches the file or the clipboard, and where the focus goes when it shuts.
 */

const BOARD = `---
title: Right click
---

\`\`\`md {#one x=0 y=0 w=280}
The first item.
\`\`\`

\`\`\`md {#two x=360 y=0 w=280}
The second item.
\`\`\`

\`\`\`sketch {#shape x=0 y=200}
ellipse a "Round"
\`\`\`

\`\`\`arch {#pair x=360 y=200}
service left "Left"
service right "Right"
left --> right
\`\`\`
`;

let name = "";
let file = "";
let problems: string[] = [];

test.beforeEach(({ page }, info) => {
  name = `e2e-canvas-menu-${info.testId}`;
  file = path.join(BOARDS, `${name}.board.md`);
  fs.writeFileSync(file, BOARD);
  problems = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") problems.push(msg.text());
  });
  page.on("pageerror", (e) => problems.push(String(e)));
});

test.afterEach(() => {
  fs.rmSync(file, { force: true });
  expect(problems, "console output").toEqual([]);
});

const read = () => fs.readFileSync(file, "utf8");
const menu = (page: Page) => page.locator("[data-dag-canvas-menu]");
const row = (page: Page, key: string) => page.locator(`[data-dag-canvas-menu-item="${key}"]`);
const chosen = (page: Page) => page.locator("[data-dag-selected]");
const canvas = (page: Page) => page.locator(".dag-viewport");

async function open(page: Page, params = "") {
  await page.goto(`/?board=${name}${params}`);
  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
}

/** A point on the bare paper: up and left of everything, clear of the top bar. */
async function paper(page: Page) {
  const box = (await canvas(page).boundingBox())!;
  return { x: Math.round(box.x + 60), y: Math.round(box.y + 90) };
}

/** Inside an item's frame, near its corner: on the item, and on nothing drawn in it. */
async function corner(page: Page, id: string) {
  const at = (await page.locator(`[data-dag-item="${id}"]`).boundingBox())!;
  return { x: at.x + 6, y: at.y + 6 };
}

async function rightClick(page: Page, at: { x: number; y: number }) {
  await page.mouse.click(at.x, at.y, { button: "right" });
}

/** The board point under a client point, off the layer's own transform. */
async function boardAt(page: Page, at: { x: number; y: number }) {
  return page.evaluate(({ x, y }) => {
    const m = new DOMMatrix(getComputedStyle(document.querySelector(".dag-layer")!).transform);
    const box = document.querySelector(".dag-viewport")!.getBoundingClientRect();
    return { x: (x - box.left - m.e) / m.a, y: (y - box.top - m.f) / m.d };
  }, at);
}

test("a right click on the paper opens the canvas menu at the pointer, and Paste puts the clipboard there", {
  tag: "@smoke",
}, async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page);
  await page.evaluate(() => navigator.clipboard.writeText("Pasted from the menu."));
  const at = await paper(page);
  const to = await boardAt(page, at);
  await rightClick(page, at);

  await expect(menu(page)).toHaveAttribute("data-dag-canvas-menu", "canvas");
  await expect(menu(page).getByRole("menuitem")).toHaveText([/^Paste/, /^Add from the library/, /^Select all/]);
  const box = (await menu(page).boundingBox())!;
  expect(Math.abs(box.x - at.x)).toBeLessThan(2);
  expect(Math.abs(box.y - at.y)).toBeLessThan(2);

  /* The pointer goes to the row, and the paste does not follow it there. */
  await row(page, "paste").click();
  await expect(menu(page)).toHaveCount(0);
  await expect.poll(read, { timeout: 5_000 }).toContain("Pasted from the menu.");
  const put = /```md \{#md-[a-z0-9]{4} x=(-?\d+) y=(-?\d+)\}\nPasted from the menu\.\n```/.exec(read())!;
  expect(Math.abs(Number(put[1]) - to.x)).toBeLessThanOrEqual(8);
  expect(Math.abs(Number(put[2]) - to.y)).toBeLessThanOrEqual(8);
  await expect(canvas(page)).toBeFocused();
});

test("the canvas menu's other two rows: the library's tray, and everything selected", async ({ page }) => {
  await open(page);
  await rightClick(page, await paper(page));
  await row(page, "select-all").click();
  await expect(chosen(page)).toHaveCount(4);
  await rightClick(page, await paper(page));
  await row(page, "library").click();
  await expect(page.locator("[data-dag-library]")).toBeVisible();
  expect(read()).toBe(BOARD);
});

test("a clipboard that will not be read, or holds nothing, is said", async ({ page }) => {
  await page.addInitScript(() => {
    const state = window as unknown as { clip: "refused" | "empty" };
    state.clip = "refused";
    Object.defineProperty(navigator, "clipboard", {
      value: { read: () => (state.clip === "refused" ? Promise.reject(new Error("no")) : Promise.resolve([])) },
    });
  });
  await open(page);
  const said = page.locator("[data-dag-upload-problem]");
  await rightClick(page, await paper(page));
  await row(page, "paste").click();
  await expect(said).toContainText("Press Ctrl+V instead");
  await page.evaluate(() => ((window as unknown as { clip: string }).clip = "empty"));
  await rightClick(page, await paper(page));
  await row(page, "paste").click();
  await expect(said.last()).toContainText("nothing on the clipboard");
  expect(read()).toBe(BOARD);
});

test("a right click on an item selects it and opens the item menu, whose rows are its selection bar's", {
  tag: "@smoke",
}, async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page);
  await rightClick(page, await corner(page, "one"));
  await expect(menu(page)).toHaveAttribute("data-dag-canvas-menu", "items");
  await expect(chosen(page)).toHaveCount(1);
  await expect(chosen(page)).toHaveAttribute("data-dag-item", "one");

  /* Straight onto another item: the menu and the selection both move there. */
  await rightClick(page, await corner(page, "two"));
  await expect(chosen(page)).toHaveAttribute("data-dag-item", "two");
  await expect(menu(page)).toHaveCount(1);

  await row(page, "copy-link").click();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toMatch(/[?&]ref=[0-9a-z]{10}.*#two$/);

  await rightClick(page, await corner(page, "two"));
  await row(page, "duplicate").click();
  await expect.poll(() => read().match(/The second item\./g)?.length, { timeout: 5_000 }).toBe(2);

  await rightClick(page, await corner(page, "one"));
  await row(page, "delete").click();
  await expect.poll(read, { timeout: 5_000 }).not.toContain("The first item.");

  await rightClick(page, await corner(page, "two"));
  await row(page, "edit").click();
  await expect(page.locator("[data-dag-inspector]")).toBeVisible();

  /* And the link opens the board at the item it names. */
  await page.goto(link);
  await expect(chosen(page)).toHaveAttribute("data-dag-item", "two");
});

test("Export saves what is selected, and a selection of several keeps its place", async ({ page }) => {
  await open(page);
  const one = await corner(page, "one");
  const two = await corner(page, "two");
  await page.mouse.click(one.x, one.y);
  await page.keyboard.down("Shift");
  await page.mouse.click(two.x, two.y);
  await page.keyboard.up("Shift");
  await rightClick(page, one);
  await expect(chosen(page)).toHaveCount(2);
  await expect(menu(page)).toContainText("Export 2 items");
  await expect(row(page, "edit")).toHaveCount(0);
  await expect(row(page, "copy-link")).toHaveCount(0);
  const [saved] = await Promise.all([page.waitForEvent("download"), row(page, "export-svg").click()]);
  const svg = fs.readFileSync(await saved.path(), "utf8");
  expect(svg).toContain("The first item.");
  expect(svg).toContain("The second item.");
  expect(svg).not.toContain("Round");
});

test("a lone shape's alignments are in its menu, and write what the bar writes", async ({ page }) => {
  await open(page);
  const at = (await page.locator('[data-dag-item="shape"]').boundingBox())!;
  const middle = { x: at.x + at.width / 2, y: at.y + at.height / 2 };
  await rightClick(page, middle);
  await expect(row(page, "align-center")).toHaveAttribute("aria-checked", "true");
  /* The menu opens on its first row, not on the ticked one. */
  await expect(row(page, "edit")).toBeFocused();
  await row(page, "align-left").click();
  await expect.poll(read, { timeout: 5_000 }).toContain('ellipse a "Round" align=left');
  await rightClick(page, await corner(page, "one"));
  await expect(row(page, "align-left")).toHaveCount(0);
});

test("a card picked in a diagram stays the menu's subject only under the pointer", async ({ page }) => {
  await open(page);
  const node = (id: string) => page.locator(`[data-dag-item="pair"] [data-dag-node="${id}"]`);
  await node("left").click();
  await node("left").click();
  await expect(node("left")).toHaveAttribute("data-dag-picked", "");
  await node("left").click({ button: "right" });
  await expect(row(page, "delete")).toContainText("Delete the picked card");
  await page.keyboard.press("Escape");
  await expect(node("left")).toHaveAttribute("data-dag-picked", "");

  await node("right").click({ button: "right" });
  await expect(row(page, "delete")).toHaveText(/^Delete(Del)?$/);
  await expect(node("left")).not.toHaveAttribute("data-dag-picked", "");
});

test("Escape and a press elsewhere close it, and the focus returns to the canvas", async ({ page }) => {
  await open(page);
  await rightClick(page, await corner(page, "one"));
  await expect(row(page, "edit")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu(page)).toHaveCount(0);
  await expect(canvas(page)).toBeFocused();
  /* One Escape is one thing: what the menu was about is still selected. */
  await expect(chosen(page)).toHaveCount(1);

  const at = await paper(page);
  await rightClick(page, at);
  await expect(menu(page)).toHaveCount(1);
  await page.mouse.click(at.x, at.y - 30);
  await expect(menu(page)).toHaveCount(0);
  await expect(canvas(page)).toBeFocused();
  expect(read()).toBe(BOARD);
});

test("the menu key and Shift+F10 open the same menus from the keyboard", async ({ page }) => {
  await open(page);
  await canvas(page).focus();
  await page.keyboard.press("Shift+F10");
  await expect(menu(page)).toHaveAttribute("data-dag-canvas-menu", "canvas");
  await expect(row(page, "paste")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(chosen(page)).toHaveCount(4);
  await page.keyboard.press("Escape");
  await expect(chosen(page)).toHaveCount(0);

  const at = await corner(page, "two");
  await page.mouse.click(at.x, at.y);
  for (const key of ["ContextMenu", "Shift+F10"]) {
    await page.keyboard.press(key);
    await expect(menu(page)).toHaveAttribute("data-dag-canvas-menu", "items");
    /* Enter presses the row in hand, never the one whose own key is Enter. */
    await expect(row(page, "edit")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(canvas(page)).toBeFocused();
  }
  await page.keyboard.press("ContextMenu");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect.poll(() => read().match(/The second item\./g)?.length, { timeout: 5_000 }).toBe(2);
  await expect(page.locator("[data-dag-inspector]")).toHaveCount(0);
});

test("locked, the rows that write are drawn refused and say why, and the others work", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("dag:locked", "1"));
  await open(page);
  const refused = menu(page).locator("[data-dag-readonly-blocked]");

  await rightClick(page, await paper(page));
  await expect(refused).toHaveText([/^Paste/, /^Add from the library/]);
  await expect(menu(page)).toContainText("Read only: unlock to change it.");
  await expect(row(page, "paste")).toHaveAttribute("aria-disabled", "true");
  await expect(row(page, "paste")).toHaveAttribute("title", "Read only — unlock (Ctrl+Shift+L)");
  /* A press on one shakes the pill, and leaves the menu and its reason where they are. */
  await row(page, "paste").click({ force: true });
  await expect(page.locator("[data-dag-readonly-shake]")).toHaveCount(1);
  await expect(menu(page)).toHaveCount(1);
  await row(page, "select-all").click();
  await expect(chosen(page)).toHaveCount(4);

  await page.keyboard.press("Escape");
  await rightClick(page, await corner(page, "one"));
  await expect(chosen(page)).toHaveAttribute("data-dag-item", "one");
  await expect(refused).toHaveText([/^Edit/, /^Duplicate/, /^Delete/]);
  await row(page, "delete").click({ force: true });
  const [saved] = await Promise.all([page.waitForEvent("download"), row(page, "export-svg").click()]);
  expect(saved.suggestedFilename()).toMatch(/\.svg$/);
  expect(read()).toBe(BOARD);
});

test("a right click, or the menu key, in the middle of a gesture does nothing, and the gesture goes on", async ({ page }) => {
  await open(page);
  const from = await corner(page, "one");
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y + 40, { steps: 4 });
  await expect(page.locator(".dag-item--dragging")).toHaveCount(1);
  await page.mouse.down({ button: "right" });
  await page.mouse.up({ button: "right" });
  await page.keyboard.press("Shift+F10");
  await expect(menu(page)).toHaveCount(0);
  await expect(page.locator(".dag-item--dragging")).toHaveCount(1);
  await page.mouse.move(from.x, from.y + 80, { steps: 4 });
  await page.mouse.up();
  await expect.poll(read, { timeout: 5_000 }).not.toBe(BOARD);
  await expect(menu(page)).toHaveCount(0);
  expect(read()).toMatch(/#one x=0 y=(7|8)\d/);
});

test("inside a text being edited the menu is the browser's own", async ({ page }) => {
  await open(page);
  await page.locator('[data-dag-item="one"]').dblclick();
  const text = page.locator('[data-dag-card-text] [contenteditable="true"]');
  await expect(text).toBeVisible();
  /* Whether the page kept the event for itself is what decides whose menu opens. */
  await page.evaluate(() => {
    addEventListener("contextmenu", (e) => (document.documentElement.dataset.kept = String(e.defaultPrevented)));
  });
  const kept = () => page.evaluate(() => document.documentElement.dataset.kept);
  await text.click({ button: "right" });
  await expect.poll(kept).toBe("false");
  await expect(menu(page)).toHaveCount(0);

  await page.keyboard.press("Escape");
  await rightClick(page, await paper(page));
  await expect.poll(kept).toBe("true");
  await expect(menu(page)).toHaveCount(1);
  expect(read()).toBe(BOARD);
});

test("a snapshot has no menu", async ({ page }) => {
  await open(page, "&snapshot=1");
  await page.locator('[data-dag-item="one"]').click({ button: "right" });
  await expect(menu(page)).toHaveCount(0);
});
