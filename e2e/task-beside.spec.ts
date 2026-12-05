import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";

/**
 * A task beside the list, and its page (#727, decisions T4.2, T5.0 and T5.2): the page splits, J and
 * K walk the list with the task following, Enter opens it as a page in a tab, Escape closes it; and
 * the task is one column — the title with its number, the property line, the description, the
 * sub-tasks, the log — whose log is never the editor's.
 *
 * **Every test is in a vault of its own** (`this-week.spec.ts`'s way): the list is the whole vault,
 * and J walks it in its order, so another worker's task would be a row of this test's.
 */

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

const FRONT = (title: string, lines: string[]) =>
  `---\ntitle: ${JSON.stringify(title)}\nkind: task\n${lines.map((l) => `${l}\n`).join("")}---\n`;
const LOG =
  "## Log\n- 2026-11-30 09:12  Inbox to Todo\n- 2026-12-02 10:00  Todo to In progress\n- 2026-12-03 16:30  Two calls done.\n";

/** A vault of the test's own holding these files, and the suite's put back as the one a bare `/` opens. */
async function vault(page: Page, files: Record<string, string>): Promise<string> {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-e2e-beside-"));
  parents.push(parent);
  const r = await page.request.post("/api/vaults/create", { data: { parent, name: `beside${id}` } });
  expect(r.ok(), await r.text()).toBe(true);
  const v = ((await r.json()) as { vault: { id: string; path: string } }).vault;
  made.push(v.id);
  root = v.path;
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(file(name), text);
  await page.request.post("/api/vaults/open", { data: { path: BOARDS } });
  return v.id;
}

/** The Tasks page's open tasks in this vault, once its rows have arrived. */
async function tasksPage(page: Page, files: Record<string, string>, first: string) {
  const ws = await vault(page, files);
  await page.clock.setFixedTime(new Date("2026-12-04T12:00:00"));
  await page.goto(`/?tasks=1&vault=${ws}`);
  await expect(page.locator(`[data-dag-task-row="${first}"]`)).toBeVisible({ timeout: 15_000 });
  return ws;
}

const title = (page: Page, name: string) => page.locator(`[data-dag-task-open="${name}"]`);
const beside = (page: Page) => page.locator("[data-dag-taskbeside]");

/**
 * A press on a row's title, and that task beside the list. The list is still settling as the files are
 * listed and a row can move under the press (`doctabs-state.spec.ts`); a second press on the same
 * title only opens the same task again, so it is safe to try again.
 */
async function press(page: Page, name: string) {
  await expect(async () => {
    await title(page, name).click();
    await expect(beside(page)).toHaveAttribute("data-dag-taskbeside", name, { timeout: 1_000 });
  }).toPass({ timeout: 10_000 });
}

/** The task beside the list, once its editor has the file. */
async function opened(page: Page, name: string) {
  await expect(beside(page)).toHaveAttribute("data-dag-taskbeside", name);
  await expect(beside(page).locator(".bn-editor")).toBeVisible({ timeout: 15_000 });
}

const files = () => ({
  interview: `${FRONT("Interview customers", ["number: 31", "state: in-progress", "priority: high"])}Five calls about the export.\n\n${LOG}`,
  calls: `${FRONT("Book the calls", ["number: 37", "state: todo", "parent: 31"])}`,
  export: `${FRONT("Fix the export", ["number: 39", "state: todo"])}The CSV step drops the header.\n`,
});

test("a task opens beside the list: the list narrows, J and K walk it with the task following, Enter opens its page in a tab, Escape closes it", {
  tag: "@smoke",
}, async ({ page }) => {
  await tasksPage(page, files(), "interview");
  const split = page.locator(".dag-tasks-split");
  await expect(split).not.toHaveAttribute("data-dag-tasks-split", "open");
  await expect(page.locator('[data-dag-task-row="interview"] [data-dag-task-slot="priority"]')).toBeVisible();

  await press(page, "interview");
  await opened(page, "interview");
  await expect(split).toHaveAttribute("data-dag-tasks-split", "open");
  /* The list keeps the mark, the number and the title; its slots are the task's to say now. */
  await expect(page.locator('[data-dag-task-row="interview"] [data-dag-task-slot="priority"]')).toBeHidden();
  await expect(page.locator('[data-dag-task-row="interview"]')).toHaveAttribute("data-current", "");
  /* The title is drawn once, with its number after it. */
  await expect(beside(page).locator(".dag-note-title")).toHaveCount(1);
  await expect(beside(page).locator("[data-dag-note-number]")).toHaveText("#31");
  await expect(page).toHaveURL(/tasks=1/);

  /* J and K: the task follows the row, and the focus stays in the list. */
  const order = await page
    .locator("[data-dag-task-open]")
    .evaluateAll((els) => els.map((e) => e.getAttribute("data-dag-task-open")));
  const at = order.indexOf("interview");
  const next = order[at + 1]!;
  await title(page, "interview").focus();
  await page.keyboard.press("j");
  await expect(title(page, next)).toBeFocused();
  await opened(page, next);
  await page.keyboard.press("k");
  await expect(title(page, "interview")).toBeFocused();
  await opened(page, "interview");

  /* Escape closes it, and the focus stays on the row. */
  await page.keyboard.press("Escape");
  await expect(beside(page)).toHaveCount(0);
  await expect(title(page, "interview")).toBeFocused();

  /* Enter opens it beside the list; Enter again, its page in a tab of its own. */
  await page.keyboard.press("Enter");
  await opened(page, "interview");
  await expect(title(page, "interview")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/note=interview/);
  await expect(page.locator("[data-dag-doctab]")).toHaveCount(2);
  await expect(page.locator("[data-dag-note-number]")).toHaveText("#31");
});

test("at 1024 a task opens beside the list, and at 390 as its page", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await tasksPage(page, files(), "export");
  await press(page, "export");
  await opened(page, "export");
  await expect(page).toHaveURL(/tasks=1/);

  await page.setViewportSize({ width: 390, height: 844 });
  /* The split hides once the page is too narrow for both. */
  await expect(beside(page)).toHaveCount(0);
  await title(page, "export").click();
  await expect(page).toHaveURL(/note=export/);
  await expect(page.locator("[data-dag-note-number]")).toHaveText("#39");
  await expect(beside(page)).toHaveCount(0);
});

test("the log is rows outside the editor: a line added is the file's last, and typing in the description rewrites neither the frontmatter nor the log", async ({
  page,
}) => {
  await tasksPage(page, files(), "interview");
  const before = read("interview");
  await press(page, "interview");
  await opened(page, "interview");
  const log = beside(page).locator("[data-dag-tasklog]");
  await expect(log.locator("[data-dag-tasklog-line]")).toHaveCount(3);
  await expect(log.locator("[data-dag-tasklog-line]").first()).toHaveAttribute("data-by", "app");
  await expect(log.locator("[data-dag-tasklog-line]").last()).toHaveAttribute("data-by", "person");
  /* The editor holds the description alone. */
  await expect(beside(page).locator(".bn-editor")).not.toContainText("Log");
  await expect(beside(page).locator(".bn-editor")).not.toContainText("Two calls done.");
  expect(read("interview")).toBe(before);

  /* Typed in the description: only that line changes. */
  await beside(page).locator(".bn-editor p").first().click();
  await page.keyboard.press("End");
  await page.keyboard.type(" Six now.");
  const typed = before.replace("Five calls about the export.\n", "Five calls about the export. Six now.\n");
  await expect.poll(() => read("interview")).toBe(typed);

  /* An agent's line lands while the page is open: drawn without a reload, and what is typed next is kept. */
  fs.appendFileSync(file("interview"), "- 2026-12-04 11:00  Found it: the header row.\n");
  await expect(log.locator("[data-dag-tasklog-line]")).toHaveCount(4);
  await expect(log.locator("[data-dag-tasklog-line]").last()).toContainText("Found it: the header row.");
  await beside(page).locator(".bn-editor p").first().click();
  await page.keyboard.press("End");
  await page.keyboard.type(" Seven.");
  await expect.poll(() => read("interview")).toContain("Five calls about the export. Six now. Seven.\n");
  expect(read("interview")).toContain("- 2026-12-04 11:00  Found it: the header row.\n");

  /* A line from the field is the file's last, and the field is empty for the next. */
  const add = beside(page).locator("[data-dag-tasklog-add]");
  await add.fill("Booked the third call.");
  await add.press("Enter");
  await expect
    .poll(() => read("interview").trimEnd().split("\n").pop())
    .toMatch(/^- \d{4}-\d{2}-\d{2} \d{2}:\d{2} {2}Booked the third call\.$/);
  await expect(add).toHaveValue("");
  await expect(log.locator("[data-dag-tasklog-line]")).toHaveCount(5);
  /* Everything above the new line is as it was. */
  expect(read("interview")).toContain(
    `${FRONT("Interview customers", ["number: 31", "state: in-progress", "priority: high"])}Five calls about the export. Six now. Seven.\n\n${LOG}`,
  );
});

test("sub-tasks are rows: a mark finishes one, its title opens it, and Add a sub-task makes one under this task", async ({
  page,
}) => {
  await tasksPage(page, files(), "interview");
  await press(page, "interview");
  await opened(page, "interview");
  const subs = beside(page).locator("[data-dag-subtasks]");
  await expect(subs.locator("[data-dag-subtask]")).toHaveCount(1);
  await expect(subs.locator('[data-dag-subtask="calls"] [data-dag-subtask-number]')).toHaveText("#37");

  await subs.locator('[data-dag-subtask="calls"] [data-dag-task-status]').click();
  await expect.poll(() => read("calls")).toContain("\nstate: done\n");
  await expect(subs.locator(".dag-tasksec__head")).toContainText("1 of 1");

  const add = subs.locator("[data-dag-subtask-add]");
  await add.fill("Write the questions");
  await add.press("Enter");
  await expect(subs.locator("[data-dag-subtask]")).toHaveCount(2);
  await expect(add).toHaveValue("");
  const walk = (dir: string): string[] =>
    fs
      .readdirSync(dir, { withFileTypes: true })
      .flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
  const child = walk(root).find((f) => path.basename(f) === "Write the questions.md");
  expect(child, "the sub-task's file").toBeTruthy();
  const text = fs.readFileSync(child!, "utf8");
  expect(text).toContain("\nkind: task\n");
  /* It lands where a task made here lands (T4.0): its parent is in no project, so in Inbox. */
  expect(text).toContain("\nstate: inbox\n");
  expect(text).toContain("\nparent: 31\n");

  /* Its title opens it beside the list, in this one's place. */
  await subs.locator('[data-dag-subtask-open="calls"]').click();
  await opened(page, "calls");
});

test("a task beside the list, as drawn", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await tasksPage(page, files(), "interview");
  await press(page, "interview");
  await opened(page, "interview");
  await page.waitForFunction(() => document.fonts.ready.then(() => true));
  await expect(page.locator("[data-dag-tasks-split]")).toHaveScreenshot("task-beside-1440.png");
});
