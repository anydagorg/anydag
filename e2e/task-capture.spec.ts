import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, type Page, test } from "./fixture";
import { openSidebar } from "./sidebar";

/**
 * **A task from anywhere** (#730, decision T6.1): `Ctrl/⌘+K`, the task's title, `Ctrl/⌘+Enter` — or
 * the *New task* row — makes a task in Inbox and closes the field, from a note, a board and the
 * calendar, with the focus back where it was. `Enter` alone still opens what is listed.
 *
 * A vault of its own per test, as `find-run.spec.ts` makes one: the count beside Inbox and the first
 * number the vault gives are about every task in it.
 */

const FILES: Record<string, string> = {
  "Field notes.md": "---\ntitle: Field notes\n---\nAsk about the printer\n",
  "Plan.board.md": "---\ntitle: Plan\n---\n\n```md {#a x=0 y=0 w=320}\nA\n```\n",
};

let ws = "";
let root = "";
let parent = "";

test.beforeEach(async ({ request }) => {
  parent = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-e2e-capture-"));
  const r = await request.post("/api/vaults/create", { data: { parent, name: "Caught" } });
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

const find = (page: Page) => page.locator("[data-dag-find]");
const input = (page: Page) => page.locator("[data-dag-find-input]");
const badge = (page: Page) => page.locator("[data-dag-sidebar-inbox-open]");

/** `Ctrl/⌘+K`, and the field with the caret in it: it is a chunk of its own, so the first open waits for it. */
async function openField(page: Page): Promise<void> {
  await page.keyboard.press("Control+k");
  await expect(input(page)).toBeFocused();
}

/** The files of the vault's tasks folder, which the first task in it makes. */
const tasks = (): string[] => {
  const at = path.join(root, "Tasks");
  return fs.existsSync(at) ? fs.readdirSync(at).sort() : [];
};

/** The text of the task called `title`, once it is on the disk. */
async function taskText(title: string): Promise<string> {
  const file = () => tasks().find((f) => f === `${title}.md` || f === `${title}.note.md`);
  await expect.poll(file).toBeDefined();
  return fs.readFileSync(path.join(root, "Tasks", file()!), "utf8");
}

/** The note, with the caret at the end of its one line and the sidebar docked, so Inbox shows. */
async function onNote(page: Page) {
  await page.goto(`/?note=${encodeURIComponent("Field notes")}&vault=${ws}`);
  await expect(page.locator("[data-dag-note-view]")).toBeVisible({ timeout: 20_000 });
  await openSidebar(page);
  const line = page.locator(".bn-editor").getByText("Ask about the printer");
  await line.click();
  /* The editor writes its own selection back 20ms after it takes the focus: `End` before that is undone. */
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 50)));
  await page.keyboard.press("End");
  await expect.poll(() => caret(page)).toBe("Ask about the printer".length);
  return page.locator(".bn-editor");
}

/** How far into its text the caret is. */
const caret = (page: Page) => page.evaluate(() => getSelection()?.anchorOffset);

test("from a note, Ctrl+K, the title and Ctrl+Enter make a task in Inbox, and the caret is where it was", {
  tag: "@smoke",
}, async ({ page }) => {
  const editor = await onNote(page);
  await expect(page.locator("[data-dag-sidebar-inbox]")).toBeVisible();
  await expect(badge(page)).toHaveCount(0);

  /* The create is held at the door: the count beside Inbox must not wait for it. */
  let letThrough = () => {};
  const held = new Promise<void>((resolve) => {
    letThrough = resolve;
  });
  await page.route("**/__board/create*", async (route) => {
    await held;
    await route.continue();
  });

  await openField(page);
  await page.keyboard.type("Call the printer");
  await page.keyboard.press("Control+Enter");
  await expect(find(page)).toHaveCount(0);
  await expect(badge(page)).toHaveAttribute("data-dag-sidebar-inbox-open", "1");
  expect(tasks()).toEqual([]);
  letThrough();

  const text = await taskText("Call the printer");
  expect(text).toContain("kind: task\n");
  expect(text).toContain("state: inbox\n");
  expect(text).not.toContain("week:");
  expect(tasks()).toHaveLength(1);

  /* Said with its number, nothing opened, and what is typed next goes where the caret was. */
  const toast = page.locator("[data-dag-caught]");
  await expect(toast).toContainText("Task #1 in Inbox: Call the printer");
  await expect(page).toHaveURL(/note=Field/);
  await expect(editor).toBeFocused();
  /* The editor puts its caret back a moment after the focus. */
  await expect.poll(() => caret(page)).toBe("Ask about the printer".length);
  await page.keyboard.type(" today");
  await expect.poll(() => fs.readFileSync(path.join(root, "Field notes.md"), "utf8")).toContain("Ask about the printer today");
  await expect(badge(page)).toHaveAttribute("data-dag-sidebar-inbox-open", "1");

  /* *Open* by the keyboard, with a ring that shows; the focus on it holds the toast. */
  const open = toast.locator("[data-dag-caught-open]");
  const ring = () => open.evaluate((el) => `${getComputedStyle(el).outline} ${getComputedStyle(el).boxShadow}`);
  const resting = await ring();
  await open.focus();
  await expect.poll(ring).not.toBe(resting);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/note=Tasks(%2F|\/)Call/);
  await expect(page.locator("[data-dag-caught]")).toHaveCount(0);
});

test("from a board, choosing New task in the list makes the task from what was typed", async ({ page }) => {
  await page.goto(`/?board=Plan&vault=${ws}`);
  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
  const viewport = page.locator(".dag-viewport");
  await viewport.focus();
  await openField(page);

  /* Nothing typed: nothing to make. */
  const row = page.locator("[data-dag-find-new-task]");
  await expect(row).toHaveCount(0);
  await page.keyboard.type("Order more toner");
  /* As it is drawn: the space is kept inside the button, which is a flex box. */
  await expect(row).toHaveText("New task: Order more toner", { useInnerText: true });
  await expect(find(page).locator(".dag-listrow", { has: row }).locator("kbd")).toHaveText(["Ctrl", "Enter"]);
  await expect(find(page).locator("[data-dag-find-row]").last()).toHaveAttribute("data-dag-find-search", "");

  /* By the keyboard: the arrows reach it, one above Search, and the ring shows on it. */
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("End");
  await page.keyboard.press("ArrowUp");
  await expect(row).toBeFocused();
  expect(
    await find(page)
      .locator(".dag-listrow", { has: row })
      .evaluate((el) => getComputedStyle(el).boxShadow),
  ).not.toBe("none");
  await page.keyboard.press("Enter");

  await expect(find(page)).toHaveCount(0);
  expect(await taskText("Order more toner")).toContain("state: inbox\n");
  await expect(page.locator("[data-dag-caught]")).toContainText("Task #1 in Inbox: Order more toner");
  await expect(viewport).toBeFocused();
  await expect(page).toHaveURL(/board=Plan/);

  /* And the pointer's way to the same row. */
  await openField(page);
  await page.keyboard.type("Book the room");
  await row.click();
  await expect(find(page)).toHaveCount(0);
  expect(await taskText("Book the room")).toContain("state: inbox\n");
});

test("from the calendar the chord makes one, and Enter alone opens what is listed and makes nothing", async ({ page }) => {
  await page.goto(`/?calendar=1&vault=${ws}`);
  /* The calendar's own header: until its code is here a plain one stands in its place, and goes. */
  const header = page.locator("[data-dag-calendar-title]");
  await expect(header).toBeVisible({ timeout: 20_000 });
  await header.focus();
  await openField(page);
  await page.keyboard.type("Water the plants");
  await page.keyboard.press("Control+Enter");
  await expect(find(page)).toHaveCount(0);
  expect(await taskText("Water the plants")).toContain("state: inbox\n");
  await expect(header).toBeFocused();
  await expect(page).toHaveURL(/calendar=/);

  /* Enter alone: what is listed is opened, and no task is made. */
  await openField(page);
  await page.keyboard.type("Field notes");
  await expect(page.locator('[data-dag-find-file="Field notes"]')).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/note=Field/);
  expect(tasks()).toHaveLength(1);

  /* And with nothing of the name, Enter is Search's, as before. */
  await openField(page);
  await page.keyboard.type("zzz nothing is called this");
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-dag-search-page]")).toBeVisible();
  expect(tasks()).toHaveLength(1);
});

test("locked, New task says read only and nothing is made", async ({ page }) => {
  await page.goto(`/?note=${encodeURIComponent("Field notes")}&vault=${ws}`);
  await expect(page.locator("[data-dag-note-view]")).toBeVisible({ timeout: 20_000 });
  await page.keyboard.press("Control+Shift+L");
  await expect(page.locator("html[data-dag-locked]")).toHaveCount(1);
  await openField(page);
  await page.keyboard.type("Never made");
  const row = find(page).locator(".dag-listrow", { has: page.locator("[data-dag-find-new-task]") });
  await expect(row.locator("[data-dag-listrow-refused]")).toHaveText("Read only");
  await page.keyboard.press("Control+Enter");
  await expect(find(page)).toBeVisible();
  await expect(input(page)).toHaveValue("Never made");
  expect(tasks()).toEqual([]);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+Shift+L");
});

test("at 390px the New task row fits, a finger's height", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/?note=${encodeURIComponent("Field notes")}&vault=${ws}`);
  await expect(page.locator("[data-dag-note-view]")).toBeVisible({ timeout: 20_000 });
  await openField(page);
  await page.keyboard.type("A very long thought about the printer that will not fit on one line of a phone");
  const row = find(page).locator(".dag-listrow", { has: page.locator("[data-dag-find-new-task]") });
  const box = (await row.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  expect(await page.locator(".dag-find").evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.locator("[data-dag-find-new-task]").click();
  await expect(find(page)).toHaveCount(0);
  const toast = page.locator("[data-dag-caught]");
  await expect(toast).toBeVisible();
  const said = (await toast.boundingBox())!;
  expect(said.x + said.width).toBeLessThanOrEqual(390);
});
