import fs from "node:fs";
import path from "node:path";

import { BOARDS, openBoards } from "./boards";
import { expect, test, type Page } from "./fixture";

/**
 * The page foot: a document's own pages along the bottom, as plain words.
 *
 * It is not a second strip of tabs (#672, decision 3.3): the window row's tabs are boxes, and the
 * foot is words — the current one heavy with a rule under it, the others quiet, *Add page* a word
 * at the end. A one-page document draws no foot and its canvas takes the height. Every reorder
 * check reads the bytes on disk: the order of the tabs *is* the order of `pages:` in the
 * frontmatter, and nothing about it is editor state.
 *
 * One board per test: the suite runs in parallel and these write to disk.
 */

const DIR = BOARDS;

const board = (pages: [string, string][]): string =>
  `---\ntitle: Tabs\npages:\n${pages.map(([id, n]) => `  - id: ${id}\n    name: ${JSON.stringify(n)}`).join("\n")}\n---\n\n\`\`\`md {#a x=0 y=0}\nfirst\n\`\`\`\n`;

const THREE: [string, string][] = [
  ["one", "One"],
  ["two", "Two"],
  ["three", "Three"],
];

let name = "";
let file = "";
test.beforeEach(({}, info) => {
  name = `e2e-pages-${info.testId}`;
  file = path.join(DIR, `${name}.board.md`);
  fs.writeFileSync(file, board(THREE));
});
test.afterEach(() => {
  fs.rmSync(file, { force: true });
  fs.rmSync(path.join(DIR, `${name}-2.board.md`), { force: true });
});

const read = () => fs.readFileSync(file, "utf8");
/** The declared order, which is the only thing a reorder changes. */
const order = () => [...read().matchAll(/^ {2}- id: (\S+)$/gm)].map((m) => m[1]!);

async function open(page: Page, query = ""): Promise<void> {
  await page.goto(`/?board=${name}${query}`);
  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
}

const words = (page: Page) => page.locator("[data-dag-page]");

/** The computed style a greyscale screenshot judges: no box, no fill, and weight doing the work. */
async function look(page: Page, id: string) {
  return page.locator(`[data-dag-page="${id}"]`).evaluate((el) => {
    const s = getComputedStyle(el);
    return {
      background: s.backgroundColor,
      border: `${s.borderTopWidth} ${s.borderTopStyle}`,
      radius: s.borderTopLeftRadius,
      weight: s.fontWeight,
      colour: s.color,
      shadow: s.boxShadow,
    };
  });
}

/* ------------------------------------------------------------------------ where the foot is */

test("the foot is below the board, not in the toolbar", async ({ page }) => {
  await open(page);
  const bar = (await page.locator("[data-dag-pagefoot]").boundingBox())!;
  const view = (await page.locator(".dag-viewport").boundingBox())!;
  const tools = (await page.locator(".dag-toolbar").boundingBox())!;
  expect(bar.y).toBe(view.y + view.height);
  expect(bar.y).toBeGreaterThan(tools.y);
  /* 32 px, the design's foot (#672). */
  expect(bar.height).toBe(32);
  /*
   * It spans the window rather than the canvas — which is the whole reason it is a sibling of
   * `.dag-body` rather than something inside it.
   *
   * The claim that survives the sidebar's move to a dialog: the foot starts no further right than
   * the canvas and is at least as wide.
   */
  expect(bar.x).toBeLessThanOrEqual(view.x);
  expect(bar.width).toBeGreaterThanOrEqual(view.width);
});

test("a page is a word: no box, no fill, and weight and a rule do the work", async ({ page }) => {
  await open(page);
  const current = await look(page, "one");
  const other = await look(page, "two");

  expect(current.background).toBe("rgba(0, 0, 0, 0)");
  expect(current.border).toBe("0px none");
  expect(current.radius).toBe("0px");
  expect(other.background).toBe("rgba(0, 0, 0, 0)");
  expect(other.border).toBe("0px none");
  expect(other.radius).toBe("0px");

  /* The current one is heavy with a 2px rule under it; the others are regular. */
  expect(current.weight).toBe("600");
  expect(other.weight).toBe("400");
  expect(current.shadow).toContain("inset");
  expect(other.shadow).toBe("none");
  /* Quiet and current are told apart by tone too, never by hue. */
  expect(current.colour).not.toBe(other.colour);

  /* The window row's tab is the other shape, on the same page: a box with a fill. */
  const windowTab = page.locator("[data-dag-doctab]").first();
  const box = await windowTab.evaluate((el) => {
    const s = getComputedStyle(el);
    return { border: s.borderTopWidth, background: s.backgroundColor };
  });
  expect(box.border).not.toBe("0px");
  expect(box.background).not.toBe(current.background);
});

test("a long name is one truncated line, and the whole of it is the tooltip", async ({ page }) => {
  const long = "What the office actually produces, at some length";
  fs.writeFileSync(
    file,
    board([
      ["docs", long],
      ["b", "Second"],
    ]),
  );
  await open(page);

  const word = page.locator('[data-dag-page="docs"]');
  await expect(word).toHaveAttribute("title", long);

  const box = (await word.boundingBox())!;
  /* The foot is 32px: the word fills it, and its name stays on one line inside it. */
  expect(box.height).toBe(31);
  expect(await word.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  expect(await word.evaluate((el) => getComputedStyle(el).textOverflow)).toBe("ellipsis");
  expect(await word.evaluate((el) => el.scrollHeight)).toBeLessThanOrEqual(box.height);
});

test("a short name is still a target, and many words scroll rather than shrink", async ({ page }) => {
  const many: [string, string][] = Array.from({ length: 14 }, (_, i) => [`p${i}`, `Page number ${i}`]);
  fs.writeFileSync(file, board(many));
  await open(page);

  const first = (await page.locator('[data-dag-page="p0"]').boundingBox())!;
  /* The 24px floor every control in the shell has, even for a one-word page. */
  expect(first.width).toBeGreaterThanOrEqual(24);
  expect(first.height).toBe(31);

  /* Fourteen words at that width cannot fit, and the answer is the foot's own scroll — every word
     keeps its size, which is the whole point of a minimum. */
  const scroll = page.locator(".dag-pagefoot__scroll");
  expect(await scroll.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  const last = (await page.locator('[data-dag-page="p13"]').boundingBox())!;
  expect(last.width).toBeGreaterThanOrEqual(24);
});

/* ------------------------------------------------------------------------- one page, no foot */

test("a one-page board draws no foot, and adding a page takes its height", async ({ page }) => {
  fs.writeFileSync(file, `---\ntitle: One\n---\n\n\`\`\`md {#a x=0 y=0}\none\n\`\`\`\n`);
  await open(page);
  await expect(page.locator("[data-dag-pagefoot]")).toHaveCount(0);

  const app = (await page.locator(".dag-app").boundingBox())!;
  const one = (await page.locator(".dag-viewport").boundingBox())!;
  /* The canvas runs to the foot of the page, because there is no foot. */
  expect(one.y + one.height).toBe(app.y + app.height);

  /* The second page comes from the page header's `⋯`, as the design says. */
  await page.locator("[data-dag-page-more]").click();
  await page.locator("[data-dag-page-more-menu] [data-dag-page-add]").click();
  await expect(page.locator("[data-dag-pagefoot]")).toHaveCount(1);
  const two = (await page.locator(".dag-viewport").boundingBox())!;
  expect(one.height - two.height).toBe(32);
});

/* ----------------------------------------------------------------------------- the page menu */

test("a page is renamed and removed from its own menu", async ({ page }) => {
  await open(page);

  /* Right-click, as a pointer reaches it. The whole name is the target, no `×`. */
  await page.locator('[data-dag-page="two"]').click({ button: "right" });
  await expect(page.locator("[data-dag-page-menu]")).toBeVisible();
  await page.locator('[data-dag-page-menu-item="rename"]').click();
  await expect(page.locator("[data-dag-page-name]")).toBeVisible();
  await page.locator("[data-dag-page-name]").fill("Second");
  await page.locator("[data-dag-page-name]").press("Enter");
  await expect.poll(read, { timeout: 5_000 }).toMatch(/name: "?Second"?/);
  await expect(page.locator('[data-dag-page="two"]')).toHaveText("Second");

  await page.locator('[data-dag-page="two"]').click({ button: "right" });
  await page.locator("[data-dag-page-remove]").click();
  await expect.poll(order, { timeout: 5_000 }).toEqual(["one", "three"]);
  await expect(page.locator("[data-dag-pagefoot]")).toHaveCount(1);
});

test("the menu and the rename come from the keyboard too", async ({ page }) => {
  await open(page);
  await page.locator('[data-dag-page="two"]').focus();
  await page.keyboard.press("Shift+F10");
  await expect(page.locator("[data-dag-page-menu]")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-dag-page-menu]")).toHaveCount(0);

  /* F2 starts the name where it is drawn; Enter writes it. */
  await page.keyboard.press("F2");
  await expect(page.locator("[data-dag-page-name]")).toBeVisible();
  await page.locator("[data-dag-page-name]").fill("Second");
  await page.locator("[data-dag-page-name]").press("Enter");
  await expect.poll(read, { timeout: 5_000 }).toMatch(/name: "?Second"?/);
  await expect(page.locator('[data-dag-page="two"]')).toHaveText("Second");

  /* The focus ring is the chrome's one, on the word and on *Add page*. */
  const accent = await page.evaluate(() => {
    const probe = document.createElement("span");
    probe.style.color = "var(--dag-color-accent)";
    document.body.append(probe);
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  });
  await page.locator('[data-dag-page="two"]').focus();
  const wordRing = await page.locator('[data-dag-page="two"]').evaluate((el) => getComputedStyle(el).boxShadow);
  expect(wordRing).toContain(accent);
  await page.locator("[data-dag-page-add]").focus();
  const addRing = await page.locator("[data-dag-page-add]").evaluate((el) => getComputedStyle(el).boxShadow);
  expect(addRing).toContain(accent);

  /* The menu's rows are the menu's, walked by the arrows: Remove is the second one. */
  await page.locator('[data-dag-page="two"]').focus();
  await page.keyboard.press("Shift+F10");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect.poll(order, { timeout: 5_000 }).toEqual(["one", "three"]);
});

/* ---------------------------------------------------------------------------- reordering */

/** Drag one word onto a half of another. `at` is the fraction across the target. */
async function dragTab(page: Page, from: string, to: string, at: number): Promise<void> {
  const a = (await page.locator(`[data-dag-page="${from}"]`).boundingBox())!;
  const b = (await page.locator(`[data-dag-page="${to}"]`).boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * at, b.y + b.height / 2, { steps: 20 });
  await page.mouse.move(b.x + b.width * at, b.y + b.height / 2, { steps: 3 });
  await page.mouse.up();
}

test("dragging a page word past another reorders the pages in the file", async ({ page }) => {
  await open(page);
  await expect(words(page)).toHaveCount(3);

  await dragTab(page, "three", "one", 0.1);
  await expect.poll(order, { timeout: 5_000 }).toEqual(["three", "one", "two"]);
  await expect
    .poll(async () => words(page).evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.dagPage)))
    .toEqual(["three", "one", "two"]);

  /* The right half of a word means after it. */
  await dragTab(page, "three", "two", 0.9);
  await expect.poll(order, { timeout: 5_000 }).toEqual(["one", "two", "three"]);
});

test("a reorder is one undo, and it takes back the whole move", async ({ page }) => {
  await open(page);
  await dragTab(page, "three", "one", 0.1);
  await expect.poll(order, { timeout: 5_000 }).toEqual(["three", "one", "two"]);

  await page.locator(".dag-viewport").click({ position: { x: 700, y: 400 } });
  await page.keyboard.press("Control+z");
  await expect.poll(order, { timeout: 5_000 }).toEqual(["one", "two", "three"]);
});

test("a drag does not also open the page it let go over, and a click still does", async ({ page }) => {
  await open(page);
  /* The reorder ends on a different word than it began on, so no `click` is dispatched at all —
     which is why the suppression flag is cleared when a press starts rather than by a click. A
     flag waiting for an event that never comes swallows the *next* real click instead. */
  await dragTab(page, "three", "one", 0.1);
  await expect.poll(order, { timeout: 5_000 }).toEqual(["three", "one", "two"]);
  expect(new URL(page.url()).searchParams.get("page")).toBe(null);

  await page.locator('[data-dag-page="two"]').click();
  await expect.poll(() => new URL(page.url()).searchParams.get("page")).toBe("two");
});

test("shift and an arrow key move a page, which is the gesture without a pointer", async ({ page }) => {
  await open(page);
  await page.locator('[data-dag-page="one"]').focus();
  await page.keyboard.press("Shift+ArrowRight");
  await expect.poll(order, { timeout: 5_000 }).toEqual(["two", "one", "three"]);
});

/* ------------------------------------------------------------------- opening another board */

test("opening a board from the list lands on its first page", async ({ page }) => {
  /* A second board with one page, so the page id this one is on cannot exist over there. */
  const other = `${name}-2`;
  fs.writeFileSync(path.join(DIR, `${other}.board.md`), "---\ntitle: Other\n---\n\n```md {#z}\nz\n```\n");

  await open(page, "&page=three");
  await expect(page.locator('[data-dag-page="three"]')).toHaveAttribute("aria-selected", "true");

  await openBoards(page);
  await page.locator(`[data-dag-board="${other}"]`).click();
  await expect.poll(() => new URL(page.url()).searchParams.get("board")).toBe(other);
  /* `page=` is cleared with the switch, and what is on the one page over there is drawn — the
     defect was landing on `page-3` of a board that has no such page: a blank canvas. A board of one
     page draws no foot, so the item is what says so. */
  expect(new URL(page.url()).searchParams.get("page")).toBe(null);
  await expect(page.locator('[data-dag-item="z"]')).toBeVisible();
});

test("a shared link to a page that does not exist falls back to the first", async ({ page }) => {
  await open(page, "&page=page-9");
  await expect(page.locator('[data-dag-page="one"]')).toHaveAttribute("aria-selected", "true");
  await expect(page.locator('[data-dag-page][aria-selected="true"]')).toHaveCount(1);
});
