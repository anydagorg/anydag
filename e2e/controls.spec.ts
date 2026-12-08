import fs from "node:fs";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";
import { openSettings } from "./sidebar";

/**
 * A control's state without a hue (#666, decision 5.0).
 *
 * Read from the browser's computed styles rather than from a picture, because the point is the
 * means — a fill, an outline, a heavier border, the knob's place, the words — and a picture is how a
 * person confirms it. A switch is an outline off and a fill on, and its knob moves; a field's focus
 * is a heavier border in place of the ring; the shared controls keep 24, 30 and 44 px.
 */

/* AI is off by default (#1066): these checks use it. */
test.use({ ai: true });

const BOARD = `---
title: Controls scratch
---

\`\`\`md {#one x=0 y=0 w=320}
Controls.
\`\`\`
`;

let name = "";
let file = "";
test.beforeEach(({}, info) => {
  name = `e2e-controls-${info.testId}`;
  file = path.join(BOARDS, `${name}.board.md`);
  fs.writeFileSync(file, BOARD);
});
test.afterEach(() => {
  fs.rmSync(file, { force: true });
});

async function open(page: Page): Promise<void> {
  await page.goto(`/?board=${name}`);
  await page.evaluate(() => localStorage.setItem("dag:library", "0"));
  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
  await page.evaluate(() => document.fonts.ready);
}

interface SwitchStyle {
  width: string;
  height: string;
  background: string;
  border: string;
  borderColor: string;
  knob: string;
  knobBackground: string;
}

function switchStyle(page: Page, selector: string): Promise<SwitchStyle> {
  return page.evaluate((sel) => {
    const el = document.querySelector<HTMLElement>(sel);
    if (!el) throw new Error(`nothing matched ${sel}`);
    const style = getComputedStyle(el);
    const knob = getComputedStyle(el, "::before");
    return {
      width: style.width,
      height: style.height,
      background: style.backgroundColor,
      border: style.borderTopWidth,
      borderColor: style.borderTopColor,
      knob: knob.transform,
      knobBackground: knob.backgroundColor,
    };
  }, selector);
}

test("a switch is an outline when off and a fill when on, and its knob moves", async ({ page }) => {
  await open(page);
  await openSettings(page, "ai");
  const sw = page.locator('[data-dag-setting-feature="ai"]');
  await expect(sw).toBeVisible();

  /* The default is on; take it off by pressing it, as a person would. */
  await expect(sw).toBeChecked();
  await sw.click();
  await expect(sw).not.toBeChecked();
  /* The fill and the knob move over a beat, so wait for the picture to settle before reading it. */
  await expect.poll(() => switchStyle(page, '[data-dag-setting-feature="ai"]').then((s) => s.knob)).toBe("none");
  const off = await switchStyle(page, '[data-dag-setting-feature="ai"]');
  expect(off.width).toBe("32px");
  expect(off.height).toBe("18px");
  expect(off.background).toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
  /* Chromium rounds a computed border-width to the device's pixels; the outline is what matters. */
  expect(Number.parseFloat(off.border)).toBeGreaterThan(0);

  await sw.click();
  await expect(sw).toBeChecked();
  await expect
    .poll(() => switchStyle(page, '[data-dag-setting-feature="ai"]').then((s) => s.knob))
    .toBe("matrix(1, 0, 0, 1, 14, 0)");
  const on = await switchStyle(page, '[data-dag-setting-feature="ai"]');
  expect(on.width).toBe("32px");
  expect(on.height).toBe("18px");
  expect(on.background).not.toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
  expect(on.background).toBe(on.borderColor);
  /* Two means beyond the fill: the outline became a fill and the knob crossed the track. */
  expect(on.background).not.toBe(off.background);
  expect(on.knob).not.toBe(off.knob);
});

interface FieldStyle {
  height: string;
  border: string;
  borderColor: string;
  padding: string;
  shadow: string;
}

function fieldStyle(page: Page, selector: string): Promise<FieldStyle> {
  return page.evaluate((sel) => {
    const input = document.querySelector<HTMLElement>(sel);
    const el = input?.parentElement;
    if (!el) throw new Error(`nothing matched ${sel}'s field`);
    const style = getComputedStyle(el);
    return {
      height: style.height,
      border: style.borderTopWidth,
      borderColor: style.borderTopColor,
      padding: style.paddingLeft,
      shadow: style.boxShadow,
    };
  }, selector);
}

test("a field with focus has a heavier ink border, in place of the ring", async ({ page }) => {
  await open(page);
  await openSettings(page, "vault-files");
  const input = page.locator("[data-dag-setting-paste-max]");
  await expect(input).toBeVisible();

  const rest = await fieldStyle(page, "[data-dag-setting-paste-max]");
  expect(rest.height).toBe("30px");
  expect(rest.border).toBe("1px");
  expect(rest.padding).toBe("10px");

  await input.focus();
  await expect(input).toBeFocused();
  const focus = await fieldStyle(page, "[data-dag-setting-paste-max]");
  /* The box keeps its 30px: the border grows inward and the padding gives the pixel back. */
  expect(focus.height).toBe("30px");
  expect(focus.border).toBe("2px");
  expect(focus.padding).toBe("9px");
  expect(focus.shadow).toBe("none");
  expect(focus.borderColor).not.toBe(rest.borderColor);
});

test("the controls keep their 24, 30 and 44 px", async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const host = document.createElement("div");
    host.id = "size-probe";
    host.style.cssText =
      "position: fixed; top: 0; left: 0; z-index: 99999; display: flex; align-items: center; gap: 8px; padding: 8px; background: var(--dag-color-card);";
    host.innerHTML = `
      <button class="dag-button dag-button--secondary dag-button--sm" id="size-sm">Small</button>
      <button class="dag-button dag-button--secondary dag-button--md" id="size-md">Medium</button>
      <button class="dag-button dag-button--secondary dag-button--touch" id="size-touch">Touch</button>
      <select class="dag-select" id="size-select"><option>One</option></select>
      <span class="dag-textfield" id="size-field"><input></span>
      <input type="checkbox" class="dag-switch" id="size-switch" aria-label="Switch">
      <input type="checkbox" class="dag-check" id="size-check" aria-label="Check">
    `;
    document.body.prepend(host);
  });

  const box = (id: string) =>
    page.locator(`#${id}`).evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { width: Math.round(r.width), height: Math.round(r.height) };
    });

  expect((await box("size-sm")).height).toBe(24);
  expect((await box("size-md")).height).toBe(30);
  expect((await box("size-touch")).height).toBe(44);
  expect((await box("size-select")).height).toBe(30);
  expect((await box("size-field")).height).toBe(30);
  expect(await box("size-switch")).toEqual({ width: 32, height: 18 });
  expect(await box("size-check")).toEqual({ width: 16, height: 16 });

  /* Under 720px a `md` button is a finger's by itself; a `sm` stays small on purpose. */
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await box("size-sm")).height).toBe(24);
  expect((await box("size-md")).height).toBe(44);
  expect((await box("size-touch")).height).toBe(44);
});
