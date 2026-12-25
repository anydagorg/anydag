import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";
import { openSettings, openSidebar, rowMenu } from "./sidebar";

/**
 * Settings → Appearance → **Density** (#1208): the rows of the sidebar, the file tree and the app's
 * lists, closer together.
 *
 * Heights and never a rule's text, in a vault of its own (`sidebar-split.spec.ts`'s reason: rows
 * counted here must not come and go with another worker's folders). What *Compact* looks like is
 * `surfaces.spec.ts`'s picture, that its targets are 24px is `touch-targets.spec.ts`'s, and what it does
 * to a line above Files that was moved is `sidebar-split.spec.ts`'s.
 */

const KEY = "dag:density";
const FOLDER = "rows";
const NOTES = 60;
/** More than the Tasks list draws whole, so its rows are placed by the height of one (`Tasks.tsx`). */
const TASKS = 130;
const pad = (n: number) => String(n).padStart(3, "0");

let made = "";
let vault = "";
test.beforeEach(async ({ request }) => {
  made = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-e2e-density-"));
  const root = path.join(made, "vault");
  for (const dir of [FOLDER, "work"]) fs.mkdirSync(path.join(root, dir), { recursive: true });
  for (let i = 0; i < NOTES; i++) fs.writeFileSync(path.join(root, FOLDER, `note-${pad(i)}.md`), `Rowword ${i}.\n`);
  for (let i = 0; i < TASKS; i++)
    fs.writeFileSync(path.join(root, "work", `task-${pad(i)}.md`), "---\nkind: task\nstate: todo\ndue: 2031-03-12\n---\n");
  fs.writeFileSync(path.join(root, "work", "a-plan.board.md"), "---\ntitle: A plan\n---\n");
  fs.writeFileSync(path.join(root, "work", "Launch.md"), "---\nkind: project\nstate: active\n---\n");
  fs.writeFileSync(path.join(root, "work", "sorted.md"), "---\nkind: task\nstate: inbox\n---\n");
  fs.writeFileSync(path.join(root, "work", "planned.md"), "---\nkind: task\nstate: todo\nweek: 2031-W11\nday: 2031-03-11\n---\n");
  const opened = await request.post("/api/vaults/open", { data: { path: root } });
  expect(opened.ok(), await opened.text()).toBe(true);
  vault = ((await opened.json()) as { vault: { id: string } }).vault.id;
  /* Opening a vault makes it the server's default, which is the suite's own: put it back. */
  await request.post("/api/vaults/open", { data: { path: fs.realpathSync(BOARDS) } });
});
test.afterEach(async ({ page, request }) => {
  await page.goto("about:blank");
  if (vault) await request.post("/api/vaults/close", { data: { id: vault, forget: true } });
  /* The very directory `mkdtemp` answered with, and nothing when it answered with none. */
  if (made) fs.rmSync(made, { recursive: true, force: true });
  made = vault = "";
});

test.use({ viewport: { width: 1280, height: 900 } });

const note = (n: number) => `${FOLDER}/note-${pad(n)}`;
const density = (page: Page) => page.locator("html").getAttribute("data-dag-density");

async function openNote(page: Page): Promise<void> {
  await page.goto(`/?vault=${vault}&note=${note(0)}`);
  await openSidebar(page);
  await expect(page.locator(`[data-dag-sidebar-file="${note(0)}"]`)).toBeVisible({ timeout: 15_000 });
}
/** Start with it chosen, as a second window would. */
const compact = (page: Page) => page.addInitScript((k) => localStorage.setItem(k, "compact"), KEY);

async function choose(page: Page, value: "comfortable" | "compact"): Promise<void> {
  await openSettings(page, "appearance");
  await page.locator("[data-dag-setting-density]").selectOption(value);
  /* While the card is still open: it is not something the page finds out on its way back. */
  await expect(page.locator("html")).toHaveAttribute("data-dag-density", value);
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-dag-settings]")).toHaveCount(0);
}

/** The rows of the tree that are whole in its view, and whether each starts where the last one ends. */
const tree = (page: Page) =>
  page.locator(".dag-sidebar__tree").evaluate((el) => {
    const view = el.getBoundingClientRect();
    const rows = [...el.querySelectorAll(".dag-sidebar__row")]
      .map((r) => r.getBoundingClientRect())
      .filter((r) => r.top >= view.top - 0.5 && r.bottom <= view.bottom + 0.5)
      .sort((a, b) => a.top - b.top);
    return {
      rows: rows.length,
      height: rows[0]?.height ?? 0,
      even: rows.every((r, i) => i === 0 || Math.abs(r.top - rows[i - 1]!.bottom) < 0.5),
    };
  });

/** The heights of what `selector` draws, rounded to a tenth and each said once. */
const heights = (page: Page, selector: string) =>
  page
    .locator(selector)
    .evaluateAll((els) => [
      ...new Set(els.map((el) => Math.round(el.getBoundingClientRect().height * 10) / 10).filter((h) => h > 0)),
    ]);

test("Compact shows at least three more files at once, and survives a restart", { tag: "@smoke" }, async ({ page }) => {
  await openNote(page);
  expect(await density(page)).toBe("comfortable");
  const before = await tree(page);
  expect(before).toMatchObject({ height: 30, even: true });

  await choose(page, "compact");
  await expect.poll(async () => (await tree(page)).height).toBe(24);
  await expect.poll(async () => (await tree(page)).even, "the rows it places close up").toBe(true);
  expect((await tree(page)).rows).toBeGreaterThanOrEqual(before.rows + 3);
  /* The places and the vault's row above and below the tree are rows of the column too. */
  expect(await heights(page, ".dag-sidebar__places .dag-sidebar__act")).toEqual([24]);

  await page.reload();
  await expect(page.locator(`[data-dag-sidebar-file="${note(0)}"]`)).toBeVisible({ timeout: 15_000 });
  expect(await density(page)).toBe("compact");
  expect((await tree(page)).rows).toBeGreaterThanOrEqual(before.rows + 3);

  await choose(page, "comfortable");
  await expect.poll(() => tree(page)).toEqual(before);
  expect(await page.evaluate((k) => localStorage.getItem(k), KEY), "the default is no key").toBeNull();
});

test("Reset Appearance puts it back, and Undo the one that was chosen", async ({ page }) => {
  await compact(page);
  await openNote(page);
  await openSettings(page, "appearance");
  await expect(page.locator("[data-dag-setting-density]")).toHaveValue("compact");
  await page.locator("[data-dag-setting-reset]").click();
  await expect(page.locator("html")).toHaveAttribute("data-dag-density", "comfortable");
  await expect(page.locator("[data-dag-setting-density]")).toHaveValue("comfortable");
  await page.locator("[data-dag-setting-reset-undo]").click();
  await expect(page.locator("html")).toHaveAttribute("data-dag-density", "compact");
});

test("every list takes the compact row, and keeps it under the pointer", async ({ page, request }) => {
  const gone = await request.post(`/__board/delete?vault=${vault}`, { data: { name: "work/a-plan" } });
  expect(gone.ok(), await gone.text()).toBe(true);
  await compact(page);
  /* A Tuesday with a task planned for it, so *This week* has a row. */
  await page.clock.setFixedTime(new Date("2031-03-11T10:00:00Z"));

  const lists: [string, string, string][] = [
    ["Tasks", "tasks=1", "[data-dag-task-row]"],
    ["Inbox", "tasks=inbox", "[data-dag-task-row]"],
    ["This week", "tasks=week", ".dag-tasks__row"],
    ["Projects", "tasks=projects", ".dag-projects__row"],
    ["Home", "", ".dag-home__row"],
    ["Search", "search=Rowword", ".dag-search__row"],
    ["Trash", "trash=1", ".dag-trash__row"],
  ];
  for (const [where, query, row] of lists) {
    await page.goto(`/?vault=${vault}&${query}`);
    const first = page.locator(row).first();
    await expect(first, where).toBeVisible({ timeout: 15_000 });
    expect(await heights(page, row), where).toEqual([28]);
    await first.hover();
    expect(await heights(page, row), `${where}, under the pointer`).toEqual([28]);
  }
});

test("a long Tasks list already open closes up when it is chosen", async ({ page }) => {
  await page.goto(`/?vault=${vault}&tasks=1`);
  const rows = page.locator("[data-dag-task-row]");
  await expect(rows.first()).toBeVisible({ timeout: 15_000 });
  expect(await rows.count(), "only some are drawn").toBeLessThan(TASKS);
  const step = () =>
    rows.evaluateAll((els) => {
      const tops = els.map((el) => el.getBoundingClientRect().top).sort((a, b) => a - b);
      return Math.round(tops[1]! - tops[0]!);
    });
  expect(await step()).toBe(36);
  await choose(page, "compact");
  await expect.poll(step).toBe(28);
});

test("a row is never under 24px at Small, and grows with the words at Large", async ({ page }) => {
  await compact(page);
  await page.addInitScript(() => localStorage.setItem("dag:text-size", "small"));
  await openNote(page);
  expect(await tree(page)).toMatchObject({ height: 24, even: true });
  await openSettings(page, "appearance");
  await page.locator("[data-dag-setting-text-size]").selectOption("large");
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await tree(page)).height).toBeCloseTo(27.6, 1);
  await expect.poll(async () => (await tree(page)).even).toBe(true);
});

test("a row being renamed is as tall as the rows around it", async ({ page }) => {
  await compact(page);
  await openNote(page);
  await rowMenu(page, note(2));
  await page.locator('[data-dag-sidebar-menu-item="rename"]').click();
  await expect(page.locator("[data-dag-sidebar-name]")).toBeVisible();
  expect(await heights(page, ".dag-sidebar__line--ask")).toEqual([24]);
  expect(await heights(page, "[data-dag-sidebar-name]")).toEqual([24]);
});

test("a snapshot reads none of it", async ({ page }) => {
  await compact(page);
  await page.goto(`/?vault=${vault}&note=${note(0)}&snapshot=1`);
  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
  expect(await density(page)).toBe("comfortable");
  const list = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--row-list").trim());
  expect(await list()).toBe("36px");
});
