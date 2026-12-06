import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Locator, type Page } from "./fixture";
import { clickOnHover } from "./hover";

/**
 * **A toast with a name in it, on a phone** (#906): at 390px the sentence *Not made: Buy milk. The
 * server did not answer. Try again.* drew its name as nothing, cut its end short and, for a long
 * title, drew the title over the words after it. The fault was the one `Toast` layout (`ToastName`
 * inside a line that never wraps and whose words never shrink), so it is held here through two of
 * its callers, the quick capture's *Not made* and the trash notice, rather than in either.
 *
 * What a person has to be able to do at 390px: read the name, read the whole sentence (the line may
 * wrap), and reach the action. At 1440px nothing changes: one line, the name giving way in its middle.
 */

const PHONE = { width: 390, height: 844 };
const WIDE = { width: 1440, height: 900 };

const BOARD = "---\ntitle: Toast phone scratch\n---\n\n```md {#one x=0 y=0 w=320}\nA note.\n```\n";
/* What a refused create says for a 500 (`useBoard.ts`): the toast's own words, with its *Try again* in them. */
const REASON = "The server could not do that. Try again.";
const LONG = "Quarterly planning review for the platform and the data teams, second draft.md";

let name = "";
let file = "";
test.beforeEach(({}, info) => {
  name = `e2e-toast-phone-${info.testId}`;
  file = path.join(BOARDS, `${name}.board.md`);
  fs.writeFileSync(file, BOARD);
});
test.afterEach(() => {
  fs.rmSync(file, { force: true });
});

/** The board, drawn and ready, in `theme`. */
async function open(page: Page, size: { width: number; height: number }, theme = "paper"): Promise<void> {
  await page.setViewportSize(size);
  await page.goto(`/?board=${name}&theme=${theme}`);
  await page.evaluate(() => localStorage.setItem("dag:library", "0"));
  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
  await page.evaluate(() => document.fonts.ready);
}

/** Ctrl+K, a title and Ctrl+Enter, with the create refused: the quick capture's *Not made* toast. */
async function refused(page: Page, title: string): Promise<Locator> {
  await page.unroute("**/__board/create*");
  await page.route("**/__board/create*", (route) =>
    route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: REASON }) }),
  );
  await page.keyboard.press("Control+k");
  await expect(page.locator("[data-dag-find-input]")).toBeFocused();
  await page.keyboard.type(title);
  await page.keyboard.press("Control+Enter");
  const toast = page.locator("[data-dag-caught-refused]");
  await expect(toast).toBeVisible();
  return toast;
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const box = async (el: Locator): Promise<Box> => {
  const b = await el.boundingBox();
  expect(b, "drawn").not.toBeNull();
  return b!;
};

/** What a person must be able to do with the toast, measured: see the name, read the sentence, press the action. */
async function readable(page: Page, toast: Locator, title: string, action: Locator): Promise<void> {
  const text = toast.locator(".dag-toast__text");
  const nameEl = toast.locator(".dag-toast__name");
  const head = toast.locator(".dag-toast__head");
  /* The name has a width and a head to read, and the whole of it is its title. */
  await expect(nameEl).toHaveAttribute("title", title);
  const [t, n, h] = [await box(text), await box(nameEl), await box(head)];
  expect(h.width, "the name's head is drawn").toBeGreaterThan(24);
  /* It is inside the line: nothing hangs out of it, to either side. */
  expect(n.x).toBeGreaterThanOrEqual(t.x - 0.5);
  expect(n.x + n.width).toBeLessThanOrEqual(t.x + t.width + 0.5);
  /* The sentence is whole: nothing in the line is cut by its own edge. */
  const cut = await text.evaluate((el) => ({ across: el.scrollWidth - el.clientWidth, down: el.scrollHeight - el.clientHeight }));
  expect(cut.across, "no word is cut at the side").toBeLessThanOrEqual(1);
  expect(cut.down, "no line is cut below").toBeLessThanOrEqual(1);
  /* The words after the name are there, and after it, never over it. */
  await expect(text).toContainText("Not made: ");
  await expect(text).toContainText(REASON);
  const overlap = await toast.evaluate((el) => {
    const mine = el.querySelector(".dag-toast__name")!.getBoundingClientRect();
    const rects = [...el.querySelectorAll(".dag-toast__words")].flatMap((w) => [...w.getClientRects()]);
    return rects.some(
      (r) => r.left < mine.right - 1 && mine.left < r.right - 1 && r.top < mine.bottom - 1 && mine.top < r.bottom - 1,
    );
  });
  expect(overlap, "the reason does not sit over the name").toBe(false);
  /* The action is in the window, whole, and under the line. */
  const a = await box(action);
  const view = page.viewportSize()!;
  expect(a.x).toBeGreaterThanOrEqual(0);
  expect(a.x + a.width).toBeLessThanOrEqual(view.width);
  expect(a.y + a.height).toBeLessThanOrEqual(view.height);
  await action.scrollIntoViewIfNeeded();
  await expect(action).toBeInViewport({ ratio: 1 });
  expect(a.y, "the action is not over the line").toBeGreaterThanOrEqual(t.y + t.height - 1);
}

test("at 390px the quick capture's Not made draws the name, the whole sentence and Try again", { tag: "@smoke" }, async ({
  page,
}) => {
  await open(page, PHONE);
  const toast = await refused(page, "Buy milk");
  await readable(page, toast, "Buy milk", toast.locator("[data-dag-caught-retry]"));
  await expect(toast.locator(".dag-toast__text")).toHaveText(`Not made: Buy milk. ${REASON}`);
});

test("at 390px a long title gives way in its middle, keeps its ending and stays off the words after it", async ({ page }) => {
  await open(page, PHONE);
  const toast = await refused(page, LONG);
  await readable(page, toast, LONG, toast.locator("[data-dag-caught-retry]"));
  /* The head is cut with an ellipsis and the tail, the ending, is whole. */
  const head = toast.locator(".dag-toast__head");
  expect(await head.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  await expect(toast.locator(".dag-toast__tail")).toHaveText(LONG.slice(-10));
  /* Try again still answers: it asks the same words once more. */
  await toast.locator("[data-dag-caught-retry]").click();
  await expect(page.locator("[data-dag-caught-refused]")).toBeVisible();
});

test("at 390px the trash notice, the shared layout's other caller, draws its name and keeps Undo in reach", async ({ page }) => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-e2e-toast-"));
  let ws = "";
  try {
    const r = await page.request.post("/api/vaults/create", { data: { parent, name: "ToastPhone" } });
    expect(r.ok(), await r.text()).toBe(true);
    ws = ((await r.json()) as { vault: { id: string } }).vault.id;
    await page.request.post("/api/vaults/open", { data: { path: BOARDS } });
    const title = "Quarterly planning review for the platform and the data teams";
    const made = await page.request.post(`/__board/create?vault=${ws}`, {
      data: { name: "plan", text: `---\ntitle: ${title}\n---\n\n\`\`\`md {#a x=0 y=0 w=320}\nA\n\`\`\`\n` },
    });
    expect(made.ok(), await made.text()).toBe(true);
    const plan = ((await made.json()) as { name: string }).name;
    await page.setViewportSize(PHONE);
    await page.goto(`/?board=${encodeURIComponent(plan)}&vault=${ws}`);
    await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
    /* On a phone the sidebar is a sheet over the page, not a column: one press brings it up. */
    await page.locator("[data-dag-sidebar-toggle]").click();
    await expect(page.locator(`[data-dag-sidebar-file="${plan}"]`)).toBeVisible();
    await clickOnHover(page, `[data-dag-sidebar-file="${plan}"]`, `[data-dag-sidebar-more="${plan}"]`);
    await page.locator('[data-dag-sidebar-menu-item="delete"]').click();
    const toast = page.locator("[data-dag-trash-notice]");
    await expect(toast).toContainText("Moved “");
    const head = toast.locator(".dag-toast__head");
    expect((await box(head)).width, "the name's head is drawn").toBeGreaterThan(24);
    await expect(toast.locator(".dag-toast__text")).toContainText("” to the trash.");
    const cut = await toast.locator(".dag-toast__text").evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(cut, "no word is cut at the side").toBeLessThanOrEqual(1);
    await expect(toast.locator("[data-dag-trash-undo]")).toBeInViewport({ ratio: 1 });
  } finally {
    await page.goto("about:blank").catch(() => undefined);
    await page.request.post("/api/vaults/open", { data: { path: BOARDS } }).catch(() => undefined);
    if (ws) await page.request.post("/api/vaults/close", { data: { id: ws, forget: true } }).catch(() => undefined);
    if (parent.startsWith(os.tmpdir()) && parent.length > os.tmpdir().length + 1)
      fs.rmSync(parent, { recursive: true, force: true });
  }
});

test("at 1440px nothing changed: one line, the name whole, Try again beside it", async ({ page }) => {
  await open(page, WIDE);
  const toast = await refused(page, "Buy milk");
  const text = toast.locator(".dag-toast__text");
  await expect(text).toHaveText(`Not made: Buy milk. ${REASON}`);
  const [t, a, n] = [
    await box(text),
    await box(toast.locator("[data-dag-caught-retry]")),
    await box(toast.locator(".dag-toast__name")),
  ];
  /* One line of 20px, with the action on the line's own row, to its right. */
  expect(t.height).toBeLessThanOrEqual(21);
  expect(a.x).toBeGreaterThanOrEqual(t.x + t.width - 1);
  expect(n.width).toBeGreaterThan(40);
});

test("at 1440px a long title still gives way in its middle on one line", async ({ page }) => {
  await open(page, WIDE);
  const title = `${LONG} ${LONG}`;
  const toast = await refused(page, title);
  const text = toast.locator(".dag-toast__text");
  expect((await box(text)).height).toBeLessThanOrEqual(21);
  const head = toast.locator(".dag-toast__head");
  expect(await head.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  await expect(toast.locator(".dag-toast__tail")).toHaveText(title.slice(-10));
  await expect(toast.locator("[data-dag-caught-retry]")).toBeInViewport({ ratio: 1 });
});

for (const theme of ["neutral", "neutral-dark", "paper", "paper-dark"] as const) {
  test(`the toast at 390px, in ${theme}`, async ({ page }) => {
    await open(page, PHONE, theme);
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme, { timeout: 30_000 });
    const toast = await refused(page, "Buy milk");
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.mouse.move(0, 0);
    await expect(toast).toHaveScreenshot(`toast-phone-${theme}.png`);
    /* A title wider than the line: its middle gives way, its ending stays. */
    await toast.locator("[data-dag-toast-dismiss]").click();
    const long = await refused(page, LONG);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.mouse.move(0, 0);
    await expect(long).toHaveScreenshot(`toast-phone-long-${theme}.png`);
  });
}
