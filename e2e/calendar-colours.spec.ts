import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { BOARDS } from "./boards";
import { auditContrast } from "./contrast";
import { expect, test, type Locator, type Page } from "./fixture";
import { openDisplay } from "./header";
import { css, heavy, huesUnder, marksWear, THEMES, token, wears } from "./roles";

/**
 * **Colour on the calendar** (#748, decisions C6.0 and C6.1 of the design refresh; the table is
 * DESIGN.md's *The calendar's surfaces*): only what is overdue has a hue beside the accent, an event
 * and the calendar it came from are told by shape, and each surface wears the same role in every
 * theme. Read from computed styles against the theme's own `--dag-color-*`, so it holds in all four,
 * and the two Neutrals read as the two Papers state for state. The text of each range is measured
 * against 4.5:1.
 *
 * **Every test is in a vault of its own** (`task-colours.spec.ts`'s way), in the week of Monday 8
 * August 2039, which no other spec draws, with the clock pinned to Wednesday at noon and the zone to
 * UTC. The other calendar is the machine's, not a vault's, so it is added under the test's own name
 * and removed after, and **the tests here run one after another**: two at once would each draw the
 * other's, and a month's day holds three lines.
 */

test.describe.configure({ mode: "default" });
test.use({ timezoneId: "UTC", viewport: { width: 1600, height: 900 } });

const TODAY = "2039-08-10";
const WEEK = "2039-W32";

const task = (title: string, lines: string[]) => `---\ntitle: "${title}"\nkind: task\n${lines.join("\n")}\n---\n`;
const event = (title: string, start: string, end: string) =>
  `---\ntitle: "${title}"\nkind: event\nstart: ${start}\nend: ${end}\n---\n`;

const FILES: Record<string, string> = {
  late: task("Fix the export", ["state: todo", "due: 2039-08-09"]),
  due: task("Renew the domain", ["state: todo", "due: 2039-08-11"]),
  noday: task("Reply to feedback", ["state: todo", `week: ${WEEK}`]),
  pick: task("Interview customers", ["state: in-progress", `week: ${WEEK}`, `day: ${TODAY}`]),
  done: task("Book the room", ["state: done", `week: ${WEEK}`, `day: ${TODAY}`]),
  early: event("Standup", `${TODAY}T09:00Z`, `${TODAY}T10:00Z`),
  later: event("Design review", `${TODAY}T15:00Z`, `${TODAY}T16:00Z`),
  trip: event("Offsite", "2039-08-11", "2039-08-12"),
  gone: event("Retreat", "2039-08-08", "2039-08-09"),
};

const ics = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "BEGIN:VEVENT",
  "UID:call@e2e-calendar-colours",
  "SUMMARY:Customer call",
  "DTSTART:20390810T130000Z",
  "DTEND:20390810T140000Z",
  "END:VEVENT",
  "END:VCALENDAR",
  "",
].join("\r\n");

let id = "";
let outside = "";
let made: string[] = [];
let parents: string[] = [];
let problems: string[] = [];

test.beforeEach(({ page }, info) => {
  id = info.testId
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .slice(-10);
  outside = `e2e colours ${info.testId}`;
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
  const listed = (await (await page.request.get("/api/calendars")).json()) as { calendars: { id: string; name: string }[] };
  for (const c of listed.calendars.filter((c) => c.name === outside))
    await page.request.post("/api/calendars/remove", { data: { id: c.id } });
  for (const v of made) await page.request.post("/api/vaults/close", { data: { id: v, forget: true } }).catch(() => undefined);
  /* Only the temp folders this test made, each named in full. */
  for (const p of parents)
    if (p.startsWith(os.tmpdir()) && p.length > os.tmpdir().length + 1) fs.rmSync(p, { recursive: true, force: true });
  expect(problems, "console output").toEqual([]);
});

/** A vault of the test's own holding {@link FILES}, with the suite's put back as the one `/` opens, and the other calendar. */
async function vault(page: Page): Promise<string> {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-e2e-calcolour-"));
  parents.push(parent);
  const r = await page.request.post("/api/vaults/create", { data: { parent, name: `calcolour${id}` } });
  expect(r.ok(), await r.text()).toBe(true);
  const v = ((await r.json()) as { vault: { id: string; path: string } }).vault;
  made.push(v.id);
  for (const [name, text] of Object.entries(FILES)) fs.writeFileSync(path.join(v.path, `${name}.md`), text);
  await page.request.post("/api/vaults/open", { data: { path: BOARDS } });
  const added = await page.request.post("/api/calendars/add", { data: { name: outside, text: ics } });
  expect(added.ok(), await added.text()).toBe(true);
  await page.clock.setFixedTime(new Date(`${TODAY}T12:00:00Z`));
  return v.id;
}

async function go(page: Page, ws: string, theme: string, query: string): Promise<void> {
  await page.goto(`/?vault=${ws}&theme=${theme}&${query}`);
  await expect(page.locator("[data-dag-calendar]")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
  await page.evaluate(() => document.fonts.ready);
}

const item = (page: Page, name: string): Locator => page.locator(`[data-dag-calendar] [data-dag-cal-item="${name}"]`);
/** The other calendar's event, this test's own by what its words say. */
const theirs = (page: Page): Locator => page.locator(`[data-dag-calendar] [data-outside][title*="From ${outside}"]`);

/** Nothing on the page has a hue at rest but the word *Overdue*; the accent is ink in the Neutrals. */
async function onlyOverdue(page: Page, theme: string): Promise<void> {
  if (!theme.startsWith("paper")) return;
  const hues = await huesUnder(page, ".dag-calendar");
  expect(hues.length).toBeGreaterThan(0);
  expect(hues.filter((h) => !(h.startsWith("dangerText: ") && h.endsWith(" Overdue")))).toEqual([]);
}

/** The text of the page against 4.5:1. */
async function readable(page: Page): Promise<void> {
  const rest = await auditContrast(page, ".dag-calendar");
  expect(rest.text).toBeGreaterThan(5);
  expect(rest.failures).toEqual([]);
}

/** A disc: round, filled with the ink, its figures the paper. */
async function disc(page: Page, at: Locator): Promise<void> {
  await wears(page, at, "background-color", "ink");
  await wears(page, at, "color", "paper");
  const box = (await at.boundingBox())!;
  expect(box.width).toBeCloseTo(box.height, 0);
}

for (const theme of THEMES) {
  test(`a week as a list reads the table's roles, and only Overdue has a hue · ${theme}`, async ({ page }) => {
    const ws = await vault(page);
    await go(page, ws, theme, `calendar=week&date=${TODAY}`);
    await expect(page.locator('[data-dag-cal-list="columns"]')).toBeVisible();
    await expect(theirs(page)).toBeVisible({ timeout: 15_000 });
    await page.mouse.move(0, 0);

    /* The surfaces: the page, the side, today's column, and the one strong shape. */
    await wears(page, page.locator(".dag-calendar"), "background-color", "paper");
    await wears(page, page.locator(".dag-calside"), "background-color", "paper100");
    const today = page.locator(`.dag-cal-list__day[data-dag-cal-day="${TODAY}"]`);
    await wears(page, today, "background-color", "paper100");
    await disc(page, today.locator(".dag-cal-list__n"));
    const create = page.locator("[data-dag-calendar-make]");
    await wears(page, create, "background-color", "accent");
    await wears(page, create, "color", "card");
    await wears(page, page.locator(".dag-cal-going__fill"), "background-color", "slate");

    /* What is over is quiet, what is to come is ink; a task's mark wears its state's hue (#1152). */
    await wears(page, item(page, "early"), "color", "slate");
    await wears(page, item(page, "later"), "color", "ink");
    await marksWear(page, page.locator(".dag-calendar .dag-task-glyph"));

    /* A mark is outlined; another calendar's is dashed and quiet, with no hue of its own. */
    await wears(page, item(page, "due").first(), "border-top-color", "outline");
    await wears(page, theirs(page), "color", "slate");
    await wears(page, theirs(page), "border-left-color", "outline");
    expect(await css(theirs(page), "border-left-style")).toBe("dashed");

    /* Overdue: the word, heavy, in the one hue. */
    const overdue = item(page, "late").locator("[data-overdue]");
    await expect(overdue).toHaveText("Overdue");
    await wears(page, overdue, "color", "dangerText");
    await heavy(overdue);

    await onlyOverdue(page, theme);
    await readable(page);

    /* The row under the pointer on the side, and the row the keys are on. */
    const side = page.locator('[data-dag-cal-side-task="noday"]');
    await side.hover();
    await wears(page, side, "background-color", "paper200");
    await side.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(side).toBeFocused();
    expect(await css(side, "box-shadow")).toContain(await token(page, "accent"));

    /* Days a drag marks, today among them: the tint and the accent's outline. Letting go asks for an event as a row. */
    const room = (await today.boundingBox())!;
    const next = (await page.locator('.dag-cal-list__day[data-dag-cal-day="2039-08-11"]').boundingBox())!;
    await page.mouse.move(room.x + room.width / 2, room.y + room.height - 40);
    await page.mouse.down();
    await page.mouse.move(next.x + next.width / 2, next.y + next.height - 40, { steps: 6 });
    const picked = page.locator(".dag-cal-list__day[data-dag-cal-picked]");
    await expect(picked).toHaveCount(2);
    await wears(page, picked, "background-color", "accentSoft");
    await wears(page, today.locator(".dag-cal-list__head"), "background-color", "accentSoft");
    for (const day of await picked.all()) expect(await css(day, "box-shadow")).toContain(await token(page, "accent"));
    await page.mouse.up();

    /* The row a drag asks for: a field on the card with the accent's border and ring, and what it reads back quiet. */
    const words = page.locator("[data-dag-cal-add-words]");
    await expect(words).toBeFocused();
    await wears(page, words, "background-color", "card");
    await wears(page, words, "border-top-color", "accent");
    await wears(page, words, "color", "ink");
    expect(await css(words, "box-shadow")).toContain(await token(page, "accent"));
    await wears(page, page.locator("[data-dag-cal-add-reads]"), "color", "slate");
    await page.keyboard.press("Escape");
    await expect(page.locator("[data-dag-cal-add]")).toHaveCount(0);

    /* Display: a kind that is shown is ticked in ink. */
    await openDisplay(page, "data-dag-calendar-show", "data-dag-calendar-show-menu");
    const tick = page.locator('[data-dag-calendar-kind="task"] .dag-calendar__tick');
    await wears(page, tick, "background-color", "ink");
    await wears(page, tick, "color", "card");
    await page.keyboard.press("Escape");

    /* The month to jump to: today ringed in ink, the range's days grey. */
    await go(page, ws, theme, "calendar=week&date=2039-08-08");
    await page.locator("[data-dag-calendar-title]").click();
    const ringed = page.locator(`[data-dag-cal-jump-day="${TODAY}"]`);
    await expect(ringed).toBeVisible();
    expect(await css(ringed, "box-shadow")).toContain(await token(page, "ink"));
    await page.mouse.move(0, 0);
    await wears(page, ringed, "background-color", "paper200");
  });

  test(`the same week in hours reads the same roles · ${theme}`, async ({ page }) => {
    /* Not on the blank page the test ends on, which has no storage. */
    await page.addInitScript(() => {
      if (location.protocol !== "about:") localStorage.setItem("dag:calendar-week-layout", "hours");
    });
    const ws = await vault(page);
    await go(page, ws, theme, `calendar=week&date=${TODAY}`);
    await expect(theirs(page)).toBeVisible({ timeout: 15_000 });
    await page.mouse.move(0, 0);

    /* An event of the vault: a grey block with a slate edge and ink words; over, lighter and quiet. */
    await wears(page, item(page, "later"), "background-color", "paper200");
    await wears(page, item(page, "later"), "border-left-color", "slate");
    await wears(page, item(page, "later"), "color", "ink");
    await wears(page, item(page, "early"), "background-color", "paper100");
    await wears(page, item(page, "early"), "color", "slate");
    await wears(page, theirs(page), "background-color", "paper");
    await wears(page, theirs(page), "border-top-color", "outline");
    expect(await css(theirs(page), "border-top-style")).toBe("dashed");

    /* An event across days is a band; a mark is outlined; Overdue is the hue. */
    await wears(page, item(page, "trip"), "background-color", "paper200");
    expect(await css(item(page, "trip"), "border-top-color")).toBe("rgba(0, 0, 0, 0)");
    await wears(page, item(page, "gone"), "background-color", "paper100");
    await wears(page, item(page, "due"), "border-top-color", "outline");
    const overdue = item(page, "late").locator("[data-overdue]");
    await wears(page, overdue, "color", "dangerText");
    await heavy(overdue);

    /* Today's disc and the line of now: where you are is grey. */
    await disc(page, page.locator(`.dag-cal-hrs__head [data-today] .dag-cal-hrs__n`));
    await wears(page, page.locator("[data-dag-cal-hrs-now]"), "background-color", "ink");

    await onlyOverdue(page, theme);
    await readable(page);
  });

  test(`a month and a phone's month read the same roles · ${theme}`, async ({ page }) => {
    const ws = await vault(page);
    await go(page, ws, theme, `calendar=month&date=${TODAY}`);
    await expect(theirs(page)).toBeVisible({ timeout: 15_000 });
    await page.mouse.move(0, 0);

    await wears(page, page.locator(".dag-cal-week__cell"), "background-color", "paper100");
    await wears(page, page.locator(".dag-cal-weekof .dag-cal-going__fill"), "background-color", "slate");
    await disc(page, page.locator(`[data-dag-cal-day="${TODAY}"] .dag-cal-day__num`));
    await wears(page, item(page, "trip"), "background-color", "paper200");
    await wears(page, item(page, "due"), "border-top-color", "outline");
    await wears(page, theirs(page), "border-top-color", "outline");
    const overdue = item(page, "late").locator('[data-dag-cal-word="overdue"]');
    await wears(page, overdue, "color", "dangerText");
    await heavy(overdue);
    await onlyOverdue(page, theme);
    await readable(page);

    /* A day an event is dragged onto; Escape puts it back, so nothing is written. */
    const from = (await item(page, "later").boundingBox())!;
    const to = (await page.locator('[data-dag-cal-day="2039-08-19"]').boundingBox())!;
    await page.mouse.move(from.x + 12, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + to.height - 12, { steps: 8 });
    const picked = page.locator(".dag-cal-day[data-dag-cal-picked]");
    await expect(picked).toHaveCount(1);
    await wears(page, picked, "background-color", "accentSoft");
    expect(await css(picked, "box-shadow")).toContain(await token(page, "accent"));
    await page.keyboard.press("Escape");
    await expect(picked).toHaveCount(0);
    await page.mouse.up();

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator("[data-dag-cal-dots]")).toBeVisible();
    await page.mouse.move(0, 0);
    await disc(page, page.locator(`.dag-cal-dots__day[data-today] .dag-cal-dots__num`));
    await page.locator('.dag-cal-dots__day[data-dag-cal-day="2039-08-09"]').click();
    const said = item(page, "late").locator('[data-dag-cal-word="overdue"]');
    await wears(page, said, "color", "dangerText");
    await onlyOverdue(page, theme);
    await readable(page);
  });
}
