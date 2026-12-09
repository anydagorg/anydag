import fs from "node:fs";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";
import { openSidebar } from "./sidebar";

/**
 * **The accent means act** (#683, decisions 7.0 and 7.1 of the design refresh): the accent is on
 * what can be acted on and what the keyboard is on — the primary action, the focus ring, a selected
 * row's outline, tick and tint, a drop target and a link. Where you are is grey and weight: the
 * current row on a strip is `card` with the heavy weight, the current tab is `paper`, and a
 * segmented switch's chosen view is `paper200`; a row under the pointer is `paper200` on a strip and
 * `paper100` on the page. Current is grey and weight; selected is accent. A toggle is a setting,
 * not the segmented switch, so its on state keeps #666's accent fill.
 *
 * Read from computed styles, because the point is the role each surface wears rather than the exact
 * value: every check compares against the theme's own `--dag-color-*`, so it holds in Paper, Paper
 * Dark and Neutral alike. The pictures are `surfaces.spec.ts`'s and `settings.spec.ts`'s.
 */

const BOARD = `---
title: Colour roles
---

\`\`\`md {#a x=0 y=0 w=320}
Colour.
\`\`\`
`;

let name = "";
let file = "";
test.beforeEach(({}, info) => {
  name = `e2e-colour-${info.testId}`;
  file = path.join(BOARDS, `${name}.board.md`);
  fs.writeFileSync(file, BOARD);
});
test.afterEach(() => {
  fs.rmSync(file, { force: true });
});

/** A theme token's computed value, resolved on the page, so it is the value the surface wears. */
async function token(page: Page, name: string, property: "background-color" | "color" = "background-color"): Promise<string> {
  return page.evaluate(
    ([variable, prop]) => {
      const probe = document.createElement("span");
      probe.style.setProperty(prop, `var(${variable})`);
      document.body.append(probe);
      const value = getComputedStyle(probe).getPropertyValue(prop);
      probe.remove();
      return value;
    },
    [name, property],
  );
}

async function openBoard(page: Page, theme: string): Promise<void> {
  await page.goto(`/?theme=${theme}&board=${encodeURIComponent(name)}`);
  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
  await page.evaluate(() => document.fonts.ready);
  await openSidebar(page);
}

test("the current row and the current tab keep their roles at 1440 and 1024", async ({ page }) => {
  /* The window's two desktop widths (#683's acceptance). The roles are width-independent; this
     holds that no breakpoint puts the accent back on where you are. */
  for (const width of [1440, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/?theme=paper&board=${encodeURIComponent(name)}`);
    await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
    await openSidebar(page);
    const current = page.locator(".dag-sidebar__row--on").first();
    await expect(current).toBeVisible();
    expect(await current.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(await token(page, "--dag-color-card"));
    expect(await current.evaluate((el) => getComputedStyle(el).fontWeight)).toBe("600");
    const tab = page.locator('[data-dag-doctab][aria-selected="true"]');
    await expect(tab).toBeVisible();
    expect(await tab.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(await token(page, "--dag-color-paper"));
    expect(await tab.evaluate((el) => getComputedStyle(el).boxShadow)).not.toContain(
      await token(page, "--dag-color-accent", "color"),
    );
  }
});

for (const theme of ["paper", "paper-dark", "neutral"]) {
  test(`current is grey and weight, the accent is for what acts · ${theme}`, async ({ page }) => {
    await openBoard(page, theme);

    /* The open file comes forward to the raised surface and the heavy weight. */
    const current = page.locator(".dag-sidebar__row--on").first();
    await expect(current).toBeVisible();
    expect(await current.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(await token(page, "--dag-color-card"));
    expect(await current.evaluate((el) => getComputedStyle(el).fontWeight)).toBe("600");

    /* A row under the pointer on the strip is one step deeper. */
    const home = page.locator('[data-dag-sidebar-place="home"]');
    await home.hover();
    await expect
      .poll(() => home.evaluate((el) => getComputedStyle(el).backgroundColor))
      .toBe(await token(page, "--dag-color-paper200"));

    /* The tab in front joins the page it opens, heavy, and no accent marks where you are. */
    const tab = page.locator('[data-dag-doctab][aria-selected="true"]');
    await expect(tab).toBeVisible();
    expect(await tab.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(await token(page, "--dag-color-paper"));
    expect(await tab.evaluate((el) => getComputedStyle(el).fontWeight)).toBe("600");
    const accent = await token(page, "--dag-color-accent", "color");
    expect(await tab.evaluate((el) => getComputedStyle(el).boxShadow)).not.toContain(accent);

    /* A list row under the pointer on the page is the lightest fill, and the open file is the
       deeper one and heavy — the same two steps, in the page's own order. */
    await page.locator("[data-dag-sidebar-search]").click();
    const field = page.locator("[data-dag-find]");
    await expect(field).toBeVisible();
    await field.locator("[data-dag-find-input]").pressSequentially(name.slice(0, 10));
    /* The rows trail the words: the names follow a deferred copy of them (*Recent*, whose open file
       is current too, can still be drawn when the last key lands, and goes in favour of new nodes),
       and the passages an answer still to come, which moves the rows under them. A row read or
       hovered before that is detached, or slides out from under the pointer, and reads "" or no fill
       (#954, #1006). The list is `aria-busy` until both have caught up. */
    await expect(field.locator(".dag-find__list")).not.toHaveAttribute("aria-busy", "true");
    const rowCurrent = field.locator('[data-dag-find-group="files"] .dag-listrow[data-current]').first();
    await expect(rowCurrent).toBeVisible();
    await expect(rowCurrent).toHaveCSS("background-color", await token(page, "--dag-color-paper200"));
    await expect(rowCurrent.locator(".dag-listrow__name")).toHaveCSS("font-weight", "600");
    /* The last row (*Search the vault*) is always there and never current, so the pointer is not
       chasing a result list that is still settling. */
    const loose = field.locator(".dag-find__last .dag-listrow").filter({ has: page.locator("[data-dag-find-search]") });
    await loose.hover();
    await expect
      .poll(() => loose.evaluate((el) => getComputedStyle(el).backgroundColor))
      .toBe(await token(page, "--dag-color-paper100"));

    /* A place is a row on the same strip: the current one comes forward and is heavy too, and it
       keeps its card under the pointer rather than reading as a row being hovered. All tasks is a
       row inside the Tasks folder (#724). */
    await page.goto(`/?theme=${theme}&tasks=1`);
    const place = page.locator('[data-dag-sidebar-task-place="all"]');
    await expect(place).toHaveAttribute("aria-current", "page", { timeout: 15_000 });
    expect(await place.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(await token(page, "--dag-color-card"));
    expect(await place.evaluate((el) => getComputedStyle(el).fontWeight)).toBe("600");
    await place.hover();
    await expect
      .poll(() => place.evaluate((el) => getComputedStyle(el).backgroundColor))
      .toBe(await token(page, "--dag-color-card"));
  });
}
