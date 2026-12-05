import fs from "node:fs";
import path from "node:path";

import { BOARDS, findIn } from "./boards";
import { expect, test, type Page } from "./fixture";
import { filterTasks, openDisplay, openTaskFilter, shutTaskFilter } from "./header";

/**
 * Every control in the shell fits a finger at phone width, and nothing anywhere is under 24px (#209).
 *
 * The audit measured the shell at 390 × 844 and the pages at 1440 × 900. Both are checked here by
 * walking the same selector everywhere, so a control added later is measured without being named:
 * `button`, a link, a `role=button` or `role=treeitem`, a field, and anything given a tab stop.
 *
 * **The regions are named, not guessed.** At 390 the sidebar sheet and the top bar are the shell —
 * the page behind the sheet is covered and not what the audit was about. At 1440 the shell, the
 * find and run, the Search page, the Tasks page, the calendar, a quiz's form and a table's page are
 * each measured whole. The page foot is the shell's too, and the phone rule makes each word and
 * *Add page* 44px.
 *
 * Deliberate exceptions, and the reason for each:
 *
 * - **A timed block in a week or a day** (`.dag-cal-column > .dag-calendar__item`) is drawn at the
 *   event's duration on the hour grid. Its height *is* the time it lasts, and padding it to 24px
 *   would draw an event that ends later than the file says. This check walks the month, where every
 *   all-day bar is at least 24px and a day's number is 24px, and the rows view, where a bar is 24px
 *   tall and drawn at least 24px wide.
 * - **A timed block in Hours** (`.dag-cal-hrs__column > .dag-calendar__item`, #743) is drawn at the
 *   event's duration too, on a grid fitted to the window; the strip, the headings and the rest of the
 *   page are measured.
 * - **A tick in a read-only table cell** (`.dag-grid__check`) is paint, not a control: the cell is
 *   the target, and it is 34px high. In edit mode the press is a cell gesture too, so the span has
 *   no box of its own to grow.
 *
 * Everything else is expected to meet the floor. A failure names the element, its classes and the
 * box it got, so the fix is a measurement away.
 */

const INTERACTIVE = "button, a[href], [role=button], [role=treeitem], input, select, [tabindex]:not([tabindex='-1'])";

/** The exceptions above, as selectors — only those a walk here enters. */
const EXCEPTIONS: string[] = [".dag-cal-hrs__column > .dag-calendar__item"];

interface Small {
  tag: string;
  cls: string;
  label: string;
  w: number;
  h: number;
}

/** Every visible control in `region` whose box is under `min` on either side, and how many were seen. */
async function under(page: Page, region: string, min: number): Promise<{ seen: number; small: Small[] }> {
  return page.evaluate(
    ({ region, selector, min, except }) => {
      const small: { tag: string; cls: string; label: string; w: number; h: number }[] = [];
      const seen = new Set<Element>();
      let counted = 0;
      const look = (el: Element) => {
        if (seen.has(el) || !el.matches(selector) || except.some((s) => el.matches(s))) return;
        seen.add(el);
        const shown = (el as unknown as { checkVisibility?: () => boolean }).checkVisibility?.() ?? true;
        if (!shown) return;
        const box = el.getBoundingClientRect();
        if (box.width <= 0 || box.height <= 0) return;
        counted += 1;
        if (box.width >= min - 0.5 && box.height >= min - 0.5) return;
        const words =
          el.getAttribute("aria-label") ?? el.getAttribute("title") ?? (el.textContent ?? "").trim().replace(/\s+/g, " ");
        small.push({
          tag: el.tagName.toLowerCase(),
          cls: el.getAttribute("class") ?? "",
          label: words.slice(0, 60),
          w: Math.round(box.width * 10) / 10,
          h: Math.round(box.height * 10) / 10,
        });
      };
      for (const root of document.querySelectorAll(region)) {
        look(root);
        for (const el of root.querySelectorAll(selector)) look(el);
      }
      return { seen: counted, small };
    },
    { region, selector: INTERACTIVE, min, except: EXCEPTIONS },
  );
}

/** The named regions, each measured at `min`. */
async function measure(page: Page, where: string, regions: string[], min: number): Promise<void> {
  const bad: string[] = [];
  let seen = 0;
  for (const region of regions) {
    const answer = await under(page, region, min);
    seen += answer.seen;
    for (const s of answer.small) bad.push(`${region} ${s.tag}.${s.cls} "${s.label}" ${s.w}×${s.h}`);
  }
  /* A check that asserts something is absent must be able to find it (`docs/architecture/things-that-will-bite.md`). */
  expect(seen, `${where}: the walk found no controls at all`).toBeGreaterThan(0);
  expect(bad, `${where}: controls under ${min}×${min}`).toEqual([]);
}

let stem = "";
let dir = "";
let top = "";

const boardText = (word: string) =>
  `---\ntitle: Touch ${stem}\n---\n\n\`\`\`md {#a x=0 y=0 w=320}\nThe ${word} lives here.\n\`\`\`\n`;

const noteText = (title: string, lines: string[]) =>
  `---\ntitle: ${JSON.stringify(title)}\n${lines.map((l) => `${l}\n`).join("")}---\nWhat it is about.\n`;

const QUIZ = `---
title: Touch quiz
---

## Which one? {#q1}

- [x] This one
- [ ] That one
`;

const TABLE = `---
title: Touch table
---

## Deals {#deals}

| Name {#name} | Stage {#stage select options="Lead, Won"} |
| --- | --- |
| Acme {#racme} | Won |

## People {#people}

| Name {#name} | Role {#role} |
| --- | --- |
| Ada {#rada} | Engineer |
`;

test.beforeEach(({}, info) => {
  /* A name per test, so the suite's eight workers can write into one board directory. */
  stem = `e2e-touch-${info.testId.toLowerCase().replace(/[^a-z0-9]+/g, "")}`;
  dir = path.join(BOARDS, stem);
  fs.mkdirSync(dir, { recursive: true });
  top = `${stem}-board`;
});

test.afterEach(() => {
  /* Only what this test made, and only when it knows the name (`CLAUDE.md`, *Things that will bite*). */
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
  if (top) {
    fs.rmSync(path.join(BOARDS, `${top}.board.md`), { force: true });
    fs.rmSync(path.join(BOARDS, `${top}.assets`), { recursive: true, force: true });
  }
  stem = "";
  dir = "";
  top = "";
});

test("at 390 × 844 the sidebar sheet and the top bar are 44 × 44", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  fs.writeFileSync(path.join(BOARDS, `${top}.board.md`), boardText("touch"));
  fs.writeFileSync(path.join(dir, "table.table.md"), TABLE);
  await page.goto(`/?board=${top}`);

  /* Find and run is a field over the shell, and its field and rows are finger-sized too; the Search
     page it opens is drawn at the same floor. The chord opens the field without reaching for the
     window row, which at 390 is a toggle's width. */
  await page.locator(".dag-viewport").click({ position: { x: 200, y: 200 } });
  await page.keyboard.press("Space");
  await page.keyboard.press("o");
  await expect(page.locator("[data-dag-find]")).toBeVisible();
  await expect(page.locator("[data-dag-find-row]").first()).toBeVisible({ timeout: 15_000 });
  await measure(page, "find and run at 390", ["[data-dag-find]"], 44);
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-dag-find]")).toHaveCount(0);

  await page.goto("/?search=");
  await expect(page.locator("[data-dag-search-page]")).toBeVisible();
  await measure(page, "Search at 390", ["[data-dag-search-page]"], 44);

  /* The window's own Back, not the covered arrow: back to the board the row belongs to. */
  await page.goBack();
  await expect(page.locator(".dag-viewport")).toBeVisible();

  /* The column is a sheet at this width, and the suite starts with it put away. A previous step at
     390 may have left it up; shut it before asking the toggle for it. */
  if (await page.locator("[data-dag-sidebar][data-sheet]").isVisible()) {
    await page.locator("[data-dag-sidebar-close]").click();
    await expect(page.locator("[data-dag-sidebar][data-sheet]")).toHaveCount(0);
  }
  await page.locator("[data-dag-sidebar-toggle]").click();
  await expect(page.locator("[data-dag-sidebar][data-sheet]")).toBeVisible();
  await expect(page.locator(`[data-dag-sidebar-file="${top}"]`)).toBeVisible({ timeout: 15_000 });

  const shell = ["[data-dag-toolbar]", "[data-dag-sidebar][data-sheet]", "[data-dag-sidebar-toggle]"];
  await measure(page, "the shell at 390", shell, 44);

  /* The menus are part of the shell and their rows are controls too. */
  await page.locator("[data-dag-sidebar-new]").click();
  await expect(page.locator("[data-dag-sidebar-new-menu]")).toBeVisible();
  await measure(page, "the New menu at 390", shell, 44);
  await page.keyboard.press("Escape");

  /* The open file's row keeps its ⋯ on screen; its menu is the only way to rename or move on a phone. */
  await page.locator(".dag-sidebar__line--on > .dag-sidebar__tools [data-dag-sidebar-more]").click();
  await expect(page.locator("[data-dag-sidebar-menu]")).toBeVisible();
  await measure(page, "a row's menu at 390", shell, 44);

  await page.locator('[data-dag-sidebar-menu-item="rename"]').click();
  await expect(page.locator("[data-dag-sidebar-name]")).toBeVisible();
  await measure(page, "the rename box at 390", shell, 44);
  await page.keyboard.press("Escape");

  /* The page foot is the shell's bottom edge; its words and *Add page* are 44px on a phone too. */
  await page.goto(`/?table=${encodeURIComponent(`${stem}/table`)}`);
  await expect(page.locator("[data-dag-pagefoot]")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("[data-dag-page-add]")).toBeVisible();
  await measure(page, "the page foot at 390", ["[data-dag-pagefoot]"], 44);
});

test("at 1440 × 900 the shell and the search are at least 24 × 24", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  fs.writeFileSync(path.join(BOARDS, `${top}.board.md`), boardText("touchsearch"));
  await page.goto(`/?board=${top}`);

  await page.locator("[data-dag-sidebar-toggle]").click();
  await expect(page.locator('[data-dag-sidebar][data-mode="docked"]')).toBeVisible();
  await expect(page.locator(`[data-dag-sidebar-file="${top}"]`)).toBeVisible({ timeout: 15_000 });
  await measure(page, "the shell at 1440", ["[data-dag-toolbar]", "[data-dag-sidebar]", "[data-dag-sidebar-toggle]"], 24);

  await findIn(page, stem);
  await expect(page.locator(`[data-dag-find-file="${top}"]`)).toBeVisible();
  await measure(page, "find and run at 1440", ["[data-dag-find]"], 24);

  await page.locator("[data-dag-find-search]").click();
  await expect(page.locator("[data-dag-search-page]")).toBeVisible();
  await measure(page, "Search at 1440", ["[data-dag-search-page]"], 24);
});

test("at 1440 × 900 Tasks, the calendar, a quiz and a table are at least 24 × 24", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  fs.writeFileSync(path.join(dir, "task.note.md"), noteText("Touch task", ["kind: task", "state: todo", "due: 2035-07-12"]));
  fs.writeFileSync(path.join(dir, "event.note.md"), noteText("Touch event", ["start: 2035-07-12", "end: 2035-07-13"]));
  fs.writeFileSync(
    path.join(dir, "timed.note.md"),
    noteText("Touch timed", ["start: 2035-07-12T09:00Z", "end: 2035-07-12T10:00Z"]),
  );
  fs.writeFileSync(path.join(dir, "quiz.quiz.md"), QUIZ);
  fs.writeFileSync(path.join(dir, "table.table.md"), TABLE);

  await page.goto("/?tasks=1");
  await filterTasks(page, stem);
  await expect(page.locator(`[data-dag-task-row="${stem}/task"]`)).toBeVisible({ timeout: 15_000 });
  await expect(page.locator(`[data-dag-task-row="${stem}/task"] .dag-task-status`)).toBeVisible();
  await measure(page, "Tasks at 1440", [".dag-app--tasks"], 24);
  /* The header's Filter card holds a field, buttons and a real `<select>` (#668). */
  await openTaskFilter(page);
  await measure(page, "Tasks' Filter card at 1440", [".dag-app--tasks"], 24);
  await shutTaskFilter(page);

  await page.goto("/?calendar=month&date=2035-07-15");
  await expect(page.locator(`[data-dag-cal-item="${stem}/event"]`)).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("[data-dag-cal-day-open]").first()).toBeVisible();
  await measure(page, "the calendar at 1440", [".dag-app--calendar"], 24);
  /* A week: the plan's side beside it, and the month its range opens to jump to a date — a grid of
     day buttons, each a target too (#741). */
  await page.goto("/?calendar=week&date=2035-07-12");
  await expect(page.locator(`[data-dag-cal-item="${stem}/event"]`).first()).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("[data-dag-cal-side]")).toBeVisible();
  await measure(page, "the calendar's week and its side at 1440", [".dag-app--calendar"], 24);
  await page.locator("[data-dag-calendar-title]").click();
  await expect(page.locator("[data-dag-cal-jump]")).toBeVisible();
  await measure(page, "the month a date is jumped to from at 1440", ["[data-dag-cal-jump]"], 24);
  await page.keyboard.press("Escape");
  /* The Display card holds a real `<select>`, which is a control too. */
  await openDisplay(page, "data-dag-calendar-show", "data-dag-calendar-show-menu");
  await measure(page, "the calendar's Display card at 1440", [".dag-app--calendar"], 24);
  /* The week in hours (#743): its headings, its strip and the side. */
  await page.locator('[data-dag-calendar-layout="week"] [data-dag-calendar-layout-choice="hours"]').click();
  await page.keyboard.press("Escape");
  await expect(page.locator(`[data-dag-cal-hrs-strip] [data-dag-cal-item="${stem}/event"]`)).toBeVisible();
  await measure(page, "the calendar's week in hours at 1440", [".dag-app--calendar"], 24);

  await page.goto(`/?quiz=${encodeURIComponent(`${stem}/quiz`)}`);
  await expect(page.locator("[data-dag-quiz-question]")).toBeVisible({ timeout: 15_000 });
  /* The questions are folded to one line each (#257): the list is measured, then the open card. */
  await expect(page.locator("[data-dag-quiz-row]").first()).toBeVisible();
  await measure(page, "a quiz's folded list at 1440", [".dag-app--quiz"], 24);
  await page.locator("[data-dag-quiz-row]").first().click();
  await expect(page.locator("[data-dag-quiz-correct-toggle]").first()).toBeVisible();
  await measure(page, "a quiz at 1440", [".dag-app--quiz"], 24);
  /* Delete is in the open card's ⋯, and asks on the card before it does anything. */
  await page.locator("[data-dag-quiz-card-more]").click();
  await expect(page.locator("[data-dag-quiz-card-menu]")).toBeVisible();
  await measure(page, "a quiz card's ⋯ at 1440", [".dag-app--quiz"], 24);
  await page.locator("[data-dag-quiz-delete]").click();
  await expect(page.locator("[data-dag-quiz-confirm]")).toBeVisible();
  await measure(page, "a quiz's delete question at 1440", [".dag-app--quiz"], 24);
  await page.locator("[data-dag-quiz-confirm] button").last().click();

  await page.goto(`/?table=${encodeURIComponent(`${stem}/table`)}`);
  await expect(page.locator("[data-dag-grid-wrap]")).toBeVisible({ timeout: 15_000 });
  /* A second tab is what draws the foot. */
  await expect(page.locator("[data-dag-page]")).toHaveCount(2);
  await expect(page.locator("[data-dag-page-add]")).toBeVisible();
  await measure(page, "a table at 1440", [".dag-app--table"], 24);
  /* Sort and filter ask in Display's card, of selects and fields. */
  await openDisplay(page, "data-dag-display", "data-dag-tablepage-display");
  await page.locator("[data-dag-tablepage-sort-add]").click();
  await page.locator("[data-dag-tablepage-filter-add]").click();
  await expect(page.locator("[data-dag-tablepage-rule]")).toHaveCount(2);
  await measure(page, "a table's Display card at 1440", [".dag-app--table"], 24);
  await page.keyboard.press("Escape");
});
