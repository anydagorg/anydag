import { expect, test } from "./fixture";
import { openSidebar } from "./sidebar";

/**
 * With a page that is not a place in front, no place row is current (#858, decisions 2.0 and 7.1).
 *
 * Search and the Assistant are pages with no row in the sidebar's places, so `aria-current` on
 * Home under them said where the person was, wrongly. Back to a place makes that place current.
 */

/* AI is off by default (#1066): these checks use it. */
test.use({ ai: true });

const places = (page: import("@playwright/test").Page) => page.locator("[data-dag-sidebar-place]");
const current = (page: import("@playwright/test").Page) => page.locator("[data-dag-sidebar-place][aria-current]");

test("with Search open no place row is current, and Back makes Home current again", { tag: "@smoke" }, async ({ page }) => {
  await page.goto("/");
  await openSidebar(page);
  await expect(page.locator('[data-dag-sidebar-place="home"]')).toHaveAttribute("aria-current", "page");

  await page.goto("/?search=export");
  await openSidebar(page);
  await expect(page.locator("[data-dag-search-page]")).toBeVisible();
  await expect(places(page).first()).toBeVisible();
  await expect(current(page)).toHaveCount(0);

  await page.goBack();
  await expect(page.locator('[data-dag-sidebar-place="home"]')).toHaveAttribute("aria-current", "page");
});

test("with the Assistant page open no place row is current", async ({ page }) => {
  await page.goto("/?chat=new");
  await openSidebar(page);
  await expect(places(page).first()).toBeVisible();
  await expect(current(page)).toHaveCount(0);
});
