import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";
import { openSettings } from "./sidebar";

/**
 * The line above *Files* (#1209): dragged or moved with the arrow keys it gives the file tree more of
 * the sidebar, what is above it scrolls, and this computer remembers where it was put.
 *
 * Heights and never a rule's text. Each test has a vault of its own, as `sidebar-virtual.spec.ts`'s
 * have: in the suite's, other workers' folders come and go above the rows measured here, and a tree
 * that is folded away does not hold its place while they do.
 *
 * What must not change is as much of this as what must: with no position the column is laid out as if
 * the line were not there, and the folds and the tree's scroll are what they were.
 */

const NOTES = 60;
const BOARD = "---\ntitle: A plan\n---\n\n```md {#card x=0 y=0 w=320}\nA card.\n```\n";
const KEY = "dag:sidebar-split";
/** The row at the default Text size, and three of them with the padding round them. */
const ROW = 30;
const LEAST = 3 * ROW + 12;

/* The board sorts before the notes, so the rows after it are the ones drawn when it is revealed. */
const folder = "split";
/** The directory made for the test that is running, the vault in it, and the vault's id. */
let made = "";
let root = "";
let vault = "";
test.beforeEach(async ({ request }) => {
  made = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-e2e-split-"));
  root = path.join(made, "vault");
  fs.mkdirSync(path.join(root, folder), { recursive: true });
  fs.writeFileSync(path.join(root, folder, "a-plan.board.md"), BOARD);
  for (let i = 0; i < NOTES; i++)
    fs.writeFileSync(path.join(root, folder, `note-${String(i).padStart(2, "0")}.md`), `Note ${i}.\n`);
  const opened = await request.post("/api/vaults/open", { data: { path: root } });
  expect(opened.ok(), await opened.text()).toBe(true);
  vault = ((await opened.json()) as { vault: { id: string } }).vault.id;
  /* Opening a vault makes it the server's default, which is the suite's own: put it back. */
  await request.post("/api/vaults/open", { data: { path: fs.realpathSync(BOARDS) } });
});
test.afterEach(async ({ request }) => {
  if (vault) await request.post("/api/vaults/close", { data: { id: vault, forget: true } });
  /* The very directory `mkdtemp` answered with, and nothing when it answered with none. */
  if (made) fs.rmSync(made, { recursive: true, force: true });
  made = root = vault = "";
});

/* Start as a person would, with the sidebar's preference unset (`global-setup.ts` puts it away). */
test.use({
  viewport: { width: 1280, height: 900 },
  storageState: async ({}, use) => {
    const seeded = JSON.parse(fs.readFileSync(path.resolve("e2e/.auth/state.json"), "utf8"));
    for (const o of seeded.origins) o.localStorage = o.localStorage.filter((e: { name: string }) => e.name !== "dag:sidebar");
    await use(seeded);
  },
});

const line = (page: Page) => page.locator("[data-dag-sidebar-split]");
const stored = (page: Page) => page.evaluate((k) => localStorage.getItem(k), KEY);

async function ready(page: Page): Promise<void> {
  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
  await expect(page.locator(`[data-dag-sidebar-file="${folder}/a-plan"]`)).toBeVisible({ timeout: 15_000 });
}
async function open(page: Page): Promise<void> {
  await page.goto(`/?vault=${vault}&board=${folder}/a-plan`);
  await ready(page);
}

/** Where the column's parts are: each one's top and height. */
function layout(page: Page): Promise<Record<"places" | "files" | "tree" | "foot", [number, number]>> {
  return page.evaluate(() => {
    const box = (sel: string): [number, number] => {
      const r = document.querySelector(sel)!.getBoundingClientRect();
      return [r.top, r.height];
    };
    return {
      places: box(".dag-sidebar__places"),
      files: box('[data-dag-sidebar-section="files"]'),
      tree: box(".dag-sidebar__tree"),
      foot: box(".dag-sidebar__foot"),
    };
  });
}
const treeHeight = async (page: Page) => (await layout(page)).tree[1];
/** How tall the side above the line is, once the line has a position. */
const aboveHeight = (page: Page) => page.locator(".dag-sidebar__above").evaluate((el) => el.getBoundingClientRect().height);

/** Drag the line by `dy`, and say what the pointer looked like while it was held. */
async function drag(page: Page, dy: number): Promise<string> {
  const b = (await line(page).boundingBox())!;
  const at = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x, at.y + dy, { steps: 5 });
  const cursor = await page.evaluate(() => getComputedStyle(document.querySelector(".dag-viewport")!).cursor);
  await page.mouse.up();
  return cursor;
}

test("dragged up it gives the tree the room, a reload keeps it, and a double click puts it back", { tag: "@smoke" }, async ({
  page,
}) => {
  await open(page);
  const before = await layout(page);

  /* The line moves, and a file does not: a cursor of its own while it is held. */
  expect(await drag(page, -90)).toBe("ns-resize");
  await expect.poll(() => treeHeight(page)).toBeCloseTo(before.tree[1] + 90, 0);
  /* What is above it scrolls, as one, and the last of it is reached. */
  const above = page.locator(".dag-sidebar__above");
  expect(await above.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(80);
  await page.locator('[data-dag-sidebar-place="graph"]').scrollIntoViewIfNeeded();
  const graph = (await page.locator('[data-dag-sidebar-place="graph"]').boundingBox())!;
  expect(graph.y + graph.height).toBeLessThanOrEqual((await layout(page)).files[0]);

  await page.reload();
  await ready(page);
  await expect.poll(() => treeHeight(page)).toBeCloseTo(before.tree[1] + 90, 0);

  /* And down, from where it is. */
  await drag(page, 40);
  await expect.poll(() => treeHeight(page)).toBeCloseTo(before.tree[1] + 50, 0);

  await line(page).dblclick();
  await expect.poll(() => layout(page)).toEqual(before);
  expect(await stored(page), "nothing is stored once it is put back").toBeNull();
});

test("with no position the column is laid out as if the line were not there", async ({ page }) => {
  await open(page);
  for (const height of [900, 700, 400]) {
    await page.setViewportSize({ width: 1280, height });
    await expect.poll(async () => (await layout(page)).foot.reduce((a, b) => a + b)).toBeCloseTo(height, 0);
    const withLine = await layout(page);
    const without = await page.evaluate(() => {
      const el = document.querySelector<HTMLElement>("[data-dag-sidebar-split]")!;
      el.style.display = "none";
      const r = [".dag-sidebar__places", '[data-dag-sidebar-section="files"]', ".dag-sidebar__tree", ".dag-sidebar__foot"].map(
        (s) => document.querySelector(s)!.getBoundingClientRect(),
      );
      el.style.display = "";
      return r.map((b) => [b.top, b.height]);
    });
    expect(Object.values(withLine), `${height}px`).toEqual(without);
  }
  /* It draws nothing either, until a pointer is on it. */
  const drawn = () => line(page).evaluate((el) => getComputedStyle(el, "::after").backgroundColor);
  expect(await drawn()).toBe("rgba(0, 0, 0, 0)");
  await line(page).hover();
  await expect.poll(drawn).not.toBe("rgba(0, 0, 0, 0)");
  expect(await stored(page)).toBeNull();
});

test("neither side goes under three rows, in a shorter window and at a larger Text size too", async ({ page }) => {
  await open(page);
  await drag(page, -800);
  await expect.poll(() => aboveHeight(page)).toBe(LEAST);
  await drag(page, 800);
  await expect.poll(() => treeHeight(page)).toBe(LEAST);

  /* The window it was put in is gone: the tree keeps its three rows and the side above gives way. */
  await page.setViewportSize({ width: 1280, height: 400 });
  await expect.poll(() => treeHeight(page)).toBe(LEAST);
  expect(await aboveHeight(page)).toBeGreaterThanOrEqual(LEAST);
  const foot = (await layout(page)).foot;
  expect(foot[0] + foot[1], "the foot stays in the window").toBeLessThanOrEqual(400);
  await page.setViewportSize({ width: 1280, height: 900 });

  /* Three rows are three of whatever a row is. */
  await openSettings(page, "appearance");
  await page.locator("[data-dag-setting-text-size]").selectOption("large");
  await page.keyboard.press("Escape");
  let row = 0;
  await expect
    .poll(async () => {
      row = await page
        .locator(".dag-sidebar__tree .dag-sidebar__row")
        .first()
        .evaluate((el) => el.getBoundingClientRect().height);
      return row;
    })
    .toBeGreaterThan(ROW);
  await drag(page, -800);
  await expect.poll(() => aboveHeight(page)).toBeGreaterThanOrEqual(3 * row);
  await drag(page, 800);
  await expect.poll(() => treeHeight(page)).toBeGreaterThanOrEqual(3 * row);
  expect(await treeHeight(page)).toBeLessThan(4 * row + 12);
});

/*
 * The position is px and the floors are rows (#1208): what is stored stays where it was put, whichever
 * density it was put in, and each side keeps three of the rows it now has.
 */
test("a position kept from one density holds in the other, with three rows on both sides", async ({ page }) => {
  const COMPACT = 3 * 24 + 12;
  const choose = async (density: "comfortable" | "compact") => {
    await openSettings(page, "appearance");
    await page.locator("[data-dag-setting-density]").selectOption(density);
    await page.keyboard.press("Escape");
    await expect(page.locator("[data-dag-settings]")).toHaveCount(0);
  };
  await open(page);
  await drag(page, -90);
  const at = Number(await stored(page));
  const tree = await treeHeight(page);
  await choose("compact");
  await expect.poll(() => aboveHeight(page), "the line is where it was put").toBe(at);
  expect(await stored(page)).toBe(String(at));
  /* The vault's row under the tree is shorter too, and the tree has what it gave up. */
  expect(await treeHeight(page)).toBeGreaterThanOrEqual(tree);
  await expect(line(page)).toHaveAttribute("aria-valuemin", String(COMPACT));

  /* The least there is in Compact, either way, is under the least in Comfortable. */
  await drag(page, -800);
  await expect.poll(() => aboveHeight(page)).toBe(COMPACT);
  expect(await stored(page)).toBe(String(COMPACT));
  await choose("comfortable");
  await expect.poll(() => aboveHeight(page)).toBe(LEAST);
  await expect(line(page)).toHaveAttribute("aria-valuemin", String(LEAST));

  await choose("compact");
  await drag(page, 800);
  await expect.poll(() => treeHeight(page)).toBe(COMPACT);
  await choose("comfortable");
  await expect.poll(() => treeHeight(page)).toBe(LEAST);
});

test("the arrow keys move it, it says where it is, and the board under it keeps its card", async ({ page }) => {
  await open(page);
  /* A card selected on the board, which the same arrows would nudge. */
  await page.locator('[data-dag-item="card"]').click();
  await expect(page.locator('[data-dag-item="card"][data-dag-selected]')).toHaveCount(1);
  const file = path.join(root, folder, "a-plan.board.md");
  const text = fs.readFileSync(file, "utf8");

  const sep = page.getByRole("separator", { name: "Resize the file list" });
  await expect(sep).toHaveAttribute("aria-orientation", "horizontal");
  const tree = await treeHeight(page);
  const now = async () => Number(await sep.getAttribute("aria-valuenow"));
  const start = await now();
  expect(start).toBe(Math.round((await layout(page)).files[0] - 8));
  expect(Number(await sep.getAttribute("aria-valuemin"))).toBe(LEAST);

  await sep.focus();
  await page.keyboard.press("ArrowUp");
  await expect.poll(() => treeHeight(page)).toBeCloseTo(tree + ROW, 0);
  await expect.poll(now).toBe(start - ROW);
  await expect(sep).toHaveAttribute("aria-valuetext", `${Math.floor((tree + ROW) / ROW)} rows of files`);
  await page.keyboard.press("ArrowDown");
  await expect.poll(now).toBe(start);
  /* Shift takes four rows, and the floor stops it. */
  await page.keyboard.press("Shift+ArrowUp");
  await expect.poll(now).toBe(Math.max(LEAST, start - 4 * ROW));
  await page.keyboard.press("Shift+ArrowUp");
  await page.keyboard.press("Shift+ArrowUp");
  await expect.poll(now).toBe(LEAST);

  await page.reload();
  await ready(page);
  await expect.poll(now, "remembered like a drag").toBe(LEAST);
  expect(fs.readFileSync(file, "utf8"), "the selected card did not move").toBe(text);
});

test("the folds and the scroll of what is on either side are what they were", async ({ page }) => {
  await open(page);
  /* The tree's own scroll: the row at its top is the row at its top, however tall the tree is. */
  const tree = page.locator(".dag-sidebar__tree");
  await page.locator(`[data-dag-sidebar-file="${folder}/note-10"]`).scrollIntoViewIfNeeded();
  await tree.evaluate((el, name) => {
    const row = el.querySelector(`[data-dag-sidebar-file="${name}"]`)!;
    el.scrollTop += row.getBoundingClientRect().top - el.getBoundingClientRect().top;
  }, `${folder}/note-10`);
  const topRow = () =>
    tree.evaluate((el) => {
      const top = el.getBoundingClientRect().top;
      const rows = [...el.querySelectorAll<HTMLElement>("[data-dag-sidebar-file]")];
      return rows.find((r) => r.getBoundingClientRect().bottom > top + 2)?.dataset.dagSidebarFile;
    });
  await expect.poll(topRow).toBe(`${folder}/note-10`);
  await drag(page, -120);
  await expect.poll(topRow).toBe(`${folder}/note-10`);

  /* A fold is what it was, and a section folded and opened again finds the line and the scroll above it. */
  await expect(page.locator("[data-dag-sidebar-tasks-twisty]")).toHaveAttribute("aria-expanded", "true");
  const above = page.locator(".dag-sidebar__above");
  await above.evaluate((el) => void (el.scrollTop = 50));
  const files = page.locator('[data-dag-sidebar-fold="files"]');
  await files.click();
  await expect(files).toHaveAttribute("aria-expanded", "false");
  await expect(line(page), "one side, so no line").toHaveCount(0);
  const at = await stored(page);
  await files.click();
  await expect(line(page)).toHaveCount(1);
  await expect.poll(() => aboveHeight(page)).toBe(Number(at));
  expect(await above.evaluate((el) => el.scrollTop)).toBe(50);
  await expect.poll(topRow).toBe(`${folder}/note-10`);
});

test("in a short window what the places were scrolled to is kept when the line first moves", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 400 });
  await open(page);
  await page.locator(".dag-sidebar__places").evaluate((el) => void (el.scrollTop = 40));
  await drag(page, -20);
  await expect.poll(() => stored(page)).not.toBeNull();
  expect(await page.locator(".dag-sidebar__above").evaluate((el) => el.scrollTop)).toBe(40);
  await line(page).dblclick();
  await expect.poll(() => stored(page)).toBeNull();
  expect(await page.locator(".dag-sidebar__places").evaluate((el) => el.scrollTop)).toBe(40);
});

test("a file dragged past the line moves the file, and the heading under it still takes the drop", async ({ page }) => {
  await open(page);
  await drag(page, -60);
  const at = await stored(page);
  const row = (await page.locator(`[data-dag-sidebar-file="${folder}/a-plan"]`).boundingBox())!;
  const sep = (await line(page).boundingBox())!;
  const head = (await page.locator('[data-dag-sidebar-section="files"]').boundingBox())!;
  await page.mouse.move(row.x + 80, row.y + row.height / 2);
  await page.mouse.down();
  await page.mouse.move(sep.x + 80, sep.y + sep.height / 2, { steps: 6 });
  await expect(page.locator("[data-dag-sidebar-ghost]")).toBeVisible();
  /* On the line itself it is no target and does not light up as if it were held. */
  expect(await line(page).evaluate((el) => el.matches(":hover"))).toBe(false);
  await page.mouse.move(head.x + 80, head.y + head.height / 2, { steps: 3 });
  await expect(page.locator(".dag-sidebar__tree[data-dag-sidebar-over]")).toHaveCount(1);
  /* Let go over the page's top row, where nothing is moved: the drop itself is `folders.spec.ts`'s. */
  await page.mouse.move(900, 20, { steps: 3 });
  await page.mouse.up();
  expect(await stored(page)).toBe(at);
});

test("a phone's sheet has no line, and a position kept from a wider window leaves it alone", async ({ page }) => {
  await open(page);
  await drag(page, -120);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("[data-dag-sidebar-toggle]").click();
  await expect(page.locator("[data-dag-sidebar][data-sheet]")).toBeVisible();
  await expect(line(page)).toHaveCount(0);
  await expect(page.locator(".dag-sidebar__above[data-sized]")).toHaveCount(0);
});
