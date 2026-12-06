import fs from "node:fs";
import path from "node:path";

import { BOARDS } from "./boards";
import { card, pressToOpen } from "./card";
import { expect, test, type Locator, type Page } from "./fixture";
import { openDisplay } from "./header";

/**
 * The Hours layout of a week and a day (#743): chosen in Display, each range remembering its own; the
 * hours the range needs and no scroll; events that overlap, both named; the strip, the day's side and
 * the line of now; and a day of a week in hours on a phone. The arithmetic is the unit suite's
 * (`test/calendar-hours.test.ts`); here, what is drawn.
 *
 * Each test works inside a project of its own, as `calendar.spec.ts` does, in May and June 2037, which
 * no other spec draws, with the clock pinned to Wednesday 13 May at 11:36 and the zone to UTC.
 */

test.use({ timezoneId: "UTC", viewport: { width: 1440, height: 900 } });

const NOW = new Date("2037-05-13T11:36:00Z");
const TODAY = "2037-05-13";
const WEEK = "calendar=week&date=2037-05-13";
const DAY = `calendar=day&date=${TODAY}`;

let folder = "";
let dir = "";
let called = "";
let outside = "";
let problems: string[] = [];

test.beforeEach(async ({ page }, info) => {
  folder = `e2e-hrs-${info.testId}`;
  dir = path.join(BOARDS, folder);
  called = `Hours check ${info.testId}`;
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

function note(leaf: string, title: string, lines: string[]): string {
  fs.writeFileSync(
    path.join(dir, `${leaf}.note.md`),
    `---\ntitle: ${JSON.stringify(title)}\n${lines.map((l) => `${l}\n`).join("")}---\nWhat it is about.\n`,
  );
  return `${folder}/${leaf}`;
}

/** A note in this test's project. */
const write = (leaf: string, title: string, lines: string[]): string => note(leaf, title, [`project: ${called}`, ...lines]);

/** An event on `day` from `from` to `to`, as `HH:MM`. */
const event = (leaf: string, title: string, day: string, from: string, to: string, more: string[] = []): string =>
  write(leaf, title, [`start: ${day}T${from}:00Z`, `end: ${day}T${to}:00Z`, ...more]);

/** Both ranges in Hours from the first paint, as a browser that chose them remembers. */
const inHours = (page: Page) =>
  page.addInitScript(() => {
    localStorage.setItem("dag:calendar-week-layout", "hours");
    localStorage.setItem("dag:calendar-day-layout", "hours");
  });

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
  if (expected) await expect(item(page, expected).first()).toBeVisible({ timeout: 15_000 });
}

const item = (page: Page, name: string): Locator => page.locator(`[data-dag-calendar] [data-dag-cal-item="${name}"]`);
const grid = (page: Page): Locator => page.locator("[data-dag-cal-hrs]");
const drawn = (page: Page): Locator => page.locator("[data-dag-calendar-drawn]");

/** Every box in the calendar that scrolls, or whose content runs past it where it is clipped, by class. */
const scrolling = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const out: string[] = [];
    const root = document.querySelector("[data-dag-calendar]")!;
    for (const el of [document.scrollingElement!, root, ...root.querySelectorAll("*")]) {
      const clipped = el.matches(".dag-cal-hrs, .dag-cal-hrs__body, .dag-cal-hrs__gutter, .dag-cal-hrs__column");
      const scrolls = ["auto", "scroll"].includes(getComputedStyle(el).overflowY) || el === document.scrollingElement;
      if ((scrolls || clipped) && el.scrollHeight > el.clientHeight + 1) out.push(el.getAttribute("class") ?? el.tagName);
    }
    return out;
  });

/**
 * Whether an item's name is on the screen: the first line of it is wide enough to read, and what is
 * drawn at its start is this item and not another over it.
 */
const named = (block: Locator): Promise<boolean> =>
  block.evaluate((el) => {
    const line = el.querySelector(".dag-calendar__name")!.getClientRects()[0];
    if (!line || line.width < 16) return false;
    const at = document.elementFromPoint(line.left + 2, line.top + line.height / 2);
    return !!at && el.contains(at);
  });

test("Display offers List or Hours, and a week and a day each remember their own", { tag: "@smoke" }, async ({ page }) => {
  const name = event("review", "Design review", TODAY, "09:30", "10:30");
  await calendar(page, WEEK, name);
  /* List until somebody chooses. */
  await expect(drawn(page)).toHaveAttribute("data-dag-calendar-drawn", "list");
  await expect(grid(page)).toHaveCount(0);

  const choose = async (range: "week" | "day", layout: "list" | "hours") => {
    await openDisplay(page, "data-dag-calendar-show", "data-dag-calendar-show-menu");
    const choice = page.locator(`[data-dag-calendar-layout="${range}"] [data-dag-calendar-layout-choice="${layout}"]`);
    await choice.click();
    await expect(choice).toHaveAttribute("aria-checked", "true");
    await page.keyboard.press("Escape");
  };
  const range = async (view: "week" | "day", layout: "list" | "hours") => {
    await page.locator(`[data-dag-calendar-view="${view}"]`).click();
    await expect(page.locator("[data-dag-calendar]")).toHaveAttribute("data-dag-calendar", view);
    await expect(drawn(page)).toHaveAttribute("data-dag-calendar-drawn", layout);
    await expect(grid(page)).toHaveCount(layout === "hours" ? 1 : 0);
  };

  await choose("week", "hours");
  await expect(grid(page)).toBeVisible();
  await range("day", "list");
  await choose("day", "hours");
  await choose("week", "list");
  await range("week", "list");
  await range("day", "hours");
  /* This browser's, so a reload keeps both. */
  await page.reload();
  await expect(drawn(page)).toHaveAttribute("data-dag-calendar-drawn", "hours");
  await range("week", "list");
});

test("a week whose last event ends at 21:00 draws 09:00 to 21:00, and nothing scrolls", async ({ page }) => {
  await inHours(page);
  event("lunch", "Lunch with Omar", "2037-05-12", "13:00", "14:00");
  const dinner = event("dinner", "Dinner with Sam", "2037-05-14", "19:30", "21:00");
  for (const size of [
    { width: 1440, height: 900 },
    { width: 1024, height: 600 },
  ]) {
    await page.setViewportSize(size);
    await calendar(page, WEEK, dinner);
    await expect(grid(page)).toHaveAttribute("data-dag-cal-hrs-from", "9");
    await expect(grid(page)).toHaveAttribute("data-dag-cal-hrs-to", "21");
    await expect(page.locator(".dag-cal-hrs__hour")).toHaveText(
      Array.from({ length: 13 }, (_, i) => `${String(9 + i).padStart(2, "0")}:00`),
    );
    expect(await scrolling(page), `at ${size.width}`).toEqual([]);
    /* The evening is in the window, down to its end. */
    const body = (await page.locator(".dag-cal-hrs__body").boundingBox())!;
    const block = (await item(page, dinner).boundingBox())!;
    expect(block.y + block.height).toBeLessThanOrEqual(body.y + body.height + 1);
    expect(body.y + body.height).toBeLessThanOrEqual(size.height);
  }
});

test("a week with no event draws 09:00 to 18:00", async ({ page }) => {
  await inHours(page);
  await calendar(page, "calendar=week&date=2037-06-10");
  await expect(grid(page)).toHaveAttribute("data-dag-cal-hrs-from", "9");
  await expect(grid(page)).toHaveAttribute("data-dag-cal-hrs-to", "18");
  await expect(page.locator(".dag-cal-hrs__hour")).toHaveCount(10);
  await expect(page.locator("[data-dag-cal-hrs-column]")).toHaveCount(7);
  expect(await scrolling(page)).toEqual([]);
});

test("two events at 10:00 and 10:30 both show their names, the later one set in", async ({ page }) => {
  await inHours(page);
  const acme = event("acme", "Acme call", TODAY, "10:00", "10:45");
  const globex = event("globex", "Globex call", TODAY, "10:30", "11:15");
  for (const [query, width, height] of [
    [WEEK, 1440, 900],
    [WEEK, 1024, 768],
    [DAY, 1440, 900],
    [DAY, 390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    await calendar(page, query, globex);
    const earlier = item(page, acme);
    const later = item(page, globex);
    const a = (await earlier.boundingBox())!;
    const b = (await later.boundingBox())!;
    /* One over the other: they share time on the screen, and the later starts further in. */
    expect(b.y).toBeLessThan(a.y + a.height);
    expect(b.x).toBeGreaterThan(a.x + 8);
    await expect.poll(() => named(earlier), { message: `the earlier at ${width}` }).toBe(true);
    await expect.poll(() => named(later), { message: `the later at ${width}` }).toBe(true);
    /* The hour is said even where a narrow block gives its line to the name. */
    await expect(earlier).toContainText("10:00");
    await expect(later).toContainText("10:30");
  }
});

test("the line of now is on today, and on no day of a week that does not hold today", async ({ page }) => {
  await inHours(page);
  const here = event("here", "This week", TODAY, "14:00", "15:00");
  const after = event("after", "Next week", "2037-05-20", "14:00", "15:00");
  const now = page.locator("[data-dag-cal-hrs-now]");

  await calendar(page, WEEK, here);
  await expect(now).toHaveCount(1);
  await expect(now).toHaveAttribute("data-dag-cal-hrs-now", TODAY);
  /* Where 11:36 is between 09:00 and 18:00. */
  const column = (await page.locator(`[data-dag-cal-hrs-column="${TODAY}"]`).boundingBox())!;
  const line = (await now.boundingBox())!;
  expect(Math.abs(line.y + line.height / 2 - (column.y + (column.height * 156) / 540))).toBeLessThan(2);
  await expect(page.locator(`[data-dag-cal-day-open="${TODAY}"]`)).toHaveAttribute("aria-current", "date");

  await calendar(page, "calendar=week&date=2037-05-20", after);
  await expect(now).toHaveCount(0);
  await calendar(page, DAY, here);
  await expect(now).toHaveCount(1);
  await calendar(page, "calendar=day&date=2037-05-20", after);
  await expect(now).toHaveCount(0);
});

test("the strip holds a week's marks and picked tasks; a day's side adds what was picked, and shows a place", async ({
  page,
}) => {
  await inHours(page);
  const done = event("standup", "Standup", TODAY, "09:00", "09:15");
  const dentist = event("dentist", "Dentist", TODAY, "16:30", "17:15", ['where: "12 Rue Tarik"']);
  const trip = write("trip", "Offsite", ["start: 2037-05-11", "end: 2037-05-12"]);
  const late = write("late", "Fix the export", ["kind: task", "state: todo", "due: 2037-05-12"]);
  const picked = write("picked", "Write the copy", ["kind: task", "state: todo", "week: 2037-W20", `day: ${TODAY}`]);
  const strip = page.locator("[data-dag-cal-hrs-strip]");

  await calendar(page, WEEK, dentist);
  await expect(strip.locator(`[data-dag-cal-item="${trip}"]`)).toHaveAttribute("data-mark", "");
  await expect(strip.locator(`[data-dag-cal-item="${trip}"]`)).toHaveCSS("border-top-style", "solid");
  await expect(strip.locator(`[data-dag-cal-item="${late}"]`)).toContainText("Overdue");
  await expect(strip.locator(`[data-dag-cal-item="${picked}"] .dag-task-glyph`)).toBeVisible();
  /* A week's column has no room for a place; what is over is quiet, and what is to come is not. */
  await expect(item(page, dentist).locator(".dag-calendar__place")).toHaveCount(0);
  await expect(item(page, done)).toHaveAttribute("data-over", "");
  await expect(item(page, dentist)).not.toHaveAttribute("data-over", "");

  /* A heading opens its day (C3.0). */
  await page.locator(`[data-dag-cal-day-open="${TODAY}"]`).click();
  await expect(page.locator("[data-dag-calendar]")).toHaveAttribute("data-dag-calendar", "day");
  await expect(item(page, dentist).locator(".dag-calendar__place")).toHaveText("12 Rue Tarik");
  const side = page.locator("[data-dag-cal-side]");
  await expect(side).toContainText("Picked for today");
  await expect(side.locator(`[data-dag-cal-side-picked="${picked}"]`)).toBeVisible();
  /* So the page is only time: the picked task is at the side and nowhere in the grid. */
  await expect(grid(page).locator(`[data-dag-cal-item="${picked}"]`)).toHaveCount(0);
  await pressToOpen(page, side.locator(`[data-dag-cal-side-picked="${picked}"]`));
  await expect(page.locator("[data-dag-note-view]")).toBeVisible();
});

test("everything in Hours is reached with the keyboard, and shows its focus ring", async ({ page }) => {
  const timed = event("review", "Design review", TODAY, "09:30", "10:30");
  const trip = write("trip", "Offsite", ["start: 2037-05-11", "end: 2037-05-12"]);
  await calendar(page, WEEK, timed);

  /* The choice itself, from Display. */
  await openDisplay(page, "data-dag-calendar-show", "data-dag-calendar-show-menu");
  const choice = page.locator('[data-dag-calendar-layout="week"] [data-dag-calendar-layout-choice="hours"]');
  await page.locator('[data-dag-calendar-layout="week"] [data-dag-calendar-layout-choice="list"]').focus();
  await page.keyboard.press("Tab");
  await expect(choice).toBeFocused();
  await expect(choice).not.toHaveCSS("box-shadow", "none");
  await page.keyboard.press("Space");
  await expect(grid(page)).toBeVisible();
  await page.keyboard.press("Escape");

  const wanted = [
    `[data-dag-cal-day-open="${TODAY}"]`,
    `[data-dag-cal-hrs-strip] [data-dag-cal-item="${trip}"]`,
    `[data-dag-cal-hrs-column] [data-dag-cal-item="${timed}"]`,
  ];
  await page.locator('[data-dag-cal-day-open="2037-05-11"]').focus();
  const seen = new Set<string>();
  for (let i = 0; i < 40 && seen.size < wanted.length; i++) {
    await page.keyboard.press("Tab");
    for (const selector of wanted) {
      const at = page.locator(selector);
      if (!(await at.evaluate((el) => el === document.activeElement))) continue;
      await expect(at, `${selector} shows a ring`).not.toHaveCSS("box-shadow", "none");
      seen.add(selector);
    }
  }
  expect([...seen]).toEqual(wanted);
  /* Enter on the row opens its card, with the focus on *Open*; Enter again opens the page. */
  await page.keyboard.press("Enter");
  await expect(card(page)).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-dag-note-view]")).toBeVisible();
});

test("on a phone a week in hours is one day in hours, picked from the week's days", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await inHours(page);
  const here = event("here", "Design review", TODAY, "09:30", "10:30");
  const next = event("next", "Dinner with Sam", "2037-05-14", "19:30", "21:00");
  await calendar(page, WEEK, here);
  const days = page.locator("[data-dag-cal-hrs-pick]");
  await expect(days).toHaveCount(7);
  await expect(page.locator("[data-dag-cal-hrs-column]")).toHaveCount(1);
  await expect(page.locator(`[data-dag-cal-hrs-pick="${TODAY}"]`)).toHaveAttribute("aria-pressed", "true");
  for (const box of await days.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height)))
    expect(box).toBeGreaterThanOrEqual(44);
  await page.locator('[data-dag-cal-hrs-pick="2037-05-14"]').click();
  await expect(item(page, next)).toBeVisible();
  await expect(item(page, here)).toHaveCount(0);
  /* The one day's own hours, and still the week. */
  await expect(grid(page)).toHaveAttribute("data-dag-cal-hrs-to", "21");
  await expect(page.locator("[data-dag-calendar]")).toHaveAttribute("data-dag-calendar", "week");
  expect(await scrolling(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

/* Making an event in Hours (#746): a drag over empty hours, or `N`. */
const newRow = (page: Page): Locator => page.locator("[data-dag-cal-add]");
const rowWords = (page: Page): Locator => page.locator("[data-dag-cal-add-words]");
const made = (leaf: string): string => {
  const at = path.join(dir, `${leaf}.md`);
  return fs.existsSync(at) ? fs.readFileSync(at, "utf8") : "";
};

/** A point down a day's column, at an hour of the 09:00 to 18:00 a week with no event draws. */
async function hourIn(page: Page, day: string, hour: number): Promise<{ x: number; y: number }> {
  const box = (await page.locator(`[data-dag-cal-hrs-column="${day}"]`).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + ((hour - 9) / 9) * box.height };
}

test("a drag from 14:00 to 15:30 opens the row with that time in it, and Enter makes it", { tag: "@smoke" }, async ({ page }) => {
  await inHours(page);
  await calendar(page, WEEK);
  const day = "2037-05-15";
  const [from, to] = [await hourIn(page, day, 14), await hourIn(page, day, 15.5)];

  /* Escape while it is drawn leaves nothing. */
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await expect(page.locator("[data-dag-cal-hrs-drawing]")).toHaveText("14:00 – 15:30");
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-dag-cal-hrs-drawing]")).toHaveCount(0);
  await page.mouse.up();
  await expect(newRow(page)).toHaveCount(0);

  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
  await expect(newRow(page)).toHaveAttribute("data-dag-cal-add", day);
  await expect(newRow(page)).toHaveAttribute("data-dag-cal-add-at", "hours");
  await expect(rowWords(page)).toBeFocused();
  await expect(rowWords(page)).toHaveValue("14:00-15:30 ");
  expect(Math.abs((await newRow(page).boundingBox())!.y - from.y)).toBeLessThan(2);
  expect(await scrolling(page)).toEqual([]);
  await page.keyboard.type("Review");
  await page.keyboard.press("Enter");
  await expect(item(page, `${folder}/Review`)).toBeFocused();
  await expect(newRow(page)).toHaveCount(0);
  expect(made("Review")).toContain("start: 2037-05-15T14:00+00:00\nend: 2037-05-15T15:30+00:00\n");
});

test("a press on empty hours opens the row at that quarter; N and the strip open one with no time", async ({ page }) => {
  await inHours(page);
  await calendar(page, DAY);
  const at = await hourIn(page, TODAY, 10.4);
  await page.mouse.click(at.x, at.y);
  await expect(rowWords(page)).toBeFocused();
  await expect(rowWords(page)).toHaveValue("10:15 ");
  await page.keyboard.press("Escape");
  await expect(newRow(page)).toHaveCount(0);

  await page.keyboard.press("n");
  await expect(newRow(page)).toHaveAttribute("data-dag-cal-add-at", "strip");
  await expect(rowWords(page)).toBeFocused();
  await page.keyboard.type("Pay the rent");
  await page.keyboard.press("Enter");
  await expect(item(page, `${folder}/Pay the rent`)).toBeFocused();
  expect(made("Pay the rent")).toContain("start: 2037-05-13\n");

  await calendar(page, WEEK, `${folder}/Pay the rent`);
  await page.locator('[data-dag-cal-hrs-cell="2037-05-15"]').click({ position: { x: 20, y: 4 } });
  await expect(newRow(page)).toHaveAttribute("data-dag-cal-add", "2037-05-15");
  await expect(newRow(page)).toHaveAttribute("data-dag-cal-add-at", "strip");
  await page.keyboard.press("Escape");
  expect(await scrolling(page)).toEqual([]);
});

test("another calendar's event is dashed in the grid and the strip, over or not", async ({ page }, info) => {
  await inHours(page);
  outside = `e2e hours ${info.testId}`;
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "BEGIN:VEVENT",
    "UID:early@e2e-hours",
    "SUMMARY:Early standup",
    "DTSTART:20370513T090000Z",
    "DTEND:20370513T091500Z",
    "END:VEVENT",
    "BEGIN:VEVENT",
    "UID:day@e2e-hours",
    "SUMMARY:Public holiday",
    "DTSTART;VALUE=DATE:20370514",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
  const added = await page.request.post("/api/calendars/add", { data: { name: outside, text: ics } });
  expect(added.ok(), await added.text()).toBe(true);
  /* No project: an outside event is in none. */
  await page.goto(`/?${WEEK}`);
  const mine = (text: string) => page.locator(`[data-dag-cal-hrs] [data-outside][title*="From ${outside}"]`, { hasText: text });
  const early = mine("Early standup");
  await expect(early).toHaveAttribute("data-over", "", { timeout: 15_000 });
  for (const side of ["top", "left"]) await expect(early).toHaveCSS(`border-${side}-style`, "dashed");
  await expect(mine("Public holiday")).toHaveCSS("border-top-style", "dashed");
  await early.focus();
  await expect(early).toBeFocused();
});
