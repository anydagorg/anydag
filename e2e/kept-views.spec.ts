import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, type Locator, type Page, test } from "./fixture";
import { openTaskFilter, shutTaskFilter, tasksLayout } from "./header";
import { pageMore } from "./more";
import { openSidebar } from "./sidebar";

/**
 * **A view is kept by name, in the vault** (#731, decision T4.3): every Tasks place remembers its
 * own Filter, Order and Display on this device, and *Keep view* writes the current one into
 * `.anydag/views.json` under a name. A kept view is a place — its own page, pinned under Tasks,
 * found in find and run — and renaming and removing it work from the keyboard.
 *
 * A vault of its own per test: what is read back is the whole list of kept views, and *remembering
 * writes nothing* is about every file in it.
 */

const task = (n: number, state: string, more: string[] = []) =>
  `---\nkind: task\nnumber: ${n}\nstate: ${state}\n${more.map((l) => `${l}\n`).join("")}---\n`;

const FILES: Record<string, string> = {
  "Launch.md": "---\nkind: project\nstate: active\n---\n",
  "Interview customers.md": task(1, "in-progress", ["priority: high", "project: Launch"]),
  "Write the copy.md": task(2, "todo", ["priority: high", "project: Launch"]),
  "Draft the pricing page.md": task(3, "backlog", ["priority: low"]),
};

let ws = "";
let root = "";
let parent = "";

test.beforeEach(async ({ request }) => {
  parent = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-e2e-views-"));
  const r = await request.post("/api/vaults/create", { data: { parent, name: "Kept" } });
  expect(r.ok(), await r.text()).toBe(true);
  const v = ((await r.json()) as { vault: { id: string; path: string } }).vault;
  ws = v.id;
  root = v.path;
  for (const [file, text] of Object.entries(FILES)) fs.writeFileSync(path.join(root, file), text);
  /* Creating a vault makes it the server's default; the suite's own goes back at once. */
  await request.post("/api/vaults/open", { data: { path: BOARDS } });
});

test.afterEach(async ({ request }) => {
  if (ws) await request.post("/api/vaults/close", { data: { id: ws, forget: true } }).catch(() => undefined);
  /* Only the temp folder this test made, named in full. */
  if (parent.startsWith(os.tmpdir()) && parent.length > os.tmpdir().length + 1)
    fs.rmSync(parent, { recursive: true, force: true });
});

const row = (page: Page, name: string) => page.locator(`[data-dag-task-row="${name}"]`);
const pinned = (page: Page) => page.locator("[data-dag-sidebar-view-pin]");
const place = (page: Page, id: string) => page.locator(`[data-dag-sidebar-task-place="${id}"]`);
const changed = (page: Page) => page.locator("[data-dag-kept-changed]");

const viewsFile = () => path.join(root, ".anydag", "views.json");
const views = (): Record<string, Record<string, unknown>> =>
  fs.existsSync(viewsFile()) ? (JSON.parse(fs.readFileSync(viewsFile(), "utf8")) as Record<string, Record<string, unknown>>) : {};

/** Every file of the vault with its bytes: what *remembering writes nothing* is read off. */
function vaultBytes(dir = root, under = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = `${under}${e.name}`;
    if (e.isDirectory()) Object.assign(out, vaultBytes(path.join(dir, e.name), `${rel}/`));
    else out[rel] = fs.readFileSync(path.join(dir, e.name), "utf8");
  }
  return out;
}

/** A kept view written into the vault as a sync or an agent writes one. */
function arrive(id: string, view: Record<string, unknown>): void {
  fs.mkdirSync(path.dirname(viewsFile()), { recursive: true });
  fs.writeFileSync(viewsFile(), `${JSON.stringify({ [id]: view }, null, 2)}\n`);
}

const HIGH = { name: "Launch, high", layout: "list", group: "status", order: { by: "due", dir: "first" }, priority: ["high"] };

async function tasksPage(page: Page, query = "tasks=1") {
  await page.goto(`/?${query}&vault=${ws}`);
  await expect(row(page, "Write the copy")).toBeVisible({ timeout: 20_000 });
}

/** Add the filter *Priority is High*, from the keyboard's side of the menus. */
async function highOnly(page: Page) {
  await openTaskFilter(page);
  await page.locator("[data-dag-tasks-filter-button]").click();
  await page.locator('[data-dag-tasks-filter-field="priority"]').click();
  await page.locator('[data-dag-tasks-filter-value="priority:high"]').click();
  await page.keyboard.press("Escape");
  await expect(row(page, "Draft the pricing page")).toHaveCount(0);
  await shutTaskFilter(page);
}

/** Whether the focused control wears a ring: the one ring is a shadow. */
const ringed = (control: Locator) => control.evaluate((el) => getComputedStyle(el).boxShadow !== "none");

test("a place is left as it was found again, and remembering it writes nothing to the vault", {
  tag: "@smoke",
}, async ({ page }) => {
  await tasksPage(page);
  await openSidebar(page);
  const before = vaultBytes();

  await highOnly(page);
  await tasksLayout(page, "board");

  await place(page, "week").click();
  await expect(page.locator('[data-dag-tasks-place="week"]')).toBeVisible();
  await place(page, "all").click();
  await expect(page.locator('[data-dag-tasks="board"]')).toBeVisible();
  await expect(page.locator("[data-dag-tasks-count]")).toHaveText("2 of 3 tasks");

  await page.reload();
  await expect(page.locator('[data-dag-tasks="board"]')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator("[data-dag-tasks-count]")).toHaveText("2 of 3 tasks");

  expect(vaultBytes()).toEqual(before);
});

test("Keep view gives the current one a name: a place of its own, pinned, and found in find and run", {
  tag: ["@smoke", "@J-VIEWS"],
}, async ({ page }) => {
  await tasksPage(page);
  await openSidebar(page);
  await highOnly(page);

  await openTaskFilter(page);
  await page.locator("[data-dag-kept-keep-here]").click();
  await expect(page.locator("[data-dag-kept-name]")).toBeFocused();
  await expect(page.locator("[data-dag-kept-pin]")).toBeChecked();
  await page.keyboard.type("Launch, high");
  await page.keyboard.press("Enter");

  await expect(page).toHaveURL(/tasks=kept-/);
  await expect(page.locator("[data-dag-toolbar]")).toContainText("a kept view of All tasks");
  await expect(pinned(page)).toHaveText("Launch, high");
  await expect(pinned(page)).toHaveAttribute("aria-current", "page");
  await expect(row(page, "Write the copy")).toBeVisible();
  await expect(row(page, "Draft the pricing page")).toHaveCount(0);
  await expect.poll(() => Object.values(views())).toEqual([{ ...HIGH, tie: { by: "priority", dir: "first" } }]);

  /* From another place, by its name. */
  await place(page, "week").click();
  await expect(page.locator('[data-dag-tasks-place="week"]')).toBeVisible();
  await page.keyboard.press("Control+k");
  await expect(page.locator("[data-dag-find-input]")).toBeFocused();
  await page.keyboard.type("launch, h");
  await expect(page.locator("[data-dag-find-view]")).toHaveText("Launch, high");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/tasks=kept-/);
  await expect(row(page, "Write the copy")).toBeVisible();

  /* A name another view has is refused, in words, with the words still in the field. */
  await pageMore(page, "data-dag-kept-keep");
  await page.locator("[data-dag-kept-name]").fill("Launch, high");
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-dag-kept-dialog] [data-dag-textfield-problem]")).toHaveText("Another view has that name.");
  await expect(page.locator("[data-dag-kept-name]")).toHaveValue("Launch, high");
  await page.keyboard.press("Escape");
  expect(Object.keys(views())).toHaveLength(1);
});

test("a kept view that arrived is a place, and says in words that it changed, until it is kept or reset", async ({ page }) => {
  await tasksPage(page);
  /* Written after the page was up, as a sync from another device writes it. */
  arrive("fromafar", HIGH);
  await page.keyboard.press("Control+k");
  await expect(page.locator("[data-dag-find-input]")).toBeFocused();
  await page.keyboard.type("launch, h");
  await page.locator('[data-dag-find-view="fromafar"]').click();
  await expect(row(page, "Write the copy")).toBeVisible();
  await expect(row(page, "Draft the pricing page")).toHaveCount(0);
  await expect(changed(page)).toHaveCount(0);

  const kept = fs.readFileSync(viewsFile(), "utf8");
  await tasksLayout(page, "board");
  await expect(changed(page)).toContainText("Changed from the kept view");
  await page.reload();
  await expect(page.locator('[data-dag-tasks="board"]')).toBeVisible({ timeout: 20_000 });
  await expect(changed(page)).toBeVisible();
  expect(fs.readFileSync(viewsFile(), "utf8")).toBe(kept);

  await page.locator("[data-dag-kept-reset]").click();
  await expect(page.locator('[data-dag-tasks="list"]')).toBeVisible();
  await expect(changed(page)).toHaveCount(0);

  /* A task opens beside a kept view's list (#727), as beside All tasks'. */
  await page.locator('[data-dag-task-open="Write the copy"]').click();
  await expect(page.locator('[data-dag-taskbeside="Write the copy"]')).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-dag-taskbeside]")).toHaveCount(0);

  await tasksLayout(page, "board");
  await page.locator("[data-dag-kept-keep-changes]").click();
  await expect(changed(page)).toHaveCount(0);
  await expect(page.locator('[data-dag-tasks="board"]')).toBeVisible();
  await expect.poll(() => views().fromafar?.layout).toBe("board");
});

test("renaming and removing a kept view work from the keyboard, with a ring on each control", async ({ page }) => {
  arrive("mine", HIGH);
  await tasksPage(page);
  await openSidebar(page);
  /* Its own page pins it, from find and run's list of the page's commands as from the ⋯. */
  await page.goto(`/?tasks=kept-mine&vault=${ws}`);
  await expect(row(page, "Write the copy")).toBeVisible({ timeout: 20_000 });
  await pageMore(page, "data-dag-kept-pin-here");
  await expect(pinned(page)).toHaveText("Launch, high");

  await pinned(page).focus();
  await page.keyboard.press("Shift+F10");
  const rename = page.locator('[data-dag-sidebar-view-rename="mine"]');
  await expect(rename).toBeFocused();
  expect(await ringed(rename)).toBe(true);
  /* The menu is a card as tall as its rows. */
  const box = (await page.locator('[data-dag-sidebar-view-pin-menu="mine"]').boundingBox())!;
  expect(box.height).toBeGreaterThan(80);
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-dag-kept-name]")).toBeFocused();
  await page.keyboard.type("Launch first");
  await page.keyboard.press("Enter");
  await expect(pinned(page)).toHaveText("Launch first");
  await expect.poll(() => views().mine?.name).toBe("Launch first");

  await pinned(page).focus();
  await page.keyboard.press("Shift+F10");
  await expect(rename).toBeFocused();
  await page.keyboard.press("End");
  const remove = page.locator('[data-dag-sidebar-view-remove="mine"]');
  await expect(remove).toBeFocused();
  expect(await ringed(remove)).toBe(true);
  await page.keyboard.press("Enter");

  /* At once, with Undo; the page of the view that went is All tasks, and no task was touched. */
  await expect(page.locator('[data-dag-kept-removed="mine"]')).toContainText("Launch first");
  await expect(page.locator('[data-dag-tasks-place="all"]')).toBeVisible();
  await expect(pinned(page)).toHaveCount(0);
  await expect.poll(() => Object.keys(views())).toEqual([]);
  await expect(row(page, "Write the copy")).toBeVisible();
  const undo = page.locator("[data-dag-kept-undo]");
  await undo.focus();
  await page.keyboard.press("Enter");
  await expect(pinned(page)).toHaveText("Launch first");
  await expect.poll(() => views().mine?.name).toBe("Launch first");
});

test("a view that is not there says so, with a way to All tasks", async ({ page }) => {
  await page.goto(`/?tasks=kept-gone&vault=${ws}`);
  const state = page.locator("[data-dag-kept-missing]");
  await expect(state).toContainText("That view is not here", { timeout: 20_000 });
  await state.getByRole("button", { name: "All tasks" }).click();
  await expect(row(page, "Write the copy")).toBeVisible();
});

const ONE_HUE =
  ".dag-vault__mark { --vault-h: var(--dag-color-hues-teal) !important; --vault-t: var(--dag-tint-teal) !important; }";

for (const theme of ["paper", "paper-dark"]) {
  test(`a changed kept view, pinned, in ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    arrive("mine", HIGH);
    await page.goto(`/?tasks=kept-mine&vault=${ws}&theme=${theme}`);
    await expect(row(page, "Write the copy")).toBeVisible({ timeout: 20_000 });
    await openSidebar(page);
    await pageMore(page, "data-dag-kept-pin-here");
    await expect(pinned(page)).toHaveText("Launch, high");
    await openTaskFilter(page);
    await page.locator("[data-dag-tasks-filter]").fill("the");
    await shutTaskFilter(page);
    await expect(changed(page)).toBeVisible();
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.mouse.move(0, 0);
    /* The vault's mark takes its hue from an id that is new every run: one hue, as `surfaces.spec.ts` has it. */
    await page.addStyleTag({ content: ONE_HUE });
    await expect(page).toHaveScreenshot(`kept-view-${theme}.png`);
  });
}
