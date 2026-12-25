import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";
import { clickOnHover } from "./hover";
import { openSidebar } from "./sidebar";
import { vaultKey } from "./vault";

/**
 * Folders in the sidebar: made, named, filled, emptied, renamed and moved.
 *
 * A folder is a **directory**, and a board's name carries the one it is in — `reference/erd` is the
 * board in `reference/`. So moving a board between folders is a rename, and what a name cannot
 * express is a folder with nothing in it yet (`/mkdir`, `/rmdir`) and a folder moving with
 * everything in it (`/mvdir`, which is new). These lived in the search dialog until the sidebar
 * took the file operations; the search is a search now.
 *
 * Every check reads the filesystem, because that is what a folder is here. Each test owns one
 * parent folder and works inside it: the suite runs in parallel over one `boards/`, and keeping a
 * test's rows side by side is what makes a drag two nearby points rather than a scroll.
 */

const DIR = BOARDS;
const BOARD = "---\ntitle: Filed\n---\n\n```md {#a x=0 y=0}\nhi\n```\n";

let id = "";
let parent = "";
let loose = "";
test.beforeEach(({}, info) => {
  id = info.testId.toLowerCase().replace(/[^a-z0-9]+/g, "");
  parent = `e2e-folder-${id}`;
  loose = `e2e-filed-${id}`;
  fs.mkdirSync(path.join(DIR, parent, "b"), { recursive: true });
  fs.writeFileSync(path.join(DIR, parent, "plan.board.md"), BOARD);
  /* An asset beside it: a move that left `x.assets/` behind would break every `image` fence in the
     file it had just moved, so the routes carry it and this is what proves they still do. */
  fs.mkdirSync(path.join(DIR, parent, "plan.assets"), { recursive: true });
  fs.writeFileSync(path.join(DIR, parent, "plan.assets", "shot.txt"), "asset");
});
test.afterEach(() => {
  for (const p of [parent, `${loose}.board.md`, `${loose}.assets`])
    fs.rmSync(path.join(DIR, p), { recursive: true, force: true });
});

const at = (...p: string[]) => path.join(DIR, ...p);
const there = (...p: string[]) => fs.existsSync(at(...p));
const folderRow = (name: string) => `[data-dag-sidebar-folder="${name}"]`;
const fileRow = (name: string) => `[data-dag-sidebar-file="${name}"]`;

async function open(page: Page, board = `${parent}/plan`): Promise<void> {
  await page.goto(`/?board=${board}`);
  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
  await openSidebar(page);
}

/**
 * A row's `⋯`, then one item of its menu. The tools are there on hover and focus alone.
 *
 * **The item is clicked only in this row's own menu** (`data-dag-sidebar-menu` names its row), and
 * the pair is retried until it is: a row shifting under the pointer between the hover and the click
 * opens a neighbour's menu or none, and *Move* in a neighbour's menu moves the neighbour.
 */
async function menu(page: Page, row: string, more: string, item: string): Promise<void> {
  const mine = page.locator(`[data-dag-sidebar-menu="${more}"]`);
  await expect(async () => {
    if (!(await mine.isVisible())) await clickOnHover(page, row, `[data-dag-sidebar-more="${more}"]`);
    await mine.locator(`[data-dag-sidebar-menu-item="${item}"]`).click({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
}

/** A point on the page's top bar, right of the sidebar: no drop target, and never a row that moves. */
const LET_GO = { x: 700, y: 20 };

/**
 * Press a row and pick it up — that row and no other — and answer where it was pressed.
 *
 * **Pressed only when the pointer is over it, and kept only when it is the row lifted**, because the
 * rows move under the pointer: the other workers make and delete their own folders at the top level
 * of this same tree, and one appearing above ours between reading the row's box and pressing shifts
 * every row by one. The press then picked up a neighbour — in one nightly, another test's whole
 * folder, which the drop below then moved into this test's `b`, failing both (#963, #964). So the
 * point is asked what is under it before the button goes down, and a press that lifted anything else
 * is let go over the top bar, where letting go moves nothing, and made again.
 */
async function pickUp(page: Page, from: string): Promise<{ x: number; y: number }> {
  let at = { x: 0, y: 0 };
  let pressed = false;
  await expect(async () => {
    if (pressed) {
      await page.mouse.move(LET_GO.x, LET_GO.y, { steps: 3 });
      await page.mouse.up();
      pressed = false;
    }
    /* Into view and measured in one call, without waiting for the row to be still, which with rows
       coming and going above it it seldom is for long: what is under the pointer is checked below,
       and that is the proof. */
    at = await page.locator(from).evaluate(
      (el) => {
        el.scrollIntoView({ block: "center" });
        const r = el.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      },
      null,
      { timeout: 1_000 },
    );
    await page.mouse.move(at.x, at.y);
    expect(await page.evaluate(({ x, y, sel }) => !!document.elementFromPoint(x, y)?.closest(sel), { ...at, sel: from })).toBe(
      true,
    );
    await page.mouse.down();
    pressed = true;
    /* Past the slop, so the press is a drag before it is anywhere near a target. */
    await page.mouse.move(at.x + 12, at.y, { steps: 3 });
    await expect(page.locator(`${from}[data-dag-sidebar-lifted]`)).toHaveCount(1, { timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  return at;
}

/**
 * Drag one row onto another.
 *
 * **Picked up only when it is the row lifted, and aimed again until the target is marked**, because
 * the rows move under the pointer at both ends (`pickUp`): a folder appearing above ours shifts every
 * row down by one while the drag is in the air, and a drop that missed would land on whatever row
 * slid into the target's place. What is dropped on is what was marked last, so the mark is the
 * proof. `CLAUDE.md` records the same hazard for the search's hover controls; this is it for a drag.
 */
async function drag(page: Page, from: string, onto: string): Promise<void> {
  await pickUp(page, from);
  await expect(async () => {
    /* One move, as soon as the box is read: the longer the pointer takes to get there, the likelier
       the row has moved on by the time it does. */
    const b = (await page.locator(onto).boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await expect(page.locator(`${onto}[data-dag-sidebar-over]`)).toHaveCount(1, { timeout: 500 });
  }).toPass({ timeout: 10_000 });
  await page.mouse.up();
}

test("a new folder is made first and named where it is drawn, and an empty one still shows", async ({ page }) => {
  await open(page);
  await clickOnHover(page, folderRow(parent), `[data-dag-sidebar-add="${parent}"]`);
  await page.locator('[data-dag-sidebar-menu-item="new-folder"]').click();
  /* Made as `Untitled` straight away — `/mkdir` numbers nothing, so the sidebar found the name —
     and the box it is named in arrives with that name selected. */
  await expect.poll(() => there(parent, "Untitled"), { timeout: 5_000 }).toBe(true);
  const box = page.locator("[data-dag-sidebar-name]");
  await expect(box).toBeFocused();
  await box.fill("made");
  await box.press("Enter");
  await expect.poll(() => there(parent, "made"), { timeout: 5_000 }).toBe(true);
  expect(there(parent, "Untitled")).toBe(false);

  const made = page.locator(folderRow(`${parent}/made`));
  await expect(made).toHaveCount(1);
  if ((await made.getAttribute("aria-expanded")) !== "true") await made.click();
  await expect(made.locator("xpath=..").locator(".dag-sidebar__empty")).toHaveText("Empty");
});

test("dragging a board onto a folder moves the file and its assets, and the open board follows", async ({ page }) => {
  await open(page);
  await drag(page, fileRow(`${parent}/plan`), folderRow(`${parent}/b`));

  await expect.poll(() => there(parent, "b", "plan.board.md"), { timeout: 5_000 }).toBe(true);
  expect(there(parent, "plan.board.md")).toBe(false);
  expect(there(parent, "b", "plan.assets", "shot.txt")).toBe(true);
  await expect.poll(() => new URL(page.url()).searchParams.get("board")).toBe(`${parent}/b/plan`);
});

test("the move menu files a board, and takes it out to the top level", async ({ page }) => {
  await open(page);
  await menu(page, fileRow(`${parent}/plan`), `${parent}/plan`, "move");
  await page.locator("[data-dag-sidebar-move-to]").selectOption(`${parent}/b`);
  await expect.poll(() => there(parent, "b", "plan.board.md"), { timeout: 5_000 }).toBe(true);

  /* To the top level under a name of its own, so the suite's other workers are not collided with. */
  fs.renameSync(at(parent, "b", "plan.board.md"), at(parent, "b", `${loose}.board.md`));
  await expect(page.locator(fileRow(`${parent}/b/${loose}`))).toHaveCount(1);
  await menu(page, fileRow(`${parent}/b/${loose}`), `${parent}/b/${loose}`, "move");
  /* `""` is the top level, which is why the drop attribute is read as `=== undefined` everywhere. */
  await page.locator("[data-dag-sidebar-move-to]").selectOption("");
  await expect.poll(() => there(`${loose}.board.md`), { timeout: 5_000 }).toBe(true);
  expect(there(parent, "b", `${loose}.board.md`)).toBe(false);
});

test("a board moved to the folder it is already in is left alone", async ({ page }) => {
  /*
   * `uniqueBoard` numbers any stem whose file exists, and the file that exists is this board's own
   * — so before the route learned to check, renaming `plan` to `plan` moved it to `plan-2`. Neither
   * gesture sends that call now: choosing the folder it is in from the menu writes nothing, and its
   * own folder is not a drop target at all.
   */
  fs.renameSync(at(parent, "plan.board.md"), at(parent, "b", "plan.board.md"));
  fs.renameSync(at(parent, "plan.assets"), at(parent, "b", "plan.assets"));
  const moved = `${parent}/b/plan`;
  await open(page, moved);
  await menu(page, fileRow(moved), moved, "move");
  await page.locator("[data-dag-sidebar-move-to]").selectOption(`${parent}/b`);

  await pickUp(page, fileRow(moved));
  const b = (await page.locator(folderRow(`${parent}/b`)).boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
  /* Every worker's vault is a folder at the top level, so the rows can move under a held pointer
     while another worker makes or removes one (#493). The check is made with the pointer on the
     folder's row as it is drawn now — read again, and confirmed under the pointer — and never on
     whatever row slid under it, which may well be a drop target. */
  await expect(async () => {
    const now = (await page.locator(folderRow(`${parent}/b`)).boundingBox())!;
    const at = { x: now.x + now.width / 2, y: now.y + now.height / 2 };
    await page.mouse.move(at.x, at.y);
    const sel = folderRow(`${parent}/b`);
    expect(await page.evaluate(({ x, y, sel }) => !!document.elementFromPoint(x, y)?.closest(sel), { ...at, sel })).toBe(true);
    await expect(page.locator("[data-dag-sidebar-over]")).toHaveCount(0, { timeout: 500 });
  }).toPass({ timeout: 5_000 });
  await page.mouse.up();

  await page.waitForTimeout(800);
  expect(there(parent, "b", "plan.board.md")).toBe(true);
  expect(there(parent, "b", "plan-2.board.md")).toBe(false);
});

test("a folder goes to the trash at once, empty or full, and the notice says what went", { tag: "@smoke" }, async ({ page }) => {
  await open(page);
  const notice = page.locator("[data-dag-trash-notice]");
  /* `b` is empty: nothing is asked, in the row or anywhere. */
  await menu(page, folderRow(`${parent}/b`), `${parent}/b`, "delete");
  await expect.poll(() => there(parent, "b"), { timeout: 5_000 }).toBe(false);
  await expect(notice).toContainText("Moved the folder “b” to the trash.");

  /* The parent holds a board, and goes the same way: it used to ask in a modal that counted
     what went with it, because nothing could bring any of it back. */
  await menu(page, folderRow(parent), parent, "delete");
  await expect.poll(() => there(parent), { timeout: 5_000 }).toBe(false);
  await expect(notice).toContainText(`Moved the folder “${parent}” and the file in it to the trash.`);
  await expect(page.locator("[data-dag-sidebar-dialog]")).toHaveCount(0);
});

test("Undo puts a folder back with everything in it, and opens the board that was open", async ({ page }) => {
  fs.mkdirSync(at(parent, "sub"), { recursive: true });
  fs.writeFileSync(at(parent, "sub", "deep.board.md"), BOARD);
  fs.writeFileSync(at(parent, "idea.note.md"), "# Idea\n");
  await open(page);

  await menu(page, folderRow(parent), parent, "delete");
  await expect.poll(() => there(parent), { timeout: 5_000 }).toBe(false);
  await expect(page.locator(folderRow(parent))).toHaveCount(0);
  /* The board that was open was in there, and deleting what you are looking at leaves nothing open. */
  await expect(page).not.toHaveURL(/board=/);

  await page.locator("[data-dag-trash-undo]").click();
  /* Everything, as it was: the boards, the note, the empty folder, the images. */
  await expect.poll(() => there(parent, "plan.board.md"), { timeout: 5_000 }).toBe(true);
  expect(there(parent, "sub", "deep.board.md")).toBe(true);
  expect(there(parent, "idea.note.md")).toBe(true);
  expect(there(parent, "b")).toBe(true);
  expect(there(parent, "plan.assets", "shot.txt")).toBe(true);
  await expect(page.locator("[data-dag-trash-notice]")).toHaveCount(0);
  await expect.poll(() => new URL(page.url()).searchParams.get("board")).toBe(`${parent}/plan`);
});

test("a folder that could not go to the trash says so, keeps everything, and leaves the board open", async ({ page }) => {
  await open(page);
  /* The one answer worse than a question is a failure kept quiet: the person would believe a folder
     was gone that is still there. */
  await page.route("**/__board/rmdir*", (r) =>
    r.fulfill({ status: 500, contentType: "application/json", body: '{"error":"boom"}' }),
  );
  await menu(page, folderRow(parent), parent, "delete");
  const said = page.locator("[data-dag-not-trashed]");
  await expect(said).toContainText(`Not moved to the trash: ${parent}. The server could not do that.`);
  await expect(page.locator("[data-dag-trash-notice]")).toHaveCount(0);
  expect(there(parent, "plan.board.md")).toBe(true);
  await expect(page).toHaveURL(new RegExp(`board=${parent}`));

  /* *Try again* moves what did not go. */
  await page.unroute("**/__board/rmdir*");
  await said.locator("[data-dag-not-done-retry]").click();
  await expect(page.locator("[data-dag-trash-notice]")).toBeVisible();
  await expect(said).toHaveCount(0);
  expect(there(parent, "plan.board.md")).toBe(false);
});

test("a favourite inside a deleted folder goes with it, one outside stays, and Undo brings it back", async ({ page }) => {
  fs.writeFileSync(at(`${loose}.board.md`), BOARD);
  await open(page);
  await menu(page, fileRow(`${parent}/plan`), `${parent}/plan`, "favourite");
  await menu(page, fileRow(loose), loose, "favourite");
  const fav = (name: string) => page.locator(`[data-dag-sidebar-favourite="${name}"]`);
  await expect(fav(`${parent}/plan`)).toBeVisible();
  await expect(fav(loose)).toBeVisible();

  await menu(page, folderRow(parent), parent, "delete");
  await expect.poll(() => there(parent), { timeout: 5_000 }).toBe(false);
  await expect(fav(`${parent}/plan`)).toHaveCount(0);
  await expect(fav(loose)).toBeVisible();
  /* Let go of in the preference too, not only undrawn: a board made later at the same name is a
     stranger, and must not arrive already starred. */
  const favourites = await vaultKey(page, "dag:favourites");
  const kept = await page.evaluate((k) => localStorage.getItem(k) ?? "", favourites);
  expect(kept).not.toContain(`board:${parent}/plan`);
  expect(kept).toContain(`board:${loose}`);

  /* Taken back, it is the same board, and a favourite again. */
  await page.locator("[data-dag-trash-undo]").click();
  await expect(fav(`${parent}/plan`)).toBeVisible();
});

test("a folder is renamed with everything in it, and the open board follows", async ({ page }) => {
  await open(page);
  await menu(page, folderRow(parent), parent, "rename");
  const box = page.locator("[data-dag-sidebar-name]");
  await box.fill(`${parent}-renamed`);
  await box.press("Enter");

  const renamed = `${parent}-renamed`;
  await expect.poll(() => there(renamed, "plan.board.md"), { timeout: 5_000 }).toBe(true);
  expect(there(renamed, "plan.assets", "shot.txt")).toBe(true);
  expect(there(renamed, "b")).toBe(true);
  expect(there(parent)).toBe(false);
  await expect.poll(() => new URL(page.url()).searchParams.get("board")).toBe(`${renamed}/plan`);
  /* Put it back where afterEach looks. */
  fs.renameSync(at(renamed), at(parent));
});

test("a folder's rename says why before Enter when the name is taken", async ({ page }) => {
  fs.mkdirSync(at(parent, "c"), { recursive: true });
  await open(page);
  await menu(page, folderRow(`${parent}/b`), `${parent}/b`, "rename");
  const box = page.locator("[data-dag-sidebar-name]");
  await box.fill("c");
  await expect(page.locator("[data-dag-sidebar-name-why]")).toContainText("already exists");
  await box.press("Enter");
  /* Still asking, and nothing moved. */
  await expect(box).toBeVisible();
  expect(there(parent, "b")).toBe(true);
});

test("a folder dragged onto another moves in whole", async ({ page }) => {
  fs.mkdirSync(at(parent, "c", "inner"), { recursive: true });
  fs.writeFileSync(at(parent, "c", "inner", "deep.board.md"), BOARD);
  await open(page);
  await drag(page, folderRow(`${parent}/c`), folderRow(`${parent}/b`));
  await expect.poll(() => there(parent, "b", "c", "inner", "deep.board.md"), { timeout: 5_000 }).toBe(true);
  expect(there(parent, "c")).toBe(false);
});

/**
 * The top level as a target (#1205): the list itself is marked and *Files* says so in words, and never
 * the row of a file that takes nothing in. The folder sorts last of the folders and the file first of
 * the files, so the two are side by side in the list whatever the other workers have in it.
 */
test.describe("the top level is the target", () => {
  let last = "";
  let first = "";
  test.beforeEach(() => {
    last = `zz-e2e-top-${id}`;
    first = `00-e2e-top-${id}`;
    fs.mkdirSync(at(last, "inner", "deep"), { recursive: true });
    fs.writeFileSync(at(last, `${loose}.board.md`), BOARD);
    fs.writeFileSync(at(`${first}.board.md`), BOARD);
  });
  test.afterEach(() => {
    for (const p of [last, `${first}.board.md`]) fs.rmSync(at(p), { recursive: true, force: true });
  });

  const FILES = '[data-dag-sidebar-section="files"]';
  /** What is marked: `tree` for the list itself, else the row's own file or folder. */
  const marked = (page: Page) =>
    page
      .locator("[data-dag-sidebar-over]")
      .evaluateAll((els) =>
        els.map((el) => (el.matches(".dag-sidebar__tree") ? "tree" : (el.dataset.dagSidebarFile ?? el.dataset.dagSidebarFolder))),
      );
  /** What *Files* says after its word, which the stylesheet draws. */
  const said = (page: Page) =>
    page
      .locator('[data-dag-sidebar-fold="files"] > span')
      .first()
      .evaluate((el) => getComputedStyle(el, "::after").content);
  /** Hold what is dragged over `sel`, wherever its row is by now, until the marks are `want`. */
  async function hold(page: Page, sel: string, want: string[]): Promise<void> {
    await expect(async () => {
      const b = (await page.locator(sel).boundingBox({ timeout: 1_000 }))!;
      const to = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
      await page.mouse.move(to.x, to.y, { steps: 2 });
      expect(await page.evaluate(({ x, y, sel }) => !!document.elementFromPoint(x, y)?.closest(sel), { ...to, sel })).toBe(true);
      expect(await marked(page)).toEqual(want);
    }).toPass({ timeout: 10_000 });
  }

  test("over a top-level file or the Files heading the list is marked, over a folder that folder, and the heading takes the drop", async ({
    page,
  }) => {
    await open(page, `${last}/${loose}`);
    await pickUp(page, fileRow(`${last}/${loose}`));
    await hold(page, fileRow(first), ["tree"]);
    expect(await said(page)).toBe('" · top level"');
    await hold(page, folderRow(`${last}/inner`), [`${last}/inner`]);
    expect(await said(page)).toBe("none");
    await hold(page, FILES, ["tree"]);
    expect(await said(page)).toBe('" · top level"');
    await page.mouse.up();

    await expect.poll(() => there(`${loose}.board.md`), { timeout: 5_000 }).toBe(true);
    expect(there(last, `${loose}.board.md`)).toBe(false);
    await expect(page.locator("[data-dag-sidebar-over]")).toHaveCount(0);
    expect(await said(page)).toBe("none");
  });

  test("a folder goes to the top level by the heading, and is still refused by itself and by what is in it", async ({ page }) => {
    await open(page, `${last}/${loose}`);
    const inner = page.locator(folderRow(`${last}/inner`));
    if ((await inner.getAttribute("aria-expanded")) !== "true") await inner.click();
    await expect(page.locator(folderRow(`${last}/inner/deep`))).toHaveCount(1);
    await pickUp(page, folderRow(`${last}/inner`));
    await hold(page, FILES, ["tree"]);
    await hold(page, folderRow(`${last}/inner/deep`), []);
    await hold(page, folderRow(`${last}/inner`), []);
    await page.mouse.up();
    await page.waitForTimeout(500);
    expect(there(last, "inner", "deep")).toBe(true);
  });

  test("files dragged in from the computer get the same marks, and the heading takes them", async ({ page }) => {
    await open(page, `${last}/${loose}`);
    /* A `DataTransfer` built in the page, since a real one only comes from outside it. */
    const send = (sel: string, types: string[]) =>
      page.locator(sel).evaluate(
        (el, { types, name }) => {
          const dataTransfer = new DataTransfer();
          dataTransfer.items.add(new File(["hello"], name, { type: "text/plain" }));
          for (const type of types) el.dispatchEvent(new DragEvent(type, { dataTransfer, bubbles: true, cancelable: true }));
        },
        { types, name: `${last}.txt` },
      );
    await send(fileRow(first), ["dragenter", "dragover"]);
    expect(await marked(page)).toEqual(["tree"]);
    await send(folderRow(last), ["dragover"]);
    expect(await marked(page)).toEqual([last]);
    await send(FILES, ["dragover"]);
    expect(await marked(page)).toEqual(["tree"]);
    expect(await said(page)).toBe('" · top level"');
    await send(FILES, ["dragleave"]);
    expect(await marked(page)).toEqual([]);
    try {
      await send(FILES, ["dragover", "drop"]);
      await expect.poll(() => there(`${last}.txt`), { timeout: 5_000 }).toBe(true);
      expect(await marked(page)).toEqual([]);
    } finally {
      fs.rmSync(at(`${last}.txt`), { force: true });
    }
  });
});

test("a dragged row rides beside the pointer, and the row it came from fades until it is let go", async ({ page }) => {
  fs.mkdirSync(at(parent, "c"), { recursive: true });
  fs.writeFileSync(at(parent, "c", "deep.board.md"), BOARD);
  await open(page);
  const a = await pickUp(page, folderRow(`${parent}/c`));
  const ghost = page.locator("[data-dag-sidebar-ghost]");
  await expect(ghost).toHaveText("c");
  await expect(page.locator(`${folderRow(`${parent}/c`)}[data-dag-sidebar-lifted]`)).toHaveCount(1);
  /* It follows the pointer, a move for a move. */
  const before = (await ghost.boundingBox())!;
  await page.mouse.move(a.x + 52, a.y, { steps: 3 });
  const after = (await ghost.boundingBox())!;
  expect(Math.round(after.x - before.x)).toBe(40);
  /* Let go over the top bar, which is nowhere to go — and is still there when the rows around it have
     moved, as they do with the suite's other workers making folders in this tree: nothing moves, and
     the chip and the fade go. */
  await page.mouse.move(LET_GO.x, LET_GO.y, { steps: 3 });
  await expect(page.locator("[data-dag-sidebar-over]")).toHaveCount(0);
  await page.mouse.up();
  await expect(ghost).toHaveCount(0);
  await expect(page.locator("[data-dag-sidebar-lifted]")).toHaveCount(0);
  expect(there(parent, "c", "deep.board.md")).toBe(true);
});

/**
 * Forty rows under `b`, so there is a tree's height to scroll below it whatever else is listed. Open,
 * and `b` expanded with its first row drawn: the one setup both checks below share. Its *last* row is
 * forty rows down and not in the page until the tree scrolls to it — the tree draws the rows in view
 * and a margin (#281) — so it is the first row that says the folder is open.
 */
async function withForty(page: Page): Promise<void> {
  for (let i = 0; i < 40; i++) fs.writeFileSync(at(parent, "b", `n${String(i).padStart(2, "0")}.board.md`), BOARD);
  await open(page);
  const b = page.locator(folderRow(`${parent}/b`));
  await b.scrollIntoViewIfNeeded();
  if ((await b.getAttribute("aria-expanded")) !== "true") await b.click();
  await expect(page.locator(fileRow(`${parent}/b/n00`))).toHaveCount(1);
}

test("a row held at the bottom of the tree scrolls it, and at the top scrolls it back", async ({ page }) => {
  await withForty(page);
  const key = `${parent}/b`;
  const b = page.locator(folderRow(key));
  const tree = page.locator(".dag-sidebar__tree");
  const scrolled = () => tree.evaluate((el) => el.scrollTop);

  /*
   * Pick `b` up where it is *now*, and only when the pointer is over it.
   *
   * It used to be read once — scroll to the middle, take the box, press there — and with other
   * workers adding folders at the top of the shared list, and the page slow to lay them out, the
   * row had moved by the time the button went down: the press landed on another row or on nothing,
   * no drag began, and the wait below for the tree to scroll could only time out. The pointer is
   * put over the row, the point is asked what is under it, and the button goes down only when that
   * is `b`; a press that does not lift it is let go and made again.
   */
  await expect(async () => {
    await page.mouse.up();
    if ((await b.getAttribute("aria-expanded")) !== "true") await b.click();
    await expect(page.locator(fileRow(`${parent}/b/n00`))).toHaveCount(1);
    /* In the middle, never at an edge: an edge is where holding it scrolls. */
    await b.evaluate((el) => el.scrollIntoView({ block: "center" }));
    const a = (await b.boundingBox())!;
    const x = a.x + a.width / 2;
    const y = a.y + a.height / 2;
    await page.mouse.move(x, y);
    const under = await page.evaluate(
      ([px, py]) =>
        (document.elementFromPoint(px!, py!)?.closest("[data-dag-sidebar-folder]") as HTMLElement | null)?.dataset
          .dagSidebarFolder,
      [x, y],
    );
    expect(under).toBe(key);
    await page.mouse.down();
    await page.mouse.move(x, y + 12, { steps: 3 });
    await expect(page.locator(`${folderRow(key)}[data-dag-sidebar-lifted]`)).toHaveCount(1, { timeout: 1_000 });
  }).toPass({ timeout: 15_000 });

  const box = (await tree.boundingBox())!;
  const x = box.x + box.width / 2;
  const start = await scrolled();
  /* What is waited on is the tree moving, not time: the glide is a frame loop, and a page that is
     slow to draw frames scrolls less in the same second. */
  await page.mouse.move(x, box.y + box.height - 6, { steps: 6 });
  await expect.poll(scrolled, { timeout: 10_000 }).toBeGreaterThan(start + 100);
  /* The middle of the tree is no edge, so the glide ends there — and the peak is read once it has,
     not while it is still going, which is a number that is out of date by the time it is compared. */
  await page.mouse.move(x, box.y + box.height / 2, { steps: 6 });
  let last = -1;
  await expect
    .poll(
      async () => {
        const now = await scrolled();
        const still = now === last;
        last = now;
        return still;
      },
      { timeout: 10_000 },
    )
    .toBe(true);
  const peak = last;
  await page.mouse.move(x, box.y + 6, { steps: 6 });
  /* Back by 100px, or all the way to the top when that is less than 100px away: another writer
     removing rows above shrinks the list under the peak, and a bound below zero is one no scroll
     position can meet. */
  await expect.poll(scrolled, { timeout: 10_000 }).toBeLessThanOrEqual(Math.max(peak - 100, 0));
  /* Let go over the top bar, which is nowhere to go — and the tree, which the pointer passed over as
     the top level's target on the way, is not left outlined: every clearing of the marks used to miss
     the tree itself. */
  await page.mouse.move(LET_GO.x, LET_GO.y, { steps: 3 });
  await expect(page.locator("[data-dag-sidebar-over]")).toHaveCount(0);
  await page.mouse.up();
  await expect(page.locator("[data-dag-sidebar-over]")).toHaveCount(0);
  expect(there(parent, "b", "n00.board.md")).toBe(true);
});

test("a file somebody else makes does not bring the list back to the open board", async ({ page }) => {
  /*
   * The cause of the check above failing under load, held on its own. The sidebar shows the open
   * file's row when it is out of view, and it did so on every change in the *number* of rows — so any
   * other writer (an agent, the CLI, another tab, another worker of this suite) pulled the list back
   * to the open board the moment a person had scrolled away from it, and a drag held at the tree's
   * edge was undone as fast as the glide scrolled it.
   */
  await withForty(page);
  const tree = page.locator(".dag-sidebar__tree");
  const open = page.locator(fileRow(`${parent}/plan`));
  const outOfView = async () => {
    const t = (await tree.boundingBox())!;
    /* A row scrolled far enough away is not in the page at all (#281), which is out of view too — and
       the list pulled back to it would draw it, in view. */
    if ((await open.count()) === 0) return true;
    const r = (await open.boundingBox({ timeout: 1_000 }))!;
    return r.y + r.height <= t.y || r.y >= t.y + t.height;
  };
  /* Scrolled away from the open board: it is listed after `b`'s forty rows, so the top is far from it. */
  await tree.evaluate((el) => {
    el.scrollTop = 0;
  });
  await expect.poll(outOfView).toBe(true);

  /* The new folder is listed after `b`'s forty rows, far below what is drawn: the tree is taller by its
     row once the list has it, which is what is waited on. */
  const height = () => tree.evaluate((el) => el.scrollHeight);
  const taller = (await height()) + 1;
  fs.mkdirSync(at(parent, "later"), { recursive: true });
  fs.writeFileSync(at(parent, "later", "arrived.board.md"), BOARD);
  await expect.poll(height).toBeGreaterThanOrEqual(taller);
  /* The list has it; give the effect that would have moved the list a frame or two to do it. */
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  expect(await outOfView()).toBe(true);
});

test("a folder move the server refuses says why under the tree, and nothing moves", async ({ page }) => {
  fs.mkdirSync(at(parent, "c"), { recursive: true });
  fs.writeFileSync(at(parent, "c", "deep.board.md"), BOARD);
  /* A refusal, in the words the store gives for a folder too heavy for one commit — stubbed:
     what is under test is that the page says the server's sentence, whatever it is. */
  const why = `${parent}/c is too big to move in one go: 9.1 MB across 1200 files, and a move carries at most 8 MB. Move some of its subfolders first.`;
  await page.route("**/__board/mvdir*", (route) =>
    route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: why }) }),
  );
  await open(page);
  await drag(page, folderRow(`${parent}/c`), folderRow(`${parent}/b`));
  await expect(page.locator("[data-dag-sidebar-bulk-problem]")).toHaveText(why);
  expect(there(parent, "c", "deep.board.md")).toBe(true);
  await expect(page.locator(folderRow(`${parent}/c`))).toHaveCount(1);
});

test("a dragged file the server could not move says so under the tree, and nothing moves", async ({ page }) => {
  await page.route("**/__board/rename*", (route) => route.fulfill({ status: 500, body: "boom" }));
  await open(page);
  await drag(page, fileRow(`${parent}/plan`), folderRow(`${parent}/b`));
  const said = page.locator("[data-dag-sidebar-bulk-problem]");
  await expect(said).toContainText("The server could not do that. Try again.");
  expect(there(parent, "plan.board.md")).toBe(true);
  await expect(page.locator(fileRow(`${parent}/plan`))).toHaveCount(1);
  /* And the open page stays on it. A tab follows a rename it did not make a second after the list says
     so (`FRONT_FOLLOW_MS`), and the list said so while the move was only a guess: waited out, since
     what is asserted is that nothing happens. */
  await page.waitForTimeout(2_000);
  expect(new URL(page.url()).searchParams.get("board")).toBe(`${parent}/plan`);
  await said.getByRole("button", { name: "Dismiss" }).click();
  await expect(said).toHaveCount(0);
});

/*
 * A selection: ctrl or ⌘ picks a row, shift a run of them, and the bar under the tree, a
 * picked row's menu or a drag acts on all of them. Every check reads the filesystem, as above.
 */
const picked = (page: Page) => page.locator("[data-dag-sidebar-picked]");
const bar = (page: Page) => page.locator("[data-dag-sidebar-bulk]");

function more(): void {
  fs.writeFileSync(at(parent, "idea.note.md"), "---\ntitle: Idea\n---\nText.\n");
  fs.mkdirSync(at(parent, "c"), { recursive: true });
  fs.writeFileSync(at(parent, "c", "deep.board.md"), BOARD);
}

test("ctrl and shift pick rows, and the bar moves them into a folder together", async ({ page }) => {
  /* To vault is drawn only when another vault is open, and the suite has just its own. The real
     answer is kept and one more vault added to it, purely so the bar's third action is on screen
     to read. */
  await page.route("**/api/vaults", async (route) => {
    const answer = await route.fetch();
    const body = (await answer.json()) as { vaults: Record<string, unknown>[] };
    body.vaults.push({
      id: "e2e-elsewhere",
      name: "Elsewhere",
      path: "/elsewhere",
      opened: new Date().toISOString(),
      open: true,
      default: false,
      missing: false,
    });
    await route.fulfill({ response: answer, json: body });
  });
  more();
  await open(page);
  await expect(page.locator(fileRow(`${parent}/idea`))).toBeVisible();
  const mod = process.platform === "darwin" ? "Meta" : "Control";

  /* Two picked, one at a time; picking one again lets it go; a modified click opens nothing. */
  await page.locator(fileRow(`${parent}/plan`)).click({ modifiers: [mod] });
  await page.locator(fileRow(`${parent}/idea`)).click({ modifiers: [mod] });
  await expect(picked(page)).toHaveCount(2);
  await expect(bar(page)).toHaveAttribute("data-dag-sidebar-bulk", "2");
  /* Each action says the name a screen reader hears, beside its mark — never a guess until hovered. */
  for (const [act, label] of [
    ["move", "Move"],
    ["transfer", "To vault"],
    ["delete", "Trash"],
  ] as const) {
    const action = page.locator(`[data-dag-sidebar-bulk-act="${act}"]`);
    await expect(action).toHaveText(label);
    await expect(action).toHaveAccessibleName(label);
  }
  /* The bar's × lets the selection go, as Escape does. */
  await page.locator('[data-dag-sidebar-bulk-act="clear"]').click();
  await expect(picked(page)).toHaveCount(0);
  await expect(bar(page)).toHaveCount(0);
  await page.locator(fileRow(`${parent}/plan`)).click({ modifiers: [mod] });
  await page.locator(fileRow(`${parent}/idea`)).click({ modifiers: [mod] });
  await expect(picked(page)).toHaveCount(2);
  await page.locator(fileRow(`${parent}/idea`)).click({ modifiers: [mod] });
  await expect(picked(page)).toHaveCount(1);
  expect(new URL(page.url()).searchParams.get("note")).toBeNull();

  /* Shift runs from the last one picked to this one, in the order the rows are drawn — the folders,
     then the files by title, "Filed" before "Idea" — and replaces what was picked. */
  await page.locator(folderRow(`${parent}/b`)).click({ modifiers: ["Shift"] });
  await expect(picked(page)).toHaveCount(4);
  await expect(page.locator(folderRow(`${parent}/c`)).locator("xpath=..")).toHaveAttribute("aria-selected", "true");
  /* Escape lets the selection go. */
  await page.keyboard.press("Escape");
  await expect(picked(page)).toHaveCount(0);
  await expect(bar(page)).toHaveCount(0);

  /* A folder and two files, into `b`: the folder with what is in it, the board with its assets, and the open board followed. */
  await page.locator(folderRow(`${parent}/c`)).click({ modifiers: [mod] });
  await page.locator(fileRow(`${parent}/plan`)).click({ modifiers: [mod] });
  await page.locator(fileRow(`${parent}/idea`)).click({ modifiers: [mod] });
  await expect(bar(page)).toHaveAttribute("data-dag-sidebar-bulk", "3");
  await page.locator('[data-dag-sidebar-bulk-act="move"]').click();
  /* A folder that is picked is not somewhere the selection can go. */
  await expect(page.locator(`[data-dag-sidebar-bulk-move-to] option[value="to:${parent}/c"]`)).toHaveCount(0);
  await page.locator("[data-dag-sidebar-bulk-move-to]").selectOption(`to:${parent}/b`);
  await expect.poll(() => there(parent, "b", "c", "deep.board.md"), { timeout: 5_000 }).toBe(true);
  await expect.poll(() => there(parent, "b", "idea.note.md"), { timeout: 5_000 }).toBe(true);
  await expect.poll(() => there(parent, "b", "plan.assets", "shot.txt"), { timeout: 5_000 }).toBe(true);
  expect(there(parent, "plan.board.md")).toBe(false);
  await expect.poll(() => new URL(page.url()).searchParams.get("board")).toBe(`${parent}/b/plan`);
  await expect(bar(page)).toHaveCount(0);
});

test("a selection is dragged onto a folder, and goes to the trash in one delete that one Undo takes back", async ({ page }) => {
  more();
  await open(page);
  const mod = process.platform === "darwin" ? "Meta" : "Control";
  await page.locator(fileRow(`${parent}/idea`)).click({ modifiers: [mod] });
  await page.locator(folderRow(`${parent}/c`)).click({ modifiers: [mod] });
  await drag(page, fileRow(`${parent}/idea`), folderRow(`${parent}/b`));
  await expect.poll(() => there(parent, "b", "idea.note.md"), { timeout: 5_000 }).toBe(true);
  await expect.poll(() => there(parent, "b", "c", "deep.board.md"), { timeout: 5_000 }).toBe(true);

  /* The folder `b` and the open board, from a picked row's menu: into the trash at once. */
  await page.locator(folderRow(`${parent}/b`)).click({ modifiers: [mod] });
  await page.locator(fileRow(`${parent}/plan`)).click({ modifiers: [mod] });
  await page.locator(fileRow(`${parent}/plan`)).click({ button: "right" });
  await page.locator('[data-dag-sidebar-bulk-item="delete"]').click();
  await expect.poll(() => there(parent, "b"), { timeout: 5_000 }).toBe(false);
  await expect.poll(() => there(parent, "plan.board.md"), { timeout: 5_000 }).toBe(false);
  await expect(page.locator("[data-dag-trash-notice]")).toContainText("Moved 2 items to the trash.");
  /* The open board was among them, so nothing is open. */
  await expect.poll(() => new URL(page.url()).searchParams.get("board")).toBeNull();

  /* One Undo for the one delete: both come back, and the board that was open opens again. */
  await page.locator("[data-dag-trash-undo]").click();
  await expect.poll(() => there(parent, "b", "idea.note.md"), { timeout: 5_000 }).toBe(true);
  await expect.poll(() => there(parent, "plan.board.md"), { timeout: 5_000 }).toBe(true);
  await expect.poll(() => new URL(page.url()).searchParams.get("board")).toBe(`${parent}/plan`);
});

test("a selection let go on a board places a card for every file in it, in one write", async ({ page }) => {
  fs.writeFileSync(at(parent, "idea.note.md"), "---\ntitle: Idea\n---\nText.\n");
  fs.writeFileSync(at(parent, "memo.note.md"), "---\ntitle: Memo\n---\nText.\n");
  await open(page);
  const mod = process.platform === "darwin" ? "Meta" : "Control";
  await expect(page.locator(fileRow(`${parent}/memo`))).toBeVisible();
  await page.locator(fileRow(`${parent}/idea`)).click({ modifiers: [mod] });
  await page.locator(fileRow(`${parent}/memo`)).click({ modifiers: [mod] });
  /* The open board is picked too, and is not placed on itself. */
  await page.locator(fileRow(`${parent}/plan`)).click({ modifiers: [mod] });
  await expect(picked(page)).toHaveCount(3);

  const before = fs.readFileSync(at(parent, "plan.board.md"), "utf8");
  const v = (await page.locator(".dag-viewport").boundingBox())!;
  await pickUp(page, fileRow(`${parent}/idea`));
  await page.mouse.move(v.x + v.width / 2, v.y + v.height / 2, { steps: 8 });
  await expect(page.locator(".dag-viewport[data-dag-drop-file]")).toHaveCount(1);
  await page.mouse.up();

  const cards = () => (fs.readFileSync(at(parent, "plan.board.md"), "utf8").match(/\]\(dag:[a-z0-9]+\)/g) ?? []).length;
  await expect.poll(cards, { timeout: 5_000 }).toBe(2);
  /* Side by side, and one undo takes both. */
  await expect(page.locator(".dag-item[data-dag-selected]")).toHaveCount(2);
  await expect(page.locator("[data-dag-dock] [data-dag-undo]")).toBeEnabled({ timeout: 5_000 });
  await page.locator("[data-dag-dock] [data-dag-undo]").click();
  await expect.poll(() => fs.readFileSync(at(parent, "plan.board.md"), "utf8")).toBe(before);
});

test("the folder that stores tasks wears the Tasks mark and says so, and Settings moves the mark", {
  tag: ["@J-FILES", "@J-TASKS"],
}, async ({ page }) => {
  /* A vault of its own: the folder is the vault's setting, and the other specs make tasks in the suite's. */
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-e2e-tasksfolder-"));
  const r = await page.request.post("/api/vaults/create", { data: { parent: temp, name: "Stored" } });
  expect(r.ok(), await r.text()).toBe(true);
  const vault = ((await r.json()) as { vault: { id: string; path: string } }).vault;
  try {
    /* Creating a vault makes it the server's default; the suite's own goes back at once. */
    await page.request.post("/api/vaults/open", { data: { path: BOARDS } });
    for (const folder of ["Tasks", "Chores"]) {
      fs.mkdirSync(path.join(vault.path, folder));
      fs.writeFileSync(path.join(vault.path, folder, "About.md"), "# About\n");
    }
    await page.goto(`/?vault=${vault.id}`);
    await openSidebar(page);

    const mark = (folder: string) => page.locator(`${folderRow(folder)} > svg:not(.dag-sidebar__chev)`);
    const item = (name: string) => page.getByRole("treeitem", { name, exact: true });
    await expect(mark("Tasks")).toHaveClass(/lucide-list-todo/);
    await expect(mark("Chores")).toHaveClass(/lucide-folder/);
    await expect(item("Tasks, the tasks folder")).toBeVisible();
    await expect(page.locator(folderRow("Tasks"))).toHaveAccessibleName("Tasks, the tasks folder");
    await expect(item("Chores")).toBeVisible();

    /* The same mark as the place above it, in the ink of any folder's. */
    const ink = (folder: string) => mark(folder).evaluate((el) => getComputedStyle(el).stroke);
    await page.mouse.move(LET_GO.x, LET_GO.y);
    expect(await ink("Tasks")).toBe(await ink("Chores"));
    const shape = (el: Element) => el.innerHTML;
    expect(await mark("Tasks").evaluate(shape)).toBe(
      await page.locator("[data-dag-sidebar-tasks] svg.lucide-list-todo").first().evaluate(shape),
    );

    /* It opens, folds and takes a drop as any folder. */
    await page.locator(folderRow("Tasks")).click();
    await expect(page.locator(fileRow("Tasks/About"))).toBeVisible();
    await expect(mark("Tasks")).toHaveClass(/lucide-list-todo/);
    await page.locator(folderRow("Tasks")).click();
    await expect(page.locator(fileRow("Tasks/About"))).toHaveCount(0);
    fs.writeFileSync(path.join(vault.path, "Loose.md"), "# Loose\n");
    await expect(page.locator(fileRow("Loose"))).toBeVisible();
    await drag(page, fileRow("Loose"), folderRow("Tasks"));
    await expect.poll(() => fs.existsSync(path.join(vault.path, "Tasks", "Loose.md"))).toBe(true);

    /* The suite's pages keep their settings to themselves (`dag:sync` is off), so the setting is written
       through the route the Files pane's field writes to, and the page already open moves the mark. */
    const set = await page.request.put(`/api/vault/settings?vault=${vault.id}`, {
      data: { settings: { "dag:tasks-folder": "Chores" } },
    });
    expect(set.ok(), await set.text()).toBe(true);
    await expect(mark("Chores")).toHaveClass(/lucide-list-todo/, { timeout: 15_000 });
    await expect(mark("Tasks")).toHaveClass(/lucide-folder/);
    await expect(page.locator(folderRow("Chores"))).toHaveAttribute("aria-label", "Chores, the tasks folder");
    await expect(page.locator(folderRow("Tasks"))).toHaveAttribute("aria-label", "Tasks");
  } finally {
    /* Off the page first: closing the vault a tab is in sends it elsewhere. Only the temp folder made here goes. */
    await page.goto("about:blank").catch(() => undefined);
    await page.request.post("/api/vaults/close", { data: { id: vault.id, forget: true } }).catch(() => undefined);
    fs.rmSync(temp, { recursive: true, force: true });
  }
});
