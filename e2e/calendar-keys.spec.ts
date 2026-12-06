import fs from "node:fs";
import path from "node:path";

import { weekHolding } from "../src/note/week";
import { BOARDS } from "./boards";
import { expect, test, type Locator, type Page } from "./fixture";

/**
 * The calendar's keys and drags (#747): a task, an event and a project's date moved with no pointer,
 * and the same moves by a drag; a key typed into a field types; a stale file is refused; a move is
 * one Undo; another calendar's event does not move. What each means is the unit suite's
 * (`test/calendar-moves.test.ts`); here, what is drawn and what is written.
 *
 * Each test works in a project of its own, in May 2037, with the clock pinned to Wednesday 13 May at
 * 11:36 and the zone to UTC, as `calendar-hours.spec.ts` does.
 */

test.use({ timezoneId: "UTC", viewport: { width: 1440, height: 900 } });

const NOW = new Date("2037-05-13T11:36:00Z");
const TODAY = "2037-05-13";
const THURSDAY = "2037-05-14";
const WEEK = `calendar=week&date=${TODAY}`;
const WEEK_ID = weekHolding(TODAY, 1);

let folder = "";
let dir = "";
let called = "";
let outside = "";
let problems: string[] = [];

test.beforeEach(async ({ page }, info) => {
  folder = `e2e-keys-${info.testId}`;
  dir = path.join(BOARDS, folder);
  called = `Keys check ${info.testId}`;
  fs.mkdirSync(dir, { recursive: true });
  note("project", called, ["kind: project", "state: active"]);
  problems = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") problems.push(msg.text());
  });
  page.on("pageerror", (e) => problems.push(String(e)));
  await page.clock.setFixedTime(NOW);
});

test.afterEach(async ({ page }) => {
  if (outside) {
    const listed = (await (await page.request.get("/api/calendars")).json()) as { calendars: { id: string; name: string }[] };
    for (const c of listed.calendars.filter((c) => c.name === outside))
      await page.request.post("/api/calendars/remove", { data: { id: c.id } });
    outside = "";
  }
  /* Only the folder this test made, and only when it knows which (`CLAUDE.md`, *Things that will bite*). */
  if (folder) fs.rmSync(dir, { recursive: true, force: true });
  folder = "";
  expect(problems, "console output").toEqual([]);
});

const file = (leaf: string) => path.join(dir, `${leaf}.note.md`);
const read = (leaf: string) => (fs.existsSync(file(leaf)) ? fs.readFileSync(file(leaf), "utf8") : "");

function note(leaf: string, title: string, lines: string[]): string {
  fs.writeFileSync(
    file(leaf),
    `---\ntitle: ${JSON.stringify(title)}\n${lines.map((l) => `${l}\n`).join("")}---\nWhat it is about.\n`,
  );
  return `${folder}/${leaf}`;
}

/** A note in this test's project. */
const write = (leaf: string, title: string, lines: string[]): string => note(leaf, title, [`project: ${called}`, ...lines]);

/** A task planned for this week with no day yet. */
const planned = (leaf: string, title: string): string => write(leaf, title, ["kind: task", "state: todo", `week: ${WEEK_ID}`]);

/** The calendar at `query`, filtered to this test's project, with `expected` drawn. */
async function calendar(page: Page, query: string, expected?: string): Promise<void> {
  let id = "";
  await expect
    .poll(async () => {
      const listed = (await (await page.request.get("/__board/list")).json()) as { ids: Record<string, string> };
      id = listed.ids[`${folder}/project`] ?? "";
      return id;
    })
    .toBeTruthy();
  await page.goto(`/?project=${id}&${query}`);
  await expect(page.locator("[data-dag-calendar]")).toBeVisible({ timeout: 15_000 });
  if (expected) await expect(page.locator(`[data-dag-cal-item="${expected}"]`).first()).toBeVisible({ timeout: 15_000 });
}

/** Both ranges in Hours from the first paint, as a browser that chose them remembers. */
const inHours = (page: Page) =>
  page.addInitScript(() => {
    localStorage.setItem("dag:calendar-week-layout", "hours");
    localStorage.setItem("dag:calendar-day-layout", "hours");
  });

/** What a thing is on the page, in the word a drag and a key find it by. */
const hand = (page: Page, word: string): Locator => page.locator(`[data-dag-cal-hand="${word}"]`);

const centre = async (el: Locator) => {
  const b = (await el.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

/** Press on `from`, cross the slop, and let go at `to` — with `mid` run while it is held. */
async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }, mid?: () => Promise<void>) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 4, from.y + 4, { steps: 2 });
  await page.mouse.move(to.x, to.y, { steps: 8 });
  if (mid) await mid();
  await page.mouse.up();
}

test("with no pointer a task goes from no day yet to Thursday, an event moves a day, and the range changes", async ({ page }) => {
  const task = planned("ship", "Ship it");
  const meet = write("meet", "Planning", [`start: ${TODAY}`]);
  await calendar(page, WEEK, meet);

  /* The side's task, in hand: Shift → gives it the first day that has not gone, and again the next. */
  const side = hand(page, `side:${task}`);
  await side.focus();
  await page.keyboard.press("Shift+ArrowRight");
  await expect.poll(() => read("ship")).toContain(`day: ${TODAY}`);
  const pick = hand(page, `pick:${task}`);
  await expect(pick).toBeFocused();
  await page.keyboard.press("Shift+ArrowRight");
  await expect.poll(() => read("ship")).toContain(`day: ${THURSDAY}`);
  expect(read("ship")).toContain(`week: ${WEEK_ID}`);

  /* An event, a day later. */
  await hand(page, `event:${meet}:${TODAY}`).focus();
  await page.keyboard.press("Shift+ArrowRight");
  await expect.poll(() => read("meet")).toContain(`start: ${THURSDAY}`);

  /* The range: `]` is the week after, `3` is the month, `.` is today, `1` is the day. */
  await page.keyboard.press("BracketRight");
  await expect(page).toHaveURL(/date=2037-05-2\d/);
  await page.keyboard.press("3");
  await expect(page.locator('[data-dag-calendar="month"]')).toBeVisible();
  await page.keyboard.press("Period");
  await page.keyboard.press("1");
  await expect(page.locator('[data-dag-calendar="day"]')).toBeVisible();
});

test("a key pressed while a field is typed into types, and moves nothing", async ({ page }) => {
  const meet = write("meet", "Planning", [`start: ${TODAY}`]);
  await calendar(page, WEEK, meet);
  await page.locator("[data-dag-calendar-make]").click();
  const title = page.getByRole("textbox").first();
  await expect(title).toBeFocused();
  await page.keyboard.type("1]h.");
  await expect(title).toHaveValue("1]h.");
  await expect(page.locator('[data-dag-calendar="week"]')).toBeVisible();
  expect(read("meet")).toContain(`start: ${TODAY}`);
});

test("a task dragged to a day gains it, dragged back to the side loses it and keeps its week", async ({ page }) => {
  const task = planned("ship", "Ship it");
  await calendar(page, WEEK);
  const chip = hand(page, `side:${task}`);
  await expect(chip).toBeVisible({ timeout: 15_000 });
  const thursday = page.locator(`[data-dag-cal-day="${THURSDAY}"]`);
  const to = await centre(thursday);
  await drag(page, await centre(chip), to, async () => {
    /* The day wears the mark of a drag that would land, and the chip says so in words. */
    await expect(page.locator('[data-dag-taskdrop="yes"]')).toHaveCount(1);
    await expect(page.locator("[data-dag-taskhint]")).toContainText(/Thu/);
  });
  await expect.poll(() => read("ship")).toContain(`day: ${THURSDAY}`);
  /* The drop is not a click: the calendar is still what is open. */
  expect(new URL(page.url()).searchParams.get("note")).toBeNull();

  const pick = hand(page, `pick:${task}`);
  await expect(pick).toBeVisible();
  await drag(page, await centre(pick), await centre(page.locator("[data-dag-cal-side]")));
  await expect.poll(() => read("ship")).not.toContain("day:");
  expect(read("ship")).toContain(`week: ${WEEK_ID}`);
  await expect(hand(page, `side:${task}`)).toBeVisible();
});

test("a task's state mark finishes it where it is drawn, and opens nothing", async ({ page }) => {
  const task = write("ship", "Ship it", ["kind: task", "state: todo", `week: ${WEEK_ID}`, `day: ${THURSDAY}`]);
  await calendar(page, WEEK, task);
  await hand(page, `pick:${task}`).locator("[data-dag-cal-finish]").click();
  await expect.poll(() => read("ship")).toContain("state: done");
  expect(new URL(page.url()).searchParams.get("note")).toBeNull();
});

test("a milestone dragged to another day changes the project's file and nothing else", async ({ page }) => {
  note("project", called, ["kind: project", "state: active", "milestones:", `  - Beta, ${THURSDAY}`]);
  await calendar(page, WEEK);
  const before = read("project");
  const mark = hand(page, `project:${folder}/project:Beta`);
  await expect(mark).toBeVisible({ timeout: 15_000 });
  await drag(page, await centre(mark), await centre(page.locator('[data-dag-cal-day="2037-05-15"]')));
  await expect.poll(() => read("project")).toContain("Beta, 2037-05-15");
  expect(read("project")).toBe(before.replace("Beta, 2037-05-14", "Beta, 2037-05-15"));
});

test("a move is one Undo, and a file that changed underneath a drag is refused and left as it is", async ({ page }) => {
  const meet = write("meet", "Planning", [`start: ${TODAY}`]);
  await calendar(page, WEEK, meet);
  const was = read("meet");
  await hand(page, `event:${meet}:${TODAY}`).focus();
  await page.keyboard.press("Shift+ArrowRight");
  await expect.poll(() => read("meet")).toContain(`start: ${THURSDAY}`);
  await expect(page.locator("[data-dag-calendar-moved]")).toBeVisible();
  await page.keyboard.press("Control+z");
  await expect.poll(() => read("meet")).toBe(was);

  /* Another writer in between: the drag asks under the sha1 it picked the file up with. */
  const bar = hand(page, `event:${meet}:${TODAY}`);
  const theirs = was.replace("What it is about.", "Somebody else's words.");
  await drag(page, await centre(bar), await centre(page.locator('[data-dag-cal-day="2037-05-15"]')), async () => {
    fs.writeFileSync(file("meet"), theirs);
  });
  await expect(page.locator("[data-dag-calendar-refused]")).toBeVisible();
  expect(read("meet")).toBe(theirs);
  /* The store's own 409, which the browser logs. */
  problems = problems.filter((p) => !/409/.test(p));
});

test("in Hours an event moves by a quarter and its end by another, by key and by its foot", async ({ page }) => {
  await inHours(page);
  const meet = write("meet", "Planning", [`start: ${TODAY}T09:00:00Z`, `end: ${TODAY}T10:00:00Z`]);
  await calendar(page, `calendar=day&date=${TODAY}`, meet);
  const block = hand(page, `event:${meet}:${TODAY}T09:00:00Z`);
  await block.focus();
  await page.keyboard.press("Shift+ArrowDown");
  await expect.poll(() => read("meet")).toContain(`start: ${TODAY}T09:15+00:00`);
  await expect.poll(() => read("meet")).toContain(`end: ${TODAY}T10:15+00:00`);
  const moved = page.locator(`[data-dag-cal-item="${meet}"]`);
  await moved.focus();
  await page.keyboard.press("Alt+Shift+ArrowDown");
  await expect.poll(() => read("meet")).toContain(`end: ${TODAY}T10:30+00:00`);

  /* The foot pulls the end: half an hour of the column down. */
  const grid = page.locator("[data-dag-cal-hrs]");
  const from = Number(await grid.getAttribute("data-dag-cal-hrs-from"));
  const to = Number(await grid.getAttribute("data-dag-cal-hrs-to"));
  const column = (await page.locator("[data-dag-cal-hrs-column]").boundingBox())!;
  const perMinute = column.height / ((to - from) * 60);
  const foot = moved.locator("[data-dag-cal-edge='end']");
  const f = await centre(foot);
  await drag(page, f, { x: f.x, y: f.y + perMinute * 30 });
  await expect.poll(() => read("meet")).toMatch(new RegExp(`end: ${TODAY}T11:0\\d\\+00:00`));
});

test("another calendar's event does not move, by drag or by key", async ({ page }, info) => {
  outside = `e2e keys ${info.testId}`;
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "BEGIN:VEVENT",
    "UID:early@e2e-keys",
    "SUMMARY:Early standup",
    "DTSTART:20370513T090000Z",
    "DTEND:20370513T091500Z",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
  const added = await page.request.post("/api/calendars/add", { data: { name: outside, text: ics } });
  expect(added.ok(), await added.text()).toBe(true);
  await page.goto(`/?${WEEK}`);
  const there = page.locator(`[data-outside][title*="From ${outside}"]`, { hasText: "Early standup" });
  await expect(there).toBeVisible({ timeout: 15_000 });
  await there.focus();
  await page.keyboard.press("Shift+ArrowRight");
  await expect(page.locator("[data-dag-calendar-refused]")).toContainText(/another calendar|from /i);
  const at = (await there.boundingBox())!;
  await drag(page, await centre(there), await centre(page.locator(`[data-dag-cal-day="${THURSDAY}"]`)));
  expect(await there.boundingBox()).toEqual(at);
});

/** Hold `from` over `to`, and leave it held: the page as it is drawn while a drag is in the hand. */
async function hold(page: Page, from: Locator, to: { x: number; y: number }) {
  const at = await centre(from);
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 4, at.y + 4, { steps: 2 });
  await page.mouse.move(to.x, to.y, { steps: 8 });
}

test("a drag held over a day and over an hour, as drawn", async ({ page }) => {
  const task = planned("ship", "Ship it");
  const meet = write("meet", "Planning", [`start: ${TODAY}T09:00:00Z`, `end: ${TODAY}T10:00:00Z`]);
  await calendar(page, WEEK, meet);
  const main = page.locator("[data-dag-calendar]");

  /* A task of the side over Thursday: the day takes the accent's wash inside a solid ring, and the chip says what it would do. */
  const thursday = page.locator(`[data-dag-cal-day="${THURSDAY}"]`);
  await hold(page, hand(page, `side:${task}`), await centre(thursday));
  await expect(thursday).toHaveAttribute("data-dag-taskdrop", "yes");
  await expect(main).toHaveScreenshot("calendar-keys-day.png");
  await page.keyboard.press("Escape");
  await page.mouse.up();
  expect(read("ship")).not.toContain("day:");

  /* Over a day before today, it would not: a dashed ring, and the chip says why. */
  const monday = page.locator('[data-dag-cal-day="2037-05-11"]');
  await hold(page, hand(page, `side:${task}`), await centre(monday));
  await expect(monday).toHaveAttribute("data-dag-taskdrop", "no");
  await expect(main).toHaveScreenshot("calendar-keys-day-refused.png");
  await page.keyboard.press("Escape");
  await page.mouse.up();
});

test("an event held in Hours draws the block it would become", async ({ page }) => {
  await inHours(page);
  const meet = write("meet", "Planning", [`start: ${TODAY}T09:00:00Z`, `end: ${TODAY}T10:00:00Z`]);
  await calendar(page, `calendar=day&date=${TODAY}`, meet);
  const block = hand(page, `event:${meet}:${TODAY}T09:00:00Z`);
  const at = await centre(block);
  await hold(page, block, { x: at.x, y: at.y + 90 });
  await expect(page.locator("[data-dag-cal-ghost]")).toHaveCount(1);
  await expect(page.locator("[data-dag-calendar]")).toHaveScreenshot("calendar-keys-ghost.png");
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(page.locator("[data-dag-cal-ghost]")).toHaveCount(0);
  expect(read("meet")).toContain(`start: ${TODAY}T09:00:00Z`);
});
