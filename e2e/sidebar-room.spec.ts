import fs from "node:fs";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";

/**
 * The sidebar keeps its first row and its foot in the window, and the file tree room for rows (#854, #995).
 *
 * The column drew its places, tools and foot at their own height and gave the tree what was left,
 * which on a short window is almost nothing: 12px on a phone's sheet, whose foot ran past the glass
 * with Settings in it, and one and a half rows at 1024 × 700. Decisions 3.4 and 5.2 of the design
 * refresh say the foot is always reachable and the most rows stay in view, so the places give way
 * first. Since #995 housekeeping is the vault's menu, the column's last row, so that is what has to
 * stay in the window, and Settings with it. These measure the boxes a person sees, at three windows, with
 * Tasks folded open (the default, and the case that made the places tallest) — never a rule's text.
 */

const folder = "e2e-sbroom";
const NOTES = 12;

test.beforeEach(() => {
  fs.mkdirSync(path.join(BOARDS, folder), { recursive: true });
  for (let i = 0; i < NOTES; i++) {
    fs.writeFileSync(path.join(BOARDS, folder, `note-${String(i).padStart(2, "0")}.md`), `# Note ${i}\n`);
  }
});
test.afterEach(() => {
  fs.rmSync(path.join(BOARDS, folder), { recursive: true, force: true });
});

/* Start as a person would, with the sidebar's preference unset (`global-setup.ts` puts it away). */
test.use({
  storageState: async ({}, use) => {
    const seeded = JSON.parse(fs.readFileSync(path.resolve("e2e/.auth/state.json"), "utf8"));
    for (const o of seeded.origins) o.localStorage = o.localStorage.filter((e: { name: string }) => e.name !== "dag:sidebar");
    await use(seeded);
  },
});

async function open(page: Page, width: number, height: number): Promise<void> {
  await page.setViewportSize({ width, height });
  await page.goto("/");
  await expect(page.locator("[data-dag-sidebar-toggle]")).toBeVisible();
  if (width < 720) await page.locator("[data-dag-sidebar-toggle]").click();
  await expect(page.locator("[data-dag-sidebar]")).toBeVisible();
  /* Tasks is folded open until somebody folds it: the tallest the places are. */
  await expect(page.locator("[data-dag-sidebar-task-place]").first()).toBeVisible();
  await expect(page.locator(".dag-sidebar__tree .dag-sidebar__row").first()).toBeVisible();
  /* The sheet rises into place: measure it where it stays. */
  await page.waitForTimeout(400);
}

interface Box {
  top: number;
  bottom: number;
  height: number;
}

async function box(page: Page, selector: string): Promise<Box> {
  const b = await page.locator(selector).first().boundingBox();
  if (!b) throw new Error(`${selector} has no box`);
  return { top: b.y, bottom: b.y + b.height, height: b.height };
}

/** How many of the tree's rows are wholly inside the tree's own box, where a person can see them. */
async function rowsInView(page: Page): Promise<number> {
  return page.locator(".dag-sidebar__tree").evaluate((tree) => {
    const t = tree.getBoundingClientRect();
    return [...tree.querySelectorAll(".dag-sidebar__row")].filter((r) => {
      const b = r.getBoundingClientRect();
      return b.top >= t.top - 0.5 && b.bottom <= t.bottom + 0.5;
    }).length;
  });
}

const WINDOWS = [
  { width: 390, height: 844, rows: 3, what: "the phone's sheet" },
  { width: 1024, height: 700, rows: 4, what: "a short laptop window" },
  { width: 1440, height: 900, rows: 4, what: "a desktop window" },
];

for (const { width, height, rows, what } of WINDOWS) {
  test(`at ${width} × ${height} (${what}) Settings is in the window and the tree shows ${rows} rows`, { tag: "@smoke" }, async ({
    page,
  }) => {
    await open(page, width, height);

    /* The column begins with Home; a phone's sheet, which covers the window row, with its own head (#1206). */
    const first = await box(page, width < 720 ? ".dag-sidebar__sheethead" : '[data-dag-sidebar-place="home"]');
    expect(first.top, "the column's first row starts at its top").toBeGreaterThanOrEqual(0);
    expect(first.top, "nothing is above the column's first row").toBeLessThanOrEqual(8);

    expect(await rowsInView(page), "rows of the tree a person can see").toBeGreaterThanOrEqual(rows);
    const tree = await box(page, ".dag-sidebar__tree");
    const sidebar = await box(page, "[data-dag-sidebar]");
    expect(tree.bottom, "the tree ends inside its column").toBeLessThanOrEqual(sidebar.bottom + 0.5);

    /* Settings is one press away, in the vault's menu, and that menu's Settings is inside the window. */
    await page.locator("[data-dag-sidebar] [data-dag-vault-switcher]").click();
    const settings = await box(page, "[data-dag-settings-toggle]");
    expect(settings.top, "Settings starts inside the window").toBeGreaterThanOrEqual(0);
    expect(settings.bottom, "Settings ends inside the window").toBeLessThanOrEqual(height);
  });
}

test("the places scroll before the tree gives way", async ({ page }) => {
  /* With a one-row foot (#995), no row above Home (#1206) and no Quizzes (#1211) the column has room for
     the places at 480px: it takes a shorter window. */
  await open(page, 1024, 400);
  /* At 400px the places are taller than the room they were left: they scroll on their own... */
  const places = await page.locator(".dag-sidebar__places").evaluate((el) => ({
    scrolls: el.scrollHeight > el.clientHeight,
    overflow: getComputedStyle(el).overflowY,
  }));
  expect(places.overflow).toBe("auto");
  expect(places.scrolls).toBe(true);
  expect(await rowsInView(page), "rows the tree keeps while they do").toBeGreaterThanOrEqual(3);

  /* ...and on a window that is tall enough nothing scrolls: the places keep their whole height. */
  await page.setViewportSize({ width: 1024, height: 1100 });
  await page.waitForTimeout(150);
  const tall = await page.locator(".dag-sidebar__places").evaluate((el) => el.scrollHeight - el.clientHeight);
  expect(tall).toBe(0);
});
