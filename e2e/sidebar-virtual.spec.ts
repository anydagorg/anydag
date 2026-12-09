import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";
import { openSidebar } from "./sidebar";

/**
 * The sidebar draws the rows in view and a margin, not every row of an open folder (#281), so a
 * folder of five thousand files is as quick to open as one of a hundred. What that must not cost is
 * everything the tree does with a row that is **not in the DOM**: the arrow keys walk past it, a
 * selection runs across it, a rename box on it survives a scroll, a drop reaches a folder that was
 * scrolled in for it, and the open file's row is shown when it was never drawn.
 *
 * **Each `describe` has a vault of its own**, made in a temporary directory for it (#1087). The
 * suite's vault holds what every other worker is writing and removing, and a page lists all of it, a
 * rename walks all of it and every change is another listing: beside copies of this spec's own
 * thousands of files, tests ran out of time with the page too busy to answer. Alone in its vault a
 * test pays for its own files, and no other spec moves a row of its tree. The layout is
 *
 *   virtual/files/row-0000 … row-4999    five thousand notes: the folder under test
 *   virtual/target/                      a folder that is listed *after* all of them
 *   zz-last.md                           the tree's last row, at the top level
 *
 * which puts the drop target after the last of them and the rows to be dragged beside it, and the
 * top of the list five thousand rows away from both.
 *
 * **The walk by key and the rename box are checked on a few hundred** (#1070, #1087). What they check
 * needs rows outside the window, not five thousand of them, and every file costs time on the
 * development server: a press is a draw of the window, tens to hundreds of milliseconds there beside
 * other workers, and a rename lists the whole vault.
 */

const COUNT = 5_000;
/** Several windows of rows and no more: what the walk by key and the rename box are checked on. */
const FEW = 400;
const row = (n: number) => `row-${String(n).padStart(4, "0")}`;

const parent = "virtual";
/** The vault of the `describe` that is running: the temporary directory made for it, its root, its id. */
let made = "";
let root = "";
let vault = "";
/** Its folder under test, `<root>/virtual`. */
let dir = "";

test.describe.configure({ mode: "serial" });

/** A vault holding a folder of `count` notes, for the checks of one `describe`: made before them and removed after. */
function folderOf(count: number): void {
  test.beforeAll(async ({ request }) => {
    made = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-e2e-virtual-"));
    root = path.join(made, "vault");
    dir = path.join(root, parent);
    fs.mkdirSync(path.join(dir, "files"), { recursive: true });
    fs.mkdirSync(path.join(dir, "target"), { recursive: true });
    for (let i = 0; i < count; i++) fs.writeFileSync(path.join(dir, "files", `${row(i)}.md`), `Row ${i}.\n`);
    fs.writeFileSync(path.join(root, "zz-last.md"), "The last row.\n");
    const opened = await request.post("/api/vaults/open", { data: { path: root } });
    expect(opened.ok(), await opened.text()).toBe(true);
    vault = ((await opened.json()) as { vault: { id: string } }).vault.id;
    /* Opening a vault makes it the server's default, which is the suite's own: put it back. */
    await request.post("/api/vaults/open", { data: { path: fs.realpathSync(BOARDS) } });
  });

  test.afterAll(async ({ request }) => {
    if (vault) await request.post("/api/vaults/close", { data: { id: vault, forget: true } });
    /* The very directory `mkdtemp` answered with, and nothing when it answered with none. */
    if (made) fs.rmSync(made, { recursive: true, force: true });
    made = vault = "";
  });
}

const file = (n: number) => `${parent}/files/${row(n)}`;
const fileRow = (name: string) => `[data-dag-sidebar-file="${name}"]`;
const folderRow = (name: string) => `[data-dag-sidebar-folder="${name}"]`;
const tree = (page: Page) => page.locator(".dag-sidebar__tree");
const rowsInDom = (page: Page) => page.locator("[data-dag-sidebar-row]").count();

async function open(page: Page, n: number): Promise<void> {
  await page.goto(`/?vault=${vault}&note=${encodeURIComponent(file(n))}`);
  await openSidebar(page);
  /* The list is far longer than the page was ready for: wait for the open row. */
  await expect(page.locator(`${fileRow(file(n))}[aria-current="page"]`)).toHaveCount(1, { timeout: 30_000 });
}

/**
 * Scroll the tree until row `n` of `files/` is 100px down the view, counted from the open row `from`,
 * which is drawn wherever the list is: the position is taken from it, never counted from the top.
 */
async function scrollTo(page: Page, from: number, n: number): Promise<void> {
  await tree(page).evaluate(
    (el, [name, rows]) => {
      const anchor = el.querySelector<HTMLElement>(`[data-dag-sidebar-file="${name}"]`)!;
      const top = anchor.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
      el.scrollTop = top + (rows as number) * anchor.getBoundingClientRect().height - 100;
    },
    [file(from), n - from] as const,
  );
}

/** The numbers of the rows of `files/` that are in the DOM. */
const drawnRows = (page: Page) =>
  page
    .locator(`[data-dag-sidebar-file^="${parent}/files/"]`)
    .evaluateAll((els) => els.map((el) => Number(el.getAttribute("data-dag-sidebar-file")!.slice(-4))));

/** The key of the row that has the focus, whether file or folder. */
const focused = (page: Page) =>
  page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.dagSidebarKey ?? null);

test.describe("in a folder of five thousand", () => {
  folderOf(COUNT);

  test("only the rows in view are drawn, and the open file's row is shown though it was never drawn", async ({ page }) => {
    await open(page, 2_500);
    /* A window of the list and a margin, however many rows the folder holds. */
    expect(await rowsInDom(page)).toBeLessThan(150);
    expect(await page.locator("[data-dag-sidebar-key]").count()).toBeLessThan(150);

    /* Row 2,500 is a screen away from the top of five thousand: it is drawn *and* in view. */
    const current = page.locator(fileRow(file(2_500)));
    await expect(current).toBeInViewport({ ratio: 1 });
    const t = (await tree(page).boundingBox())!;
    const r = (await current.boundingBox())!;
    expect(r.y).toBeGreaterThanOrEqual(t.y);
    expect(r.y + r.height).toBeLessThanOrEqual(t.y + t.height);
    /* Rows far from it are not in the page at all. */
    await expect(page.locator(fileRow(file(0)))).toHaveCount(0);
    await expect(page.locator(fileRow(file(4_999)))).toHaveCount(0);

    /* Every row still says where it is in its folder, drawn or not. */
    const item = page.locator(`[role="treeitem"]:has(${fileRow(file(2_500))})`);
    await expect(item).toHaveAttribute("aria-posinset", "2501");
    await expect(item).toHaveAttribute("aria-setsize", String(COUNT));

    /* Scrolling draws others, and lets go of the ones it left. */
    await tree(page).evaluate((el) => {
      el.scrollTop = 0;
    });
    await expect(page.locator(fileRow(file(2_500)))).toHaveCount(1);
    await tree(page).evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await expect(page.locator(fileRow(file(4_999)))).toHaveCount(1);
    await expect(page.locator(fileRow(file(2_400)))).toHaveCount(0);
  });

  test("a selection runs from a row to one a screen of rows away, and acts on all of them", async ({ page }) => {
    await open(page, 100);
    /* Two rows picked, the second last: the focus is on it, so the first is drawn only while it is in view. */
    await page.locator(fileRow(file(110))).click({ modifiers: ["ControlOrMeta"] });
    await page.locator(fileRow(file(111))).click({ modifiers: ["ControlOrMeta"] });
    await expect(page.locator("[data-dag-sidebar-bulk]")).toHaveAttribute("data-dag-sidebar-bulk", "2");
    /* Scrolled until both are out of the page, so the range starts from rows that are not there. */
    await scrollTo(page, 100, 160);
    await expect(page.locator(fileRow(file(110)))).toHaveCount(0);
    await expect(page.locator(fileRow(file(160)))).toHaveCount(1);
    await page.locator(fileRow(file(160))).click({ modifiers: ["ControlOrMeta", "Shift"] });
    /* 110 to 160, both ends included: what was picked, and the run from the last one picked. */
    await expect(page.locator("[data-dag-sidebar-bulk]")).toHaveAttribute("data-dag-sidebar-bulk", "51");
    /* And it is kept, not drawn: a row scrolled back into view is still picked. */
    await scrollTo(page, 160, 120);
    await expect(page.locator(`${fileRow(file(120))}[data-dag-sidebar-picked]`)).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(page.locator("[data-dag-sidebar-picked]")).toHaveCount(0);
  });

  test("a file dragged from the end of the folder is dropped on the folder listed after it", async ({ page }) => {
    await open(page, 100);
    const from = fileRow(file(4_990));
    const onto = folderRow(`${parent}/target`);
    await expect(page.locator(from)).toHaveCount(0);
    await expect(page.locator(onto)).toHaveCount(0);
    /* Scrolled to by a row of the folder, never to the end of the tree: whatever is listed after `target`
       pushes row 4,990 up by as much, and above the view a press lands on nothing (#1081). Row 4,988 near
       the top leaves both rows clear of the tree's edges, where a drag held scrolls the list under the
       pointer. */
    await scrollTo(page, 100, 4_988);
    await expect(page.locator(from)).toBeInViewport({ ratio: 1 });
    await expect(page.locator(onto)).toBeInViewport({ ratio: 1 });

    const a = (await page.locator(from).boundingBox())!;
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(a.x + a.width / 2 + 12, a.y + a.height / 2, { steps: 3 });
    /* The row it came from is faded where it is. */
    await expect(page.locator(`${from}[data-dag-sidebar-lifted]`)).toHaveCount(1);
    await expect(async () => {
      const b = (await page.locator(onto).boundingBox())!;
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 });
      await expect(page.locator(`${onto}[data-dag-sidebar-over]`)).toHaveCount(1, { timeout: 500 });
    }).toPass({ timeout: 10_000 });
    await page.mouse.up();

    await expect.poll(() => fs.existsSync(path.join(dir, "target", `${row(4_990)}.md`)), { timeout: 10_000 }).toBe(true);
    expect(fs.existsSync(path.join(dir, "files", `${row(4_990)}.md`))).toBe(false);
    await expect(page.locator("[data-dag-sidebar-over]")).toHaveCount(0);
    await expect(page.locator("[data-dag-sidebar-lifted]")).toHaveCount(0);
  });
});

test.describe("renaming", () => {
  folderOf(FEW);

  test("a rename box on a row survives scrolling it out of view, and Enter retitles the file", async ({ page }) => {
    const at = FEW / 2;
    await open(page, at);
    await page.locator(fileRow(file(at))).focus();
    await page.keyboard.press("F2");
    const box = page.locator("[data-dag-sidebar-name]");
    await expect(box).toBeFocused();
    await box.fill("Half typed");

    /* Scrolled to the top of the tree: the row is screens outside the window, the rows around it gone
       from the page, and its box is still there, with what was typed. */
    await tree(page).evaluate((el) => {
      el.scrollTop = 0;
    });
    await expect(page.locator(fileRow(file(at + 1)))).toHaveCount(0);
    await expect(box).not.toBeInViewport();
    await expect(box).toHaveCount(1);
    await expect(box).toHaveValue("Half typed");
    /* Back to it, and the same box, with what was typed in it. */
    await box.scrollIntoViewIfNeeded();
    await expect(box).toBeInViewport();
    await box.focus();
    await expect(box).toHaveValue("Half typed");

    await box.press("Enter");
    /* The title is the name: the file moves to what was typed, in the same folder. */
    await expect.poll(() => fs.existsSync(path.join(dir, "files", "Half typed.md")), { timeout: 10_000 }).toBe(true);
    expect(fs.existsSync(path.join(dir, "files", `${row(at)}.md`))).toBe(false);
  });
});

test.describe("walking by key", () => {
  folderOf(FEW);
  /* A short window draws fewer rows, so there is less to draw at each press and less to walk past. */
  test.use({ viewport: { width: 1600, height: 700 } });

  test("the arrows, Home and End walk rows that are not in the DOM", async ({ page }) => {
    const from = FEW / 2;
    await open(page, from);
    await page.locator(fileRow(file(from))).focus();
    await expect.poll(() => focused(page)).toBe(`note:${file(from)}`);
    /* The open row is drawn wherever the list is: its neighbour says the window is around it. */
    await expect(page.locator(fileRow(file(from + 1)))).toHaveCount(1);

    /* Down past the last row that is drawn, margin and all: the walk ends on one that was not there. */
    const down = Math.max(...(await drawnRows(page))) + 5;
    await expect(page.locator(fileRow(file(down)))).toHaveCount(0);
    for (let i = from; i < down; i++) await page.keyboard.press("ArrowDown");
    await expect.poll(() => focused(page)).toBe(`note:${file(down)}`);
    await expect(page.locator(`${fileRow(file(down))}:focus`)).toBeInViewport({ ratio: 1 });

    /* The list scrolled away from the focused row, which stays drawn and its neighbours do not: one
       arrow has to go to a row that is not in the page, and bring it into view. */
    const up = down - 1;
    await tree(page).evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await expect(page.locator(fileRow(file(up)))).toHaveCount(0);
    await page.keyboard.press("ArrowUp");
    await expect.poll(() => focused(page)).toBe(`note:${file(up)}`);
    await expect(page.locator(`${fileRow(file(up))}:focus`)).toBeInViewport({ ratio: 1 });

    /* Shift and an arrow grows a selection from where it started, across rows that were drawn a moment ago. */
    for (let i = 0; i < 3; i++) await page.keyboard.press("Shift+ArrowDown");
    await expect(page.locator("[data-dag-sidebar-bulk]")).toHaveAttribute("data-dag-sidebar-bulk", "4");
    await page.keyboard.press("Escape");
    await expect(page.locator("[data-dag-sidebar-bulk]")).toHaveCount(0);

    /* Left goes to the folder the row is in, which is far above anything drawn. */
    await expect(page.locator(folderRow(`${parent}/files`))).toHaveCount(0);
    await page.keyboard.press("ArrowLeft");
    await expect.poll(() => focused(page)).toBe(`folder:${parent}/files`);
    await expect(page.locator(folderRow(`${parent}/files`))).toBeInViewport({ ratio: 1 });

    /* End is the last row of the tree, wherever the tree ends; Home the first. What is checked is where
       the focus **landed**, noted as it did (#1070). */
    await page.evaluate(() => {
      document.addEventListener("focusin", (e) => {
        const item = (e.target as Element).closest('[role="treeitem"]');
        const [level, pos, size] = ["aria-level", "aria-posinset", "aria-setsize"].map((a) => item?.getAttribute(a));
        document.body.dataset.landed = `${level}.${pos} of ${size}`;
      });
    });
    const body = page.locator("body");
    await page.keyboard.press("End");
    await expect(body).toHaveAttribute("data-landed", /\.(\d+) of \1$/);
    await page.keyboard.press("Home");
    await expect(body).toHaveAttribute("data-landed", /^1\.1 of /);
    expect(await rowsInDom(page)).toBeLessThan(150);
  });

  test("Home goes to the first row when the one that was first leaves as the key is pressed", async ({ page }) => {
    /* A folder of its own that sorts above every other, so Home aims at it. */
    const name = `0-${parent}`;
    const first = path.join(root, name);
    fs.mkdirSync(first);
    try {
      /* The key goes down between the list without the folder arriving and the page drawing it, which
         no press from out here can be timed to: the page presses it, a few microtasks after the answer
         is read and before React's next task (#1070). */
      await page.addInitScript(() => {
        const json = Response.prototype.json;
        Response.prototype.json = async function (this: Response) {
          const data: unknown = await json.call(this);
          const gone = document.body.dataset.homeWithout;
          if (gone && this.url.includes("/__board/list") && !JSON.stringify(data).includes(gone)) {
            delete document.body.dataset.homeWithout;
            let soon = Promise.resolve();
            for (let i = 0; i < 10; i++) soon = soon.then(() => {});
            void soon.then(() =>
              document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true })),
            );
          }
          return data;
        };
      });
      await open(page, FEW / 2);
      await page.locator(fileRow(file(FEW / 2))).focus();
      await page.keyboard.press("End");
      const last = () =>
        page.evaluate(() => {
          const item = document.activeElement?.closest('[role="treeitem"]');
          return item?.getAttribute("aria-level") === "1" ? item.getAttribute("aria-posinset") : null;
        });
      await expect.poll(last).not.toBeNull();
      await expect(page.locator(folderRow(name))).toHaveCount(0);

      await page.evaluate((gone) => {
        document.body.dataset.homeWithout = gone;
      }, name);
      fs.rmdirSync(first);
      await expect(page.locator("body")).not.toHaveAttribute("data-home-without");
      await expect.poll(last).toBe("1");
    } finally {
      if (fs.existsSync(first)) fs.rmdirSync(first);
    }
  });
});
