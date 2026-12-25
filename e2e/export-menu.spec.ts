import fs from "node:fs";
import path from "node:path";

import { BOARDS, boardId } from "./boards";
import { exportAs, openExport } from "./export";
import { expect, test, type Page } from "./fixture";

/**
 * Export at the top right, and a note saved as a PDF.
 *
 * A PDF is the browser's own print — `src/export/print.ts` says why — and a print dialog is nothing a
 * test can press. So every check here replaces `window.print` with a recorder that reads, at the
 * moment the dialog would open, what the dialog would have printed: the page's title (the PDF's file
 * name), the element set out for paper, and what the print stylesheet does to everything else. That
 * is exactly the state the browser photographs. `anydag note export --format pdf` is the other half,
 * printing that same element through Chromium's own PDF writer.
 *
 * Each test writes its own files, named for its test id, because the suite runs in parallel against
 * one directory.
 */

const DIR = BOARDS;

const NOTE = `---
title: Launch checklist
---
# Before the launch

The **orders** table is ready, and \`place()\` is idempotent.

- load test
- a second region
`;

const BOARD = `---
title: Print scratch
---

\`\`\`md {#one x=0 y=0 w=320}
The first item.
\`\`\`
`;

let stem = "";
const made: string[] = [];
let problems: string[] = [];

test.beforeEach(({ page }, info) => {
  stem = `e2e-export-${info.testId}`;
  problems = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") problems.push(msg.text());
  });
  page.on("pageerror", (e) => problems.push(String(e)));
});

test.afterEach(() => {
  for (const f of made.splice(0)) fs.rmSync(f, { force: true, recursive: true });
});

function write(name: string, kind: "note" | "board", text: string): string {
  const file = path.join(DIR, `${name}.${kind}.md`);
  fs.writeFileSync(file, text);
  made.push(file);
  return file;
}

async function ready(page: Page, query: string): Promise<void> {
  await page.goto(`/?${query}`);
  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
  await page.evaluate(() => document.fonts.ready);
}

async function saved(page: Page, act: () => Promise<void>): Promise<{ name: string; bytes: Buffer }> {
  const [dl] = await Promise.all([page.waitForEvent("download"), act()]);
  return { name: dl.suggestedFilename(), bytes: fs.readFileSync((await dl.path())!) };
}

/** What the print dialog would have been handed, recorded instead of opened. */
interface Printed {
  title: string;
  text: string;
  /** The theme the sheet is drawn in, and the one the screen is. */
  sheet: string | undefined;
  screen: string | undefined;
  /** Under the print media query: whether the app is off the page and the sheet on it. */
  appShown: boolean;
  sheetShown: boolean;
  embeds: { ready: boolean; items: number }[];
}

async function recordPrint(page: Page): Promise<void> {
  await page.evaluate(() => {
    (window as unknown as { __printed: unknown[] }).__printed = [];
    window.print = () => {
      const sheet = document.querySelector<HTMLElement>(".dag-print");
      const app = document.querySelector<HTMLElement>("#root");
      (window as unknown as { __printed: unknown[] }).__printed.push({
        title: document.title,
        text: sheet?.textContent ?? "",
        sheet: sheet?.dataset.theme,
        screen: document.documentElement.dataset.theme,
        appShown: app ? getComputedStyle(app).display !== "none" : false,
        sheetShown: sheet ? getComputedStyle(sheet).visibility === "visible" : false,
        embeds: Array.from(sheet?.querySelectorAll<HTMLElement>("[data-dag-embed-kind]") ?? []).map((e) => ({
          ready: e.hasAttribute("data-dag-embed-ready"),
          items: e.querySelectorAll(".dag-item").length,
        })),
      });
    };
  });
}

const printed = (page: Page) => page.evaluate(() => (window as unknown as { __printed: Printed[] }).__printed);

test("a PDF from Neutral Dark prints in the light Neutral", async ({ page }) => {
  const name = `${stem}-note-neutral-dark`;
  write(name, "note", NOTE);
  await ready(page, `note=${name}&theme=neutral-dark`);
  await expect(page.locator("[data-dag-pageheader] [data-dag-export]")).toBeVisible({ timeout: 15_000 });

  await recordPrint(page);
  await page.emulateMedia({ media: "print" });
  await exportAs(page, "pdf");
  await expect.poll(async () => (await printed(page)).length).toBe(1);
  const [got] = await printed(page);
  expect(got!.screen).toBe("neutral-dark");
  /* A dark theme prints in its own light twin, so the sheet keeps Neutral's system face and metrics. */
  expect(got!.sheet).toBe("neutral");
});

test("a note saves as its own file, and as a PDF in the light theme, under its title", { tag: ["@smoke", "@J-EXPORT"] }, async ({
  page,
}) => {
  const name = `${stem}-note`;
  const file = write(name, "note", NOTE);
  await ready(page, `note=${name}&theme=paper-dark`);
  /* The button waits for the note to be known, as Share beside it does. */
  await expect(page.locator("[data-dag-pageheader] [data-dag-export]")).toBeVisible({ timeout: 15_000 });

  const md = await saved(page, () => exportAs(page, "md"));
  expect(md.name).toBe(`${name}.note.md`);
  expect(md.bytes.toString("utf8")).toBe(NOTE);

  await recordPrint(page);
  /* The print stylesheet is what the dialog applies; with it on, the recorder reads what is printed. */
  await page.emulateMedia({ media: "print" });
  await exportAs(page, "pdf");
  await expect.poll(async () => (await printed(page)).length).toBe(1);
  const [got] = await printed(page);

  /* The frontmatter title is the file name the dialog offers, and the sheet's first line. */
  expect(got!.title).toBe("Launch checklist");
  expect(got!.text.startsWith("Launch checklist")).toBe(true);
  expect(got!.text).toContain("Before the launch");
  expect(got!.text).toContain("a second region");
  /* Paper is light whatever the screen wears. */
  expect(got!.screen).toBe("paper-dark");
  expect(got!.sheet).toBe("paper");
  /* Only the sheet is on the page. */
  expect(got!.appShown).toBe(false);
  expect(got!.sheetShown).toBe(true);

  /* And afterwards nothing of it is left: the sheet, the title and the attribute that hides the app. */
  await expect(page.locator(".dag-print")).toHaveCount(0);
  expect(await page.evaluate(() => document.title)).toBe("AnyDag");
  expect(await page.evaluate(() => document.documentElement.hasAttribute("data-dag-printing"))).toBe(false);
  await expect(page.locator("[data-dag-pageheader]")).toBeVisible();

  /* An export is a read: the file is exactly what it was. */
  expect(fs.readFileSync(file, "utf8")).toBe(NOTE);
  expect(problems).toEqual([]);
});

test("a note's PDF waits for the board it embeds to be drawn", async ({ page }) => {
  const board = `${stem}-board`;
  write(board, "board", BOARD);
  /* The id is the store's, minted when the file is first listed — which this waits for. */
  const id = await boardId(page, board);

  const name = `${stem}-note`;
  write(name, "note", `# Where it runs\n\n![Print scratch](dag:${id})\n\nAfter the board.\n`);
  await ready(page, `note=${name}`);
  await expect(page.locator("[data-dag-pageheader] [data-dag-export]")).toBeVisible({ timeout: 15_000 });

  await recordPrint(page);
  await exportAs(page, "pdf");
  await expect.poll(async () => (await printed(page)).length, { timeout: 30_000 }).toBe(1);
  const [got] = await printed(page);
  /* No frontmatter title: the note's name is what the dialog offers. */
  expect(got!.title).toBe(name);
  /* The embed is the board, drawn — not a card with its name on it, and not frames still empty. */
  expect(got!.embeds).toEqual([{ ready: true, items: 1 }]);
  expect(got!.text).toContain("The first item.");
  expect(got!.text).toContain("After the board.");
  expect(problems).toEqual([]);
});

test("the Export menu is walked with the arrows and put away with Escape", async ({ page }) => {
  const name = `${stem}-board`;
  write(name, "board", BOARD);
  await ready(page, `board=${name}`);

  await openExport(page);
  const items = page.locator("[data-dag-export-as]");
  await expect(page.locator("[data-dag-export-heading]")).toHaveText("Export board");
  await expect(items).toHaveText(["SVG", "PNG (2×)", "Board file (.board.md)", "Copy SVG source"]);
  /* The first choice has the focus the moment the menu opens; the arrows wrap. */
  await expect(items.nth(0)).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(items.nth(1)).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await expect(items.nth(3)).toBeFocused();

  /* One Escape shuts the menu and hands the focus back to the button, and the board keeps its own. */
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-dag-export-menu]")).toHaveCount(0);
  await expect(page.locator("[data-dag-export]")).toBeFocused();
  expect(problems).toEqual([]);
});

/** Two notes joined by a line that carries a text card, and a third joined to the first by a labelled one. */
const LINKED = `---
title: Export scope
---

\`\`\`md {#one x=0 y=0 w=240}
The first item.
\`\`\`

\`\`\`md {#two x=480 y=0 w=240}
The second item.
\`\`\`

\`\`\`md {#three x=0 y=320 w=240}
The third item.
\`\`\`

\`\`\`md {#why}
between them
\`\`\`

\`\`\`edges {#lines}
one --> two text=why
one --> three "to the one left out"
\`\`\`
`;

async function pick(page: Page, id: string, add = false): Promise<void> {
  const at = (await page.locator(`[data-dag-item="${id}"]`).boundingBox())!;
  if (add) await page.keyboard.down("Shift");
  await page.mouse.click(at.x + 12, at.y + 8);
  if (add) await page.keyboard.up("Shift");
  await expect(page.locator(`[data-dag-item="${id}"][data-dag-selected]`)).toHaveCount(1);
}

test("Export follows the selection, and says what it saves", { tag: ["@smoke", "@J-EXPORT"] }, async ({ page }) => {
  const name = `${stem}-board`;
  const file = write(name, "board", LINKED);
  await ready(page, `board=${name}`);
  /* The page's `⋯` has no format in it, and there is one Export on the page. */
  await page.locator("[data-dag-page-more]").click();
  await expect(page.locator('[data-dag-page-more-item="rename"]')).toBeVisible();
  await expect(page.locator('[data-dag-page-more-item^="export"]')).toHaveCount(0);
  await page.keyboard.press("Escape");

  await pick(page, "one");
  await expect(page.locator("[data-dag-selbar]")).toBeVisible();
  await expect(page.locator("[data-dag-selbar] [data-dag-selbar-export], [data-dag-export]")).toHaveCount(1);
  await openExport(page);
  await expect(page.locator("[data-dag-export-heading]")).toHaveText("Export 1 item");
  await page.keyboard.press("Escape");

  await pick(page, "two", true);
  await openExport(page);
  await expect(page.locator("[data-dag-export-heading]")).toHaveText("Export 2 items");
  /* A board file is a whole board, so it is the one format items do not have. */
  await expect(page.locator("[data-dag-export-as]")).toHaveText(["SVG", "PNG (2×)", "Copy SVG source"]);
  const some = (await saved(page, () => exportAs(page, "svg"))).bytes.toString("utf8");
  expect(some).toContain("The first item.");
  expect(some).toContain("The second item.");
  expect(some).not.toContain("The third item.");
  /* The line between the two comes with them, and the text it carries; the one to the item left out does not. */
  expect(some).toContain("between them");
  expect(some.match(/data-dag-edge="/g)).toHaveLength(1);
  expect(some).not.toContain("to the one left out");
  /* Nothing is let go by exporting it. */
  await expect(page.locator("[data-dag-selected]")).toHaveCount(2);

  await page.keyboard.press("Escape");
  await expect(page.locator("[data-dag-selected]")).toHaveCount(0);
  const all = (await saved(page, () => exportAs(page, "svg"))).bytes.toString("utf8");
  expect(all).toContain("The third item.");
  expect(all).toContain("to the one left out");
  expect(all.match(/data-dag-edge="/g)).toHaveLength(2);
  /* An export is a read. */
  expect(fs.readFileSync(file, "utf8")).toBe(LINKED);
  expect(problems).toEqual([]);
});

test("the SVG's source is copied, for a board and for an item", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const name = `${stem}-board`;
  write(name, "board", LINKED);
  await ready(page, `board=${name}`);
  const copied = () => page.evaluate(() => navigator.clipboard.readText());

  await exportAs(page, "copy");
  await expect.poll(copied).toContain("The third item.");
  await pick(page, "one");
  await exportAs(page, "copy");
  await expect.poll(copied).not.toContain("The third item.");
  expect(await copied()).toContain("The first item.");
  expect(problems).toEqual([]);
});

test("find and run exports the selection too", async ({ page }) => {
  const name = `${stem}-board`;
  write(name, "board", LINKED);
  await ready(page, `board=${name}`);
  await pick(page, "one");
  await pick(page, "two", true);
  await page.keyboard.press("Control+k");
  await page.locator("[data-dag-find-input]").fill("export items svg");
  const row = page.locator('[data-dag-find-command="export-svg"]');
  await expect(row).toHaveText("Export 2 items as SVG");
  const svg = (await saved(page, () => row.click())).bytes.toString("utf8");
  expect(svg).toContain("The second item.");
  expect(svg).not.toContain("The third item.");
  expect(problems).toEqual([]);
});

test("on a phone a board keeps its Export button, 44px and inside the window", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const name = `${stem}-board`;
  write(name, "board", LINKED);
  await ready(page, `board=${name}`);
  const button = (await page.locator("[data-dag-export]").boundingBox())!;
  expect(button.width).toBeGreaterThanOrEqual(44);
  expect(button.height).toBeGreaterThanOrEqual(44);
  await openExport(page);
  const menu = (await page.locator("[data-dag-export-menu]").boundingBox())!;
  expect(menu.x).toBeGreaterThanOrEqual(0);
  expect(menu.x + menu.width).toBeLessThanOrEqual(390);
  for (const row of await page.locator("[data-dag-export-as]").all())
    expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(problems).toEqual([]);
});

test("printing without Export prints the page as it always did", async ({ page }) => {
  /* The stylesheet that takes the app off the paper is scoped to the moment a note is being exported:
     unscoped, ctrl+P anywhere in the app would print a blank sheet. */
  const name = `${stem}-note`;
  write(name, "note", NOTE);
  await ready(page, `note=${name}`);
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".dag-note-view")).toBeVisible();
  await expect(page.locator(".dag-print")).toHaveCount(0);
});
