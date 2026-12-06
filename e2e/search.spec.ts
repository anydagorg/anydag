import fs from "node:fs";
import path from "node:path";

import { BOARDS, openSearch } from "./boards";
import { expect, test, type Page } from "./fixture";

/**
 * Search across the text of every board and note, as a page in a tab (#677).
 *
 * What the work set out to do: **a search returns matches from notes and boards in one list**, and
 * **a board result opens the board centred on the matching element**. A note result opens with the
 * caret on the matching block, which is the same promise made about the other kind of document.
 * The page is opened from the field's last row with the words carried over; it stays in its tab and
 * Back returns to it, with its query.
 *
 * Each test owns a folder and a word nobody else on the machine has written, because the suite runs
 * wide over one `boards/` and the index is the whole vault's.
 */

let id = "";
let folder = "";
let word = "";
/** Files a miss made at the vault's top level: removed by their exact path, never a prefix. */
let made: string[] = [];
const board = () => `${folder}/plan`;
const note = () => `${folder}/journal`;

/* The match is far from the origin on purpose: a board that opened on its fit and happened to show
   the item would pass a check that only asked whether the item was on screen. */
const BOARD = (w: string) => `---
title: Search plan
---

\`\`\`md {#near x=0 y=0 w=320}
Nothing to see here.
\`\`\`

\`\`\`md {#far x=2400 y=1600 w=320}
The ${w} lives here.
\`\`\`
`;

const NOTE = (w: string) => `---
title: Journal
---
# Monday

Filler paragraph one.

Filler paragraph two.

- first item
- the ${w}list item
- third item

The ${w}para is in this paragraph.
`;

test.beforeEach(({}, info) => {
  id = info.testId.toLowerCase().replace(/[^a-z0-9]+/g, "");
  folder = `e2e-search-${id}`;
  word = `zq${id.slice(-8)}`;
  fs.mkdirSync(path.join(BOARDS, folder), { recursive: true });
  fs.writeFileSync(path.join(BOARDS, `${board()}.board.md`), BOARD(word));
  fs.writeFileSync(path.join(BOARDS, `${note()}.note.md`), NOTE(word));
});
test.afterEach(() => {
  fs.rmSync(path.join(BOARDS, folder), { recursive: true, force: true });
  for (const file of made) if (file.startsWith(`${BOARDS}${path.sep}`)) fs.rmSync(file, { force: true });
  made = [];
});

async function ready(page: Page): Promise<void> {
  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
}

/** Open the Search page through the field, as a person does, with `q` in its box. */
async function searchFor(page: Page, q: string): Promise<void> {
  await openSearch(page, q);
}

const input = (page: Page) => page.locator("[data-dag-search-input]");
const hit = (page: Page, name: string, part: string) => page.locator(`[data-dag-hit="${name}"][data-dag-hit-part="${part}"]`);
const group = (page: Page, name: string) => page.locator(`[data-dag-search-file="${name}"]`);

/**
 * The words the note marked as found. A CSS highlight, not an attribute — ProseMirror redraws any
 * attribute it did not set — so this reads the browser's highlight registry rather than the DOM.
 */
const found = (page: Page) =>
  page.evaluate(() => {
    const h = (CSS as unknown as { highlights?: Map<string, Iterable<Range>> }).highlights?.get("dag-found");
    return h ? [...h].map((r) => r.toString()).join(" ") : "";
  });

test("one list holds matches from boards and notes, each where the words are", { tag: "@smoke" }, async ({ page }) => {
  await page.goto(`/?board=${board()}`);
  await ready(page);
  await searchFor(page, word);
  await expect(hit(page, board(), "far")).toBeVisible();
  /* A block nothing has anchored is named by its line in the file, frontmatter counted. */
  await expect(hit(page, note(), "L14")).toBeVisible();
  await expect(hit(page, note(), "L11")).toBeVisible();
  /* The words that matched are marked, and only those. */
  await expect(hit(page, board(), "far").locator("mark")).toHaveText([word]);
  await expect(page.locator("[data-dag-search-count]")).toContainText("3 results");
});

test("the tab says the query, and Back returns to the page with it", { tag: "@smoke" }, async ({ page }) => {
  await page.goto(`/?board=${board()}`);
  await ready(page);
  await searchFor(page, word);

  const tab = page.locator('[data-dag-doctab-kind="search"]');
  await expect(tab).toHaveText(`Search: ${word}`);

  await hit(page, note(), "L14").click();
  await expect(page.locator("[data-dag-note-view]")).toBeVisible();
  await page.locator("[data-dag-history-back]").click();
  await expect(page.locator("[data-dag-search-page]")).toBeVisible();
  await expect(input(page)).toHaveValue(word);
  await expect(tab).toHaveText(`Search: ${word}`);
});

test("a file that matched by name and in its text is listed once, under its passage group", async ({ page }) => {
  const spec = `${folder}/api-spec`;
  fs.writeFileSync(
    path.join(BOARDS, `${spec}.board.md`),
    `---
title: API spec
---

\`\`\`md {#body x=0 y=0 w=320}
The API spec lives here.
\`\`\`
`,
  );

  await page.goto(`/?board=${board()}`);
  await ready(page);
  await searchFor(page, "API spec");

  /* One group, one passage, and no second row under *Names*. */
  await expect(group(page, spec)).toHaveCount(1);
  await expect(page.locator(`[data-dag-hit="${spec}"]`)).toHaveCount(1);
  await expect(page.locator(`[data-dag-board="${spec}"]`)).toHaveCount(0);
});

test("the switch by kind narrows the rows and never changes their order", async ({ page }) => {
  await page.goto(`/?board=${board()}`);
  await ready(page);
  await searchFor(page, word);
  await expect(hit(page, board(), "far")).toBeVisible();

  const all = page.locator('[data-dag-search-kind="all"]');
  await expect(all).toContainText("3");
  await page.locator('[data-dag-search-kind="board"]').click();
  await expect(page.locator('[data-dag-hit-kind="board"]')).toHaveCount(1);
  await expect(page.locator('[data-dag-hit-kind="note"]')).toHaveCount(0);

  await page.locator('[data-dag-search-kind="note"]').click();
  await expect(page.locator('[data-dag-hit-kind="board"]')).toHaveCount(0);
  await expect(page.locator('[data-dag-hit-kind="note"]')).toHaveCount(2);
});

test("a name that matches nothing is made from the page, at the vault's top level, and opens", async ({ page }) => {
  const madeName = `e2e-made-${id.slice(-8)}`;
  made.push(path.join(BOARDS, `${madeName}.board.md`));
  await page.goto(`/?board=${board()}`);
  await ready(page);
  await searchFor(page, madeName);

  /* What a miss offers, in the order Enter presses: the board first. */
  const offer = page.locator("[data-dag-hits-new-board]");
  await expect(offer).toBeVisible({ timeout: 15_000 });
  await expect(offer).toContainText(madeName);

  await input(page).press("Enter");
  await expect(page.locator("[data-dag-search-page]")).toHaveCount(0);
  await expect.poll(() => new URL(page.url()).searchParams.get("board")).toBe(madeName);
  await expect(page.locator("[data-dag-empty-board]")).toBeVisible();
  await expect(page.locator("[data-dag-open-boards]")).toContainText(madeName);
  expect(fs.existsSync(path.join(BOARDS, `${madeName}.board.md`))).toBe(true);
});

test("the note offer makes a note with the words as its title", async ({ page }) => {
  const madeName = `e2e-note-${id.slice(-8)}`;
  made.push(path.join(BOARDS, `${madeName}.md`));
  await page.goto(`/?note=${note()}`);
  await ready(page);
  await searchFor(page, madeName);

  await page.locator("[data-dag-hits-new-note]").click();
  await expect(page.locator("[data-dag-search-page]")).toHaveCount(0);
  await expect.poll(() => new URL(page.url()).searchParams.get("note")).toBe(madeName);
  await expect(page.locator(".dag-toolbar__title")).toHaveText(madeName);
  /* A note is stored as `.md`; `.note.md` is the other suffix it is read under. */
  expect(fs.existsSync(path.join(BOARDS, `${madeName}.md`))).toBe(true);
});

test("a board result opens the board centred on the matching item, selected", { tag: ["@smoke", "@J-SEARCH"] }, async ({
  page,
}) => {
  /* Finding is reading: the file the search lands on is what it was. */
  const planFile = path.join(BOARDS, `${board()}.board.md`);
  const planBefore = fs.readFileSync(planFile, "utf8");
  await page.goto(`/?board=${board()}`);
  await ready(page);
  await searchFor(page, word);
  await hit(page, board(), "far").click();
  await expect(page.locator("[data-dag-search-page]")).toHaveCount(0);

  const item = page.locator('[data-dag-item="far"]');
  await expect(item).toHaveAttribute("data-dag-selected", "");
  /* Shown, not magnified: a small note is drawn at its own size. */
  await expect(page.locator(".dag-viewport")).toHaveAttribute("data-zoom", "1");
  const view = (await page.locator(".dag-viewport").boundingBox())!;
  const box = (await item.boundingBox())!;
  expect(Math.abs(box.x + box.width / 2 - (view.x + view.width / 2))).toBeLessThan(4);
  expect(Math.abs(box.y + box.height / 2 - (view.y + view.height / 2))).toBeLessThan(4);
  /* And the part is let go once shown, or the next board opened would go looking for `far` too. */
  await expect(page).not.toHaveURL(/#/);
  expect(fs.readFileSync(planFile, "utf8")).toBe(planBefore);
});

test("a result on another board opens that board on the item", async ({ page }) => {
  await page.goto("/?board=demo");
  await ready(page);
  await searchFor(page, word);
  await hit(page, board(), "far").click();
  await expect(page).toHaveURL(new RegExp(`board=${folder}`));
  await expect(page.locator('[data-dag-item="far"]')).toHaveAttribute("data-dag-selected", "");
  await expect(page.locator(".dag-viewport")).toHaveAttribute("data-zoom", "1");
});

test("a note result opens the note with the caret on the matching block", async ({ page }) => {
  await page.goto(`/?board=${board()}`);
  await ready(page);
  await searchFor(page, `${word}para`);
  await hit(page, note(), "L14").click();
  await expect(page).toHaveURL(new RegExp(`note=${folder}`));
  await expect.poll(() => found(page)).toContain(`${word}para`);
  /* The caret is in it: typing goes where the match was. */
  await expect(page.locator("[data-dag-note-editor] [contenteditable=true]")).toBeFocused();
  const caret = await page.evaluate(() => window.getSelection()?.anchorNode?.textContent ?? "");
  expect(caret).toContain(`${word}para`);
  await expect(page).not.toHaveURL(/#/);
});

test("a match inside a list opens on its own item, not the first", async ({ page }) => {
  await page.goto(`/?note=${note()}`);
  await ready(page);
  await searchFor(page, `${word}list`);
  await hit(page, note(), "L11").click();
  await expect.poll(() => found(page)).toContain(`${word}list item`);
  expect(await found(page)).not.toContain("first item");
});

test("a block somebody anchored is found by its anchor, and opens there", async ({ page }) => {
  /* A line number is what a block has before anybody pointed at it; an anchor is better, because it
     survives an edit above the block. The corpus names the block by it when it has one. */
  fs.writeFileSync(path.join(BOARDS, `${note()}.note.md`), `${NOTE(word)}\nFiller after.\n\nThe ${word}anchored block. ^found\n`);
  await page.goto(`/?board=${board()}`);
  await ready(page);
  await searchFor(page, `${word}anchored`);
  await hit(page, note(), "^found").click();
  await expect(page).toHaveURL(new RegExp(`note=${folder}`));
  await expect.poll(() => found(page)).toContain(`${word}anchored block`);
  expect(await found(page)).not.toContain("Filler after");
  await expect(page).not.toHaveURL(/#/);
});

test("a reference to an item opens its board framed on it, in the editor and not only the view", async ({ page }) => {
  const { docs } = (await (await page.request.get("/__board/index")).json()) as { docs: { id: string; name: string }[] };
  const ident = docs.find((d) => d.name === board())!.id;
  /* `?ref=` is what following `[…](dag:<id>#far)` does, and the read-only view's part handling came first. */
  await page.goto(`/?ref=${ident}#far`);
  await expect(page).toHaveURL(new RegExp(`board=${folder}`));
  await expect(page.locator('[data-dag-item="far"]')).toHaveAttribute("data-dag-selected", "");
  await expect(page.locator(".dag-viewport")).toHaveAttribute("data-zoom", "1");
  await expect(page).not.toHaveURL(/#/);
});

test("a part the board does not have opens the board as it would open anyway, and is let go", async ({ page }) => {
  await page.goto(`/?board=${board()}#nothing-called-this`);
  await ready(page);
  await expect(page).not.toHaveURL(/#/);
  await expect(page.locator("[data-dag-item][data-dag-selected]")).toHaveCount(0);
});

test("the list follows an edit made while the page is open", async ({ page }) => {
  await page.goto(`/?board=${board()}`);
  await ready(page);
  await searchFor(page, `${word}later`);
  await expect(page.locator("[data-dag-hits-empty]")).toContainText("matches");
  /* Written by the other writer, with the page still up: the change feed says so, and the index
     asks again. */
  fs.writeFileSync(
    path.join(BOARDS, `${board()}.board.md`),
    `${BOARD(word)}\n\`\`\`md {#late x=0 y=400}\nAdded ${word}later on.\n\`\`\`\n`,
  );
  await expect(hit(page, board(), "late")).toBeVisible({ timeout: 10_000 });
});

test("a word written a moment ago is found by the next query", async ({ page }) => {
  await page.goto(`/?board=${board()}`);
  await ready(page);
  await searchFor(page, `${word}fresh`);
  await expect(page.locator("[data-dag-hits-empty]")).toContainText("matches");
  /* The other writer, and then a different query at once: the server reads the vault per query, so
     the answer does not wait for the change feed. */
  fs.writeFileSync(
    path.join(BOARDS, `${board()}.board.md`),
    `${BOARD(word)}\n\`\`\`md {#fresh x=0 y=800}\nWritten ${word}fresh just now.\n\`\`\`\n`,
  );
  await input(page).fill(`${word}fre`);
  await expect(hit(page, board(), "fresh")).toBeVisible({ timeout: 10_000 });
});

test("typing a word is one request to the server, and the page keeps no copy of the vault", async ({ page }) => {
  const asked: string[] = [];
  const corpus: string[] = [];
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (url.pathname === "/__board/search") asked.push(url.searchParams.get("q") ?? "");
    if (url.pathname === "/__board/corpus") corpus.push(url.pathname);
  });
  await page.goto("/?search=");
  await expect(page.locator("[data-dag-search-page]")).toBeVisible();
  /* A key every 30 ms, well inside the pause that sends a query. */
  await input(page).pressSequentially(word, { delay: 30 });
  await expect(hit(page, board(), "far")).toBeVisible();
  expect(asked).toEqual([word]);
  expect(corpus).toEqual([]);
});

test("Tab reaches every control the pointer reaches, and each shows the one ring", async ({ page }) => {
  await page.goto(`/?board=${board()}`);
  await ready(page);
  await searchFor(page, word);
  await expect(hit(page, board(), "far")).toBeVisible();

  await input(page).focus();
  /* The clear ×, then the kind switch, then the first result: every one is a real button in the
     document's tab order, not a div with a click. */
  for (const selector of ["[data-dag-search-clear]", '[data-dag-search-kind="all"]', '[data-dag-search-kind="board"]']) {
    await page.keyboard.press("Tab");
    await expect(page.locator(selector)).toBeFocused();
    const ring = await page.evaluate(() => getComputedStyle(document.activeElement!).boxShadow);
    expect(ring, selector).not.toBe("none");
  }
  /* The first row is a `ListRow` whose name is the button: the ring is the row's. */
  let seen = false;
  for (let i = 0; i < 8 && !seen; i++) {
    await page.keyboard.press("Tab");
    const on = await page.evaluate(() => !!document.activeElement?.closest("[data-dag-hit]"));
    seen = on;
  }
  expect(seen).toBe(true);
  const rowRing = await page.evaluate(() => getComputedStyle(document.activeElement!.closest(".dag-listrow")!).boxShadow);
  expect(rowRing).not.toBe("none");
});

test("a page with no words says what to do, and is not a list of the vault", async ({ page }) => {
  await page.goto("/?search=");
  await expect(page.locator("[data-dag-search-page]")).toBeVisible();
  await expect(page.locator("[data-dag-search-page]")).toBeVisible();
  await expect(page.locator("[data-dag-search-empty]")).toContainText("Search the vault");
  /* The tree is the sidebar's: the page draws no rows until there are words. */
  await expect(page.locator("[data-dag-search-row]")).toHaveCount(0);
});
