import fs from "node:fs";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";
import { lead } from "./keys";

/**
 * The pen.
 *
 * "Pick up a pen from the toolbar, draw with the mouse, let go — and the stroke becomes a thing on
 * the board like any other." Everything about a stroke *after* it exists is inherited from `sketch`
 * and is already held elsewhere; what is held here is the part that is the pen's own, and every one
 * of these is a claim no unit test can make, because the gesture is the subject.
 *
 * The third check is the one that earned this file. Every unit test, both typechecks and all four
 * `check:*` scripts passed while the pen selected each stroke it drew — which put eight resize
 * handles, four connect handles and the selection bar over the drawing after every stroke, none of
 * them clickable because the pen makes items `pointer-events: none`, and which cost the Escape
 * chain its meaning. Only a browser could see it.
 */

const DIR = BOARDS;

let name = "";
let file = "";
test.beforeEach(({}, info) => {
  name = `e2e-pen-${info.testId}`;
  file = path.join(DIR, `${name}.board.md`);
  fs.writeFileSync(file, "# Pen\n");
});
test.afterEach(() => fs.rmSync(file, { force: true }));

const read = () => fs.readFileSync(file, "utf8");

/** At zoom 1, so a pointer's pixels are the board's — and the epsilon is the one the pen meant. */
async function open(page: Page) {
  await page.goto(`/?board=${name}`);
  await page.evaluate(() => localStorage.setItem("dag:library", "0"));
  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
  await page.locator(".dag-viewport").focus();
  await page.keyboard.press("0");
  await page.mouse.move(800, 600);
  await page.mouse.wheel(0, 1);
  await expect(page.locator(".dag-viewport")).toHaveAttribute("data-zoom", "1");
}

/** An arc, drawn as a pointer draws one: many samples, most of them saying nothing. */
async function draw(page: Page, x: number, y: number, dx = 240, samples = 40) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    await page.mouse.move(x + t * dx, y - Math.sin(t * Math.PI) * 100);
  }
  await page.mouse.up();
}

test("the pen draws a stroke, and the stroke is an item in the file", async ({ page }) => {
  await open(page);
  await lead(page, "b");
  await expect(page.locator(".dag-viewport")).toHaveAttribute("data-tool", "pen");

  await draw(page, 600, 500);
  await expect(page.locator('[data-dag-kind="ink"]')).toHaveCount(1);

  const text = read();
  expect(text).toMatch(/```sketch \{#[^}]*\}\n\s*ink \w+ pts="[-\d, ]+"/);

  /* Simplified, not stored raw: forty-one samples are a handful of points. */
  const pts = text.match(/pts="([^"]*)"/)![1]!.split(" ");
  expect(pts.length).toBeGreaterThan(2);
  expect(pts.length).toBeLessThan(20);
  /* Whole numbers, and normalised so the minimum is 0,0 — the position is on `x=`/`y=`. */
  for (const p of pts) expect(p).toMatch(/^-?\d+,-?\d+$/);
  expect(Math.min(...pts.map((p) => Number(p.split(",")[0])))).toBe(0);
  expect(Math.min(...pts.map((p) => Number(p.split(",")[1])))).toBe(0);
  /* A path the browser can actually draw. CLAUDE.md: a NaN in a `d` draws nothing and names nothing. */
  expect(await page.locator('[data-dag-kind="ink"] path').getAttribute("d")).not.toContain("NaN");
});

test("a stroke lands where it was drawn, at any zoom, however small", async ({ page }) => {
  await open(page);
  /* Zoomed in, where a few board units of drift are a visible jump. */
  for (let i = 0; i < 4; i++) await page.locator("[data-dag-zoombar] button[aria-label^='Zoom in']").click();
  const zoom = Number(await page.locator(".dag-viewport").getAttribute("data-zoom"));
  expect(zoom).toBeGreaterThan(1);
  await page.locator(".dag-viewport").focus();
  await lead(page, "b");
  await expect(page.locator(".dag-viewport")).toHaveAttribute("data-tool", "pen");

  /* One wide arc and one short, flat dash — the dash is under the box's grid-step floor, which
     used to stretch it and drop it half a step. A unit of rounding is `zoom` pixels on the glass. */
  const strokes: { x: number; y: number; w: number; h: number }[] = [];
  const samples = (x: number, y: number, dx: number, h: number, n: number) =>
    Array.from({ length: n + 1 }, (_, i) => ({ x: x + (i / n) * dx, y: y - Math.sin((i / n) * Math.PI) * h }));
  for (const pts of [samples(503, 403, 200, 80, 30), samples(903, 501, 12, 0, 6)]) {
    await page.mouse.move(pts[0]!.x, pts[0]!.y);
    await page.mouse.down();
    for (const p of pts.slice(1)) await page.mouse.move(p.x, p.y);
    await page.mouse.up();
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    strokes.push({
      x: Math.min(...xs),
      y: Math.min(...ys),
      w: Math.max(...xs) - Math.min(...xs),
      h: Math.max(...ys) - Math.min(...ys),
    });
  }
  await expect(page.locator('[data-dag-kind="ink"]')).toHaveCount(2);

  /* Both strokes start and end on their baseline, and the simplifier always keeps the ends, so
     left, right and bottom are exact up to rounding to whole board units (half a unit, `zoom / 2`
     pixels) and a pixel of path antialiasing. The top is an arc's peak, which the simplifier may
     shave by its epsilon — 3 screen pixels. Before the fix every stroke landed 4 + 8 units off. */
  const tol = zoom / 2 + 1;
  for (const [i, drawn] of strokes.entries()) {
    await expect(async () => {
      /* The geometry's box, not `boundingBox()`'s: that one includes half the line's width. */
      const r = await page
        .locator('[data-dag-kind="ink"] path')
        .nth(i)
        .evaluate((el) => {
          const b = el.getBoundingClientRect();
          return { x: b.x, y: b.y, width: b.width, height: b.height };
        });
      expect(Math.abs(r.x - drawn.x)).toBeLessThanOrEqual(tol);
      expect(Math.abs(r.x + r.width - (drawn.x + drawn.w))).toBeLessThanOrEqual(tol);
      expect(Math.abs(r.y + r.height - (drawn.y + drawn.h))).toBeLessThanOrEqual(tol);
      expect(Math.abs(r.y - drawn.y)).toBeLessThanOrEqual(tol + 3);
    }).toPass();
  }
});

test("the pen stays armed, and one Escape puts it down", async ({ page }) => {
  await open(page);
  await lead(page, "b");

  await draw(page, 500, 400, 200);
  await expect(page.locator('[data-dag-kind="ink"]')).toHaveCount(1);
  await expect(page.locator(".dag-viewport")).toHaveAttribute("data-tool", "pen");

  await draw(page, 500, 700, 200);
  await expect(page.locator('[data-dag-kind="ink"]')).toHaveCount(2);
  await expect(page.locator(".dag-viewport")).toHaveAttribute("data-tool", "pen");

  /* One, not two. The stroke is deliberately not selected, so there is nothing inner to let go of
     first — which is the whole reason the pen's `insert` passes `select: false`. */
  await page.keyboard.press("Escape");
  await expect(page.locator(".dag-viewport")).toHaveAttribute("data-tool", "select");
});

test("a drawn stroke is not selected, so the pen is never drawing under its own handles", async ({ page }) => {
  await open(page);
  await lead(page, "b");
  await draw(page, 600, 500);
  await expect(page.locator('[data-dag-kind="ink"]')).toHaveCount(1);

  await expect(page.locator("[data-dag-selected]")).toHaveCount(0);
  await expect(page.locator("[data-dag-handle]")).toHaveCount(0);
  await expect(page.locator("[data-dag-selbar]")).toHaveCount(0);
});

test("moving a stroke rewrites its x and y and never its path", async ({ page }) => {
  await open(page);
  await lead(page, "b");
  await draw(page, 600, 500);
  await expect(page.locator('[data-dag-kind="ink"]')).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.locator(".dag-viewport")).toHaveAttribute("data-tool", "select");

  const before = read();
  const ptsBefore = before.match(/pts="([^"]*)"/)![1];
  const box = (await page.locator('[data-dag-kind="ink"]').boundingBox())!;

  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 160, box.y + box.height / 2 + 96, { steps: 12 });
  await page.mouse.up();

  /* The point of the whole data shape: a drag is a two-number diff, whatever the stroke holds. */
  await expect(async () => {
    const after = read();
    expect(after).not.toBe(before);
    expect(after.match(/pts="([^"]*)"/)![1]).toBe(ptsBefore);
  }).toPass();
});

test("a stray click with the pen up leaves nothing behind", async ({ page }) => {
  await open(page);
  await lead(page, "b");
  await page.mouse.click(700, 500);
  await page.waitForTimeout(400);
  await expect(page.locator('[data-dag-kind="ink"]')).toHaveCount(0);
  expect(read()).not.toContain("ink");
});
