import { expect, type Page } from "@playwright/test";

/**
 * The page header's popovers (#668): **Filter** on Tasks, and **Display** on every page that has
 * view options. What they hold was on a bar of its own above the page, always in sight; now it is
 * behind one button each, so a spec opens the card before it reaches inside.
 *
 * Each helper is idempotent for `more.ts`'s reason: the button is a toggle, so a second press on an
 * open card would shut it, which is the failure that looks like the helper working and the click
 * missing. The header re-renders with the page, so the press and the card appearing are retried as a
 * pair.
 */
async function openCard(page: Page, button: string, card: string): Promise<void> {
  await expect(async () => {
    if (await page.locator(card).isVisible()) return;
    await page.locator(button).click({ timeout: 1_000 });
    await expect(page.locator(card)).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
}

async function shutCard(page: Page, button: string, card: string): Promise<void> {
  if (await page.locator(card).isVisible()) await page.locator(button).click();
  await expect(page.locator(card)).toHaveCount(0);
}

const FILTER = "[data-dag-tasks-filters]";
const FILTER_CARD = "[data-dag-tasks-filters-card]";

/** Open Tasks' Filter: the words, the fields in use, Add a filter, the tag. */
export async function openTaskFilter(page: Page): Promise<void> {
  await openCard(page, FILTER, FILTER_CARD);
}

/** Shut Tasks' Filter by its button, so the card no longer covers the rows under it. */
export async function shutTaskFilter(page: Page): Promise<void> {
  await shutCard(page, FILTER, FILTER_CARD);
}

/**
 * Narrow the Tasks page to `words` — a test's folder, as a rule — and shut the card again. Not
 * Escape: in the field, Escape empties the words first.
 */
export async function filterTasks(page: Page, words: string): Promise<void> {
  await openTaskFilter(page);
  await page.locator("[data-dag-tasks-filter]").fill(words);
  await shutTaskFilter(page);
}

/** List or Board, from the top of Tasks' Display menu, and the menu shut after. */
export async function tasksLayout(page: Page, layout: "list" | "board"): Promise<void> {
  await expect(async () => {
    if (!(await page.locator("[data-dag-tasks-layout]").first().isVisible())) {
      await page.locator("[data-dag-tasks-display-button]").click({ timeout: 1_000 });
    }
    await page.locator(`[data-dag-tasks-layout="${layout}"]`).click({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  await page.keyboard.press("Escape");
  await expect(page.locator(`[data-dag-tasks="${layout}"]`)).toBeVisible();
}

/**
 * Open a page's Display card, by the hook the page gave it: `data-dag-calendar-show` (its card
 * `data-dag-calendar-show-menu`) or `data-dag-graph-display` (its card `data-dag-graph-panel`).
 */
export async function openDisplay(page: Page, button: string, card: string): Promise<void> {
  await openCard(page, `[${button}]`, `[${card}]`);
}

/** Shut it again, by its button. */
export async function shutDisplay(page: Page, button: string, card: string): Promise<void> {
  await shutCard(page, `[${button}]`, `[${card}]`);
}
