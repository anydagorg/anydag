import { expect, type Locator, type Page } from "./fixture";

/**
 * The property line under a note's title (#679): a file's key properties as words, each a control.
 * A word chosen from a list opens Details' own menu; a typed one — an event's *when* and *where*, a
 * file's tags — opens a card under it holding Details' own controls, which is where a check finds
 * them while Details is shut.
 */

/** A task's value in its sheet under the title (#1167), by its property: `status`, `priority`, `project`, `week`, `day`, `due`, `number`… */
export const sheetValue = (page: Page, property: string): Locator =>
  page.locator(`.dag-note-view [data-dag-tasksheet] [data-dag-taskbar-${property}]`);

/** Show every line of a task's sheet, unless it shows them already. */
export async function sheetAll(page: Page): Promise<void> {
  const more = page.locator(".dag-note-view [data-dag-tasksheet-more]");
  if ((await more.getAttribute("aria-expanded")) !== "true") await more.click();
  await expect(page.locator('.dag-note-view [data-dag-tasksheet="all"]')).toBeVisible();
}

/** A word on the line, by its property: `priority`, `project`, `when`, `where`, `target`… (a task's are its sheet, {@link sheetValue}). */
export const lineWord = (page: Page, property: string): Locator => page.locator(`.dag-note-view [data-dag-fileline-${property}]`);

/** Press a typed word, unless its card is open already, and return the card. `tag` names the tag word to press (the first, unsaid). */
export async function lineCard(page: Page, which: "when" | "where" | "tags", tag?: string): Promise<Locator> {
  const word =
    which === "tags"
      ? page
          .locator(
            tag === undefined ? ".dag-note-view [data-dag-fileline-tag]" : `.dag-note-view [data-dag-fileline-tag="${tag}"]`,
          )
          .first()
      : lineWord(page, which);
  const card = page.locator(`[data-dag-fileline-card="${which}"]`);
  /* Open already: a second press would shut it. */
  if (await card.isVisible()) return card;
  await word.click();
  await expect(card).toBeVisible();
  return card;
}
