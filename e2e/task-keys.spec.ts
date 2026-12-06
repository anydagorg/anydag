import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Locator, type Page } from "./fixture";
import { openSidebar } from "./sidebar";
import { weekDays, weekHolding } from "../src/note/week";

/**
 * The keys and the drags of a task (#729, decision T6.0): `W`, `T` and `L` on the row in hand or the
 * selection, with one Undo; no bare key while something is typed into; the same moves as rows of find
 * and run; and a row dragged onto *This week*, onto another task and between the week's bands, a note
 * of the files onto *This week*, each saying where it would land and a refused one why.
 *
 * **Every test is in a vault of its own** (`this-week.spec.ts`'s way), and **the page's clock is fixed
 * on the Monday of the real week**, since the server writes what it writes by its own clock.
 */

const now = new Date();
const REAL = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
const WEEK = weekHolding(REAL, 1);
const MONDAY = weekDays(WEEK, 1).first;

let id = "";
let root = "";
let made: string[] = [];
let parents: string[] = [];
let problems: string[] = [];

test.beforeEach(({ page }, info) => {
  id = info.testId
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .slice(-10);
  made = [];
  parents = [];
  problems = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") problems.push(msg.text());
  });
  page.on("pageerror", (e) => problems.push(String(e)));
});

test.afterEach(async ({ page }) => {
  /* Off the page first: closing the vault a tab is in sends it elsewhere (`vaults.spec.ts`). */
  await page.goto("about:blank").catch(() => undefined);
  for (const v of made) await page.request.post("/api/vaults/close", { data: { id: v, forget: true } }).catch(() => undefined);
  /* Only the temp folders this test made, each named in full. */
  for (const p of parents)
    if (p.startsWith(os.tmpdir()) && p.length > os.tmpdir().length + 1) fs.rmSync(p, { recursive: true, force: true });
  expect(problems, "console output").toEqual([]);
});

const file = (name: string) => path.join(root, `${name}.md`);
const read = (name: string) => fs.readFileSync(file(name), "utf8");

const task = (title: string, lines: string[] = ["state: todo"]) =>
  `---\ntitle: ${JSON.stringify(title)}\nkind: task\n${lines.map((l) => `${l}\n`).join("")}---\n`;

/** A vault of the test's own holding these files, and the suite's put back as the one a bare `/` opens. */
async function vault(page: Page, files: Record<string, string>): Promise<string> {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-e2e-keys-"));
  parents.push(parent);
  const r = await page.request.post("/api/vaults/create", { data: { parent, name: `keys${id}` } });
  expect(r.ok(), await r.text()).toBe(true);
  const v = ((await r.json()) as { vault: { id: string; path: string } }).vault;
  made.push(v.id);
  root = v.path;
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(file(name), text);
  await page.request.post("/api/vaults/open", { data: { path: BOARDS } });
  return v.id;
}

/** A page of Tasks in a vault holding these files, once the row of `first` is drawn. */
async function open(page: Page, query: "1" | "week", files: Record<string, string>, first: string) {
  const ws = await vault(page, files);
  await page.clock.setFixedTime(new Date(`${MONDAY}T12:00:00`));
  await page.goto(`/?tasks=${query}&vault=${ws}`);
  await expect(page.locator(`[data-dag-task-row="${first}"]`)).toBeVisible({ timeout: 15_000 });
  /* Every row, in its own type: a drag aims at where a row is, and a late one or a late font moves them. */
  for (const [name, text] of Object.entries(files))
    if (text.includes("\nkind: task\n")) await expect(page.locator(`[data-dag-task-row="${name}"]`)).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  /* All tasks takes the caret to its New task row while the listing is still on its way. The row is a
     line taller while it has it, and a press elsewhere would move the list under a held pointer. */
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
}

const title = (page: Page, name: string) => page.locator(`[data-dag-task-open="${name}"]`);
const place = (page: Page, which: string) => page.locator(`[data-dag-sidebar-task-place="${which}"]`);
const notice = (page: Page) => page.locator("[data-dag-tasks-notice]");
const hint = (page: Page) => page.locator("[data-dag-taskhint]");

/** Pick `from` up and hold it over `to`: the caller lets go. */
async function hold(page: Page, from: Locator, to: Locator) {
  const a = (await from.boundingBox())!;
  const b = (await to.boundingBox())!;
  await page.mouse.move(a.x + Math.min(a.width / 2, 60), a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
}

const FIVE = ["a", "b", "c", "d", "e"] as const;
const five = () => Object.fromEntries(FIVE.map((n, i) => [n, task(`Task ${n}`, ["state: todo", `number: ${i + 1}`])]));

test("with five rows selected, W brings all five into the week, and one Undo puts all five back", {
  tag: "@smoke",
}, async ({ page }) => {
  await open(page, "1", five(), "a");
  await page.locator("[data-dag-task-open]").first().focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press("Shift+J");
  await expect(page.locator("[data-dag-tasks-bulk-count]")).toHaveAttribute("data-dag-tasks-bulk-count", "5");

  await page.keyboard.press("w");
  for (const n of FIVE) await expect.poll(() => read(n)).toContain(`\nweek: ${WEEK}\n`);
  await expect(notice(page)).toContainText("5 tasks brought into this week");
  await expect(notice(page)).toHaveCount(1);

  await notice(page).locator("[data-dag-tasks-notice-undo]").click();
  for (const n of FIVE) await expect.poll(() => read(n)).not.toContain("\nweek:");
});

test("T picks the row in hand for today and puts it back, and L adds a line to the log of each selected task", async ({
  page,
}) => {
  await open(page, "1", { a: task("Call the bank"), b: task("Order paper") }, "a");
  await title(page, "a").focus();
  await page.keyboard.press("t");
  await expect.poll(() => read("a")).toContain(`\nweek: ${WEEK}\nday: ${MONDAY}\n`);
  await expect(title(page, "a")).toBeFocused();
  await page.keyboard.press("t");
  await expect.poll(() => read("a")).not.toContain("\nday:");

  await page.keyboard.press("x");
  await page.keyboard.press("j");
  await page.keyboard.press("x");
  await page.keyboard.press("l");
  const field = page.locator("[data-dag-tasklog-field]");
  await expect(field).toBeFocused();
  /* The letters are words here, not keys. */
  await field.fill("");
  await page.keyboard.type("waited two weeks");
  await page.keyboard.press("Enter");
  for (const n of ["a", "b"]) await expect.poll(() => read(n)).toContain("  waited two weeks\n");
  await expect(page.locator("[data-dag-tasklog-dialog]")).toHaveCount(0);
});

test("no bare key moves a task while a field, the editor or find and run has the focus", async ({ page }) => {
  await open(page, "1", { a: task("Call the bank") }, "a");
  const before = read("a");

  const add = page.locator("[data-dag-task-add]").first();
  await add.focus();
  await page.keyboard.type("wtl");
  await expect(add).toHaveValue("wtl");
  await add.fill("");

  await title(page, "a").focus();
  await page.keyboard.press("Control+k");
  await expect(page.locator("[data-dag-find-input]")).toBeFocused();
  await page.keyboard.type("wtl");
  await expect(page.locator("[data-dag-find-input]")).toHaveValue("wtl");
  /* The first Escape empties the field, the second shuts it. */
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-dag-find]")).toHaveCount(0);

  /* The task's description, in the editor beside the list. */
  await title(page, "a").click();
  const editor = page.locator("[data-dag-taskbeside] [contenteditable=true]").first();
  await expect(editor).toBeVisible();
  await editor.click();
  await page.keyboard.type("wtl");
  await expect.poll(() => read("a")).toContain("wtl");
  expect(read("a").split("\n---\n")[0]).toBe(before.split("\n---\n")[0]);
  await expect(page.locator("[data-dag-tasklog-dialog]")).toHaveCount(0);
});

test("find and run holds the task's keys as rows, for the row that had the focus", async ({ page }) => {
  await open(page, "1", { a: task("Call the bank", ["state: todo", "number: 7"]) }, "a");
  await title(page, "a").focus();
  await page.keyboard.press("Control+k");
  await expect(page.locator("[data-dag-find-input]")).toBeFocused();
  await page.keyboard.type("bring into this week");
  const row = page.locator("[data-dag-find] [data-dag-find-row]").filter({ hasText: "Bring into this week: #7" });
  await expect(row).toBeVisible();
  const line = page.locator("[data-dag-find] li").filter({ has: page.locator('[data-dag-find-command="task:week"]') });
  await expect(line.locator('[aria-label="Shortcut: W"]')).toBeVisible();
  await row.click();
  await expect.poll(() => read("a")).toContain(`\nweek: ${WEEK}\n`);
});

test("a row dragged onto This week is brought into it, and onto Inbox is refused, saying why", async ({ page }) => {
  await open(page, "1", { a: task("Call the bank") }, "a");
  await openSidebar(page);

  await hold(page, title(page, "a"), place(page, "inbox"));
  await expect(place(page, "inbox")).toHaveAttribute("data-dag-taskdrop", "no");
  await expect(hint(page)).toContainText("Inbox holds what is not decided yet");
  await page.mouse.up();
  await expect(notice(page)).toContainText("Inbox holds what is not decided yet");
  expect(read("a")).not.toContain("\nweek:");

  await hold(page, title(page, "a"), place(page, "week"));
  await expect(place(page, "week")).toHaveAttribute("data-dag-taskdrop", "yes");
  await expect(hint(page)).toHaveText("Bring into this week");
  await page.mouse.up();
  await expect.poll(() => read("a")).toContain(`\nweek: ${WEEK}\n`);
  await expect(page.locator("[data-dag-taskghost], [data-dag-taskdrop]")).toHaveCount(0);
  /* The click the drag ended with opened nothing. */
  await expect(page.locator("[data-dag-taskbeside]")).toHaveCount(0);
  await notice(page).locator("[data-dag-tasks-notice-undo]").click();
  await expect.poll(() => read("a")).not.toContain("\nweek:");
});

test("a row dragged onto another task becomes its sub-task, and Escape puts a drag down", async ({ page }) => {
  await open(
    page,
    "1",
    { a: task("Plan the launch", ["state: todo", "number: 1"]), b: task("Book the room", ["state: todo", "number: 2"]) },
    "a",
  );
  const rowOf = (n: string) => page.locator(`[data-dag-task-row="${n}"]`);

  await hold(page, title(page, "b"), title(page, "a"));
  await expect(hint(page)).toHaveText("Make a sub-task of #1");
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-dag-taskghost]")).toHaveCount(0);
  await page.mouse.up();
  expect(read("b")).not.toContain("\nparent:");

  await hold(page, title(page, "b"), title(page, "a"));
  await expect(rowOf("a")).toHaveAttribute("data-dag-taskdrop", "yes");
  await page.mouse.up();
  await expect.poll(() => read("b")).toContain("\nparent: 1\n");

  /* The other way round would be a loop, and says so while it is held. */
  await hold(page, title(page, "a"), title(page, "b"));
  await expect(rowOf("b")).toHaveAttribute("data-dag-taskdrop", "no");
  await expect(hint(page)).toContainText("#1");
  await page.mouse.up();
  expect(read("a")).not.toContain("\nparent:");
});

test("on This week a row dragged between Left this week and Today is picked and put back", async ({ page }) => {
  await open(page, "week", { a: task("Draft the page", ["state: todo", `week: ${WEEK}`]) }, "a");
  const band = (n: string) => page.locator(`[data-dag-week-band="${n}"]`);

  await hold(page, title(page, "a"), band("today").locator("h2"));
  await expect(band("today")).toHaveAttribute("data-dag-taskdrop", "yes");
  await expect(hint(page)).toHaveText("Pick for today");
  await page.mouse.up();
  await expect.poll(() => read("a")).toContain(`\nday: ${MONDAY}\n`);

  await expect(band("today").locator('[data-dag-task-row="a"]')).toBeVisible();
  await hold(page, title(page, "a"), band("done").locator("h2"));
  await expect(band("done")).toHaveAttribute("data-dag-taskdrop", "no");
  await expect(hint(page)).toContainText("A drag does not finish a task");
  await page.mouse.move(0, 0);
  await hold(page, title(page, "a"), band("left").locator("h2"));
  await page.mouse.up();
  await expect.poll(() => read("a")).not.toContain("\nday:");
});

test("a note of the files dropped on This week is made a task there, and its Undo restores the note", async ({ page }) => {
  const NOTE = "# Quarterly numbers\n\nAsk for them.\n";
  await open(page, "1", { a: task("Call the bank"), numbers: NOTE }, "a");
  await openSidebar(page);
  const row = page.locator('[data-dag-sidebar-file="numbers"]');
  await expect(row).toBeVisible();

  await hold(page, row, place(page, "week"));
  await expect(place(page, "week")).toHaveAttribute("data-dag-taskdrop", "yes");
  await expect(page.locator("[data-dag-sidebar-ghost] [data-dag-taskhint]")).toHaveText("Make a task in this week");
  await page.mouse.up();
  await expect.poll(() => read("numbers")).toContain(`week: ${WEEK}\n`);
  expect(read("numbers")).toContain("state: todo\n");

  await page.locator("[data-dag-filedrop-undo]").click();
  await expect.poll(() => read("numbers")).toBe(NOTE);
});

test("a project's page answers the same keys, and Projects offers no new task for its own N", async ({ page }) => {
  const ws = await vault(page, {
    launch: `---\ntitle: "Launch"\nkind: project\nstate: active\n---\n`,
    a: task("Call the bank", ["state: todo", "project: Launch"]),
  });
  await page.clock.setFixedTime(new Date(`${MONDAY}T12:00:00`));
  await page.goto(`/?note=launch&vault=${ws}`);
  await expect(title(page, "a")).toBeVisible({ timeout: 15_000 });
  await title(page, "a").focus();
  await page.keyboard.press("w");
  await expect.poll(() => read("a")).toContain(`\nweek: ${WEEK}\n`);

  await page.goto(`/?tasks=projects&vault=${ws}`);
  await expect(page.locator('[data-dag-project-row="launch"]')).toBeVisible({ timeout: 15_000 });
  await page.keyboard.press("Control+k");
  await expect(page.locator("[data-dag-find-input]")).toBeFocused();
  await page.keyboard.type("new task");
  await expect(page.locator("[data-dag-find]")).toBeVisible();
  await expect(page.locator('[data-dag-find-command="task:new"], [data-dag-find-command="task:dialog"]')).toHaveCount(0);
});

test("the log field and a held drag, as drawn", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(
    page,
    "1",
    { a: task("Plan the launch", ["state: todo", "number: 1"]), b: task("Book the room", ["state: todo", "number: 2"]) },
    "a",
  );
  const rowOf = (n: string) => page.locator(`[data-dag-task-row="${n}"]`);

  await title(page, "a").focus();
  await page.keyboard.press("l");
  await expect(page.locator("[data-dag-tasklog-field]")).toBeFocused();
  await expect(page.locator("[data-dag-tasklog-dialog] .dag-logline")).toHaveScreenshot("task-keys-log.png");
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-dag-tasklog-dialog]")).toHaveCount(0);

  /* The two rows and the chip under the pointer: the drop that would land, then the one that would not. */
  const clipOf = async () => {
    const a = (await rowOf("a").boundingBox())!;
    const b = (await rowOf("b").boundingBox())!;
    const top = Math.min(a.y, b.y) - 8;
    return { x: a.x - 8, y: top, width: Math.min(a.width + 16, 640), height: Math.max(a.y, b.y) + a.height + 72 - top };
  };
  await hold(page, title(page, "b"), title(page, "a"));
  await expect(rowOf("a")).toHaveAttribute("data-dag-taskdrop", "yes");
  await expect(page).toHaveScreenshot("task-keys-drop.png", { clip: await clipOf() });
  await page.mouse.up();
  await expect.poll(() => read("b")).toContain("\nparent: 1\n");
  await expect(rowOf("a")).toBeVisible();

  await hold(page, title(page, "a"), title(page, "b"));
  await expect(rowOf("b")).toHaveAttribute("data-dag-taskdrop", "no");
  await expect(page).toHaveScreenshot("task-keys-drop-refused.png", { clip: await clipOf() });
  await page.keyboard.press("Escape");
  await page.mouse.up();
});
