import fs from "node:fs";
import path from "node:path";

import dark from "../themes/paper-dark/theme.json" with { type: "json" };
import paper from "../themes/paper/theme.json" with { type: "json" };
import { BOARDS } from "./boards";
import { exportAs } from "./export";
import { expect, test, type Page } from "./fixture";
import { openSettings } from "./sidebar";

/**
 * Settings → Appearance → **Accent** (#1207): the presets of the two Paper themes, as swatches.
 *
 * The values are read from the themes, never typed here. What a preset must measure is
 * `test/accent-contrast.test.ts`'s; this is what choosing one does to a page, and the three things it
 * must not reach: a snapshot, an exported file and a printed note.
 */

const of = (theme: typeof paper, name: string) => theme.accents.find((a) => a.name === name)!;

/** `#rrggbb` as a computed style and an exported file spell it. */
const rgb = (hex: string) => `rgb(${[1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)).join(", ")})`;

const LINKED = "[a link](https://example.com)";
const BOARD = `---
title: Accent scratch
---

\`\`\`md {#words x=0 y=0 w=320}
Words and ${LINKED}.
\`\`\`
`;

let name = "";
test.beforeEach(({}, info) => {
  name = `e2e-accent-${info.testId}`;
  fs.writeFileSync(path.join(BOARDS, `${name}.board.md`), BOARD);
  fs.writeFileSync(path.join(BOARDS, `${name}-note.note.md`), `---\ntitle: Accent note\n---\nWords and ${LINKED}.\n`);
});
test.afterEach(() => {
  for (const file of [`${name}.board.md`, `${name}-note.note.md`]) fs.rmSync(path.join(BOARDS, file), { force: true });
});

async function open(page: Page, query = `board=${name}`): Promise<void> {
  await page.goto(`/?${query}`);
  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
}

const swatch = (page: Page, preset: string) => page.locator(`[data-dag-setting-accent="${preset}"]`);
const link = (page: Page) => page.locator('[data-dag-item="words"] .dag-md a');

/** The two roles as `<html>` carries them: what the chrome and the diagrams read. */
const roles = (page: Page) =>
  page.evaluate(() => {
    const css = getComputedStyle(document.documentElement);
    return {
      accent: css.getPropertyValue("--dag-color-accent").trim(),
      accentSoft: css.getPropertyValue("--dag-color-accentSoft").trim(),
    };
  });
const values = ({ accent, accentSoft }: { accent: string; accentSoft: string }) => ({ accent, accentSoft });

test("choosing one repaints the page at once, in each Paper theme's own value, and survives a restart", async ({ page }) => {
  await open(page);
  await expect(link(page)).toHaveCSS("color", rgb(paper.color.accent));
  await openSettings(page, "appearance");
  await expect(swatch(page, "blue")).toHaveAttribute("aria-checked", "true");

  await swatch(page, "teal").click();
  await expect(swatch(page, "teal")).toHaveAttribute("aria-checked", "true");
  await expect(swatch(page, "blue")).toHaveAttribute("aria-checked", "false");
  expect(await roles(page)).toEqual(values(of(paper, "teal")));
  await expect(link(page)).toHaveCSS("color", rgb(of(paper, "teal").accent));

  /* The same choice in the dark twin is that theme's teal, and its swatches are its own. */
  await page.locator("[data-dag-setting-theme]").selectOption("paper-dark");
  await expect.poll(() => roles(page)).toEqual(values(of(dark, "teal")));
  await expect(swatch(page, "teal")).toHaveAttribute("aria-checked", "true");

  await open(page);
  expect(await roles(page)).toEqual(values(of(dark, "teal")));
  await expect(link(page)).toHaveCSS("color", rgb(of(dark, "teal").accent));
});

test("the Neutrals have no accent to choose, and keep the choice for the Paper themes", async ({ page }) => {
  await open(page);
  await openSettings(page, "appearance");
  await swatch(page, "violet").click();
  const theme = page.locator("[data-dag-setting-theme]");
  for (const mono of ["neutral", "neutral-dark"]) {
    await theme.selectOption(mono);
    await expect(page.locator("html")).toHaveAttribute("data-theme", mono);
    await expect(page.locator("[data-dag-setting-accent]")).toHaveCount(0);
    expect((await roles(page)).accent).not.toBe(of(paper, "violet").accent);
  }
  await theme.selectOption("paper");
  await expect.poll(() => roles(page)).toEqual(values(of(paper, "violet")));
});

test("Reset Appearance puts the theme's own back, and Undo the one that was chosen", async ({ page }) => {
  await open(page);
  await openSettings(page, "appearance");
  await swatch(page, "orange").click();
  await page.locator("[data-dag-setting-reset]").click();
  await expect(swatch(page, "blue")).toHaveAttribute("aria-checked", "true");
  expect(await roles(page)).toEqual(values(of(paper, "blue")));
  await page.locator("[data-dag-setting-reset-undo]").click();
  await expect(swatch(page, "orange")).toHaveAttribute("aria-checked", "true");
  expect(await roles(page)).toEqual(values(of(paper, "orange")));
});

test("the swatches are one named control: a radio each, 24px, ringed, moved by the arrows", async ({ page }) => {
  await open(page);
  await openSettings(page, "appearance");
  const group = page.getByRole("radiogroup", { name: "Accent" });
  const radios = group.getByRole("radio");
  await expect(radios).toHaveCount(paper.accents.length);
  for (const n of ["Blue, default", "Teal", "Green", "Violet", "Magenta", "Orange"])
    await expect(group.getByRole("radio", { name: n, exact: true })).toBeVisible();
  for (const radio of await radios.all()) {
    const box = (await radio.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(24);
  }

  /* One Tab stop after the theme's, with the one focus ring in the accent it has just become. */
  await page.locator("[data-dag-setting-theme]").focus();
  await page.keyboard.press("Tab");
  await expect(swatch(page, "blue")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(swatch(page, "teal")).toBeFocused();
  await expect(swatch(page, "teal")).toHaveAttribute("aria-checked", "true");
  await expect
    .poll(() => swatch(page, "teal").evaluate((el) => getComputedStyle(el).boxShadow))
    .toContain(rgb(of(paper, "teal").accent));
  await page.keyboard.press("Tab");
  await expect(page.locator("[data-dag-setting-text-size]")).toBeFocused();
});

/** Open `query` as somebody who chose `preset` yesterday. */
async function openChosen(page: Page, preset: string, query?: string): Promise<void> {
  await page.addInitScript((chosen) => localStorage.setItem("dag:accent", chosen), preset);
  await open(page, query);
}

test("a snapshot and an exported board are in the theme's own accent", async ({ page }) => {
  await openChosen(page, "magenta");
  await expect(link(page)).toHaveCSS("color", rgb(of(paper, "magenta").accent));

  const [download] = await Promise.all([page.waitForEvent("download"), exportAs(page, "svg")]);
  const svg = fs.readFileSync((await download.path())!, "utf8");
  expect(svg).toContain(rgb(paper.color.accent));
  expect(svg).not.toContain(rgb(of(paper, "magenta").accent));
  /* The page itself was not left in it. */
  await expect(link(page)).toHaveCSS("color", rgb(of(paper, "magenta").accent));

  await open(page, `board=${name}&snapshot=1`);
  await expect(link(page)).toHaveCSS("color", rgb(paper.color.accent));
  expect(await roles(page)).toEqual(values(of(paper, "blue")));
});

test("a printed note is in the theme's own accent", async ({ page }) => {
  await openChosen(page, "magenta", `note=${name}-note`);
  /* What the print dialog would photograph, read at the moment it would open. */
  await expect(page.locator("[data-dag-pageheader] [data-dag-export]")).toBeVisible({ timeout: 15_000 });
  await page.evaluate(() => {
    window.print = () => {
      const a = document.querySelector(".dag-print a[href*='example.com']")!;
      document.documentElement.dataset.printedLink = getComputedStyle(a).color;
    };
  });
  expect((await roles(page)).accent).toBe(of(paper, "magenta").accent);
  await exportAs(page, "pdf");
  await expect(page.locator("html")).toHaveAttribute("data-printed-link", rgb(paper.color.accent));
});
