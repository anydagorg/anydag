import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, type Page, test } from "./fixture";
import { openSidebar } from "./sidebar";

/**
 * **Find and run** (#676, decision 2.2): one field for files and places, commands and passages, with
 * a last row that opens Search.
 *
 * The vault is the design audit's (`docs/design-refresh/01-audit/capture.js`), the one the issue's
 * acceptance names: typing `exp` there shows the task *Fix the export*, the export command and the
 * passage in *Field notes*. A vault of its own per worker, as `surfaces.spec.ts` makes one, so the
 * suite's shared vault cannot add a name or a passage under it.
 */

const NOTE = `---
tags: [launch, writing]
---
Five customers interviewed this week. What they asked for, in order: an export that keeps the
links, a dark theme, and [[Launch plan]] shared read-only.

## What to do with it

- Write the copy before the review.
- Ask [[Interview customers]] for two more names.

> The export came up in every interview.
`;

const PLAN = `---
title: Launch plan
---

\`\`\`flow {#steps x=0 y=0}
step 01 "Draft the copy" "docs · v2"
decision 02 "Approved?"
step 03 "Ship it" "beta · 14th" done
01 --> 02
02 --> 03 "yes"
\`\`\`

\`\`\`md {#why x=0 y=260 w=360}
**Why now.** The beta closes on the 14th, and the copy is the last thing open.
\`\`\`
`;

const FILES: Record<string, string> = {
  "Launch plan.board.md": PLAN,
  "Field notes.md": NOTE,
  "Fix the export.md": "---\nkind: task\nstate: todo\ndue: 2031-03-09\npriority: high\n---\n# Fix the export\n",
  "Renew the domain.md": "---\nkind: task\nstate: todo\ndue: 2031-03-20\n---\n# Renew the domain\n",
  "launch/Launch.md": "---\nproject: active\nhue: teal\n---\n# Launch\n\nThe spring release.\n",
  "launch/Write the copy.md": "---\nkind: task\nstate: todo\n---\n# Write the copy\n",
};

let ws = "";
let parent = "";

test.beforeAll(async ({ request }) => {
  parent = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-e2e-find-"));
  const r = await request.post("/api/vaults/create", { data: { parent, name: "Audit" } });
  expect(r.ok(), await r.text()).toBe(true);
  const v = ((await r.json()) as { vault: { id: string; path: string } }).vault;
  ws = v.id;
  for (const [file, text] of Object.entries(FILES)) {
    const at = path.join(v.path, file);
    fs.mkdirSync(path.dirname(at), { recursive: true });
    fs.writeFileSync(at, text);
  }
  /* Creating a vault makes it the server's default; the suite's own goes back at once. */
  await request.post("/api/vaults/open", { data: { path: BOARDS } });
});

test.afterAll(async ({ request }) => {
  if (ws) await request.post("/api/vaults/close", { data: { id: ws, forget: true } }).catch(() => undefined);
  /* Only the temp folder this worker made, named in full. */
  if (parent.startsWith(os.tmpdir()) && parent.length > os.tmpdir().length + 1)
    fs.rmSync(parent, { recursive: true, force: true });
});

async function onBoard(page: Page): Promise<void> {
  await page.goto(`/?board=${encodeURIComponent("Launch plan")}&vault=${ws}`);
  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
}

/**
 * The sidebar head's Find and run icon: the field, with the caret in it. The suite starts with the sidebar put
 * away (`global-setup.ts`), so it is docked first unless its row is already showing (a phone's sheet).
 */
async function openField(page: Page) {
  const row = page.locator("[data-dag-sidebar-search]");
  if (!(await row.isVisible())) await openSidebar(page);
  await row.click();
  const input = page.locator("[data-dag-find-input]");
  await expect(input).toBeFocused();
  return input;
}

test("with exp typed it shows the task, the export command and the passage in Field notes", { tag: "@smoke" }, async ({
  page,
}) => {
  await onBoard(page);
  const input = await openField(page);
  await input.pressSequentially("exp");
  const field = page.locator("[data-dag-find]");

  /* Files and places: the task, said as one. */
  const task = field.locator('[data-dag-find-file="Fix the export"]');
  await expect(task).toBeVisible();
  /* `has` is read inside each row, so it is the bare hook, not one scoped to the field. */
  await expect(field.locator(".dag-listrow", { has: page.locator('[data-dag-find-file="Fix the export"]') })).toContainText(
    "task",
  );
  /* Commands: the board's own export, the corner's. */
  await expect(field.locator('[data-dag-find-command="export-svg"]')).toHaveText("Export board as SVG");
  /* In the text: the server's passage, its word marked. */
  const passage = field.locator('[data-dag-find-hit="Field notes"]').first();
  await expect(passage).toBeVisible({ timeout: 15_000 });
  await expect(
    field
      .locator(".dag-listrow", { has: page.locator('[data-dag-find-hit="Field notes"]') })
      .locator("mark")
      .first(),
  ).toHaveText(/export/i);

  /* The three labels, in that order, and the last row after them. */
  await expect(field.locator(".dag-find__label")).toHaveText(["Files and places", "Commands", "In the text"]);
  await expect(field.locator("[data-dag-find-row]").last()).toHaveAttribute("data-dag-find-search", "");
  await expect(field.locator("[data-dag-find-search]")).toHaveText("Search the vault for “exp”");
});

test("every row is reached by the arrow keys, and Enter runs the one with the focus", async ({ page }) => {
  await onBoard(page);
  const input = await openField(page);
  await input.pressSequentially("exp");
  const field = page.locator("[data-dag-find]");
  await expect(field.locator('[data-dag-find-hit="Field notes"]').first()).toBeVisible({ timeout: 15_000 });

  const rows = field.locator("[data-dag-find-row]");
  const count = await rows.count();
  expect(count).toBeGreaterThanOrEqual(5);
  for (let i = 0; i < count; i++) {
    await page.keyboard.press("ArrowDown");
    await expect(rows.nth(i)).toBeFocused();
    /* The one ring, on the row (the list row's), shows for the keyboard. */
    const ring = await field
      .locator(".dag-listrow")
      .nth(i)
      .evaluate((el) => getComputedStyle(el).boxShadow);
    expect(ring).not.toBe("none");
  }
  /* Down past the last stays there; up from the first is the field again. */
  await page.keyboard.press("ArrowDown");
  await expect(rows.last()).toBeFocused();
  await page.keyboard.press("Home");
  await expect(rows.first()).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(input).toBeFocused();

  /* A letter typed on a row goes into the field. */
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("o");
  await expect(input).toBeFocused();
  await expect(input).toHaveValue("expo");

  /* Enter on a passage opens its document where the words are. */
  await expect(field.locator('[data-dag-find-hit="Field notes"]').first()).toBeVisible({ timeout: 15_000 });
  await field.locator('[data-dag-find-hit="Field notes"]').first().focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/note=Field/);
  await expect(page.locator("[data-dag-find]")).toHaveCount(0);
});

test("Enter in the field runs the first row: a command does what its chord does", async ({ page }) => {
  await onBoard(page);
  const input = await openField(page);
  await input.fill("hand tool");
  await expect(page.locator('[data-dag-find-command="board:hand"]')).toBeVisible();
  await input.press("Enter");
  await expect(page.locator("[data-dag-find]")).toHaveCount(0);
  await expect(page.getByRole("radio", { name: /^Hand/ })).toHaveAttribute("aria-checked", "true");
});

test("Settings and Keyboard shortcuts open by name, on the pane each means", async ({ page }) => {
  await onBoard(page);
  await (await openField(page)).fill("keyboard shortcuts");
  await page.locator('[data-dag-find-command="app:shortcuts"]').click();
  await expect(page.locator('[data-dag-settings-pane="shortcuts"]')).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-dag-settings]")).toHaveCount(0);

  /* Settings by its own name opens where it was left. */
  await (await openField(page)).fill("settings");
  await page.locator('[data-dag-find-command="app:settings"]').click();
  await expect(page.locator('[data-dag-settings-pane="shortcuts"]')).toBeVisible();
});

test("with nothing typed it shows the recent files, not the vault", async ({ page }) => {
  await page.goto(`/?note=${encodeURIComponent("Field notes")}&vault=${ws}`);
  await expect(page.locator("[data-dag-note-view]")).toBeVisible();
  await onBoard(page);
  await openField(page);
  const field = page.locator("[data-dag-find]");
  await expect(field.locator('[data-dag-find-recent="Field notes"]')).toBeVisible();
  await expect(field.locator(".dag-find__label")).toHaveText(["Recent"]);
  /* No tree: the files nobody opened here are not listed. */
  await expect(field.locator('[data-dag-find-recent="Renew the domain"]')).toHaveCount(0);
  await expect(field.locator("[data-dag-browser-line], [data-dag-folder]")).toHaveCount(0);
  await expect(field.locator("[data-dag-find-search]")).toHaveText("Search the vault");
});

test("its last row opens Search with what was typed, and space O keeps opening the field", async ({ page }) => {
  await onBoard(page);
  await page.locator(".dag-viewport").click({ position: { x: 20, y: 20 } });
  await page.keyboard.press("Space");
  await page.keyboard.press("o");
  const input = page.locator("[data-dag-find-input]");
  await expect(input).toBeFocused();
  await input.fill("field");
  await page.locator("[data-dag-find-search]").click();
  await expect(page.locator("[data-dag-find]")).toHaveCount(0);
  await expect(page.locator("[data-dag-search-page]")).toBeVisible();
  await expect(page.locator("[data-dag-search-input]")).toHaveValue("field");
  await expect(page.locator('[data-dag-note="Field notes"]')).toBeVisible();
});

test("at 390px the field fits the window", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/?note=${encodeURIComponent("Field notes")}&vault=${ws}`);
  await expect(page.locator("[data-dag-note-view]")).toBeVisible();
  /* The sidebar is a sheet on a phone: its toggle brings it up, and its Find and run icon is there. */
  await page.locator("[data-dag-sidebar-toggle]").click();
  await expect(page.locator("[data-dag-sidebar-search]")).toBeVisible();
  const input = await openField(page);
  await input.pressSequentially("exp");
  const field = page.locator(".dag-find");
  await expect(page.locator('[data-dag-find-hit="Field notes"]').first()).toBeVisible({ timeout: 15_000 });
  const box = await field.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  expect(await field.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  /* A row is a finger's height. */
  const row = await page.locator(".dag-find__row").first().boundingBox();
  expect(row!.height).toBeGreaterThanOrEqual(44);
});
