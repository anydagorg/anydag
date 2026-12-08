import fs from "node:fs";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";
import { clickOnHover } from "./hover";
import { holdFirst, renameRow, writesOf } from "./moves";
import { openSidebar } from "./sidebar";

/**
 * The open board renamed or moved from the sidebar while an edit of it is on its way (#1068), the
 * note's #607 and the quiz's and table's #1065 one kind over. The edit's `patch` went to the old name
 * after the move, which answered 404; the page let it go without a word, and drew the file as the
 * move left it. Each check holds the first patch until the move is asked for, then reads the bytes
 * of the moved file, and that the old name is sent nothing after the move — and answered no 404.
 *
 * One folder per test: the suite runs in parallel and these write to disk.
 */

test.describe.configure({ mode: "default" });

let folder = "";
let dir = "";
let problems: string[] = [];
/* Every patch the server answered 404: a write sent to a name the file no longer has. */
let missed: string[] = [];

test.beforeEach(({ page }, info) => {
  folder = `e2e-board-carry-${info.testId}`;
  dir = path.join(BOARDS, folder);
  fs.mkdirSync(dir, { recursive: true });
  problems = [];
  missed = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") problems.push(msg.text());
  });
  page.on("pageerror", (e) => problems.push(String(e)));
  page.on("response", (r) => {
    const url = new URL(r.url());
    if (url.pathname === "/__board/patch" && r.status() === 404) missed.push(url.searchParams.get("name") ?? "");
  });
});

test.afterEach(() => {
  /* Only the folder this check made, and only when it knows which (`CLAUDE.md`, *Things that will bite*). */
  if (folder) fs.rmSync(dir, { recursive: true, force: true });
  folder = "";
  expect(missed, "patches answered 404").toEqual([]);
  expect(problems, "console output").toEqual([]);
});

const BOARD = `---
title: pg
---

\`\`\`md {#one x=0 y=0 w=320}
The first card.
\`\`\`

\`\`\`md {#two x=400 y=0 w=320}
The second card.
\`\`\`

\`\`\`prompt {#ask x=0 y=320 w=420}
A caption
\`\`\`
`;

/** The board at `<folder>/<sub>/pg`, written; its name. */
function write(sub = ""): string {
  fs.mkdirSync(path.join(dir, sub), { recursive: true });
  fs.writeFileSync(path.join(dir, sub, "pg.board.md"), BOARD);
  return [folder, sub, "pg"].filter(Boolean).join("/");
}

const at = (...parts: string[]) => path.join(dir, ...parts);
const read = (file: string) => fs.readFileSync(file, "utf8");
const boardOf = (page: Page) => new URL(page.url()).searchParams.get("board");

async function open(page: Page, name: string) {
  await page.goto(`/?board=${name}`);
  await page.evaluate(() => localStorage.setItem("dag:library", "0"));
  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
}

/** Select a card where it is drawn and delete it: one patch. */
async function deleteCard(page: Page, id: string) {
  const box = (await page.locator(`[data-dag-item="${id}"]`).boundingBox())!;
  await page.mouse.click(box.x + 40, box.y + 12);
  await page.keyboard.press("Delete");
}

/** After the move: the page is on the new name, and what is deleted next goes to the moved file. */
async function nextEditLands(page: Page, name: string, file: string) {
  await expect.poll(() => boardOf(page), { timeout: 10_000 }).toBe(name);
  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
  await expect(page.locator('[data-dag-item="two"]')).toHaveCount(1);
  await deleteCard(page, "two");
  await expect.poll(() => read(file), { timeout: 10_000 }).not.toContain("The second card.");
}

test("a card deleted while the open board is renamed from the sidebar stays deleted in the renamed file (#1068)", async ({
  page,
}) => {
  const name = write();
  const writes = writesOf(page);
  const patch = await holdFirst(page, "patch");
  await open(page, name);
  await deleteCard(page, "one");
  await patch.sent;

  await renameRow(page, `[data-dag-sidebar-file="${name}"]`, name, "pg-renamed");
  /* A fix that writes first is waiting on the held request. */
  await page.waitForTimeout(500);
  patch.release();

  const renamed = at("pg-renamed.board.md");
  await expect.poll(() => fs.existsSync(renamed), { timeout: 10_000 }).toBe(true);
  await expect.poll(() => read(renamed), { timeout: 10_000 }).not.toContain("The first card.");
  await nextEditLands(page, `${folder}/pg-renamed`, renamed);
  expect(read(renamed)).not.toContain("The first card.");
  expect(read(renamed)).toContain("title: pg-renamed");
  expect(fs.existsSync(at("pg.board.md"))).toBe(false);
  await expect(page.locator('[data-dag-item="one"]')).toHaveCount(0);
  expect(writes.slice(writes.indexOf("move"))).not.toContain(`patch ${name}`);
});

test("a card deleted while the open board is moved into a folder stays deleted in the moved file (#1068)", async ({ page }) => {
  const name = write();
  fs.mkdirSync(at("sub"), { recursive: true });
  const writes = writesOf(page);
  const patch = await holdFirst(page, "patch");
  await open(page, name);
  await deleteCard(page, "one");
  await patch.sent;

  await openSidebar(page);
  await clickOnHover(page, `[data-dag-sidebar-file="${name}"]`, `[data-dag-sidebar-more="${name}"]`);
  await page.locator('[data-dag-sidebar-menu-item="move"]').click();
  await page.locator("[data-dag-sidebar-move-to]").selectOption(`${folder}/sub`);
  await page.waitForTimeout(500);
  patch.release();

  const moved = at("sub", "pg.board.md");
  await expect.poll(() => fs.existsSync(moved), { timeout: 10_000 }).toBe(true);
  await expect.poll(() => read(moved), { timeout: 10_000 }).not.toContain("The first card.");
  await nextEditLands(page, `${folder}/sub/pg`, moved);
  expect(read(moved)).not.toContain("The first card.");
  expect(fs.existsSync(at("pg.board.md"))).toBe(false);
  expect(writes.slice(writes.indexOf("move"))).not.toContain(`patch ${name}`);
});

test("a card deleted while the open board's folder is renamed from the sidebar stays deleted where the board went (#1068)", async ({
  page,
}) => {
  const sub = `${folder}/sub`;
  const name = write("sub");
  const writes = writesOf(page);
  const patch = await holdFirst(page, "patch");
  await open(page, name);
  await deleteCard(page, "one");
  await patch.sent;

  await renameRow(page, `[data-dag-sidebar-folder="${sub}"]`, sub, "sub-renamed");
  await page.waitForTimeout(500);
  patch.release();

  const moved = at("sub-renamed", "pg.board.md");
  await expect.poll(() => fs.existsSync(moved), { timeout: 10_000 }).toBe(true);
  await expect.poll(() => read(moved), { timeout: 10_000 }).not.toContain("The first card.");
  await nextEditLands(page, `${folder}/sub-renamed/pg`, moved);
  expect(read(moved)).not.toContain("The first card.");
  expect(writes.slice(writes.indexOf("move"))).not.toContain(`patch ${name}`);
});

test("what is typed in the properties panel while the open board is renamed from the sidebar lands in the renamed file (#1068)", async ({
  page,
}) => {
  const name = write();
  const writes = writesOf(page);
  const patch = await holdFirst(page, "patch");
  await open(page, name);
  /* The head, not the middle: the middle is the card's own text box, which keeps the keys. */
  await page.locator('[data-dag-item="ask"] .dag-prompt__head').click();
  await page.keyboard.press("Enter");
  const box = page.locator("[data-dag-body]");
  await expect(box).toHaveValue("A caption");
  await box.click();
  await box.press("End");
  await page.keyboard.type("!");
  /* The panel's first write is out and held; what is typed after it waits behind it. */
  await patch.sent;
  await page.keyboard.type(" And more.");

  await renameRow(page, `[data-dag-sidebar-file="${name}"]`, name, "pg-renamed");
  await page.waitForTimeout(500);
  patch.release();

  const renamed = at("pg-renamed.board.md");
  await expect.poll(() => fs.existsSync(renamed), { timeout: 10_000 }).toBe(true);
  await expect.poll(() => read(renamed), { timeout: 10_000 }).toContain("A caption! And more.");
  await nextEditLands(page, `${folder}/pg-renamed`, renamed);
  expect(read(renamed)).toContain("A caption! And more.");
  expect(fs.existsSync(at("pg.board.md"))).toBe(false);
  expect(writes.slice(writes.indexOf("move"))).not.toContain(`patch ${name}`);
});
