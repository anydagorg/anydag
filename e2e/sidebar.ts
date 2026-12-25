import { expect, type Page } from "@playwright/test";

/**
 * Dock the sidebar, so its rows are reachable.
 *
 * **The suite starts every check with it put away** — `global-setup.ts` seeds `dag:sidebar=0` —
 * because a column open by default would move the canvas under every spec that measures
 * `.dag-viewport` or aims at a coordinate on it, for a reason none of them is about. So a check that
 * wants a row in it docks it first, which is what this does.
 *
 * Idempotent, and retried as a pair for the reason `openMore` is: a click can land between the press
 * and the column appearing, and the toggle is a toggle — a second click on a docked sidebar would
 * put it away again.
 */
export async function openSidebar(page: Page): Promise<void> {
  await expect(async () => {
    if (await page.locator('[data-dag-sidebar][data-mode="docked"]').isVisible()) return;
    await page.locator("[data-dag-sidebar-toggle]").click({ timeout: 1_000 });
    await expect(page.locator('[data-dag-sidebar][data-mode="docked"]')).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
}

/**
 * Open a file row's own menu in the docked sidebar, and wait for it.
 *
 * **From the row, never from a point on the screen.** The other workers' specs make and remove
 * their `e2e-…` folders at the vault's top level while this one runs. One that sorts above the row
 * moves every row in the tree by one, and at the top of the list nothing is anchored (`anchorTop`,
 * #1014). A right-click aimed at the row then landed on its neighbour. It opened the folder above's
 * menu, which has no Turn into, or turned the task below instead (#966). So the row is focused and
 * `shift+F10` opens its menu, as a keyboard does: the menu is the focused row's, wherever it is drawn.
 */
export async function rowMenu(page: Page, name: string): Promise<void> {
  const row = page.locator(`[data-dag-sidebar-file="${name}"]`);
  const menu = page.locator("[data-dag-sidebar-menu]");
  await expect(row).toBeVisible({ timeout: 15_000 });
  await expect(async () => {
    await row.focus();
    await page.keyboard.press("Shift+F10");
    await expect(menu).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
}

/** The Settings modal's tabs, by the id `src/settings/tabs.ts` gives each. */
export type SettingsTab =
  | "appearance"
  | "ai"
  | "calendar"
  | "quizzes"
  | "providers"
  | "calendars"
  | "vault-general"
  | "vault-files"
  | "tags"
  | "export"
  | "sync"
  | "agent-access"
  | "privacy"
  | "shortcuts"
  | "about";

/**
 * Settings sits at the sidebar's foot, not behind the dock's `⋯`. A modal of tabs, so a check that
 * wants a control names the tab it is on: the modal opens on the tab
 * this browser had open last, which is a fact about the check before this one.
 */
export async function openSettings(page: Page, tab?: SettingsTab): Promise<void> {
  await openVaultMenu(page);
  await page.locator("[data-dag-settings-toggle]").click();
  await expect(page.locator("[data-dag-settings]")).toBeVisible();
  if (tab) await settingsTab(page, tab);
}

/**
 * Open the vault's menu at the sidebar's foot, and wait for it: housekeeping — Settings, Trash, Send
 * feedback and sync's line — is its last rows (#995), so a check that presses one opens it first.
 */
export async function openVaultMenu(page: Page): Promise<void> {
  await openSidebar(page);
  await expect(async () => {
    if (await page.locator("[data-dag-vault-menu]").isVisible()) return;
    await page.locator("[data-dag-sidebar] [data-dag-vault-switcher]").click({ timeout: 1_000 });
    await expect(page.locator("[data-dag-vault-menu]")).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
}

/** Move to one tab of an open Settings modal, and wait for its pane. */
export async function settingsTab(page: Page, tab: SettingsTab): Promise<void> {
  await page.locator(`[data-dag-settings-tab-button="${tab}"]`).click();
  await expect(page.locator(`[data-dag-settings-pane="${tab}"]`)).toBeVisible();
}

/**
 * Make a file from the window row's one *New*, which opens a menu of the six kinds — each
 * with the hook its own row had (`data-dag-sidebar-new-board` and the rest). `top` presses the menu's
 * *Top level* first, for a check that must not depend on which folder the open file is in.
 */
export async function newFile(
  page: Page,
  kind: "board" | "note" | "template" | "task" | "event" | "quiz" | "table",
  { top = false } = {},
): Promise<void> {
  await openSidebar(page);
  await expect(async () => {
    if (!(await page.locator("[data-dag-sidebar-new-menu]").isVisible())) {
      await page.locator("[data-dag-sidebar-new]").click({ timeout: 1_000 });
      await expect(page.locator("[data-dag-sidebar-new-menu]")).toBeVisible({ timeout: 1_000 });
    }
    const where = page.locator("[data-dag-sidebar-new-where]");
    if (top && (await where.getAttribute("data-dag-sidebar-new-where")) !== "")
      await page.locator("[data-dag-sidebar-new-top]").click({ timeout: 1_000 });
    await page.locator(`[data-dag-sidebar-new-${kind}]`).click({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
}
