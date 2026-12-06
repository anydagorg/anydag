import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { BOARDS } from "./boards";
import { auditContrast } from "./contrast";
import { expect, test, type Locator, type Page } from "./fixture";
import { tasksLayout } from "./header";
import { lineWord } from "./fileline";
import { openSidebar } from "./sidebar";
import { plusDays, weekDays, weekHolding } from "../src/note/week";

/**
 * **Colour on the task screens** (#734, decisions T7.0 to T7.2 of the design refresh; the table is
 * DESIGN.md's *The task screens*): only what is overdue has a hue beside the accent, a project is its
 * name, and each surface wears the same role in every theme. Read from computed styles against the
 * theme's own `--dag-color-*`, so it holds in all four, and the two Neutrals read as the two Papers
 * state for state. The text of the screens is measured against 4.5:1 as `settings-contrast.spec.ts`
 * measures Settings'.
 *
 * **Every test is in a vault of its own** (`this-week.spec.ts`'s way): This week counts the whole
 * vault, and a `blocked-by:` names a number only a vault of its own can keep to itself.
 */

const THEMES = ["paper", "paper-dark", "neutral", "neutral-dark"] as const;

const now = new Date();
const REAL = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
const WEEK = weekHolding(REAL, 1);
const MONDAY = weekDays(WEEK, 1).first;

const task = (title: string, lines: string[], body = "") =>
  `---\ntitle: ${JSON.stringify(title)}\nkind: task\n${lines.map((l) => `${l}\n`).join("")}---\n${body}`;

const FILES: Record<string, string> = {
  launch: '---\ntitle: "Launch"\nkind: project\nstate: active\nhue: coral\n---\nShip it.\n',
  late: task("Fix the export", ["number: 1", "state: todo", `due: ${plusDays(MONDAY, -3)}`, `week: ${WEEK}`, "project: Launch"]),
  review: task("Draft the pricing page", [
    "number: 2",
    "state: in-review",
    "priority: urgent",
    `week: ${WEEK}`,
    "project: Launch",
  ]),
  doing: task(
    "Interview customers",
    ["number: 3", "state: in-progress", "priority: medium", `week: ${WEEK}`, `day: ${MONDAY}`, "tags: [research]"],
    "- [x] one\n- [ ] two\n",
  ),
  blocked: task("Write the copy", ["number: 4", "state: todo", "priority: high", "blocked-by: 3", `week: ${WEEK}`]),
  later: task("Plan the offsite", ["number: 5", "state: backlog", "priority: low"]),
  done: task("Book the room", ["number: 6", "state: done", "project: Launch", "tags: [research]", `week: ${WEEK}`]),
};

let id = "";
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
  await page.goto("about:blank").catch(() => undefined);
  for (const v of made) await page.request.post("/api/vaults/close", { data: { id: v, forget: true } }).catch(() => undefined);
  /* Only the temp folders this test made, each named in full. */
  for (const p of parents)
    if (p.startsWith(os.tmpdir()) && p.length > os.tmpdir().length + 1) fs.rmSync(p, { recursive: true, force: true });
  expect(problems, "console output").toEqual([]);
});

/** A vault of the test's own holding {@link FILES}, with the suite's put back as the one `/` opens. */
async function vault(page: Page): Promise<string> {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-e2e-colour-"));
  parents.push(parent);
  const r = await page.request.post("/api/vaults/create", { data: { parent, name: `colour${id}` } });
  expect(r.ok(), await r.text()).toBe(true);
  const v = ((await r.json()) as { vault: { id: string; path: string } }).vault;
  made.push(v.id);
  for (const [name, text] of Object.entries(FILES)) fs.writeFileSync(path.join(v.path, `${name}.md`), text);
  await page.request.post("/api/vaults/open", { data: { path: BOARDS } });
  await page.clock.setFixedTime(new Date(`${MONDAY}T12:00:00`));
  return v.id;
}

async function go(page: Page, ws: string, theme: string, query: string): Promise<void> {
  await page.goto(`/?vault=${ws}&theme=${theme}&${query}`);
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
  await page.evaluate(() => document.fonts.ready);
}

/** A theme token as the page computes it, so a surface is compared with the role and not a value. */
async function token(page: Page, name: string): Promise<string> {
  return page.evaluate((variable) => {
    const probe = document.createElement("span");
    probe.style.color = `var(--dag-color-${variable})`;
    document.body.append(probe);
    const value = getComputedStyle(probe).color;
    probe.remove();
    return value;
  }, name);
}

const css = (at: Locator, property: string): Promise<string> =>
  at.evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), property);

/** Every element the locator finds reads `role` for `property`. */
async function wears(page: Page, at: Locator, property: string, role: string): Promise<void> {
  await expect(at.first()).toBeVisible();
  const want = await token(page, role);
  for (const el of await at.all()) await expect.poll(() => css(el, property), { message: `${property} is ${role}` }).toBe(want);
}

const heavy = async (at: Locator) => expect(Number(await css(at, "font-weight"))).toBeGreaterThanOrEqual(600);

/**
 * Which hued roles are drawn anywhere under `root`: a word's colour, a fill, a border that has a
 * width, a mark's paint. A tag's dot is the tag's own colour and is left out (DESIGN.md).
 */
async function huesUnder(page: Page, root: string): Promise<string[]> {
  return page.evaluate((selector) => {
    const roles = ["accent", "accentSoft", "danger", "dangerText", "warning", "warningText", "success", "successText"];
    const probe = document.createElement("span");
    document.body.append(probe);
    const value = new Map<string, string>();
    for (const role of roles) {
      probe.style.color = `var(--dag-color-${role})`;
      value.set(getComputedStyle(probe).color, role);
    }
    probe.remove();
    const drawn = (el: Element) =>
      !el.closest(".dag-tag__dot, .dag-button--primary") &&
      el.getClientRects().length > 0 &&
      getComputedStyle(el).visibility !== "hidden";
    const paintsOf = (el: Element): string[] => {
      const s = getComputedStyle(el);
      const paints = [s.backgroundColor];
      if ([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim())) paints.push(s.color);
      if (parseFloat(s.borderTopWidth) || parseFloat(s.borderBottomWidth)) paints.push(s.borderTopColor, s.borderBottomColor);
      if (el instanceof SVGGraphicsElement) paints.push(s.fill, s.stroke);
      return paints;
    };
    const named = (el: Element) =>
      `${el.tagName.toLowerCase()}.${el.getAttribute("class") ?? ""} ${el.textContent?.trim().slice(0, 30)}`;
    const found = [...document.querySelectorAll(`${selector}, ${selector} *`)]
      .filter(drawn)
      .flatMap((el) => paintsOf(el).flatMap((paint) => (value.has(paint) ? [`${value.get(paint)}: ${named(el)}`] : [])));
    return [...new Set(found)];
  }, root);
}

const row = (page: Page, name: string) => page.locator(`[data-dag-task-row="${name}"]`);

for (const theme of THEMES) {
  test(`All tasks reads the table's roles, and only Overdue has a hue · ${theme}`, async ({ page }) => {
    const ws = await vault(page);
    await go(page, ws, theme, "tasks=1");
    await expect(row(page, "late")).toBeVisible({ timeout: 15_000 });
    /* All tasks folds Done to its heading until it is opened, here by the keyboard. A page that
       drew before the files were listed has the New task field focused, and its hint line leaves on
       blur, so a pointer's press would land on the heading below. */
    await expect(page.locator("[data-dag-tasks-count]")).toHaveText("6 tasks, 1 overdue");
    await page.locator('[data-dag-tasks-twisty="done"]').press("Enter");
    await expect(row(page, "done")).toBeVisible();
    await page.mouse.move(0, 0);

    /* The surfaces: the page, the bands, the sidebar, and the one strong shape. */
    await wears(page, page.locator(".dag-tasks"), "background-color", "paper");
    await wears(page, page.locator('[data-dag-tasks-group="todo"] > .dag-tasks__head'), "background-color", "paper100");
    await openSidebar(page);
    await wears(page, page.locator(".dag-sidebar"), "background-color", "paper100");
    const create = page.locator("[data-dag-tasks-new]");
    await wears(page, create, "background-color", "accent");
    await wears(page, create, "color", "card");

    /* The marks, the priority's bars and the numbers are slate; the title is ink. */
    await wears(page, page.locator(".dag-tasks .dag-task-glyph"), "color", "slate");
    await wears(page, page.locator(".dag-tasks .dag-task-priority rect[data-on]"), "fill", "slate");
    await wears(page, page.locator(".dag-tasks .dag-tasks__num"), "color", "slate");
    await wears(page, row(page, "late").locator("[data-dag-task-open]"), "color", "ink");

    /* A project is its name: a slate word in its slot, with no chip, whatever its file says. */
    const project = row(page, "late").locator("[data-dag-project-chip]");
    await expect(project).toHaveText("Launch");
    await wears(page, project, "color", "slate");
    expect(await css(project, "background-color")).toBe("rgba(0, 0, 0, 0)");

    /* What needs the person: Overdue in the one hue, Waiting for you and Blocked by in ink, all heavy. */
    const overdue = row(page, "late").locator("[data-dag-task-due]");
    await expect(overdue).toHaveText(/^Overdue, /);
    await wears(page, overdue, "color", "dangerText");
    await heavy(overdue);
    for (const words of [
      row(page, "review").locator("[data-dag-task-waiting]"),
      row(page, "blocked").locator("[data-dag-task-blocked]"),
    ]) {
      await wears(page, words, "color", "ink");
      await heavy(words);
    }

    /* A finished row: slate words, the mark filled. */
    await wears(page, row(page, "done").locator("[data-dag-task-open], [data-dag-project-chip], .dag-tag"), "color", "slate");
    await expect(row(page, "done").locator("[data-dag-task-glyph-core]")).toHaveCount(1);

    /* Nothing else on the page has a hue at rest. In the Neutrals the accent is ink, so only the two
       Papers can tell an accent from a word. */
    if (theme.startsWith("paper")) {
      const hues = await huesUnder(page, ".dag-tasks");
      expect(hues.filter((h) => !h.startsWith("dangerText: span.dag-task-due"))).toEqual([]);
    }

    const rest = await auditContrast(page, ".dag-tasks");
    expect(rest.text).toBeGreaterThan(10);
    expect(rest.failures).toEqual([]);

    /* The row under the pointer, the row the keys are on, a selected row. */
    await row(page, "doing").hover({ position: { x: 300, y: 8 } });
    await wears(page, row(page, "doing"), "background-color", "paper100");
    await row(page, "blocked")
      .locator("[data-dag-task-open]")
      .click({ modifiers: ["Control"] });
    await page.mouse.move(0, 0);
    await wears(page, row(page, "blocked"), "background-color", "accentSoft");
    expect(await css(row(page, "blocked"), "box-shadow")).toContain(await token(page, "accent"));
    await wears(page, row(page, "blocked").locator("[data-dag-listrow-tick]"), "color", "accent");
    await row(page, "late").locator("[data-dag-task-open]").focus();
    await page.keyboard.press("Shift");
    await page.keyboard.press("j");
    await page.keyboard.press("k");
    await expect(row(page, "late").locator("[data-dag-task-open]")).toBeFocused();
    expect(await css(row(page, "late"), "box-shadow")).toContain(await token(page, "accent"));
    const picked = await auditContrast(page, ".dag-tasks");
    expect(picked.failures).toEqual([]);
  });

  test(`the board, This week and a task's page read the same roles · ${theme}`, async ({ page }) => {
    const ws = await vault(page);

    await go(page, ws, theme, "tasks=week");
    await expect(row(page, "late")).toBeVisible({ timeout: 15_000 });
    const bar = page.locator(".dag-week__bar .dag-tasks__bar-fill");
    await wears(page, bar, "background-color", "slate");
    await wears(page, page.locator(".dag-week .dag-task-glyph"), "color", "slate");
    expect((await auditContrast(page, ".dag-week")).failures).toEqual([]);

    await go(page, ws, theme, "note=late");
    const due = lineWord(page, "due");
    await expect(due).toHaveText(/^Overdue, /, { timeout: 15_000 });
    await wears(page, due, "color", "dangerText");
    await heavy(due);
    await wears(page, page.locator(".dag-fileline .dag-task-glyph"), "color", "slate");
    expect((await auditContrast(page, ".dag-fileline")).failures).toEqual([]);

    await go(page, ws, theme, "tasks=1");
    await expect(row(page, "late")).toBeVisible({ timeout: 15_000 });
    await tasksLayout(page, "board");
    const column = (state: string) => page.locator(`[data-dag-tasks-column="${state}"]`);
    const card = (name: string) => page.locator(`[data-dag-task-card="${name}"]`);
    await page.mouse.move(0, 0);
    await wears(page, column("todo"), "background-color", "paper100");
    await wears(page, card("late"), "background-color", "card");
    await wears(page, card("done").locator(".dag-tasks__card-title"), "color", "slate");
    await wears(page, card("late").locator("[data-dag-project-chip]"), "color", "slate");
    expect((await auditContrast(page, ".dag-tasks")).failures).toEqual([]);

    /* A column a card is dragged onto: the accent's tint and its outline. Let go where it started,
       so nothing is written. */
    const from = (await card("blocked").boundingBox())!;
    const over = (await column("backlog").boundingBox())!;
    await page.mouse.move(from.x + 40, from.y + 12);
    await page.mouse.down();
    await page.mouse.move(over.x + over.width / 2, over.y + 20, { steps: 8 });
    await expect(column("backlog")).toHaveAttribute("data-dag-tasks-over", "");
    await wears(page, column("backlog"), "background-color", "accentSoft");
    await wears(page, column("backlog"), "border-top-color", "accent");
    await page.mouse.move(from.x + 40, from.y + 12, { steps: 8 });
    await page.mouse.up();
  });
}
