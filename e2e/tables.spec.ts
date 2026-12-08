import fs from "node:fs";
import path from "node:path";

import { BOARDS, findFile } from "./boards";
import { expect, test, type Page } from "./fixture";
import { clickOnHover } from "./hover";
import { openDisplay } from "./header";
import { openMore, pageMore } from "./more";
import { holdFirstPut, renameRow, writesOf } from "./moves";
import { openSidebar } from "./sidebar";
import { suiteVault } from "./vault";

/**
 * Tables. A table is `<name>.table.md`, and the grid's checks read the
 * **file**, because an edit is supposed to rewrite one cell, one line or one heading and no other
 * byte of it.
 *
 * Each check writes into a folder of its own and removes only that folder (`CLAUDE.md`, *Things
 * that will bite*: a cleanup that matches by prefix must refuse an empty one).
 */

let folder = "";
let dir = "";
let problems: string[] = [];

test.beforeEach(({ page }, info) => {
  folder = `e2e-table-${info.testId}`;
  dir = path.join(BOARDS, folder);
  fs.mkdirSync(dir, { recursive: true });
  problems = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") problems.push(msg.text());
  });
  page.on("pageerror", (e) => problems.push(String(e)));
});

test.afterEach(() => {
  if (folder) fs.rmSync(dir, { recursive: true, force: true });
  folder = "";
  expect(problems, "console output").toEqual([]);
});

const tableFile = (leaf: string) => path.join(dir, `${leaf}.table.md`);
const read = (leaf: string) => fs.readFileSync(tableFile(leaf), "utf8");

const TABLE = `---
title: Pipeline
---

Deals this quarter.

## Deals {#deals}

| Name {#name} | Amount {#amount number} | Stage {#stage select options="Lead, Won, Lost"} | Signed {#signed checkbox} |
| --- | ---: | --- | --- |
| Acme {#racme} | 1200 | Won | [x] |
| Globex {#rglob} | 300 | Lead | [ ] |
| Initech {#rinit} | 900 | Lost | [ ] |

## People {#people}

| Name {#name} | Role {#role} |
| --- | --- |
| Ada {#rada1} | Engineer |
`;

function write(leaf: string, text = TABLE): string {
  fs.writeFileSync(tableFile(leaf), text);
  return `${folder}/${leaf}`;
}

async function open(page: Page, name: string, extra = ""): Promise<void> {
  await page.goto(`/?table=${encodeURIComponent(name)}${extra}`);
  await expect(page.locator("[data-dag-grid-wrap]")).toBeVisible();
}

async function idOf(page: Page, name: string): Promise<string> {
  let id: string | undefined;
  await expect
    .poll(async () => {
      const list = await page.request.get(`/__board/list?vault=${await suiteVault(page.request)}`);
      id = ((await list.json()) as { ids: Record<string, string> }).ids[name];
      return id;
    })
    .toBeTruthy();
  return id!;
}

/** The names down the first column, in the order the grid shows them. */
const names = (page: Page) => page.locator("[data-dag-grid-wrap] tbody tr td:nth-child(2)").allTextContents();

test("a table written as a file is a grid of its first tab, and opening it writes nothing", async ({ page }) => {
  const name = write("pipeline");
  await open(page, name);
  await expect(page.locator("[data-dag-grid-col]")).toHaveText(["Name", "Amount", "Stage", "Signed"]);
  expect(await names(page)).toEqual(["Acme", "Globex", "Initech"]);
  await expect(page.locator('[data-dag-grid-check="on"]')).toHaveCount(1);
  await expect(page.locator("[data-dag-tablepage-count]")).toHaveText("3 rows");
  await expect(page.locator("[data-dag-page]")).toHaveText(["Deals", "People"]);
  expect(read("pipeline")).toBe(TABLE);
});

test("typing into a cell rewrites that cell and no other byte, and Escape takes a draft back", {
  tag: ["@smoke", "@J-TABLES"],
}, async ({ page }) => {
  const name = write("pipeline");
  await open(page, name);
  await page.locator('[data-dag-grid-at="1:1"]').click();
  await page.keyboard.type("450");
  await page.keyboard.press("Enter");
  await expect.poll(() => read("pipeline")).toBe(TABLE.replace("| Globex {#rglob} | 300 |", "| Globex {#rglob} | 450 |"));
  /* Enter went down a row; Escape abandons what is typed there. */
  await expect(page.locator('[data-dag-grid-at="2:1"]')).toHaveAttribute("data-dag-grid-active", "");
  await page.keyboard.type("1");
  await page.keyboard.press("Escape");
  await expect(page.locator('[data-dag-grid-at="2:1"]')).toHaveText("900");
  /* A tick is a press on its box. */
  await page.locator('[data-dag-grid-at="1:3"] .dag-grid__check').click();
  await expect.poll(() => read("pipeline")).toContain("| Globex {#rglob} | 450 | Lead | [x] |");
});

test("a table left while its save gets no answer keeps the edit, says so, and saves it when opened again (#923)", async ({
  page,
}) => {
  const name = write("pipeline");
  await page.route("**/__board/put?*", (route) => route.abort("connectionrefused"));
  await open(page, name);
  await page.locator('[data-dag-grid-at="1:1"]').click();
  await page.keyboard.type("450");
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-dag-doc-failed]")).toBeVisible({ timeout: 10_000 });
  /* Another file in the same tab: the table's page goes, and the write it sends as it goes gets no answer either. */
  await findFile(page, "demo");
  const notice = page.locator(`[data-dag-unsaved="${name}"]`);
  await expect(notice).toBeVisible({ timeout: 10_000 });
  expect(read("pipeline")).toBe(TABLE);
  await page.unroute("**/__board/put?*");
  await notice.locator("[data-dag-unsaved-open]").click();
  await expect
    .poll(() => read("pipeline"), { timeout: 10_000 })
    .toBe(TABLE.replace("| Globex {#rglob} | 300 |", "| Globex {#rglob} | 450 |"));
  await expect(notice).toHaveCount(0);
  problems = problems.filter((p) => !/ERR_CONNECTION_REFUSED|Failed to fetch/.test(p));
});

test("a cell typed with a <br> or a backslash is written escaped and drawn as typed after a reload (#823)", async ({ page }) => {
  const name = write("pipeline");
  await open(page, name);
  await page.locator('[data-dag-grid-at="1:0"]').click();
  await page.keyboard.type("Use <br> for C:\\dir \\| here");
  await page.keyboard.press("Enter");
  await expect.poll(() => read("pipeline")).toContain("| Use \\<br> for C:\\dir \\\\| here {#rglob} | 300 |");
  await page.reload();
  await expect(page.locator('[data-dag-grid-at="1:0"]')).toHaveText("Use <br> for C:\\dir \\| here");
});

test("a select edits in its options, and a column's menu retypes, sorts and renames", async ({ page }) => {
  const name = write("pipeline");
  await open(page, name);
  await page.locator('[data-dag-grid-at="1:2"]').dblclick();
  await page.locator('[data-dag-grid-option="Won"]').click();
  await expect.poll(() => read("pipeline")).toContain("| Globex {#rglob} | 300 | Won | [ ] |");

  await page.locator('[data-dag-grid-col="amount"]').click();
  await page.locator('[data-dag-grid-sort="desc"]').click();
  await expect.poll(() => read("pipeline")).toContain('## Deals {#deals sort="amount:desc"}');
  expect(await names(page)).toEqual(["Acme", "Initech", "Globex"]);
  /* The rows in the file are where they were: a sort is how a tab shows them. */
  expect(read("pipeline")).toMatch(/Acme[^\n]*\n\| Globex[^\n]*\n\| Initech/);

  await page.locator('[data-dag-grid-col="name"]').click();
  await page.locator('[data-dag-grid-type="link"]').click();
  await expect.poll(() => read("pipeline")).toContain("| Name {#name link} |");
  await page.locator('[data-dag-grid-col="name"]').click();
  await page.locator("[data-dag-grid-col-name]").fill("Company");
  await page.keyboard.press("Enter");
  await expect.poll(() => read("pipeline")).toContain("| Company {#name link} |");
});

test("Display's filter writes the tab's filter, and the line above the grid says how many rows show", async ({ page }) => {
  const name = write("pipeline");
  await open(page, name);
  await openDisplay(page, "data-dag-display", "data-dag-tablepage-display");
  await page.locator("[data-dag-tablepage-filter-add]").click();
  const rule = page.locator('[data-dag-tablepage-rule="0"]');
  await rule.locator("select").first().selectOption("amount");
  await rule.locator("[data-dag-tablepage-test]").selectOption(">=");
  await rule.locator("[data-dag-tablepage-value]").fill("900");
  await rule.locator("[data-dag-tablepage-value]").press("Enter");
  await expect.poll(() => read("pipeline")).toContain('## Deals {#deals filter="amount>=900"}');
  await expect(page.locator("[data-dag-tablepage-count]")).toHaveText("2 of 3 rows");
  expect(await names(page)).toEqual(["Acme", "Initech"]);
});

test('a fresh filter rule takes "is" and "is not", and one with no value yet writes nothing', async ({ page }) => {
  const name = write("pipeline");
  await open(page, name);
  await openDisplay(page, "data-dag-display", "data-dag-tablepage-display");
  await page.locator("[data-dag-tablepage-filter-add]").click();
  const rule = page.locator('[data-dag-tablepage-rule="0"]');

  /* A rule with no value yet is not "is empty": it is a draft, so adding one writes no byte and
     hides no row. A save is on a 250 ms debounce, so 600 ms is past it. */
  await expect(rule.locator("[data-dag-tablepage-value]")).toBeVisible();
  await page.waitForTimeout(600);
  expect(read("pipeline")).toBe(TABLE);

  await rule.locator("select").first().selectOption("stage");
  await rule.locator("[data-dag-tablepage-test]").selectOption("=");
  /* "is" keeps the value field; it must not snap back to "is empty". */
  await expect(rule.locator("[data-dag-tablepage-test]")).toHaveValue("=");
  await expect(rule.locator("[data-dag-tablepage-value]")).toBeVisible();
  await rule.locator("[data-dag-tablepage-value]").fill("Won");
  await rule.locator("[data-dag-tablepage-value]").press("Enter");
  await expect.poll(() => read("pipeline")).toContain('filter="stage=Won"');
  expect(await names(page)).toEqual(["Acme"]);

  /* And "is not", from a second fresh line. */
  await page.locator("[data-dag-tablepage-filter-add]").click();
  const second = page.locator('[data-dag-tablepage-rule="1"]');
  await second.locator("select").first().selectOption("stage");
  await second.locator("[data-dag-tablepage-test]").selectOption("!=");
  await expect(second.locator("[data-dag-tablepage-test]")).toHaveValue("!=");
  await expect(second.locator("[data-dag-tablepage-value]")).toBeVisible();
  await second.locator("[data-dag-tablepage-value]").fill("Lost");
  await second.locator("[data-dag-tablepage-value]").press("Enter");
  await expect.poll(() => read("pipeline")).toContain('filter="stage=Won; stage!=Lost"');
  expect(await names(page)).toEqual(["Acme"]);

  /* The emptiness tests are still their own choice, and a rule set to one is written at once. */
  await page.locator("[data-dag-tablepage-filter-clear]").click();
  await page.locator("[data-dag-tablepage-filter-add]").click();
  const third = page.locator('[data-dag-tablepage-rule="0"]');
  await third.locator("select").first().selectOption("signed");
  await third.locator("[data-dag-tablepage-test]").selectOption("filled");
  await expect.poll(() => read("pipeline")).toContain('filter="signed!="');
  await expect(third.locator("[data-dag-tablepage-value]")).toHaveCount(0);
  await expect(page.locator("[data-dag-tablepage-count]")).toHaveText("1 of 3 rows");

  /* Changing that one to "is" is a draft again: the heading loses it until a value is typed. */
  await third.locator("[data-dag-tablepage-test]").selectOption("=");
  await expect(third.locator("[data-dag-tablepage-test]")).toHaveValue("=");
  await expect(third.locator("[data-dag-tablepage-value]")).toBeVisible();
  await expect.poll(() => read("pipeline")).not.toContain("filter=");
});

test("a new row is written with an id, its menu deletes it, and ctrl+Z brings it back", async ({ page }) => {
  const name = write("pipeline");
  await open(page, name);
  await page.locator("[data-dag-grid-add-row]").click();
  await expect(page.locator('[data-dag-grid-at="3:0"]')).toHaveAttribute("data-dag-grid-active", "");
  await page.keyboard.type("Umbrella");
  await page.keyboard.press("Enter");
  await expect
    .poll(() => read("pipeline"))
    .toMatch(/\| Initech \{#rinit\} \| 900 \| Lost \| \[ \] \|\n\| Umbrella \{#r[0-9a-z]{5}\} \| \| \| \|\n/);
  const withRow = read("pipeline");

  await page.locator('tr[data-dag-grid-row-index="3"] .dag-grid__gutter').click();
  await page.locator("[data-dag-grid-row-delete]").click();
  await expect.poll(() => read("pipeline")).not.toContain("Umbrella");
  await page.locator("[data-dag-grid-wrap]").focus();
  await page.keyboard.press("Control+z");
  await expect.poll(() => read("pipeline")).toBe(withRow);
});

test("a column is deleted with its values, and the last one is refused in words with every row kept (#817)", async ({ page }) => {
  const two =
    "## Deals {#deals}\n\n| Name {#name} | Stage {#stage} |\n| --- | --- |\n| Acme {#r1} | Lead |\n| Globex {#r2} | Won |\n";
  const name = write("deals", two);
  await open(page, name);
  await page.locator('[data-dag-grid-col="name"]').click();
  await page.locator('[data-dag-grid-delete-col=""]').click();
  await expect(page.locator('[data-dag-grid-delete-col="confirm"]')).toHaveText("Delete it and 2 values");
  await page.locator('[data-dag-grid-delete-col="confirm"]').click();
  const one = "## Deals {#deals}\n\n| Stage {#stage} |\n| --- |\n| Lead {#r1} |\n| Won {#r2} |\n";
  await expect.poll(() => read("deals")).toBe(one);

  /* The last column holds the rows and their ids: it asks for no confirm, and is refused with why. */
  await page.locator('[data-dag-grid-col="stage"]').click();
  await page.locator('[data-dag-grid-delete-col=""]').click();
  await expect(page.locator("[data-dag-grid-delete-col]")).toHaveCount(0);
  await expect(page.locator("[data-dag-tablepage-status]")).toContainText(
    "Not written: `stage` is the last column of the tab `deals`, and its 2 rows would go with it",
  );
  await expect(page.locator("[data-dag-grid-wrap] tbody tr")).toHaveCount(2);
  expect(read("deals")).toBe(one);
});

test("the header's New row adds the row the grid's button adds, and More undoes and redoes it", async ({ page }) => {
  const name = write("pipeline");
  await open(page, name);
  await page.locator("[data-dag-pageheader] [data-dag-tablepage-new-row]").click();
  await expect(page.locator('[data-dag-grid-at="3:0"]')).toHaveAttribute("data-dag-grid-active", "");
  await expect(page.locator("[data-dag-tablepage-count]")).toHaveText("4 rows");
  await expect.poll(() => read("pipeline")).toMatch(/\| Initech \{#rinit\} \| 900 \| Lost \| \[ \] \|\n\| \{#r[0-9a-z]{5}\} \|/);

  await pageMore(page, "data-dag-tablepage-undo");
  await expect.poll(() => read("pipeline")).toBe(TABLE);
  await pageMore(page, "data-dag-tablepage-redo");
  await expect(page.locator("[data-dag-tablepage-count]")).toHaveText("4 rows");
});

test("the tabs are words in the foot: one is added, renamed and opened", async ({ page }) => {
  const name = write("pipeline");
  await open(page, name);
  await page.locator('[data-dag-page="people"]').click();
  await expect(page).toHaveURL(/tab=people/);
  expect(await names(page)).toEqual(["Ada"]);

  /* *Add tab* is a word like the pages, and the foot is 32px of them. */
  const add = page.locator("[data-dag-page-add]");
  await expect(add).toHaveText("Add tab");
  expect((await page.locator("[data-dag-pagefoot]").boundingBox())!.height).toBe(32);
  await add.click();
  await expect.poll(() => read("pipeline")).toContain("## Tab 3 {#tab-3}");
  await expect(page).toHaveURL(/tab=tab-3/);
  await page.locator('[data-dag-page="tab-3"]').dblclick();
  await page.locator("[data-dag-page-name]").fill("Leads");
  await page.locator("[data-dag-page-name]").press("Enter");
  await expect.poll(() => read("pipeline")).toContain("## Leads {#tab-3}");
  /* Every tab before it is byte for byte what it was. */
  expect(read("pipeline").startsWith(TABLE)).toBe(true);
});

test("a one-tab table draws no foot, and its second tab is made from the header's More", async ({ page }) => {
  const one = `---
title: One sheet
---

## Deals {#deals}

| Name {#name} |
| --- |
| Acme {#racme} |
`;
  const name = write("single", one);
  await open(page, name);
  await expect(page.locator("[data-dag-pagefoot]")).toHaveCount(0);

  const app = (await page.locator(".dag-app--table").boundingBox())!;
  const scroll = (await page.locator(".dag-tablepage__scroll").boundingBox())!;
  /* The grid takes the height the foot would have cost. */
  expect(scroll.y + scroll.height).toBe(app.y + app.height);

  await pageMore(page, "data-dag-tablepage-add-tab");
  await expect(page.locator("[data-dag-pagefoot]")).toHaveCount(1);
  await expect(page.locator("[data-dag-page]")).toHaveText(["Deals", "Tab 2"]);
  await expect.poll(() => read("single")).toContain("## Tab 2 {#tab-2}");
});

test("there is no Source: two rows with one id are marked on the second, refused with a word, and mended with a button", async ({
  page,
}) => {
  const twice = TABLE.replace("{#rinit}", "{#rglob}");
  const name = write("pipeline", twice);
  await open(page, name);
  await expect(page.locator("[data-dag-tablepage-mode]")).toHaveCount(0);
  await expect(page.locator("[data-dag-tablepage-source]")).toHaveCount(0);
  await expect(page.locator("[data-dag-tablepage-status]")).toContainText("1 problem in the file");
  /* The mark is on the row it is about, not on the one that was first. */
  await expect(page.locator("[data-dag-grid-flag]")).toHaveCount(1);
  await expect(page.locator('tr[data-dag-grid-row-index="2"] [data-dag-grid-flag="row"]')).toBeVisible();
  /* A write to the second `rglob` would land on the first; it is refused, and says why. */
  await page.locator('[data-dag-grid-at="2:1"]').click();
  await page.keyboard.type("1");
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-dag-tablepage-status]")).toContainText("two rows share the id `rglob`");
  expect(read("pipeline")).toBe(twice);

  await page.locator('[data-dag-grid-flag="row"]').click();
  const card = page.locator('[data-dag-tablepage-problem="ET_DUPLICATE_ID"]');
  await expect(card).toContainText("This row shares its identity with another one");
  await card.locator('[data-dag-tablepage-fix="reid"]').click();
  await expect.poll(() => read("pipeline")).toMatch(/\| Initech \{#r[0-9a-z]{5}\} \| 900 \|/);
  expect(read("pipeline")).toContain("| Globex {#rglob} | 300 |");
  await expect(page.locator("[data-dag-grid-flag]")).toHaveCount(0);
  await expect(page.locator("[data-dag-tablepage-status]")).not.toContainText("problem");
  /* Mended, the second row takes an edit again. */
  await page.locator('[data-dag-grid-at="2:1"]').click();
  await page.keyboard.type("1");
  await page.keyboard.press("Enter");
  await expect.poll(() => read("pipeline")).toMatch(/\| Initech \{#r[0-9a-z]{5}\} \| 9001 \|/);
});

test("a tab's problems are above its grid, in words, and each button writes one change", async ({ page }) => {
  const broken = TABLE.replace(
    "## Deals {#deals}",
    '## Deals {#deals sort="gone:desc, amount" filter="stage!=Lost; nope" colour=red}',
  );
  const name = write("pipeline", broken);
  await open(page, name);
  const status = page.locator("[data-dag-tablepage-status]");
  await expect(status).toContainText("3 problems in the file");
  const issues = page.locator("[data-dag-tablepage-issues]");
  await expect(issues.locator('[data-dag-tablepage-problem="WT_BAD_SORT"]')).toContainText(
    "This tab is sorted by “gone”, a column it doesn't have.",
  );
  await expect(issues.locator('[data-dag-tablepage-problem="WT_BAD_FILTER"]')).toContainText(
    "The filter “nope” is not one the app can read.",
  );
  await expect(issues.locator('[data-dag-tablepage-problem="WT_UNKNOWN_ATTR"]')).toContainText("“colour”");

  await issues.locator('[data-dag-tablepage-problem="WT_BAD_SORT"] [data-dag-tablepage-fix]').click();
  await expect.poll(() => read("pipeline")).toContain('{#deals sort=amount filter="stage!=Lost; nope" colour=red}');
  await issues.locator('[data-dag-tablepage-problem="WT_BAD_FILTER"] [data-dag-tablepage-fix]').click();
  await expect.poll(() => read("pipeline")).toContain('{#deals sort=amount filter="stage!=Lost" colour=red}');
  await issues.locator('[data-dag-tablepage-problem="WT_UNKNOWN_ATTR"] [data-dag-tablepage-fix]').click();
  await expect.poll(() => read("pipeline")).toContain('## Deals {#deals sort=amount filter="stage!=Lost"}');
  await expect(issues).toHaveCount(0);
  await expect(status).not.toContainText("problem");
  /* Every row is byte for byte what it was. */
  expect(read("pipeline").endsWith(TABLE.slice(TABLE.indexOf("| Name {#name}")))).toBe(true);
});

test("a cell its column cannot read says so on the cell, and its row's mark mends it", async ({ page }) => {
  const odd = TABLE.replace("| Globex {#rglob} | 300 | Lead |", "| Globex {#rglob} | lots | Cold |");
  const name = write("pipeline", odd);
  await open(page, name);
  await expect(page.locator("[data-dag-tablepage-status]")).toContainText("2 problems in the file");
  await expect(page.locator('[data-dag-grid-at="1:1"]')).toHaveAttribute(
    "title",
    "“lots” is not a number, which the column “Amount” holds.",
  );
  /* Both are on the one row, whose mark opens both. */
  await expect(page.locator("[data-dag-grid-flag]")).toHaveCount(1);
  await page.locator('[data-dag-grid-flag="row"]').click();
  const cards = page.locator('[data-dag-tablepage-problem="WT_CELL"]');
  await expect(cards).toHaveCount(2);
  await expect(cards.nth(1)).toContainText("“Cold” is not one of the column's choices");
  await cards.nth(1).locator('[data-dag-tablepage-fix="add-option"]').click();
  await expect.poll(() => read("pipeline")).toContain('options="Lead,Won,Lost,Cold"');
  await page.locator('[data-dag-grid-flag="row"]').click();
  await page.locator('[data-dag-tablepage-fix="clear-cell"]').click();
  await expect.poll(() => read("pipeline")).toContain("| Globex {#rglob} | | Cold |");
  await expect(page.locator("[data-dag-grid-flag]")).toHaveCount(0);
});

test("a row with too many cells is marked, and widening the table keeps them", async ({ page }) => {
  const wide = TABLE.replace("| Ada {#rada1} | Engineer |", "| Ada {#rada1} | Engineer | Paris |");
  const name = write("pipeline", wide);
  await open(page, name);
  /* The problem is on the People tab, so the bar says how many and its button goes there. */
  await expect(page.locator("[data-dag-tablepage-status]")).toContainText("1 problem in the file");
  await page.locator("[data-dag-tablepage-show]").click();
  await expect(page).toHaveURL(/tab=people/);
  const mark = page.locator('[data-dag-grid-flag="row"]');
  await expect(mark).toBeFocused();
  await mark.click();
  await expect(page.locator('[data-dag-tablepage-problem="WT_ROW_WIDTH"]')).toContainText(
    "This row has 1 more cell than the table has columns, so it isn't shown.",
  );
  await page.locator('[data-dag-tablepage-fix="widen"]').click();
  await expect.poll(() => read("pipeline")).toContain("| Name {#name} | Role {#role} | Column 3 {#column-3} |");
  expect(read("pipeline")).toContain("| Ada {#rada1} | Engineer | Paris |");
  await expect(page.locator("[data-dag-grid-flag]")).toHaveCount(0);
});

test("a tab with problems shows their count in the foot, and loses it when they are mended", async ({ page }) => {
  const wide = TABLE.replace("| Ada {#rada1} | Engineer |", "| Ada {#rada1} | Engineer | Paris |");
  const name = write("pipeline", wide);
  await open(page, name);
  /* On Deals, nothing is wrong; People, the tab nobody is looking at, says it has one. */
  await expect(page.locator('[data-dag-page="deals"] [data-dag-page-flag]')).toHaveCount(0);
  const badge = page.locator('[data-dag-page="people"] [data-dag-page-flag]');
  await expect(badge).toHaveText("1");
  await expect(badge).toHaveAttribute("aria-label", "1 problem");
  await page.locator('[data-dag-page="people"]').click();
  await expect(page).toHaveURL(/tab=people/);
  await page.locator('[data-dag-grid-flag="row"]').click();
  await page.locator('[data-dag-tablepage-fix="trim-row"]').click();
  await expect.poll(() => read("pipeline")).toBe(TABLE);
  await expect(page.locator("[data-dag-page-flag]")).toHaveCount(0);
});

test("a column with a setting it does not know is marked on its header, and Remove it takes only that off", async ({ page }) => {
  const odd = TABLE.replace("Amount {#amount number}", "Amount {#amount number numbr w=150}");
  const name = write("pipeline", odd);
  await open(page, name);
  const mark = page.locator('th[data-dag-grid-col="amount"] [data-dag-grid-flag="column"]');
  await expect(mark).toBeVisible();
  await mark.click();
  await expect(page.locator('[data-dag-tablepage-problem="WT_UNKNOWN_ATTR"]')).toContainText(
    "“numbr” is not a column type. A column is one of text, number, date, checkbox, select, link.",
  );
  await page.locator('[data-dag-tablepage-fix="clean"]').click();
  await expect.poll(() => read("pipeline")).toBe(TABLE.replace("Amount {#amount number}", "Amount {#amount number w=150}"));
});

test("text under a tab is shown before it is removed, and an open code block is ended", async ({ page }) => {
  const stray = TABLE.replace("## People {#people}", "Notes nobody can see.\n\n## People {#people}");
  const name = write("pipeline", stray);
  await open(page, name);
  const card = page.locator('[data-dag-tablepage-problem="WT_STRAY"]');
  await expect(card).toContainText("There is text under this tab that is not part of its table");
  await expect(card.locator("pre")).toHaveText("Notes nobody can see.");
  await card.locator('[data-dag-tablepage-fix="drop-stray"]').click();
  await expect.poll(() => read("pipeline")).toBe(TABLE);

  fs.writeFileSync(tableFile("pipeline"), `${TABLE.replace("## People", "```\nnever closed\n\n## People")}`);
  await expect(page.locator('[data-dag-tablepage-problem="WT_OPEN_FENCE"]')).toContainText("A code block here never ends");
  await page.locator('[data-dag-tablepage-fix="close-fence"]').click();
  await expect.poll(() => read("pipeline")).toContain("```\nnever closed\n```\n\n## People");
});

test("a table above the first tab is put in a tab of its own", async ({ page }) => {
  const loose = TABLE.replace("Deals this quarter.\n", "Deals this quarter.\n\n| A | B |\n| - | - |\n| 1 | 2 |\n");
  const name = write("pipeline", loose);
  await open(page, name);
  const card = page.locator('[data-dag-tablepage-problem="WT_LOOSE_TABLE"]');
  await expect(card).toContainText("This table is above the first tab");
  await card.locator('[data-dag-tablepage-fix="wrap-table"]').click();
  await expect.poll(() => read("pipeline")).toContain("Deals this quarter.\n\n## Tab 3\n\n| A | B |");
});

test("a CSV comes in as a tab, and a tab goes out as CSV", async ({ page }) => {
  const name = write("pipeline");
  await open(page, name);
  await page.locator("[data-dag-tablepage-import-file]").setInputFiles({
    name: "supplies.csv",
    mimeType: "text/csv",
    buffer: Buffer.from('Item;Qty;Done\n"Nails, steel";100;yes\nGlue;3;no\n'),
  });
  await expect(page).toHaveURL(/tab=supplies/);
  await expect.poll(() => read("pipeline")).toContain("| Item {#item} | Qty {#qty number} | Done {#done checkbox} |");
  expect(read("pipeline")).toMatch(/\| Nails, steel \{#r[0-9a-z]{5}\} \| 100 \| \[x\] \|/);

  await page.locator("[data-dag-export]").click();
  const [dl] = await Promise.all([page.waitForEvent("download"), page.locator('[data-dag-export-as="csv"]').click()]);
  expect(dl.suggestedFilename()).toMatch(/-pipeline-supplies\.csv$/);
  expect(fs.readFileSync((await dl.path())!, "utf8")).toBe('Item,Qty,Done\r\n"Nails, steel",100,true\r\nGlue,3,false\r\n');
});

test("an edit somebody else makes arrives on the page, and the page's next edit keeps it", async ({ page }) => {
  const name = write("pipeline");
  await open(page, name);
  /* Another writer — an agent, the CLI — changes Acme while the page is open. */
  fs.writeFileSync(tableFile("pipeline"), TABLE.replace("| Acme {#racme} | 1200 |", "| Acme {#racme} | 1250 |"));
  await expect(page.locator('[data-dag-grid-at="0:1"]')).toHaveText("1250");
  await page.locator('[data-dag-grid-at="2:1"]').click();
  await page.keyboard.type("950");
  await page.keyboard.press("Enter");
  await expect
    .poll(() => read("pipeline"))
    .toBe(
      TABLE.replace("| Acme {#racme} | 1200 |", "| Acme {#racme} | 1250 |").replace(
        "| Initech {#rinit} | 900 |",
        "| Initech {#rinit} | 950 |",
      ),
    );
});

test("a table on a board is a live card of its tab, and a double-click opens it", async ({ page }) => {
  const name = write("pipeline");
  const id = await idOf(page, name);
  fs.writeFileSync(
    path.join(dir, "board.board.md"),
    `---\ntitle: Plan\n---\n\n\`\`\`md {#t1 x=0 y=0 w=560}\n![Pipeline](dag:${id})\n\`\`\`\n\n\`\`\`md {#t2 x=640 y=0 w=360}\n![Pipeline](dag:${id}#people)\n\`\`\`\n`,
  );
  await page.goto(`/?board=${folder}/board`);
  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
  const deals = page.locator('[data-dag-tablecard="deals"]');
  await expect(deals).toContainText("Deals · 3 rows");
  await expect(deals.locator("tbody tr")).toHaveCount(3);
  await expect(page.locator('[data-dag-tablecard="people"]')).toContainText("Ada");

  /* The table changes, and the card with it — nothing on the board was written. */
  fs.writeFileSync(
    tableFile("pipeline"),
    TABLE.replace("| Ada {#rada1} | Engineer |", "| Ada {#rada1} | Engineer |\n| Grace {#rgrac} | Admiral |"),
  );
  await expect(page.locator('[data-dag-tablecard="people"]')).toContainText("Grace");

  await page.locator('[data-dag-tablecard="people"] tbody tr').first().dblclick();
  await expect(page).toHaveURL(/table=/);
  await expect(page.locator('[data-dag-page][aria-selected="true"]')).toHaveText("People");
});

test("a search finds a row, and opens the table on it, marked", async ({ page }) => {
  const name = write("pipeline", TABLE.replace("Engineer", "Cartographer"));
  await idOf(page, name);
  await open(page, name);
  await page.keyboard.press("Space");
  await page.keyboard.press("o");
  /* `space O` is find and run (#676): its passages open where the words are, as the card's do. */
  await page.locator("[data-dag-find-input]").fill("cartographer");
  const hit = page.locator(`[data-dag-find-hit="${name}"]`).first();
  await expect(hit).toBeVisible({ timeout: 10_000 });
  await hit.click();
  await expect(page).toHaveURL(/tab=people/);
  await expect(page.locator("[data-dag-grid-marked]")).toContainText("Ada");
});

test("?view=1 draws the grid with nothing to edit, and a snapshot draws every tab", async ({ page }) => {
  const name = write("pipeline");
  await page.goto(`/?table=${encodeURIComponent(name)}&view=1`);
  await expect(page.locator(".dag-grid--read")).toBeVisible();
  await expect(page.locator("[data-dag-grid-wrap]")).toHaveCount(0);
  await expect(page.locator(".dag-tablepage__title")).toHaveText("Pipeline");

  await page.goto(`/?table=${encodeURIComponent(name)}&snapshot=1`);
  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
  await expect(page.locator(".dag-tablepage__tabname")).toHaveText(["Deals", "People"]);
});

test("the sidebar's New table makes one in a folder and opens it", async ({ page }) => {
  const name = write("pipeline");
  await open(page, name);
  await openSidebar(page);
  await expect(page.locator(`[data-dag-sidebar-file="${name}"]`)).toBeVisible();
  await clickOnHover(page, `[data-dag-sidebar-folder="${folder}"]`, `[data-dag-sidebar-add="${folder}"]`);
  await page.locator('[data-dag-sidebar-menu-item="new-table"]').click();
  await expect.poll(() => fs.readdirSync(dir).filter((f) => f.startsWith("Untitled") && f.endsWith(".table.md"))).toHaveLength(1);
  await expect.poll(() => new URL(page.url()).searchParams.get("table"), { timeout: 10_000 }).toBe(`${folder}/Untitled`);
  /* Named in the top bar, where its title is drawn; Escape keeps *Untitled*. */
  const box = page.locator("[data-dag-toolbar-name]");
  await expect(box).toHaveValue("Untitled");
  await box.press("Escape");
  await expect(page.locator("[data-dag-sidebar-name]")).toHaveCount(0);
  await expect(page.locator("[data-dag-grid-col]")).toHaveText(["Name", "Notes"]);
});

test("a CSV imported onto a board becomes a table, and its card is placed", async ({ page }) => {
  const name = write("pipeline");
  fs.writeFileSync(path.join(dir, "board.board.md"), `---\ntitle: Plan\n---\n`);
  await idOf(page, name);
  await page.goto(`/?board=${folder}/board`);
  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
  await openMore(page);
  const leaf = `csv-${Date.now().toString(36)}`;
  await page
    .locator("[data-dag-import]")
    .setInputFiles({ name: `${leaf}.csv`, mimeType: "text/csv", buffer: Buffer.from("City,Pop\nOslo,700000\n") });
  await expect(page.locator("[data-dag-tablecard]")).toContainText("Oslo");
  await expect
    .poll(() => fs.readFileSync(path.join(dir, "board.board.md"), "utf8"))
    .toMatch(/```md \{#[^}]*w=560[^}]*\}\n!\[[^\]]+\]\(dag:[0-9a-z]{10}\)\n```/);
  /* The table is made at the top level, named after the file; it is this check's to take away. */
  const made = path.join(BOARDS, `${leaf}.table.md`);
  try {
    expect(fs.readFileSync(made, "utf8")).toContain("| Oslo {#r");
  } finally {
    await page.request.post(`/__board/delete?vault=${await suiteVault(page.request)}`, { data: { name: leaf, kind: "table" } });
  }
});

/*
 * #1065: the open table renamed or moved from the sidebar, the note's #607 one kind over. The page was
 * keyed by name, so it remounted under the new one, and what it held — a save in flight, one waiting
 * on its retry, a question not answered — went to the old name, which answered 404, or was dropped.
 */

/** Mark the grid as drawn now, so a remount — which draws a new one — is seen. */
const markGrid = (page: Page) =>
  page.evaluate(() => {
    (window as unknown as { grid?: Element | null }).grid = document.querySelector("[data-dag-grid-wrap]");
  });
const sameGrid = (page: Page) =>
  page.evaluate(() => {
    const grid = (window as unknown as { grid?: Element | null }).grid;
    return Boolean(grid?.isConnected) && grid === document.querySelector("[data-dag-grid-wrap]");
  });

/** Type `value` into a cell of the first tab, and leave it with Enter. */
async function typeIn(page: Page, at: string, value: string) {
  await page.locator(`[data-dag-grid-at="${at}"]`).click();
  await page.keyboard.type(value);
  await page.keyboard.press("Enter");
}

test("a save in flight when the open table is renamed from the sidebar lands in the renamed file (#1065)", async ({ page }) => {
  const name = write("pipeline");
  const writes = writesOf(page);
  const put = await holdFirstPut(page);
  await open(page, name);
  await markGrid(page);
  await typeIn(page, "1:1", "450");
  await put.sent;

  await renameRow(page, `[data-dag-sidebar-file="${name}"]`, name, "pipeline-renamed");
  /* A fix that saves first is waiting on the held request. */
  await page.waitForTimeout(500);
  put.release();

  const renamed = path.join(dir, "pipeline-renamed.table.md");
  await expect.poll(() => fs.existsSync(renamed), { timeout: 10_000 }).toBe(true);
  await expect.poll(() => fs.readFileSync(renamed, "utf8"), { timeout: 10_000 }).toContain("| Globex {#rglob} | 450 |");
  await expect.poll(() => new URL(page.url()).searchParams.get("table"), { timeout: 5_000 }).toBe(`${folder}/pipeline-renamed`);
  /* The page kept its grid, and what is typed next goes to the new name. */
  expect(await sameGrid(page)).toBe(true);
  await typeIn(page, "0:1", "1201");
  await expect.poll(() => fs.readFileSync(renamed, "utf8"), { timeout: 10_000 }).toContain("| Acme {#racme} | 1201 |");
  expect(fs.readFileSync(renamed, "utf8")).toContain("| Globex {#rglob} | 450 |");
  expect(fs.existsSync(tableFile("pipeline"))).toBe(false);
  expect(writes.slice(writes.indexOf("move"))).not.toContain(`put ${name}`);
});

test("a save waiting on its retry when the open table is moved into a folder goes to the moved file (#1065)", async ({
  page,
}) => {
  const name = write("pipeline");
  const sub = `${folder}/sub`;
  fs.mkdirSync(path.join(dir, "sub"), { recursive: true });
  const writes = writesOf(page);
  /* The old name never takes a save: one waiting on its retry must not end there, or nowhere. */
  let refused = 0;
  await page.route("**/__board/put?*", (route) =>
    new URL(route.request().url()).searchParams.get("name") === name
      ? (refused++, route.fulfill({ status: 503, body: "restarting" }))
      : route.fallback(),
  );
  await open(page, name);
  await markGrid(page);
  await typeIn(page, "1:1", "450");
  await expect(page.locator("[data-dag-doc-failed]")).toBeVisible();

  await openSidebar(page);
  await clickOnHover(page, `[data-dag-sidebar-file="${name}"]`, `[data-dag-sidebar-more="${name}"]`);
  await page.locator('[data-dag-sidebar-menu-item="move"]').click();
  await page.locator("[data-dag-sidebar-move-to]").selectOption(sub);

  const moved = path.join(dir, "sub", "pipeline.table.md");
  await expect.poll(() => fs.existsSync(moved), { timeout: 10_000 }).toBe(true);
  await expect.poll(() => fs.readFileSync(moved, "utf8"), { timeout: 10_000 }).toContain("| Globex {#rglob} | 450 |");
  expect(fs.readFileSync(moved, "utf8")).toBe(TABLE.replace("| Globex {#rglob} | 300 |", "| Globex {#rglob} | 450 |"));
  await expect.poll(() => new URL(page.url()).searchParams.get("table"), { timeout: 5_000 }).toBe(`${sub}/pipeline`);
  await expect(page.locator("[data-dag-doc-failed]")).toHaveCount(0);
  expect(await sameGrid(page)).toBe(true);
  expect(refused).toBeGreaterThan(0);
  expect(writes.slice(writes.indexOf("move"))).not.toContain(`put ${name}`);
  problems = problems.filter((p) => !/status of 503/.test(p));
});

test("a save in flight when the open table's folder is renamed from the sidebar lands in the table's new place (#1065)", async ({
  page,
}) => {
  const sub = `${folder}/sub`;
  fs.mkdirSync(path.join(dir, "sub"), { recursive: true });
  fs.writeFileSync(path.join(dir, "sub", "pipeline.table.md"), TABLE);
  const name = `${sub}/pipeline`;
  const writes = writesOf(page);
  const put = await holdFirstPut(page);
  await open(page, name);
  await markGrid(page);
  await typeIn(page, "1:1", "450");
  await put.sent;

  await renameRow(page, `[data-dag-sidebar-folder="${sub}"]`, sub, "sub-renamed");
  await page.waitForTimeout(500);
  put.release();

  const moved = path.join(dir, "sub-renamed", "pipeline.table.md");
  await expect.poll(() => fs.existsSync(moved), { timeout: 10_000 }).toBe(true);
  await expect.poll(() => fs.readFileSync(moved, "utf8"), { timeout: 10_000 }).toContain("| Globex {#rglob} | 450 |");
  await expect
    .poll(() => new URL(page.url()).searchParams.get("table"), { timeout: 5_000 })
    .toBe(`${folder}/sub-renamed/pipeline`);
  expect(await sameGrid(page)).toBe(true);
  expect(writes.slice(writes.indexOf("move"))).not.toContain(`put ${name}`);
});

test("a question not answered when the open table is renamed from the sidebar is still asked, and 'keep mine' writes the renamed file (#1065)", async ({
  page,
}) => {
  const name = write("pipeline");
  const put = await holdFirstPut(page);
  await open(page, name);
  await typeIn(page, "1:1", "450");
  await put.sent;
  /* The other writer changes the same row while the save is out: it meets a 409 that cannot merge. */
  fs.writeFileSync(tableFile("pipeline"), TABLE.replace("| Globex {#rglob} | 300 |", "| Globex {#rglob} | 333 |"));
  put.release();
  await expect(page.locator("[data-dag-doc-conflict]")).toBeVisible({ timeout: 10_000 });

  await renameRow(page, `[data-dag-sidebar-file="${name}"]`, name, "pipeline-renamed");
  const renamed = path.join(dir, "pipeline-renamed.table.md");
  await expect.poll(() => fs.existsSync(renamed), { timeout: 10_000 }).toBe(true);
  await expect.poll(() => new URL(page.url()).searchParams.get("table"), { timeout: 5_000 }).toBe(`${folder}/pipeline-renamed`);
  await expect(page.locator("[data-dag-doc-conflict]")).toBeVisible();
  await expect(page.locator('[data-dag-grid-at="1:1"]')).toHaveText("450");

  await page.locator("[data-dag-doc-keep]").click();
  await expect(page.locator("[data-dag-doc-conflict]")).toHaveCount(0);
  await expect.poll(() => fs.readFileSync(renamed, "utf8"), { timeout: 10_000 }).toContain("| Globex {#rglob} | 450 |");
  /* Keep mine kept the rename's title too: the move's line is merged into what is on screen. */
  expect(fs.readFileSync(renamed, "utf8")).toContain("title: pipeline-renamed");
  expect(fs.existsSync(tableFile("pipeline"))).toBe(false);
  problems = problems.filter((p) => !/status of 409/.test(p));
});
