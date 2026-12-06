import { expect, type Locator, type Page } from "./fixture";

/**
 * The card a press on a thing of the calendar opens (#745), and the page it opens on *Open*.
 * A press no longer opens the file: it opens `[data-dag-calcard]` beside the thing, and the page is
 * one more press (or Enter, which the card puts on *Open* as it opens).
 */

/** The card on the page. */
export const card = (page: Page): Locator => page.locator("[data-dag-calcard]");

/** Press `thing` with the pointer and return the card that opens. */
export async function pressForCard(page: Page, thing: Locator): Promise<Locator> {
  await thing.click();
  await expect(card(page)).toBeVisible();
  return card(page);
}

/** The card is open: open its page, in the tab in front. */
export async function openFromCard(page: Page): Promise<void> {
  await expect(card(page)).toBeVisible();
  await card(page).locator("[data-dag-calcard-open]").click();
  await expect(card(page)).toHaveCount(0);
}

/** Press `thing` and then *Open*: what a press used to do. */
export async function pressToOpen(page: Page, thing: Locator): Promise<void> {
  await pressForCard(page, thing);
  await openFromCard(page);
}

/** Type a time into a time field and leave it: it is written when it is left, never a keystroke at a time. */
export async function typeTime(field: Locator, time: string): Promise<void> {
  await field.fill(time);
  await field.press("Enter");
}

/**
 * Pick `day` (`YYYY-MM-DD`) on a date word, the app's way: the word opens the date menu, *Pick a
 * date…* opens a month under it, and a day of it is pressed. No browser date field draws it (#745).
 */
export async function pickDay(page: Page, word: Locator, day: string): Promise<void> {
  await word.click();
  await page.locator('[data-dag-task-menu-due="pick"]').click();
  const month = page.locator(".dag-datepick");
  await expect(month).toBeVisible();
  const cell = month.locator(`[data-dag-cal-jump-day="${day}"]:not([data-out])`);
  const from = (await word.getAttribute("data-value")) ?? day;
  const step = month.locator(day >= from ? "[data-dag-cal-jump-next]" : "[data-dag-cal-jump-prev]");
  for (let i = 0; i < 240 && (await cell.count()) === 0; i++) await step.click();
  await cell.click();
  await expect(month).toHaveCount(0);
}
