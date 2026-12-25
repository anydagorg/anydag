import fs from "node:fs";
import path from "node:path";

import { BOARDS } from "./boards";
import { card } from "./card";
import { expect, test, type Locator, type Page } from "./fixture";

/**
 * The month (#744, decisions C3.3 and C4.0): days hold what is fixed, three lines and then *N more*;
 * each week's row begins with the week itself, which opens it; an event across days is one band;
 * today is a filled disc; and on a phone a dot is an event, a square a mark, with the chosen day's
 * list and its week under the grid.
 *
 * Each test works inside a project of its own, as `calendar.spec.ts` does. **A week's count is the
 * whole vault's**, so the tests that read one pin the clock to 2001 or plan in weeks of 2036, which
 * no other spec plans for. This file's tests run one at a time: one pinned to a later week of 2001
 * would count another's unfinished tasks as carried into it.
 */

test.describe.configure({ mode: "default" });

let folder = "";
let dir = "";
let called = "";
let problems: string[] = [];

test.beforeEach(({ page }, info) => {
  folder = `e2e-month-${info.testId}`;
  dir = path.join(BOARDS, folder);
  called = `Month check ${info.testId}`;
  fs.mkdirSync(dir, { recursive: true });
  problems = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") problems.push(msg.text());
  });
  page.on("pageerror", (e) => problems.push(String(e)));
});

test.afterEach(() => {
  /* Only the folder this test made, and only when it knows which (`CLAUDE.md`, *Things that will bite*). */
  if (folder) fs.rmSync(dir, { recursive: true, force: true });
  folder = "";
  expect(problems, "console output").toEqual([]);
});

function plain(leaf: string, title: string, lines: string[] = []): string {
  fs.writeFileSync(
    path.join(dir, `${leaf}.note.md`),
    `---\ntitle: ${JSON.stringify(title)}\n${lines.map((l) => `${l}\n`).join("")}---\nWhat it is about.\n`,
  );
  return `${folder}/${leaf}`;
}

/** A note in this test's project. */
const write = (leaf: string, title: string, lines: string[] = []) => plain(leaf, title, [`project: ${called}`, ...lines]);

const item = (page: Page, name: string) => page.locator(`[data-dag-cal-item="${name}"]`);
const calendarOf = (page: Page) => page.locator("[data-dag-calendar]");

/** Make this test's project (with `lines`) and open the calendar filtered to it. */
async function calendar(page: Page, query: string, expectItem?: string, lines: string[] = []): Promise<void> {
  const name = plain("project", called, ["kind: project", "state: active", ...lines]);
  let id: string | undefined;
  await expect
    .poll(async () => {
      id = ((await (await page.request.get("/__board/list")).json()) as { ids: Record<string, string> }).ids[name];
      return id;
    })
    .toBeTruthy();
  await page.goto(`/?project=${id}&${query}`);
  await expect(calendarOf(page)).toBeVisible({ timeout: 15_000 });
  if (expectItem) await expect(item(page, expectItem).first()).toBeVisible({ timeout: 15_000 });
}

/** Whether the focused element wears a ring: a `box-shadow` in the accent. */
function ringed(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const probe = document.createElement("span");
    probe.style.color = "var(--dag-color-accent)";
    document.body.append(probe);
    const accent = getComputedStyle(probe).color;
    probe.remove();
    const el = document.activeElement as HTMLElement | null;
    return !!el && el.matches(":focus-visible") && getComputedStyle(el).boxShadow.includes(accent);
  });
}

/** A theme colour as the browser computes it. */
const colour = (page: Page, token: string) =>
  page.evaluate((t) => {
    const probe = document.createElement("span");
    probe.style.color = `var(--dag-color-${t})`;
    document.body.append(probe);
    const out = getComputedStyle(probe).color;
    probe.remove();
    return out;
  }, token);

/** Back to the month: changing the range replaces the history entry, so the page's own control goes back. */
async function backToMonth(page: Page): Promise<void> {
  await page.locator('[data-dag-calendar-view="month"]').click();
  await expect(calendarOf(page)).toHaveAttribute("data-dag-calendar", "month");
}

/** Tab until `target` has the focus, from wherever it is: the keyboard's way there. */
async function tabTo(page: Page, target: Locator, presses = 12): Promise<void> {
  for (let i = 0; i < presses; i++) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((el) => el === document.activeElement)) return;
  }
  await expect(target).toBeFocused();
}

test("a task picked for today is not on today in the month; it is in the week's count, and today is a filled disc", {
  tag: "@smoke",
}, async ({ page }) => {
  await page.clock.setFixedTime(new Date("2001-03-14T10:00:00Z"));
  const picked = write("picked", "Picked for today", ["kind: task", "state: todo", "week: 2001-W11", "day: 2001-03-14"]);
  write("done", "Done already", ["kind: task", "state: done", "week: 2001-W11"]);
  const due = write("due", "Renew the domain", ["kind: task", "state: todo", "due: 2001-03-14"]);
  const meet = write("meet", "Stand up", ["start: 2001-03-14T11:00Z"]);
  await calendar(page, "calendar=month&date=2001-03-14", meet);

  /* Days hold what is fixed: the deadline is a mark on its day, the pick is nowhere in the grid. */
  await expect(item(page, due)).toHaveCount(1);
  await expect(item(page, due).locator("[data-dag-cal-word]")).toHaveText("Due");
  await expect(item(page, due)).toHaveAttribute("data-mark", "");
  await expect(item(page, picked)).toHaveCount(0);

  const week = page.locator('[data-dag-cal-week="2001-03-12"]');
  await expect(week).toHaveAttribute("data-when", "this");
  await expect(week).toContainText("This week");
  await expect(week).toContainText("1 of 2 done");
  /* A week with no tasks is its days' name and no more (#1210). */
  await expect(page.locator('[data-dag-cal-week="2001-03-19"]')).toHaveText("19 Mar to 25 Mar");
  /* A week's cell is the first of its row. */
  const cell = (await week.boundingBox())!;
  const monday = (await page.locator('[data-dag-cal-day="2001-03-12"]').boundingBox())!;
  expect(cell.x + cell.width).toBeLessThanOrEqual(monday.x + 1);

  /* Today's number sits in a disc: round, filled with the ink, its figures the paper. */
  const disc = page.locator('[data-dag-cal-day="2001-03-14"] .dag-cal-day__num');
  await expect(disc).toHaveText("14");
  await expect(disc).toHaveCSS("background-color", await colour(page, "ink"));
  await expect(disc).toHaveCSS("color", await colour(page, "paper"));
  const box = (await disc.boundingBox())!;
  expect(box.width).toBeCloseTo(box.height, 0);
  await expect(page.locator('[data-dag-cal-day="2001-03-13"] .dag-cal-day__num')).toHaveCSS(
    "background-color",
    "rgba(0, 0, 0, 0)",
  );
  await expect(page.locator('[data-dag-cal-day-open="2001-03-14"]')).toHaveAttribute("aria-current", "date");
});

test("a day with five events shows three and 2 more; that and its number open the day", async ({ page }) => {
  const names = [9, 10, 11, 12, 13].map((h) =>
    write(`e${h}`, `Call at ${h}`, [`start: 2036-03-12T${String(h).padStart(2, "0")}:00Z`]),
  );
  await calendar(page, "calendar=month&date=2036-03-12", names[0]);
  for (const name of names.slice(0, 3)) await expect(item(page, name)).toHaveCount(1);
  for (const name of names.slice(3)) await expect(item(page, name)).toHaveCount(0);
  const more = page.locator('[data-dag-cal-more="2036-03-12"]');
  await expect(more).toHaveText("2 more");

  await more.click();
  await expect(calendarOf(page)).toHaveAttribute("data-dag-calendar", "day");
  await expect(calendarOf(page)).toHaveAttribute("data-dag-calendar-first", "2036-03-12");
  await expect(item(page, names[4]!)).toBeVisible();

  /* By the keyboard: the day's number, then what is on it, then *N more*, each ringed. */
  await backToMonth(page);
  const number = page.locator('[data-dag-cal-day-open="2036-03-12"]');
  await expect(number).toBeVisible();
  await page.locator('[data-dag-cal-day-open="2036-03-11"]').focus();
  await tabTo(page, number);
  expect(await ringed(page)).toBe(true);
  for (const name of names.slice(0, 3)) {
    await page.keyboard.press("Tab");
    await expect(item(page, name)).toBeFocused();
    expect(await ringed(page)).toBe(true);
  }
  await page.keyboard.press("Tab");
  await expect(more).toBeFocused();
  expect(await ringed(page)).toBe(true);
  await page.keyboard.press("Enter");
  await expect(calendarOf(page)).toHaveAttribute("data-dag-calendar", "day");

  /* The day's heading, its number, opens it too. */
  await backToMonth(page);
  await number.click();
  await expect(calendarOf(page)).toHaveAttribute("data-dag-calendar", "day");
  await expect(calendarOf(page)).toHaveAttribute("data-dag-calendar-first", "2036-03-12");
});

test("an event from Wednesday to Friday is one band, and one over a week's end goes on in the next row", async ({ page }) => {
  const trip = write("trip", "Offsite in Lisbon", ["start: 2036-03-12", "end: 2036-03-14"]);
  const fair = write("fair", "Book fair", ["start: 2036-03-22", "end: 2036-03-25"]);
  await calendar(page, "calendar=month&date=2036-03-12", trip);

  const band = item(page, trip);
  await expect(band).toHaveCount(1);
  await expect(band).toHaveCSS("grid-column-end", "span 3");
  await expect(band).toHaveAttribute("data-all-day", "");
  await expect(band).toHaveCSS("background-color", await colour(page, "paper200"));

  /* Saturday the 22nd to Tuesday the 25th: two days in one row and two in the next, open where cut. */
  const parts = item(page, fair);
  await expect(parts).toHaveCount(2);
  await expect(parts.first()).toHaveAttribute("data-after", "");
  await expect(parts.first()).not.toHaveAttribute("data-before", "");
  await expect(parts.nth(1)).toHaveAttribute("data-before", "");
  await expect(parts.nth(1)).toContainText("Book fair");
  const a = (await parts.first().boundingBox())!;
  const b = (await parts.nth(1).boundingBox())!;
  expect(b.y).toBeGreaterThan(a.y + a.height);
  expect(b.x).toBeLessThan(a.x);
});

test("the week's cell opens that week, by the pointer and by the keyboard", async ({ page }) => {
  write("task", "Write it up", ["kind: task", "state: todo", "week: 2036-W13"]);
  const anchor = write("anchor", "Anchor", ["start: 2036-03-25"]);
  await calendar(page, "calendar=month&date=2036-03-12", anchor);
  const week = page.locator('[data-dag-cal-week="2036-03-24"]');
  /* A week to come says how many tasks are planned for it, in words and as its name. */
  await expect(week).toContainText("1 task");
  await expect(week).toHaveAccessibleName("24 Mar to 30 Mar 2036: 1 task. Open the week");

  await week.click();
  await expect(calendarOf(page)).toHaveAttribute("data-dag-calendar", "week");
  await expect(calendarOf(page)).toHaveAttribute("data-dag-calendar-first", "2036-03-24");

  await backToMonth(page);
  await expect(week).toBeVisible();
  await page.locator('[data-dag-cal-day-open="2036-03-23"]').focus();
  await tabTo(page, week);
  expect(await ringed(page)).toBe(true);
  await page.keyboard.press("Enter");
  await expect(calendarOf(page)).toHaveAttribute("data-dag-calendar-first", "2036-03-24");
});

test("a project's milestone and target are marks on their days, and a press opens the project", async ({ page }) => {
  const anchor = write("anchor", "Anchor", ["start: 2036-03-03"]);
  await calendar(page, "calendar=month&date=2036-03-12", anchor, [
    "milestones:",
    "  - Beta closes, 2036-03-12",
    "target: 2036-03-13",
  ]);
  const milestone = page.locator('[data-dag-cal-project-mark="milestone"]');
  await expect(milestone).toHaveText(`Beta closes, ${called}`);
  await expect(milestone).toHaveCSS("border-top-style", "solid");
  await expect(page.locator('[data-dag-cal-project-mark="target"]')).toHaveText(`Target, ${called}`);
  await milestone.focus();
  /* Enter opens the mark's card, beside it; Enter again opens the project. */
  await page.keyboard.press("Enter");
  await expect(card(page)).toHaveAttribute("data-dag-calcard", "project");
  await page.keyboard.press("Enter");
  await expect.poll(() => new URL(page.url()).searchParams.get("note")).toBe(`${folder}/project`);
});

test("at 390px a dot is an event and a square a mark, the chosen day's names all read, then its week", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date("2001-05-09T10:00:00Z"));
  const long = "Quarterly planning with the whole team and everybody who has something to say about it";
  const talk = write("talk", long, ["start: 2001-05-09T11:00Z"]);
  const due = write("due", "Renew the domain", ["kind: task", "state: todo", "due: 2001-05-09"]);
  const picked = write("picked", "Picked for today", ["kind: task", "state: todo", "week: 2001-W19", "day: 2001-05-09"]);
  write("loose", "With no day", ["kind: task", "state: todo", "week: 2001-W19"]);
  await calendar(page, "calendar=month&date=2001-05-09", talk);

  const today = page.locator('.dag-cal-dots__day[data-dag-cal-day="2001-05-09"]');
  await expect(today.locator('[data-sign="mark"]')).toHaveCount(1);
  await expect(today.locator('[data-sign="event"]')).toHaveCount(1);
  /* Told by shape: the event's sign is round, the mark's square. */
  await expect(today.locator('[data-sign="event"]')).toHaveCSS("border-radius", "50%");
  await expect(today.locator('[data-sign="mark"]')).toHaveCSS("border-radius", "0px");
  await expect(today).toHaveAccessibleName("Wed, May 9, today, 1 event, 1 mark");
  await expect(today.locator(".dag-cal-dots__num")).toHaveCSS("background-color", await colour(page, "ink"));

  const list = page.locator('[data-dag-cal-dots-list="2001-05-09"]');
  await expect(item(page, talk)).toContainText(long);
  await expect(item(page, due).locator("[data-dag-cal-word]")).toHaveText("Due");
  await expect(item(page, picked)).toHaveCount(0);
  /* Every name can be read: none is cut, and none runs out of the list. */
  for (const name of await list.locator(".dag-calendar__name").all())
    expect(await name.evaluate((el) => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1)).toBe(
      true,
    );
  expect((await item(page, talk).boundingBox())!.height).toBeGreaterThanOrEqual(44);

  const week = list.locator('[data-dag-cal-week="2001-05-07"]');
  await expect(week).toContainText("This week");
  await expect(week).toContainText("0 of 2 done, 1 with no day");
  expect((await week.boundingBox())!.height).toBeGreaterThanOrEqual(44);

  /* Another day is a tap, by the keyboard too, and its heading opens it. */
  const other = page.locator('.dag-cal-dots__day[data-dag-cal-day="2001-05-10"]');
  await other.focus();
  await page.keyboard.press("Enter");
  await expect(other).toHaveAttribute("aria-selected", "true");
  await expect(page.locator('[data-dag-cal-dots-list="2001-05-10"]')).toBeVisible();
  await expect(page.locator('[data-dag-cal-dots-list="2001-05-10"]')).not.toContainText("Nothing");
  const heading = page.locator('[data-dag-cal-day-open="2001-05-10"]');
  expect((await heading.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await tabTo(page, heading, 40);
  expect(await ringed(page)).toBe(true);
  await page.keyboard.press("Enter");
  await expect(calendarOf(page)).toHaveAttribute("data-dag-calendar", "day");

  await calendar(page, "calendar=month&date=2001-05-09", talk);
  await page.locator('[data-dag-cal-dots-list] [data-dag-cal-week="2001-05-07"]').click();
  await expect(calendarOf(page)).toHaveAttribute("data-dag-calendar", "week");
  await expect(calendarOf(page)).toHaveAttribute("data-dag-calendar-first", "2001-05-07");
});

test("at 390px a day says how many notes were made on it, and the count opens their list", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const idea = write("idea", "An idea");
  const today = new Date().toLocaleDateString("sv");
  await calendar(page, `calendar=month&date=${today}`);
  const notes = page.locator(`[data-dag-cal-dots-list="${today}"] [data-dag-cal-dots-notes]`);
  await expect(notes.locator("summary")).toHaveText(/^\d+ notes? made$/, { timeout: 15_000 });
  await expect(item(page, idea)).toBeHidden();
  await notes.locator("summary").click();
  await expect(item(page, idea)).toBeVisible();
});

test("at 390px a press on the empty part of the chosen day's list opens a row there, and Enter makes it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const talk = write("talk", "Talk", ["start: 2001-05-09T11:00Z"]);
  await calendar(page, "calendar=month&date=2001-05-09", talk);
  const list = page.locator('[data-dag-cal-dots-list="2001-05-09"]');
  const { height } = (await list.boundingBox())!;
  await list.click({ position: { x: 4, y: height - 4 } });
  const row = list.locator("[data-dag-cal-add]");
  const words = row.locator("[data-dag-cal-add-words]");
  await expect(words).toBeFocused();
  expect((await words.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await words.fill("18:00 Brunch");
  await words.press("Enter");
  await expect(item(page, `${folder}/Brunch`)).toBeFocused();
  await expect(row).toHaveCount(0);
  expect(fs.readFileSync(path.join(dir, "Brunch.md"), "utf8")).toContain("start: 2001-05-09T18:00");
});
