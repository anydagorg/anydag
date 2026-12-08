import type { Page } from "@playwright/test";

import { clickOnHover } from "./hover";
import { openSidebar } from "./sidebar";

/**
 * A file open on a page, renamed or moved from the sidebar (#607 for a note, #1065 for a quiz and a
 * table): what the page held must reach the file where it is now, and nothing reach the old name.
 * These are the pieces each kind's spec builds that check from.
 */

/** Every `put` the page sends, by the name it is sent to, beside the moves, in the order sent. */
export function writesOf(page: Page): string[] {
  const seen: string[] = [];
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (url.pathname === "/__board/put") seen.push(`put ${url.searchParams.get("name")}`);
    else if (/^\/__board\/(rename|retitle|mvdir)$/.test(url.pathname)) seen.push("move");
  });
  return seen;
}

/** Rename a row of the sidebar from its `⋯`: a file's, or a folder's. */
export async function renameRow(page: Page, row: string, more: string, to: string) {
  await openSidebar(page);
  await clickOnHover(page, row, `[data-dag-sidebar-more="${more}"]`);
  await page.locator('[data-dag-sidebar-menu-item="rename"]').click();
  await page.locator("[data-dag-sidebar-name]").fill(to);
  await page.keyboard.press("Enter");
}

/** Hold the first `put` unanswered; resolves once it is out, with what lets it go. */
export async function holdFirstPut(page: Page): Promise<{ sent: Promise<void>; release(): void }> {
  let release = () => {};
  const held = new Promise<void>((ok) => (release = ok));
  let arrived = () => {};
  const sent = new Promise<void>((ok) => (arrived = ok));
  let puts = 0;
  await page.route("**/__board/put?*", async (route) => {
    if (puts++ === 0) {
      arrived();
      await held;
    }
    await route.fallback();
  });
  return { sent, release };
}
