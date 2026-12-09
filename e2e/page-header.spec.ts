import fs from "node:fs";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Locator, type Page } from "./fixture";
import { suiteVault } from "./vault";

/**
 * A table, an attachment and the Assistant with the page's controls (#680, decisions 2.4 and 5.0;
 * #1150, decision 3.5): above each there is the window row and no bar of the page's own — a table's
 * controls are the end of its facts line, a file's and a chat's a corner over the column — the
 * controls never leave their box at any width, and each is reached by the keyboard and ringed.
 *
 * Every file lives in a folder of this check's own, cleaned up by name.
 */

/* AI is off by default (#1066): these checks use it. */
test.use({ ai: true });

let folder = "";
const name = (file: string) => `${folder}/${file}`;

test.beforeEach(async ({ page }, info) => {
  folder = `e2e-pageheader-${info.testId.toLowerCase().replace(/[^a-z0-9]+/g, "")}`;
  fs.mkdirSync(path.join(BOARDS, folder), { recursive: true });
  fs.writeFileSync(
    path.join(BOARDS, folder, "stock.table.md"),
    "---\ntitle: Stock\n---\n\n## Stock {#stock}\n\n| Item {#item} |\n| --- |\n| Nails {#r1aaaa} |\n",
  );
  fs.writeFileSync(path.join(BOARDS, folder, "words.txt"), "A few words.\n");
  const vault = await suiteVault(page.request);
  await expect
    .poll(
      async () => {
        const body = (await (await page.request.get("/__board/list", { params: { vault } })).json()) as { tables: string[] };
        return body.tables.includes(name("stock"));
      },
      { timeout: 10_000 },
    )
    .toBe(true);
});
test.afterEach(() => {
  if (folder) fs.rmSync(path.join(BOARDS, folder), { recursive: true, force: true });
  folder = "";
});

const header = (page: Page) => page.locator("[data-dag-pageheader]");

/** The focused element's ring: a `box-shadow` in the accent, on it or on the list row it names. */
function ringed(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const probe = document.createElement("span");
    probe.style.color = "var(--dag-color-accent)";
    document.body.append(probe);
    const accent = getComputedStyle(probe).color;
    probe.remove();
    const el = document.activeElement as HTMLElement | null;
    if (!el?.matches(":focus-visible")) return false;
    const worn = el.matches(".dag-listrow__main") ? el.closest(".dag-listrow")! : el;
    return getComputedStyle(worn).boxShadow.includes(accent);
  });
}

/** Focus a control as the keyboard would, and see it wear the ring. */
async function reach(page: Page, control: Locator): Promise<void> {
  await control.focus();
  await expect.poll(() => ringed(page)).toBe(true);
}

/**
 * What a page drew as a top bar of its own: a strip right under the window row, nearly as wide as
 * the page, holding a control and ruled off at its foot. There is no page header above it since #1150.
 */
function ownBars(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const frame = document.querySelector(".dag-docs__page:not([data-dag-docs-away])");
    const app = (frame ?? document).querySelector(".dag-app")!;
    const under = document.querySelector("[data-dag-windowrow]")!.getBoundingClientRect();
    const wide = app.getBoundingClientRect().width;
    return Array.from(app.querySelectorAll<HTMLElement>("*"))
      .filter((el) => {
        const r = el.getBoundingClientRect();
        if (Math.abs(r.top - under.bottom) > 1 || r.width < wide * 0.9 || r.height < 20 || r.height > 64) return false;
        return parseFloat(getComputedStyle(el).borderBottomWidth) > 0 && !!el.querySelector("button, input, select");
      })
      .map((el) => el.className);
  });
}

/** Whether any of the page's controls hangs out of their box: the corner, or the head. */
function spills(page: Page): Promise<boolean> {
  return header(page).evaluate((bar) => {
    const box = bar.getBoundingClientRect();
    return Array.from(bar.querySelectorAll<HTMLElement>("button, input"))
      .filter((el) => el.offsetParent !== null)
      .some((el) => {
        const r = el.getBoundingClientRect();
        return r.left < box.left - 0.5 || r.right > box.right + 0.5 || r.bottom > box.bottom + 0.5;
      });
  });
}

test("a table, an attachment and the Assistant draw no bar of their own, at 1440, 1024 and 390px", async ({ page }) => {
  const pages = [
    { url: `/?table=${name("stock")}`, here: "[data-dag-grid-wrap]" },
    { url: `/?file=${name("words.txt")}`, here: "[data-dag-file-ready]" },
    { url: "/?chat=new", here: "[data-dag-chat-welcome]" },
  ];
  for (const width of [1440, 1024, 390]) {
    await page.setViewportSize({ width, height: 800 });
    for (const { url, here } of pages) {
      await page.goto(url);
      await expect(page.locator(here).first()).toBeVisible({ timeout: 15_000 });
      await expect(header(page)).toHaveCount(1);
      expect(await ownBars(page), `${url} at ${width}`).toEqual([]);
      await expect.poll(() => spills(page), { message: `${url} at ${width}` }).toBe(false);
    }
  }
});

test("a table's Display and New row are reached by the keyboard, ring and all", async ({ page }) => {
  await page.goto(`/?table=${name("stock")}`);
  await expect(page.locator("[data-dag-grid-wrap]")).toBeVisible({ timeout: 15_000 });
  const display = header(page).locator("[data-dag-display]");
  await reach(page, display);
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-dag-tablepage-sort-add]")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(display).toHaveAccessibleName("Display, 1 on");
  await page.keyboard.press("Escape");
  await expect(display).toBeFocused();

  await reach(page, header(page).locator("[data-dag-tablepage-new-row]"));
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-dag-tablepage-count]")).toHaveText("2 rows");
});

test("an attachment is in the reading column, and one that has gone says so in the state form", async ({ page }) => {
  await page.goto(`/?file=${name("words.txt")}`);
  await expect(page.locator("[data-dag-file-ready]")).toBeVisible({ timeout: 15_000 });
  expect((await page.locator(".dag-file__body").boundingBox())!.width).toBeLessThanOrEqual(650);
  await reach(page, page.locator("[data-dag-file-save]"));

  await page.goto(`/?file=${name("gone.txt")}`);
  const missing = page.locator("[data-dag-file-missing]");
  await expect(missing.getByRole("heading", { name: "This file is not here any more" })).toBeVisible({ timeout: 15_000 });
  expect(await ownBars(page)).toEqual([]);
});

test("the Assistant's Chats and New chat are in its corner, by the keyboard, and a chat that is not here says so", async ({
  page,
}) => {
  await page.goto("/?chat=c0000000000");
  await expect(page.locator("[data-dag-chat-missing]").getByRole("heading", { name: "This chat is not here" })).toBeVisible({
    timeout: 15_000,
  });
  const chats = header(page).locator("[data-dag-chat-chats]");
  await reach(page, chats);
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-dag-chat-history]")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(chats).toBeFocused();
  await reach(page, header(page).locator("[data-dag-chat-new]"));
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/chat=new/);
  await expect(page.locator("[data-dag-chat-input]")).toBeVisible();
});
