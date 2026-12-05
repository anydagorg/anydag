import fs from "node:fs";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";
import { pageMore } from "./more";

/**
 * The settings a board and a fence had that only typing reached: `aspect=`, a diagram's own `hue=`,
 * the frontmatter's `flow:`, and a repair, in words, for a file that would not parse.
 *
 * Every check reads the bytes, for the reason `select.spec.ts` gives: what is being tested is that a
 * control turns into a small, correct edit to a document a person also owns. One board per test —
 * the suite runs in parallel and these write to disk.
 */

const DIR = BOARDS;

const BOARD = `---
title: Settings
---

\`\`\`arch {#infra x=0 y=0 title=Infra}
service api "The API" icon=server
store db "Database"

api --> db
\`\`\`
`;

let name = "";
let file = "";
test.beforeEach(({}, info) => {
  name = `e2e-bset-${info.testId}`;
  file = path.join(DIR, `${name}.board.md`);
});
test.afterEach(() => fs.rmSync(file, { force: true }));

const read = () => fs.readFileSync(file, "utf8");

async function open(page: Page, text = BOARD) {
  fs.writeFileSync(file, text);
  await page.goto(`/?board=${name}`);
  await page.evaluate(() => localStorage.setItem("dag:library", "0"));
  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
}

/** Select the diagram, open its panel and the Advanced half. */
async function advanced(page: Page) {
  await page.locator('[data-dag-item="infra"]').click();
  await page.keyboard.press("Enter");
  await page.locator("[data-dag-advanced-toggle]").click();
}

/* ------------------------------------------------------------------------------- aspect= */

test("wrapping: never wrap writes aspect=0, a shape writes the ratio, the default takes it off", async ({ page }) => {
  await open(page);
  await advanced(page);
  const select = page.locator("[data-dag-item-aspect]");
  await expect(select).toHaveValue("auto");

  await select.selectOption("off");
  await expect.poll(read, { timeout: 5_000 }).toMatch(/#infra[^\n]*aspect=0[ }]/);
  await expect(select).toHaveValue("off");

  await select.selectOption("ratio");
  await expect.poll(read, { timeout: 5_000 }).toMatch(/#infra[^\n]*aspect=1\.6/);

  const ratio = page.locator("[data-dag-item-aspect-ratio]");
  await ratio.fill("2.5");
  await ratio.blur();
  await expect.poll(read, { timeout: 5_000 }).toMatch(/#infra[^\n]*aspect=2\.5/);

  /* A word is refused in the box and nothing is written. */
  const before = read();
  await ratio.fill("wide");
  await ratio.blur();
  await expect(ratio).toHaveValue("2.5");
  expect(read()).toBe(before);

  await select.selectOption("auto");
  await expect.poll(read, { timeout: 5_000 }).not.toContain("aspect");
  expect(read()).toBe(BOARD);
  await expect(page.locator("[data-dag-error]")).toHaveCount(0);
});

test("an aspect the file got wrong is named in the panel, and any choice replaces it", async ({ page }) => {
  await open(page, BOARD.replace("{#infra", "{#infra aspect=wide"));
  await advanced(page);
  await expect(page.locator("[data-dag-item-aspect-bad]")).toContainText("aspect=wide");
  await page.locator("[data-dag-item-aspect]").selectOption("off");
  await expect.poll(read, { timeout: 5_000 }).toMatch(/aspect=0/);
  await expect(page.locator("[data-dag-item-aspect-bad]")).toHaveCount(0);
});

/* --------------------------------------------------------------------------------- hue= */

test("a diagram's hue tints its frame and its title band, and not the cards inside it", async ({ page }) => {
  await open(page);
  const frame = page.locator('[data-dag-item="infra"] .dag-frame');
  const head = page.locator('[data-dag-item="infra"] .dag-frame__head');
  await expect(frame).not.toHaveClass(/dag-frame--hued/);
  const card = page.locator('[data-dag-item="infra"] [data-dag-node="api"]');
  const cardBefore = await card.evaluate((el) => getComputedStyle(el).borderTopColor + getComputedStyle(el).backgroundColor);
  const boxBefore = (await frame.boundingBox())!;

  await page.locator('[data-dag-item="infra"]').click();
  await page.keyboard.press("Enter");
  /* *None* first, as on every swatch row, and already on because the diagram has no hue. */
  await expect(page.locator("[data-dag-frame-hue-row] [data-dag-hue-none]")).toHaveAttribute("aria-pressed", "true");
  await page.locator('[data-dag-frame-hue="teal"]').click();

  await expect.poll(read, { timeout: 5_000 }).toMatch(/#infra[^\n]*hue=teal/);
  await expect(frame).toHaveClass(/dag-frame--hued/);
  await expect(head).toHaveClass(/dag-frame__head--hued/);

  /* Drawn: a hairline round the frame, and a band behind the header that is not the paper. */
  const drawn = await frame.evaluate((el) => {
    const f = getComputedStyle(el);
    const h = getComputedStyle(el.querySelector(".dag-frame__head")!);
    return { shadow: f.boxShadow, band: h.backgroundColor, frameBg: f.backgroundColor };
  });
  expect(drawn.shadow).not.toBe("none");
  expect(drawn.band).not.toBe("rgba(0, 0, 0, 0)");
  expect(drawn.band).not.toBe(drawn.frameBg);

  /* From the theme's own hue variables — never a literal in the stylesheet. */
  const tint = await page.evaluate(() => {
    const probe = document.createElement("div");
    probe.style.background = "var(--dag-tint-teal)";
    document.body.append(probe);
    const c = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return c;
  });
  expect(drawn.band).toBe(tint);

  /* Nothing moved, and nothing inside took the colour: the box is the box and the card is the card. */
  const boxAfter = (await frame.boundingBox())!;
  expect(boxAfter.width).toBe(boxBefore.width);
  expect(boxAfter.height).toBe(boxBefore.height);
  expect(await card.evaluate((el) => getComputedStyle(el).borderTopColor + getComputedStyle(el).backgroundColor)).toBe(
    cardBefore,
  );
  expect(await frame.evaluate((el) => getComputedStyle(el).getPropertyValue("--dag-h"))).toBe("");

  await page.locator("[data-dag-frame-hue-row] [data-dag-hue-none]").click();
  await expect.poll(read, { timeout: 5_000 }).not.toContain("hue=");
  await expect(frame).not.toHaveClass(/dag-frame--hued/);
  expect(read()).toBe(BOARD);
});

test("a diagram with no header keeps the hairline and has no band to tint", async ({ page }) => {
  await open(page, BOARD.replace(" title=Infra", " hue=violet"));
  const frame = page.locator('[data-dag-item="infra"] .dag-frame');
  await expect(frame).toHaveClass(/dag-frame--bare/);
  await expect(frame).toHaveClass(/dag-frame--hued/);
  await expect(page.locator('[data-dag-item="infra"] .dag-frame__head')).toHaveCount(0);
  expect(await frame.evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe("none");
});

/* -------------------------------------------------------------------------------- flow: */

/**
 * A board's layout is a property of the board, in its Details (#670, decision 2.3): the window row's
 * Details with nothing selected opens on the board's own properties, and the board's ⋯ → Layout opens
 * the same. Settings has no tab for it.
 */
async function openLayout(page: Page) {
  await page.locator("[data-dag-windowrow] [data-dag-details-toggle]").click();
  await expect(page.locator('[data-dag-details="board"] [data-dag-details-section="file"]')).toBeVisible();
  await expect(page.locator("[data-dag-board-flow-width]")).toBeVisible();
}

test("board layout: the flow is the frontmatter's, and the defaults are not written", async ({ page }) => {
  await open(page);
  await openLayout(page);
  /* Under the board's title, the file's own section: no settings scope, no heading of its own. */
  await expect(page.locator('[data-dag-details-section="file"] .dag-details__label')).toHaveText("Settings");
  /* A theme is the reader's, never the board's (#162): Details has no control for one. */
  await expect(page.locator("[data-dag-board-theme]")).toHaveCount(0);

  const width = page.locator("[data-dag-board-flow-width]");
  const gap = page.locator("[data-dag-board-flow-gap]");
  await expect(width).toHaveValue("4000");
  await expect(gap).toHaveValue("80");
  /* At the defaults there is nothing to put back. */
  await expect(page.locator("[data-dag-board-flow-defaults]")).toHaveCount(0);
  await width.fill("2400");
  await width.blur();
  await expect.poll(read, { timeout: 5_000 }).toMatch(/flow:\n {2}width: 2400\n/);

  await gap.fill("40");
  await gap.blur();
  await expect.poll(read, { timeout: 5_000 }).toMatch(/flow:\n {2}width: 2400\n {2}gap: 40\n/);
  expect(read()).toContain("title: Settings");

  /* The defaults are not written: Use the default layout leaves the block as short as it was. */
  await page.locator("[data-dag-board-flow-defaults]").click();
  await expect.poll(read, { timeout: 5_000 }).toBe(BOARD);
  await expect(width).toHaveValue("4000");
  await expect(gap).toHaveValue("80");
});

test("the board's ⋯ → Layout opens Details on the board's layout, and Settings has no tab for it", async ({ page }) => {
  await open(page);
  await pageMore(page, "data-dag-board-layout-open");
  await expect(page.locator("[data-dag-board-flow-width]")).toBeVisible();
  await expect(page.locator("[data-dag-windowrow] [data-dag-details-toggle]")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Control+Comma");
  await expect(page.locator("[data-dag-settings]")).toBeVisible();
  await expect(page.locator('[data-dag-settings-tab-button="board-layout"]')).toHaveCount(0);
  await expect(page.locator('[data-dag-settings-group="board"]')).toHaveCount(0);
});

test("a flow number the control may not write is refused in its line, with the range", async ({ page }) => {
  await open(page);
  await openLayout(page);
  const width = page.locator("[data-dag-board-flow-width]");
  await width.fill("12");
  await width.blur();
  const why = page.locator('[data-dag-board-flow-problem="width"]');
  await expect(why).toContainText("320");
  await expect(width).toHaveAttribute("aria-invalid", "true");
  const id = await width.getAttribute("aria-describedby");
  if (!id) throw new Error("the refused field is not described by its reason");
  await expect(page.locator(`[id="${id}"]`)).toHaveText(await why.innerText());
  await expect(width).toHaveValue("12");
  expect(read()).toBe(BOARD);
});

test("Details' button shuts the board's properties and leaves the board as it was", async ({ page }) => {
  await open(page);
  await openLayout(page);
  await page.locator("[data-dag-windowrow] [data-dag-details-toggle]").click();
  await expect(page.locator("[data-dag-details]")).toHaveCount(0);
  expect(read()).toBe(BOARD);
});

test("a width written in Details survives a reload, and ctrl+Z on the board takes the next one back", async ({ page }) => {
  await open(page);
  await openLayout(page);
  const width = page.locator("[data-dag-board-flow-width]");

  await width.fill("2400");
  await width.blur();
  await expect.poll(read, { timeout: 5_000 }).toMatch(/flow:\n {2}width: 2400\n/);

  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });

  await openLayout(page);
  await expect(width).toHaveValue("2400");
  expect(read()).toContain("flow:\n  width: 2400");

  /* A second write, then one undo: it is a version of the file, so the value read back after the
     reload is the one it puts back. */
  await width.fill("2600");
  await width.blur();
  await expect.poll(read, { timeout: 5_000 }).toMatch(/flow:\n {2}width: 2600\n/);
  await page.locator(".dag-viewport").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("Control+z");
  await expect.poll(read, { timeout: 5_000 }).toMatch(/flow:\n {2}width: 2400\n/);
});

/**
 * Another writer changes the file while the page cannot hear about it (`body-race.spec.ts`'s way):
 * the feed's refetch is held until the returned function lets it go, so the next write from Details
 * carries a stale `base` and meets the 409.
 */
async function external(page: Page, text: string): Promise<() => Promise<void>> {
  const asked: Promise<void>[] = [];
  let release = () => {};
  const held = new Promise<void>((r) => {
    release = r;
  });
  await page.route("**/__board/get*", (route) => {
    const sent = held.then(() => route.continue());
    asked.push(sent);
    return sent;
  });
  fs.writeFileSync(file, text);
  await expect.poll(() => asked.length, { timeout: 10_000 }).toBeGreaterThan(0);
  return async () => {
    release();
    await Promise.all(asked);
    await page.unroute("**/__board/get*");
  };
}

test("a layout written from Details over another writer's change meets the 409 and keeps both", async ({ page }) => {
  await open(page);
  await openLayout(page);
  let refused = 0;
  page.on("response", (r) => {
    if (r.url().includes("/__board/patch") && r.status() === 409) refused += 1;
  });
  /* The agent adds a card to the diagram while the page is a round trip behind. */
  const theirs = BOARD.replace('store db "Database"\n', 'store db "Database"\nqueue jobs "Jobs"\n');
  const done = await external(page, theirs);
  const width = page.locator("[data-dag-board-flow-width]");
  await width.fill("2400");
  await width.blur();
  await expect.poll(read, { timeout: 5_000 }).toMatch(/flow:\n {2}width: 2400\n/);
  expect(refused).toBeGreaterThan(0);
  expect(read()).toContain('queue jobs "Jobs"');
  await done();
});

/* -------------------------------------------------------------------------- repairs */

const tray = (page: Page) => page.locator("[data-dag-problems-tray]");

async function openTray(page: Page) {
  await page.locator("[data-dag-problems-pill]").click();
  await expect(tray(page)).toBeVisible();
}

test("a settings block that is not YAML is repaired in the dock, keeping what reads", async ({ page }) => {
  const broken = BOARD.replace("title: Settings", "title: Settings\ntheme: [unclosed\nflow:\n  width: 2400");
  await open(page, broken);
  await openTray(page);
  const box = page.locator('[data-dag-repair="EB_FRONTMATTER"]');
  await expect(box).toContainText("cannot be read");
  await box.locator("[data-dag-repair-go]").click();

  await expect.poll(read, { timeout: 5_000 }).toBe(BOARD.replace("title: Settings", "title: Settings\nflow:\n  width: 2400"));
  await expect(page.locator("[data-dag-problems-pill]")).toHaveCount(0);
  await expect(page.locator('[data-dag-item="infra"]')).toBeVisible();
});

test("a fence of a kind nobody knows is relabelled, its text untouched", async ({ page }) => {
  const text = `${BOARD}\n\`\`\`flo {#route x=900 y=0}\nstart --> done\n\`\`\`\n`;
  await open(page, text);
  await openTray(page);
  const box = page.locator('[data-dag-repair="EB_UNKNOWN_TYPE"]');
  await expect(box).toContainText("`flo`");
  /* The closest kind leads, so the box opens on the likeliest answer. */
  await expect(box.locator("[data-dag-repair-kind]")).toHaveValue("flow");
  await box.locator("[data-dag-repair-go]").click();

  await expect.poll(read, { timeout: 5_000 }).toBe(text.replace("```flo ", "```flow "));
  await expect(page.locator('[data-dag-repair="EB_UNKNOWN_TYPE"]')).toHaveCount(0);
});

test("a bad layout is taken off the fence line, and the diagram lays itself out again", async ({ page }) => {
  await open(page, BOARD.replace("{#infra", "{#infra layout=grid"));
  await openTray(page);
  const box = page.locator('[data-dag-repair="EB_BAD_LAYOUT"]');
  await expect(box).toContainText("layout=grid");
  await box.locator("[data-dag-repair-go]").click();
  await expect.poll(read, { timeout: 5_000 }).toBe(BOARD);
});

test("a repair is one undo", async ({ page }) => {
  const text = `${BOARD}\n\`\`\`flo {#route x=900 y=0}\nstart --> done\n\`\`\`\n`;
  await open(page, text);
  await openTray(page);
  await page.locator('[data-dag-repair="EB_UNKNOWN_TYPE"] [data-dag-repair-go]').click();
  await expect.poll(read, { timeout: 5_000 }).toContain("```flow ");
  await page.locator(".dag-viewport").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("Control+z");
  await expect.poll(read, { timeout: 5_000 }).toBe(text);
});
