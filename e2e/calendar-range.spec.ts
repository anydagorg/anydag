import fs from "node:fs";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";

/**
 * The calendar reads the range answer (#740): the page works out `calendarDays` over its listing and
 * draws it, and `GET /__board/calendar` — the same function on the server — says the same of the same
 * days. As in `calendar.spec.ts`, each test works inside a project of its own and opens the calendar
 * filtered to it. Its dates are in October 2026, a past month whenever this runs, so a pick there is
 * behind today: the answer moves an unfinished one to its week's side, a week still draws it on its
 * day, and a month draws no pick at all (#744).
 */

let folder = "";
let dir = "";
let called = "";
let problems: string[] = [];

test.beforeEach(({ page }, info) => {
  folder = `e2e-calrange-${info.testId}`;
  dir = path.join(BOARDS, folder);
  called = `Range check ${info.testId}`;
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

/** A note in this test's folder; `lines` go in its frontmatter, and `project` puts it in the test's project. */
function note(leaf: string, title: string, lines: string[] = [], project = true): string {
  const all = [...(project ? [`project: ${called}`] : []), ...lines];
  fs.writeFileSync(
    path.join(dir, `${leaf}.note.md`),
    `---\ntitle: ${JSON.stringify(title)}\n${all.map((l) => `${l}\n`).join("")}---\nWhat it is about.\n`,
  );
  return `${folder}/${leaf}`;
}

async function idOf(page: Page, name: string): Promise<string> {
  let id: string | undefined;
  await expect
    .poll(async () => {
      id = ((await (await page.request.get("/__board/list")).json()) as { ids: Record<string, string> }).ids[name];
      return id;
    })
    .toBeTruthy();
  return id!;
}

async function answerOf(page: Page, query: string): Promise<any> {
  const res = await page.request.get(`/__board/calendar?${query}`);
  expect(res.status()).toBe(200);
  return res.json();
}

test("the calendar draws the range answer, and the route says the same", async ({ page }) => {
  const left = note("left", "Left behind", ["kind: task", "state: todo", "week: 2026-W41", "day: 2026-10-06"]);
  const done = note("done", "Finished", ["kind: task", "state: done", "week: 2026-W41", "day: 2026-10-07"]);
  const ship = note("ship", "Ship it", ["kind: task", "state: todo", "start: 2026-10-12", "due: 2026-10-14"]);
  const review = note("review", "Review", [
    "kind: event",
    "start: 2026-10-02T17:30Z",
    "end: 2026-10-02T18:00Z",
    "repeat: weekly",
    "until: 2026-10-23",
  ]);
  const trip = note("trip", "Trip", ["kind: event", "start: 2026-10-20", "end: 2026-10-22"]);
  const id = await idOf(page, note("project", called, ["kind: project", "state: active"], false));

  await page.goto(`/?project=${id}&calendar=week&date=2026-10-07`);
  /* A week's lists hold what the answer holds (#742): a finished pick stays on its day, and one left
     behind unfinished has gone back to the week's side. */
  const kept = page.locator(`[data-dag-cal-day="2026-10-07"] [data-dag-cal-item="${done}"][data-dag-cal-as="day"]`);
  await expect(kept).toHaveAttribute("title", /Picked for 2026-10-07/, { timeout: 15_000 });
  await expect(kept).toHaveAttribute("data-done", "");
  await expect(page.locator(`[data-dag-cal-side-task="${left}"]`)).toBeVisible();
  await expect(page.locator(`[data-dag-cal-list] [data-dag-cal-item="${left}"]`)).toHaveCount(0);

  await page.goto(`/?project=${id}&calendar=month&date=2026-10-15`);
  await expect(page.locator(`[data-dag-cal-item="${trip}"]`)).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("[data-dag-calendar]")).toHaveAttribute("data-dag-calendar-first", "2026-09-28");
  /* A month draws no pick on its day (#744, C3.3). */
  await expect(page.locator(`[data-dag-cal-item="${left}"]`)).toHaveCount(0);
  await expect(page.locator(`[data-dag-cal-item="${done}"]`)).toHaveCount(0);
  /* A deadline is one bar from the task's start to its due date; an event across days one bar. */
  await expect(page.locator(`[data-dag-cal-item="${ship}"][data-dag-cal-as="deadline"]`)).toHaveCSS("grid-column-end", "span 3");
  await expect(page.locator(`[data-dag-cal-item="${trip}"]`)).toHaveCSS("grid-column-end", "span 3");
  /* A series is its occurrences: Fridays the 2nd, 9th, 16th and 23rd. */
  for (const d of ["2026-10-02", "2026-10-09", "2026-10-16", "2026-10-23"])
    await expect(page.locator(`[data-dag-cal-item="${review}"][data-dag-cal-occurrence="${d}"]`)).toHaveCount(1);
  await expect(page.locator(`[data-dag-cal-item="${review}"]`)).toHaveCount(4);

  /* The route, over the same days: a month holds no picked task, and the deadline is a mark on each
     of its days, from Monday the 12th to Wednesday the 14th. */
  const month = await answerOf(page, "range=month&date=2026-10-15&weekStart=1");
  expect([month.first, month.last]).toEqual(["2026-09-28", "2026-11-01"]);
  const mine = (names: { name: string }[]) => names.filter((x) => x.name.startsWith(`${folder}/`)).map((x) => x.name);
  expect(month.days.flatMap((d: any) => mine(d.tasks))).toEqual([]);
  const marked = (name: string) => month.days.filter((d: any) => mine(d.marks).includes(name)).map((d: any) => d.day);
  expect(marked(ship)).toEqual(["2026-10-12", "2026-10-13", "2026-10-14"]);
  expect(marked(trip)).toEqual(["2026-10-20", "2026-10-21", "2026-10-22"]);
  expect(month.days.filter((d: any) => mine(d.events).includes(review)).map((d: any) => d.day)).toEqual([
    "2026-10-02",
    "2026-10-09",
    "2026-10-16",
    "2026-10-23",
  ]);
  expect(month.weeks.find((w: any) => w.week === "2026-W41")).toMatchObject({ when: "past", done: expect.any(Number) });

  /* The week: the finished pick stays on its day, the other has gone back to the week's side. */
  const week = await answerOf(page, "range=week&date=2026-10-07&weekStart=1");
  expect(mine(week.days.find((d: any) => d.day === "2026-10-07").tasks)).toEqual([done]);
  expect(mine(week.days.find((d: any) => d.day === "2026-10-06").tasks)).toEqual([]);
  expect(mine(week.week.noDay)).toEqual([left]);
});

test("a day counts the notes made on it, and the count leads to their list", async ({ page }) => {
  const idea = note("idea", "An idea");
  const other = note("other", "Another idea");
  await idOf(page, other);
  /* Left out, the date is today in the vault's zone: the day these notes were made. */
  const day = await answerOf(page, "range=day");
  const list = day.days[0].notes.list as { name: string; title: string }[];
  expect(day.days[0].notes.count).toBe(list.length);
  expect(list.filter((n) => n.name.startsWith(`${folder}/`))).toEqual([
    { name: idea, title: "An idea" },
    { name: other, title: "Another idea" },
  ]);
  /* A note is never one of the plans. */
  expect(day.days[0].tasks.map((t: any) => t.name)).not.toContain(idea);
});
