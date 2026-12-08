import fs from "node:fs";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";
import { filterTasks, openTaskFilter, shutTaskFilter, tasksLayout } from "./header";

/**
 * A list drawn as a board (#732): seven columns, a card a task, and a card moved by a drag or by
 * `S` and a number. As in `tasks.spec.ts`, every check that changes a task reads the **file**.
 *
 * Each test writes its notes into a folder named for its test id and narrows the page to it, so the
 * columns hold only its own tasks; the folder is removed by that exact path.
 */

let folder = "";
let dir = "";
let problems: string[] = [];
const made: string[] = [];

test.beforeEach(({ page }, info) => {
  folder = `e2e-board-${info.testId}`;
  dir = path.join(BOARDS, folder);
  fs.mkdirSync(dir, { recursive: true });
  problems = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") problems.push(msg.text());
  });
  page.on("pageerror", (e) => problems.push(String(e)));
});

test.afterEach(() => {
  /* Only the folder this test made, and only when it knows which. */
  if (folder) fs.rmSync(dir, { recursive: true, force: true });
  for (const f of made.splice(0)) fs.rmSync(f, { force: true });
  folder = "";
  expect(problems, "console output").toEqual([]);
});

const file = (leaf: string) => path.join(dir, `${leaf}.note.md`);
const read = (leaf: string) => fs.readFileSync(file(leaf), "utf8");

function write(leaf: string, title: string, lines: string[] = ["kind: task", "state: todo"]): string {
  fs.writeFileSync(file(leaf), `---\ntitle: ${JSON.stringify(title)}\n${lines.map((l) => `${l}\n`).join("")}---\nWhat it is.\n`);
  return `${folder}/${leaf}`;
}

const column = (page: Page, state: string) => page.locator(`[data-dag-tasks-column="${state}"]`);
const card = (page: Page, name: string) => page.locator(`[data-dag-task-card="${name}"]`);
const title = (page: Page, name: string) => page.locator(`[data-dag-task-card="${name}"] [data-dag-task-open]`);
const folded = (page: Page) =>
  page
    .locator("[data-dag-tasks-column][data-folded]")
    .evaluateAll((els) => els.map((e) => e.getAttribute("data-dag-tasks-column")));
const logged = (text: string) => text.split("## Log\n")[1]?.trim().split("\n") ?? [];

/** The Tasks page as a board, narrowed to this test's folder, once `name`'s card is drawn. */
async function boardPage(page: Page, name: string, query = ""): Promise<void> {
  await page.goto(`/?tasks=1${query}`);
  await filterTasks(page, folder);
  await expect(page.locator(`[data-dag-task-row="${name}"], [data-dag-task-card="${name}"]`)).toBeVisible({ timeout: 15_000 });
  if (!(await page.locator('[data-dag-tasks="board"]').count())) await tasksLayout(page, "board");
  await expect(card(page, name)).toBeVisible();
}

/** Carry a card by its middle onto a column, and say the column took it before letting go. */
async function drag(page: Page, name: string, to: string): Promise<void> {
  const from = (await card(page, name).boundingBox())!;
  const target = (await column(page, to).boundingBox())!;
  await page.mouse.move(from.x + 40, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + 80, from.y + 30, { steps: 4 });
  await page.mouse.move(target.x + target.width / 2, target.y + 60, { steps: 12 });
  await expect(column(page, to)).toHaveAttribute("data-dag-tasks-over", "");
  await page.mouse.up();
}

test("a card dropped on a column changes the state in the file, with one line in the log, and Undo puts it back", async ({
  page,
}) => {
  const one = write("one", "Write the copy");
  await boardPage(page, one);
  /* Done holds nothing yet, so it is folded: a folded column takes a card all the same. */
  await expect(column(page, "done")).toHaveAttribute("data-folded", "");
  await drag(page, one, "done");

  await expect.poll(() => read("one")).toContain("\nstate: done\n");
  await expect.poll(() => logged(read("one"))).toHaveLength(1);
  expect(logged(read("one"))[0]).toMatch(/^- \d{4}-\d{2}-\d{2} \d{2}:\d{2} {2}Todo to Done$/);
  await expect(column(page, "done").locator(`[data-dag-task-card="${one}"]`)).toBeVisible();
  /* The drag did not open the task, and the card in the hand is gone. */
  await expect(page).toHaveURL(/tasks=1/);
  await expect(page.locator("[data-dag-task-lifted]")).toHaveCount(0);

  const toast = page.locator(`[data-dag-task-toast="${one}"]`);
  await expect(toast).toContainText("Write the copy");
  await toast.locator("[data-dag-task-undo]").click();
  await expect.poll(() => read("one")).toContain("\nstate: todo\n");
  await expect(column(page, "todo").locator(`[data-dag-task-card="${one}"]`)).toBeVisible();
});

test("a drop the server refuses says why at the foot, in its words, and the card is back in its column", async ({ page }) => {
  const one = write("one", "Write the copy");
  await boardPage(page, one);
  /* The answer `recompute` gives when a note kept changing underneath a write (`server/http.ts`), as recorded. */
  const said = `\`${one}\` kept changing underneath that write; try again`;
  await page.route("**/__board/task*", (route) =>
    route.request().method() === "POST"
      ? route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: said }) })
      : route.continue(),
  );
  await drag(page, one, "done");
  const notice = page.locator("[data-dag-task-refused]");
  await expect(notice).toContainText("Not moved to Done: Write the copy.");
  /* `Said` draws the backticked name as code: the words are the server's, the ticks are not drawn. */
  await expect(notice).toContainText(said.replaceAll("`", ""));
  await expect(column(page, "todo").locator(`[data-dag-task-card="${one}"]`)).toBeVisible();
  await expect(column(page, "done").locator(`[data-dag-task-card="${one}"]`)).toHaveCount(0);
  expect(read("one")).toContain("\nstate: todo\n");
  /* The browser logs the refusal it was handed; that line is the stub's, not a fault. */
  problems = problems.filter((p) => !p.includes("status of 409"));
});

test("S and a number moves the card that has the focus, which goes with it; the arrows walk and cross the columns", async ({
  page,
}) => {
  const a = write("a", "Alpha");
  const b = write("b", "Bravo");
  await boardPage(page, a);
  await title(page, a).focus();
  await page.keyboard.press("ArrowDown");
  await expect(title(page, b)).toBeFocused();
  await page.keyboard.press("k");
  await expect(title(page, a)).toBeFocused();

  await page.keyboard.press("s");
  await expect(page.locator(`[data-dag-task-menu="${a}"]`)).toBeVisible();
  await page.keyboard.press("4");
  /* As a drop does, it offers Undo. */
  await expect(page.locator(`[data-dag-task-toast="${a}"] [data-dag-task-undo]`)).toBeVisible();
  await expect.poll(() => read("a")).toContain("\nstate: in-progress\n");
  await expect.poll(() => logged(read("a"))).toHaveLength(1);
  await expect(column(page, "in-progress").locator(`[data-dag-task-card="${a}"]`)).toBeVisible();
  await expect(title(page, a)).toBeFocused();

  /* Left and Right cross to the next column that has a card. */
  await page.keyboard.press("ArrowLeft");
  await expect(title(page, b)).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(title(page, a)).toBeFocused();

  /* Cancelled is folded by itself: it stands open while the card with the focus is in it. */
  await page.keyboard.press("s");
  await page.keyboard.press("7");
  await expect.poll(() => read("a")).toContain("\nstate: cancelled\n");
  await expect(title(page, a)).toBeFocused();
  await expect(column(page, "cancelled")).not.toHaveAttribute("data-folded", "");
  await page.keyboard.press("ArrowLeft");
  await expect(title(page, b)).toBeFocused();
  await expect(column(page, "cancelled")).toHaveAttribute("data-folded", "");

  /* Escape from the menu gives the focus back to the card, and changes nothing. */
  await page.keyboard.press("s");
  await page.keyboard.press("Escape");
  await expect(title(page, b)).toBeFocused();
  expect(read("b")).toContain("\nstate: todo\n");
});

test("List and Board keep the Filter and the task that had the focus", async ({ page }) => {
  const a = write("a", "Alpha");
  const b = write("b", "Bravo", ["kind: task", "state: in-progress"]);
  await boardPage(page, a);
  await title(page, b).focus();

  await tasksLayout(page, "list");
  const row = page.locator(`[data-dag-task-row="${b}"] [data-dag-task-open]`);
  await expect(row).toBeFocused();
  await expect(page.locator("[data-dag-task-row]")).toHaveCount(2);

  await tasksLayout(page, "board");
  await expect(title(page, b)).toBeFocused();
  await expect(page.locator("[data-dag-task-card]")).toHaveCount(2);
  await openTaskFilter(page);
  await expect(page.locator("[data-dag-tasks-filter]")).toHaveValue(folder);
  await shutTaskFilter(page);
});

test("each place remembers whether it was a board: All tasks by its view, a project's page by its own", async ({ page }) => {
  const called = `Place ${folder}`;
  const project = write("launch", called, ["kind: project", "state: active"]);
  const a = write("a", "Alpha", ["kind: task", "state: todo", `project: ${called}`]);
  let id: string | undefined;
  await expect
    .poll(async () => {
      id = ((await (await page.request.get("/__board/list")).json()) as { ids: Record<string, string> }).ids[project];
      return id;
    })
    .toBeTruthy();
  const main = page.locator("[data-dag-projectpage]");

  await boardPage(page, a);
  await page.reload();
  await expect(page.locator('[data-dag-tasks="board"]')).toBeVisible();
  await expect(card(page, a)).toBeVisible();
  /* A link to the project's tasks is drawn as the place was left. */
  await page.goto(`/?tasks=1&project=${id}`);
  await expect(page.locator('[data-dag-tasks="board"]')).toBeVisible();
  await expect(card(page, a)).toBeVisible();

  /* The project's page is a place of its own: a list until it is changed, and then it stays one. */
  await page.goto(`/?note=${project}`);
  await expect(main.locator(`[data-dag-task-row="${a}"]`)).toBeVisible({ timeout: 20_000 });
  await page.locator("[data-dag-tasks-display-button]").click();
  await page.locator('[data-dag-project-display] [data-dag-tasks-layout="board"]').click();
  await expect(main.locator(`[data-dag-task-card="${a}"]`)).toBeVisible();
  await page.reload();
  await expect(main.locator(`[data-dag-task-card="${a}"]`)).toBeVisible({ timeout: 20_000 });

  /* All tasks went on being a board, and turning it into a list leaves the project's page as it is. */
  await page.goto("/?tasks=1");
  await expect(page.locator('[data-dag-tasks="board"]')).toBeVisible();
  await tasksLayout(page, "list");
  await page.goto(`/?note=${project}`);
  await expect(main.locator(`[data-dag-task-card="${a}"]`)).toBeVisible({ timeout: 20_000 });
});

test("a project's page offers the board too: its own cards, moved by S and a number, N into its Backlog", async ({ page }) => {
  const called = `Plan ${folder}`;
  const project = write("plan", called, ["kind: project", "state: active", "milestones:", "  - Beta, 2099-01-05"]);
  const a = write("a", "Alpha", ["kind: task", "state: todo", `project: ${called}`, "milestone: Beta"]);
  write("other", "Not in it");
  const main = page.locator("[data-dag-projectpage]");
  const display = page.locator("[data-dag-tasks-display-button]");
  const choose = async (layout: "list" | "board") => {
    await display.click();
    await page.locator(`[data-dag-project-display] [data-dag-tasks-layout="${layout}"]`).click();
    await expect(page.locator("[data-dag-project-display]")).toHaveCount(0);
  };

  await page.goto(`/?note=${project}`);
  const row = main.locator(`[data-dag-task-row="${a}"] [data-dag-task-open]`);
  await expect(row).toBeVisible({ timeout: 20_000 });
  await row.focus();
  await choose("board");
  /* The task that had the focus has it, on a board of this project's tasks, which do not name it. */
  await expect(title(page, a)).toBeFocused();
  await expect(main.locator("[data-dag-task-card]")).toHaveCount(1);
  await expect(card(page, a).locator(".dag-project-chip")).toHaveCount(0);
  await expect(main.locator("[data-dag-task-new], [data-dag-milestone-add]")).toHaveCount(0);

  await page.keyboard.press("s");
  await page.keyboard.press("5");
  await expect.poll(() => read("a")).toContain("\nstate: in-review\n");
  await expect.poll(() => logged(read("a"))).toHaveLength(1);
  await expect(column(page, "in-review").locator(`[data-dag-task-card="${a}"]`)).toBeVisible();
  await expect(title(page, a)).toBeFocused();

  /* With no card in hand, N types where a task made here lands: the project's Backlog. */
  await page.reload();
  await expect(card(page, a)).toBeVisible({ timeout: 20_000 });
  await page.keyboard.press("n");
  const field = page.locator('[data-dag-task-add="backlog"]');
  await expect(field).toBeFocused();
  await page.keyboard.type(`Bravo ${folder}`);
  await page.keyboard.press("Enter");
  const added = main.locator('[data-dag-tasks-column="backlog"] [data-dag-task-card]');
  await expect(added).toHaveCount(1);
  const name = (await added.getAttribute("data-dag-task-card"))!;
  const at = path.join(BOARDS, `${name}.md`);
  made.push(at);
  expect(fs.readFileSync(at, "utf8")).toContain(`project: ${called}`);

  /* Back to a list, which the page remembers as it did the board. */
  await page.reload();
  await expect(card(page, a)).toBeVisible({ timeout: 20_000 });
  await choose("list");
  await expect(main.locator(`[data-dag-task-row="${a}"]`)).toBeVisible();
  await expect(main.locator("[data-dag-task-card]")).toHaveCount(0);
});

test("an empty column is its mark and its count; a column folds and opens by hand and by key, and stays so", async ({ page }) => {
  const a = write("a", "Alpha");
  write("b", "Bravo");
  /* Cancelled, not Inbox, holds the folded task: Inbox's own spec counts every task in that state in
     the shared vault. `test/task-board.test.ts` holds that Inbox starts folded with tasks in it. */
  write("dropped", "A dropped idea", ["kind: task", "state: cancelled"]);
  await boardPage(page, a);
  /* Seven columns, in the order of the marks; the empty ones folded, and Cancelled as drawn. */
  await expect(page.locator("[data-dag-tasks-column]")).toHaveCount(7);
  await expect.poll(() => folded(page)).toEqual(["inbox", "backlog", "in-progress", "in-review", "done", "cancelled"]);
  const cancelled = page.locator('[data-dag-tasks-fold="cancelled"]');
  await expect(cancelled).toHaveAccessibleName("Cancelled, 1 task");
  await expect(cancelled).toHaveAttribute("aria-expanded", "false");

  const done = page.locator('[data-dag-tasks-fold="done"]');
  await done.focus();
  await page.keyboard.press("Enter");
  await expect(column(page, "done")).not.toHaveAttribute("data-folded", "");
  await expect(done).toBeFocused();
  await expect(done).toHaveAttribute("aria-expanded", "true");

  const todo = page.locator('[data-dag-tasks-fold="todo"]');
  await todo.click();
  await expect(column(page, "todo")).toHaveAttribute("data-folded", "");
  await expect(todo).toHaveAccessibleName("Todo, 2 tasks");
  await expect(todo).toBeFocused();
  await expect(card(page, a)).toHaveCount(0);

  await page.reload();
  await filterTasks(page, folder);
  await expect(column(page, "todo")).toHaveAttribute("data-folded", "");
  await expect(column(page, "done")).not.toHaveAttribute("data-folded", "");
});

test("a column's + and N type a new task into that column", async ({ page }, info) => {
  const a = write("a", "Alpha", ["kind: task", "state: in-progress"]);
  await boardPage(page, a);
  const name = `Board quick ${info.testId}`;
  made.push(path.join(BOARDS, "Tasks", `${name}.md`));
  await page.locator('[data-dag-tasks-column-add="in-progress"]').click();
  const box = page.locator('[data-dag-task-add="in-progress"]');
  await expect(box).toBeFocused();
  await box.fill(name);
  await box.press("Enter");
  await expect.poll(() => (fs.existsSync(made[0]!) ? fs.readFileSync(made[0]!, "utf8") : "")).toContain("\nstate: in-progress\n");
  /* Escape on the emptied box puts it away. */
  await expect(box).toHaveValue("");
  await box.press("Escape");
  await expect(box).toHaveCount(0);

  /* N opens one in the column the keys are in. */
  await title(page, a).focus();
  await page.keyboard.press("n");
  await expect(page.locator('[data-dag-task-add="in-progress"]')).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-dag-task-add]")).toHaveCount(0);
});

test("a column of two hundred cards draws fifty, says how many more it holds, and scrolls", async ({ page }) => {
  const pad = (n: number) => String(n).padStart(3, "0");
  const due = (n: number) => new Date(Date.UTC(2031, 0, 1) + n * 86_400_000).toISOString().slice(0, 10);
  const names = Array.from({ length: 200 }, (_, i) =>
    write(`t${pad(i)}`, `Task ${pad(i)}`, ["kind: task", "state: todo", `due: ${due(i)}`]),
  );
  await boardPage(page, names[0]!);
  const cards = column(page, "todo").locator("[data-dag-task-card]");
  const more = page.locator('[data-dag-tasks-column-more="todo"]');
  await expect(cards).toHaveCount(50, { timeout: 30_000 });
  await expect(more).toHaveText("150 more");

  /* The column scrolls under its heading; the page does not. */
  await more.scrollIntoViewIfNeeded();
  await expect(more).toBeInViewport();
  await expect(page.locator('[data-dag-tasks-fold="todo"]')).toBeInViewport();
  expect(await page.locator("main.dag-tasks").evaluate((el) => el.scrollTop)).toBe(0);

  await more.press("Enter");
  await expect(cards).toHaveCount(100);
  await expect(more).toHaveText("100 more");
  await expect(title(page, names[50]!)).toBeFocused();
  /* The keys walk past what is drawn: the column draws far enough to hold the card they reach. */
  await title(page, names[99]!).focus();
  await page.keyboard.press("j");
  await expect(title(page, names[100]!)).toBeFocused();
  await expect(cards).toHaveCount(150);
});

/** A few tasks in most states, long enough titles to wrap in a narrow column; none in Inbox, as above. */
function wideTasks(extra: string[] = []): string {
  const rows: [string, string, string, string[]][] = [
    ["a", "Write the pricing page copy and check it with finance", "backlog", ["priority: medium"]],
    ["b", "Redraw the architecture diagram for the sync server", "todo", ["priority: high", "due: 2031-03-12"]],
    ["c", "Fix the broken links in the getting started guide", "todo", []],
    ["d", "Move the old blog posts without losing their addresses", "in-progress", ["priority: urgent"]],
    ["e", "Review the accessibility of the new navigation menu", "in-review", []],
    ["f", "Register the domain and point it at the server", "done", []],
    ["g", "Build a newsletter sign-up of our own", "cancelled", []],
  ];
  const names = rows.map(([leaf, name, state, lines], i) =>
    write(leaf, name, ["kind: task", `state: ${state}`, `number: ${901 + i}`, ...lines, ...extra]),
  );
  return names[0]!;
}

const widths = (page: Page) =>
  page
    .locator("[data-dag-tasks-column]:not([data-folded])")
    .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width));
/** Whether anything but the board scrolls sideways: the window, or `scroller`, the page the board is in. */
const sideways = (page: Page, scroller: string) =>
  page.locator(scroller).evaluate((el) => ({
    window: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    page: el.scrollWidth - el.clientWidth,
  }));

test("a wide board's columns are one set width, and it scrolls sideways inside the page, as drawn", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await boardPage(page, wideTasks());
  const board = page.locator(".dag-tasks__columns");
  await expect.poll(() => widths(page)).toEqual([272, 272, 272, 272, 272]);
  /* Five of them and the two strips do not fit: the board scrolls, and neither the page nor the window. */
  expect(await board.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  expect(await sideways(page, "main.dag-tasks")).toEqual({ window: 0, page: 0 });
  await page.mouse.move(0, 0);
  await expect(page.locator("main.dag-tasks")).toHaveScreenshot("tasks-board-1440.png");

  await page.setViewportSize({ width: 1920, height: 900 });
  await expect.poll(() => board.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  expect(await widths(page)).toEqual([272, 272, 272, 272, 272]);
});

test("a project's board leaves the reading column for the page's width, as drawn", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const project = write("wide", "Wide board launch", ["kind: project", "state: active"]);
  wideTasks(["project: Wide board launch"]);
  await page.goto(`/?note=${project}`);
  await page.locator("[data-dag-tasks-display-button]").click({ timeout: 20_000 });
  await page.locator('[data-dag-project-display] [data-dag-tasks-layout="board"]').click();
  await expect(page.locator("[data-dag-project-display]")).toHaveCount(0);
  await expect(page.locator("[data-dag-task-card]")).toHaveCount(6);
  await expect.poll(() => widths(page)).toEqual([272, 272, 272, 272, 272]);

  const view = page.locator(".dag-note-view");
  const board = page.locator(".dag-tasks__columns");
  const edges = async () => {
    const [v, b] = [(await view.boundingBox())!, (await board.boundingBox())!];
    return { left: b.x - v.x, width: b.width - (await view.evaluate((el) => el.clientWidth)) };
  };
  await expect.poll(edges).toEqual({ left: 0, width: 0 });
  /* The title and the goal keep the column. */
  expect((await page.locator(".dag-note-view__page").boundingBox())!.width).toBeLessThan(800);
  expect(await sideways(page, ".dag-note-view")).toEqual({ window: 0, page: 0 });
  await page.mouse.move(0, 0);
  await expect(view).toHaveScreenshot("tasks-board-project-1440.png");

  await page.setViewportSize({ width: 1920, height: 900 });
  await expect.poll(edges).toEqual({ left: 0, width: 0 });
});

test("at 390px the columns stand side by side, the board scrolls to them, and the fold targets are 44px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  const a = write("a", "Alpha");
  const b = write("b", "Bravo", ["kind: task", "state: in-progress"]);
  await boardPage(page, a);
  const strip = (await page.locator('[data-dag-tasks-fold="inbox"]').boundingBox())!;
  expect(strip.width).toBeGreaterThanOrEqual(44);
  const more = (await page.locator(`[data-dag-task-more="${a}"]`).boundingBox())!;
  expect(more.width).toBeGreaterThanOrEqual(44);
  expect(more.height).toBeGreaterThanOrEqual(44);
  /* The board scrolls sideways, and the page does not grow wider than the window. */
  await title(page, b).focus();
  await expect(title(page, b)).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("while the app is locked the board reads: no +, and a drag changes nothing", async ({ page }) => {
  const a = write("a", "Alpha");
  await boardPage(page, a);
  await page.addInitScript(() => localStorage.setItem("dag:locked", "1"));
  await page.reload();
  await filterTasks(page, folder);
  await expect(card(page, a)).toBeVisible();
  await expect(page.locator("[data-dag-tasks-column-add]")).toHaveCount(0);
  const from = (await card(page, a).boundingBox())!;
  const to = (await column(page, "done").boundingBox())!;
  await page.mouse.move(from.x + 40, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + 60, { steps: 12 });
  await expect(page.locator("[data-dag-task-lifted]")).toHaveCount(0);
  await page.mouse.up();
  expect(read("a")).toContain("\nstate: todo\n");
});
