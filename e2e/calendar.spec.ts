import fs from "node:fs";
import path from "node:path";

import { weekHolding } from "../src/note/week";
import { BOARDS } from "./boards";
import { pickDay, pressToOpen, typeTime } from "./card";
import { lineCard, lineWord } from "./fileline";
import { expect, test, type Page } from "./fixture";
import { openDisplay } from "./header";
import { frontTitle, pageMore, toggleDetails } from "./more";
import { newFile, openSettings, openSidebar } from "./sidebar";

/** Open the calendar's Display card — the kinds, the project and the tag — unless it is open. */
async function showMenu(page: import("@playwright/test").Page): Promise<void> {
  await openDisplay(page, "data-dag-calendar-show", "data-dag-calendar-show-menu");
}

/**
 * The calendar. Tasks, events and notes on one timeline, and an event
 * is a note with a `start:`: so every check that makes or changes one reads the **file**.
 *
 * Each test works inside a project of its own — a `kind: project` note called by the test's id, and
 * every note the test writes naming it in a `project:` line (#719) — and opens the calendar filtered
 * to that project. The suite runs eight wide over one `boards/`, and every note any other test makes
 * lands on today as a note: the filter is what lets a test see only its own. The events and tasks sit
 * in March 2031, far from anybody else's today.
 */

let folder = "";
let dir = "";
let called = "";
let problems: string[] = [];

test.beforeEach(({ page }, info) => {
  folder = `e2e-cal-${info.testId}`;
  dir = path.join(BOARDS, folder);
  called = `Calendar check ${info.testId}`;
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

const file = (leaf: string) => path.join(dir, `${leaf}.note.md`);
/* A note a test writes is `.note.md`; one the app makes is `.md` (decision 7) and is called its title (decision 14). */
const read = (leaf: string) => {
  for (const f of [path.join(dir, `${leaf}.md`), file(leaf)]) if (fs.existsSync(f)) return fs.readFileSync(f, "utf8");
  return "";
};

/** A note in this test's project: its `project:` line names it, as a note anywhere may. */
function write(leaf: string, title: string, lines: string[] = [], body = "What it is about.\n"): string {
  return plain(leaf, title, [`project: ${called}`, ...lines], body);
}

/** A note as given, in no project. */
function plain(leaf: string, title: string, lines: string[] = [], body = "What it is about.\n"): string {
  fs.writeFileSync(file(leaf), `---\ntitle: ${JSON.stringify(title)}\n${lines.map((l) => `${l}\n`).join("")}---\n${body}`);
  return `${folder}/${leaf}`;
}

/** This test's project: a note that says `kind: project`, called by the test's id. */
const project = () => plain("project", called, ["kind: project", "state: active"]);

/** A file the calendar made in this test's project, whole: its `lines`, the project's, an id, then `body`. */
const joined = (lines: string, body = ""): RegExp =>
  new RegExp(`^---\\n${lines}project: ${called}\\nid: [0-9a-z]{10}\\n---\\n${body}$`);

/** Today here, as a `start:` or a `due:` is written. */
const today = (): string => {
  const at = new Date();
  return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`;
};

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

/** Make this test's project and open the calendar filtered to it. */
async function calendar(page: Page, query: string, expectItem?: string) {
  const id = await idOf(page, project());
  await page.goto(`/?project=${id}&${query}`);
  /* The page's first paint waits for its fonts, so a cold dev server on a loaded machine can take
     longer than Playwright's five seconds — the items below already allow fifteen. */
  await expect(page.locator("[data-dag-calendar]")).toBeVisible({ timeout: 15_000 });
  if (expectItem) await expect(page.locator(`[data-dag-cal-item="${expectItem}"]`).first()).toBeVisible({ timeout: 15_000 });
}

test("a month draws each thing on its days, and a click opens it", { tag: "@smoke" }, async ({ page }) => {
  const trip = write("trip", "Conference", ["start: 2031-03-12", "end: 2031-03-14"]);
  const talk = write("talk", "Keynote", ["start: 2031-03-13T09:00Z", "end: 2031-03-13T10:00Z"]);
  const ship = write("ship", "Ship it", ["kind: task", "state: in-progress", "start: 2031-03-10", "due: 2031-03-11"]);
  const done = write("done", "Old thing", ["kind: task", "state: done", "due: 2031-03-17"]);
  await calendar(page, "calendar=month&date=2031-03-15", trip);

  await expect(page.locator("[data-dag-calendar-title]")).toHaveText("March 2031");
  /* The week starts on Monday unless the account says otherwise: 2031-03-01 is a Saturday. */
  await expect(page.locator("[data-dag-calendar]")).toHaveAttribute("data-dag-calendar-first", "2031-02-24");
  await expect(page.locator(".dag-cal-names__day").first()).toHaveText("Mon");

  /* A span is one bar across the days it covers, in the week row they are in. */
  const bar = page.locator(`[data-dag-cal-item="${trip}"]`);
  await expect(bar).toHaveCount(1);
  await expect(bar).toHaveCSS("grid-column-end", "span 3");
  await expect(page.locator(`[data-dag-cal-item="${ship}"]`)).toHaveCSS("grid-column-end", "span 2");
  /* A timed event says its hour; a done task is said by its mark, and its name is not struck through. */
  await expect(page.locator(`[data-dag-cal-item="${talk}"] .dag-calendar__time`)).toBeVisible();
  await expect(page.locator(`[data-dag-cal-item="${done}"]`)).toHaveAttribute("data-done", "");
  await expect(page.locator(`[data-dag-cal-item="${done}"] .dag-calendar__name`)).toHaveCSS("text-decoration-line", "none");

  /* A press opens the thing's card beside it (#745); *Open* opens its page. */
  await pressToOpen(page, bar);
  await expect.poll(() => new URL(page.url()).searchParams.get("note")).toBe(trip);
  await expect(lineWord(page, "when")).toBeVisible({ timeout: 15_000 });
});

test("a note is on the day it was made, and each kind switches off at once and stays off", async ({ page }) => {
  const idea = write("idea", "An idea");
  const event = write("event", "Lunch", [`start: ${today()}`]);
  await calendar(page, "calendar=week", event);
  /* The notes made on a day are behind their count (#742). */
  const count = page.locator("[data-dag-cal-list] [data-today] [data-dag-cal-notes]");
  await expect(count).toHaveText("1 note made", { timeout: 15_000 });
  await count.click();
  await expect(page.locator(`[data-dag-cal-item="${idea}"]`)).toHaveAttribute("data-kind", "note");

  /* The three kinds are behind Display, with the project and the tag, on the page header (#668). */
  await showMenu(page);
  await page.locator('[data-dag-calendar-kind="note"]').click();
  await expect(page.locator('[data-dag-calendar-kind="note"]')).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator(`[data-dag-cal-item="${idea}"]`)).toHaveCount(0);
  await expect(page.locator(`[data-dag-cal-item="${event}"]`)).toBeVisible();

  /* Remembered — the account's, through the preferences the sync carries. */
  await page.reload();
  await expect(page.locator(`[data-dag-cal-item="${event}"]`)).toBeVisible({ timeout: 15_000 });
  await expect(page.locator(`[data-dag-cal-item="${idea}"]`)).toHaveCount(0);
  /* And Display says, as a number, what it holds back: the kind, and the project the test is in. */
  await expect(page.locator("[data-dag-calendar-show]")).toHaveAccessibleName("Display, 2 on");
  await showMenu(page);
  await page.locator('[data-dag-calendar-kind="note"]').click();
  await page.keyboard.press("Escape");
  await count.click();
  await expect(page.locator(`[data-dag-cal-item="${idea}"]`)).toBeVisible();
});

test("the week starts on the day Settings says, Monday until then", async ({ page }) => {
  write("x", "Something", ["start: 2031-03-12"]);
  await calendar(page, "calendar=week&date=2031-03-12");
  await expect(page.locator("[data-dag-calendar]")).toHaveAttribute("data-dag-calendar-first", "2031-03-10");
  /* The month the range opens starts its weeks on the same day: March 2031 opens on Saturday the 1st,
     so the grid starts on Monday the 24th of February — Sunday the 23rd once Settings says Sunday. */
  await page.locator("[data-dag-calendar-title]").click();
  await expect(page.locator("[data-dag-cal-jump-day]").first()).toHaveAttribute("data-dag-cal-jump-day", "2031-02-24");
  await expect(page.locator(".dag-cal-jump__name").first()).toHaveText("Mo");
  await page.keyboard.press("Escape");
  await openSettings(page, "calendar");
  await page.locator("[data-dag-setting-week-start]").selectOption("0");
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-dag-calendar]")).toHaveAttribute("data-dag-calendar-first", "2031-03-09");
  await expect(page.locator(".dag-cal-list__weekday").first()).toHaveText("Sun");
  await page.locator("[data-dag-calendar-title]").click();
  await expect(page.locator("[data-dag-cal-jump-day]").first()).toHaveAttribute("data-dag-cal-jump-day", "2031-02-23");
  await expect(page.locator(".dag-cal-jump__name").first()).toHaveText("Su");
  await page.keyboard.press("Escape");
  /* And back, so the next test to run in this browser profile starts on Monday. */
  await openSettings(page, "calendar");
  await page.locator("[data-dag-setting-week-start]").selectOption("1");
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-dag-calendar]")).toHaveAttribute("data-dag-calendar-first", "2031-03-10");
});

test("the range's words open a month that marks the range, and a day there takes the page to it", async ({ page }) => {
  const trip = write("trip", "Conference", ["start: 2031-03-12"]);
  await calendar(page, "calendar=week&date=2031-03-12", trip);

  /* The range is the header's title (C3.0): a week is its first and last days. The small month is gone. */
  const title = page.locator("[data-dag-calendar-title]");
  await expect(title).toHaveText("10 Mar to 16 Mar 2031");
  await expect(title).toHaveAttribute("aria-haspopup", "dialog");
  await expect(page.locator("[data-dag-cal-mini]")).toHaveCount(0);

  await title.click();
  const month = page.locator("[data-dag-cal-jump]");
  await expect(month).toHaveAttribute("data-dag-cal-jump", "2031-03");
  await expect(page.locator("[data-dag-cal-jump-title]")).toHaveText("March 2031");
  /* Whole weeks, Monday first: March 2031 begins on a Saturday and ends on a Monday. */
  await expect(month.locator("[data-dag-cal-jump-day]")).toHaveCount(42);
  await expect(month.locator("[data-dag-cal-jump-day]").first()).toHaveAttribute("data-dag-cal-jump-day", "2031-02-24");
  await expect(month.locator(".dag-cal-jump__name")).toHaveText(["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]);
  /* The range's days are marked, and the focus starts on the day the page is on. */
  for (const day of ["2031-03-10", "2031-03-12", "2031-03-16"])
    await expect(month.locator(`[data-dag-cal-jump-day="${day}"]`)).toHaveAttribute("data-in-view", "");
  await expect(month.locator('[data-dag-cal-jump-day="2031-03-17"]')).not.toHaveAttribute("data-in-view", "");
  await expect(month.locator('[data-dag-cal-jump-day="2031-03-12"]')).toBeFocused();

  /* Its arrows move the month alone: the page and the address stay where they were. */
  const url = page.url();
  await page.locator("[data-dag-cal-jump-next]").click();
  await expect(month).toHaveAttribute("data-dag-cal-jump", "2031-04");
  await page.locator("[data-dag-cal-jump-prev]").click();
  await page.locator("[data-dag-cal-jump-prev]").click();
  await expect(month).toHaveAttribute("data-dag-cal-jump", "2031-02");
  expect(page.url()).toBe(url);

  /* Escape shuts it and gives the focus back to the words. */
  await page.keyboard.press("Escape");
  await expect(month).toHaveCount(0);
  await expect(title).toBeFocused();

  /* From the keyboard: Enter opens it, the arrows walk the days, Enter takes the page there. */
  await page.keyboard.press("Enter");
  await expect(month.locator('[data-dag-cal-jump-day="2031-03-12"]')).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(month.locator('[data-dag-cal-jump-day="2031-03-26"]')).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(month).toHaveCount(0);
  await expect(page.locator("[data-dag-calendar]")).toHaveAttribute("data-dag-calendar-first", "2031-03-24");
  expect(new URL(page.url()).searchParams.get("date")).toBe("2031-03-26");
  await expect(title).toHaveText("24 Mar to 30 Mar 2031");
});

test("today is marked in the month the range opens, and Today brings the page back to it", async ({ page }) => {
  write("anchor", "Anchor", [`start: ${today()}`]);
  await calendar(page, "calendar=week&date=2031-03-12");
  await page.locator("[data-dag-calendar-today]").click();
  await expect(page.locator(`[data-dag-cal-item="${folder}/anchor"]`).first()).toBeVisible({ timeout: 15_000 });
  expect(new URL(page.url()).searchParams.get("date")).toBeNull();

  await page.locator("[data-dag-calendar-title]").click();
  const marked = page.locator(`[data-dag-cal-jump-day="${today()}"]`);
  await expect(marked).toHaveAttribute("data-today", "");
  await expect(marked).toHaveAttribute("aria-current", "date");
  await expect(marked).toHaveAttribute("data-in-view", "");
  await expect(marked).toHaveAccessibleName(/, today$/);
});

test("times are shown and written in the time zone Settings says", async ({ page }) => {
  const talk = write("talk", "Keynote", ["start: 2031-03-13T09:00Z", "end: 2031-03-13T10:00Z"]);
  await page.goto(`/?note=${encodeURIComponent(talk)}`);
  await expect(lineWord(page, "when")).toHaveAttribute("data-dag-fileline-when", "timed", { timeout: 15_000 });
  await openSettings(page, "calendar");
  await page.locator("[data-dag-setting-time-zone]").selectOption("Asia/Tokyo");
  await page.keyboard.press("Escape");
  /* 09:00 UTC is 18:00 in Tokyo, whatever zone the machine running this is in. */
  await expect(lineWord(page, "when")).toContainText("18:00");
  const card = await lineCard(page, "when");
  await expect(card.locator("[data-dag-eventbar-start-time]")).toHaveValue("18:00");
  await expect(card.locator("[data-dag-eventbar-zone]")).toHaveText("Times in GMT+9");
  await card.locator("[data-dag-eventbar-start-time]").fill("10:00");
  await card.locator("[data-dag-eventbar-start-time]").blur();
  await expect.poll(() => read("talk")).toContain("start: 2031-03-13T10:00+09:00");
  expect(read("talk")).toContain("end: 2031-03-13T11:00+09:00");
  /* And back to the browser's own, so the next test in this profile starts where it expects. */
  await openSettings(page, "calendar");
  await page.locator("[data-dag-setting-time-zone]").selectOption("");
  await page.keyboard.press("Escape");
});

test("an event's when opens a card whose names act on the control beside them, and a locked page refuses it", async ({
  page,
}) => {
  const talk = write("talk", "Keynote", ["start: 2031-03-12T09:00Z", "end: 2031-03-12T10:30Z"]);
  await page.goto(`/?note=${encodeURIComponent(talk)}`);
  const when = lineWord(page, "when");
  await expect(when).toHaveAttribute("data-dag-fileline-when", "timed", { timeout: 15_000 });

  /* The word is a control: the keyboard opens its card, and the focus goes to the card's first control.
     It is drawn refused while the text is read-only and the editor is still loading, and a refused
     button does not take the focus — `focus()` does not wait for it the way a click does (#985). */
  await expect(when).toBeEnabled();
  await page.keyboard.press("Shift");
  await when.focus();
  await expect(when).not.toHaveCSS("box-shadow", "none");
  await page.keyboard.press("Enter");
  const card = page.locator('[data-dag-fileline-card="when"]');
  await expect(card).toBeVisible();
  await expect(when).toHaveAttribute("aria-expanded", "true");

  const label = (name: string) => card.locator(`[data-dag-propline="${name}"] .dag-propline__name`);
  const allDay = card.locator("[data-dag-eventbar-allday]");
  const startDay = card.locator("[data-dag-eventbar-start-day]");
  const startTime = card.locator("[data-dag-eventbar-start-time]");
  const endDay = card.locator("[data-dag-eventbar-end-day]");
  const endTime = card.locator("[data-dag-eventbar-end-time]");
  await expect(allDay).toBeFocused();

  /* The visible name names each control for a screen reader too. */
  await expect(startDay).toHaveAccessibleName(/^Starts/);
  await expect(startTime).toHaveAccessibleName("Starts");
  await expect(endDay).toHaveAccessibleName(/^Ends/);
  await expect(endTime).toHaveAccessibleName("Ends");

  /* A name is a pointer to its control: a day's opens the date menu, a time's takes the focus. */
  await label("start").click();
  const menu = page.locator("[data-dag-datepick-menu]");
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(startDay).toBeFocused();
  await label("end").click();
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(endDay).toBeFocused();
  /* The card is still open: Escape closed the menu first. */
  await expect(card).toBeVisible();

  /* All day acts on the switch, and the timed fields go away. */
  await expect(allDay).not.toBeChecked();
  await label("all-day").click();
  await expect(allDay).toBeChecked();
  await expect(when).toHaveAttribute("data-dag-fileline-when", "all-day");
  await expect(startTime).toHaveCount(0);

  /* Escape shuts the card and gives the focus back to the word. */
  await page.keyboard.press("Escape");
  await expect(card).toHaveCount(0);
  await expect(when).toBeFocused();

  /* Locked: the word stays, refused, and a press opens nothing and changes nothing. */
  await expect.poll(() => read("talk")).not.toContain("end:");
  await page.evaluate(() => localStorage.setItem("dag:locked", "1"));
  await page.reload();
  await expect(when).toHaveAttribute("data-dag-fileline-when", "all-day", { timeout: 15_000 });
  await expect(when).toBeDisabled();
  await when.click({ force: true });
  await expect(card).toHaveCount(0);
});

test("a day is one day, and its arrows move a day at a time", async ({ page }) => {
  const talk = write("talk", "Keynote", ["start: 2031-03-13T09:00Z", "end: 2031-03-13T10:30Z"]);
  await calendar(page, "calendar=day&date=2031-03-13", talk);
  await expect(page.locator("[data-dag-cal-list] [data-dag-cal-day]")).toHaveCount(1);
  await expect(page.locator("[data-dag-calendar]")).toHaveAttribute("data-dag-calendar-first", "2031-03-13");
  await expect(page.locator("[data-dag-calendar]")).toHaveAttribute("data-dag-calendar-last", "2031-03-13");
  await expect(page.locator("[data-dag-calendar-title]")).toHaveText("Thu 13 Mar 2031");
  await expect(page.locator(`[data-dag-cal-day="2031-03-13"] [data-dag-cal-item="${talk}"]`)).toBeVisible();

  await page.locator("[data-dag-calendar-next]").click();
  await expect(page.locator("[data-dag-calendar]")).toHaveAttribute("data-dag-calendar-first", "2031-03-14");
  await expect(page.locator("[data-dag-calendar-title]")).toHaveText("Fri 14 Mar 2031");
  await page.locator("[data-dag-calendar-prev]").click();
  await page.locator("[data-dag-calendar-prev]").click();
  await expect(page.locator("[data-dag-calendar]")).toHaveAttribute("data-dag-calendar-first", "2031-03-12");
  /* A month's day number opens that day. */
  await page.locator('[data-dag-calendar-view="month"]').click();
  await page.locator('[data-dag-cal-day-open="2031-03-20"]').click();
  await expect(page.locator("[data-dag-calendar]")).toHaveAttribute("data-dag-calendar", "day");
  await expect(page.locator("[data-dag-calendar]")).toHaveAttribute("data-dag-calendar-first", "2031-03-20");
});

/* An event is made as a row to type in (#746, C5.2). */
const newRow = (page: Page) => page.locator("[data-dag-cal-add]");
const rowWords = (page: Page) => page.locator("[data-dag-cal-add-words]");
const readsAs = (page: Page) => page.locator("[data-dag-cal-add-reads]");
const made = (page: Page, leaf: string) => page.locator(`[data-dag-calendar] [data-dag-cal-item="${folder}/${leaf}"]`);

/** The row, on `day`, with the caret in it. */
async function rowOn(page: Page, day: string): Promise<void> {
  await expect(newRow(page)).toHaveAttribute("data-dag-cal-add", day);
  await expect(rowWords(page)).toBeFocused();
}

/** A press on the empty part of a day in a list. */
async function pressDay(page: Page, day: string): Promise<void> {
  const box = (await dayOfList(page, day).boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height - 20);
}

/** A week's list around Wednesday the 12th, with one event on Thursday. */
async function week(page: Page): Promise<string> {
  const anchor = write("anchor", "Anchor", ["start: 2031-03-13T09:00Z"]);
  await calendar(page, "calendar=week&date=2031-03-12", anchor);
  return anchor;
}

test("N on a day in hand opens a row there, and 16:30 Dentist and Enter make that event, in hand", {
  tag: ["@smoke", "@J-EVENTS"],
}, async ({ page }) => {
  const anchor = await week(page);
  await page.locator(`[data-dag-cal-item="${anchor}"]`).focus();
  await page.keyboard.press("n");
  await rowOn(page, "2031-03-13");
  await expect(rowWords(page)).not.toHaveCSS("box-shadow", "none");
  await expect(readsAs(page)).toHaveText("All day, or a time first");
  await page.keyboard.type("16:30 Dentist");
  await expect(readsAs(page)).toHaveText("16:30 – 17:30");
  await page.keyboard.press("Enter");

  await expect(made(page, "Dentist")).toBeFocused();
  await expect(made(page, "Dentist")).not.toHaveCSS("box-shadow", "none");
  await expect(newRow(page)).toHaveCount(0);
  expect(read("Dentist")).toMatch(
    joined("kind: event\\nstart: 2031-03-13T16:30[+-]\\d{2}:\\d{2}\\nend: 2031-03-13T17:30[+-]\\d{2}:\\d{2}\\n"),
  );
});

test("a time typed first is the event's, on the day pressed; 3 things to buy is a name, and all day", async ({ page }) => {
  await week(page);
  await pressDay(page, "2031-03-12");
  await rowOn(page, "2031-03-12");
  await rowWords(page).fill("9:00 Standup");
  await expect(readsAs(page)).toHaveText("09:00 – 10:00");
  await rowWords(page).press("Enter");
  await expect(made(page, "Standup")).toBeFocused();
  expect(read("Standup")).toMatch(
    joined("kind: event\\nstart: 2031-03-12T09:00[+-]\\d{2}:\\d{2}\\nend: 2031-03-12T10:00[+-]\\d{2}:\\d{2}\\n"),
  );

  await pressDay(page, "2031-03-12");
  await rowWords(page).fill("3 things to buy");
  await expect(readsAs(page)).toHaveText("All day");
  await rowWords(page).press("Enter");
  const row = made(page, "3 things to buy");
  await expect(row).toBeFocused();
  await expect(row).toHaveAttribute("data-dag-cal-mark", "");
  await expect(row.locator(".dag-cal-row__word")).toHaveText("All day");
  expect(read("3 things to buy")).toMatch(joined("kind: event\\nstart: 2031-03-12\\n"));
});

test("a create that did not land keeps the row and its words and says why in a toast, and Enter again makes it (#611, #983)", async ({
  page,
}) => {
  await week(page);
  await pressDay(page, "2031-03-12");
  await rowOn(page, "2031-03-12");
  await rowWords(page).fill("9:00 Launch");
  const create = (url: URL) => url.pathname === "/__board/create";
  /* The one form a create that did not land is said in (#665): the toast, with Try again. */
  const notMade = page.locator('[data-dag-caught-refused][role="alert"]');

  /* Refused in the server's words, and then no server at all. */
  await page.route(create, (route) => route.fulfill({ status: 400, json: { error: "That name is refused." } }));
  await rowWords(page).press("Enter");
  await expect(notMade).toHaveCount(1);
  await expect(notMade).toContainText("Not made: Launch. That name is refused.");
  await expect(notMade.locator("[data-dag-caught-retry]")).toBeVisible();
  await expect(rowWords(page)).toHaveValue("9:00 Launch");
  await expect(rowWords(page)).toBeFocused();
  await page.unroute(create);
  await page.route(create, (route) => route.abort("connectionrefused"));
  await rowWords(page).press("Enter");
  /* The second refusal takes the first's place: one toast, of the last try. */
  await expect(notMade).toHaveCount(1);
  await expect(notMade).toContainText("The server did not answer. Try again.");
  await rowOn(page, "2031-03-12");
  await expect(rowWords(page)).toHaveValue("9:00 Launch");
  expect(read("Launch")).toBe("");

  await page.unroute(create);
  await rowWords(page).press("Enter");
  await expect(made(page, "Launch")).toBeFocused();
  await expect(newRow(page)).toHaveCount(0);
  await expect(notMade).toHaveCount(0);
  expect(read("Launch")).toContain("start: 2031-03-12T09:00");
  /* Chromium prints each of the two failed requests in its own words. */
  problems = problems.filter((p) => !p.startsWith("Failed to load resource"));
});

test("a create refused after the range changed is still said, with its title and Try again, which makes it (#984)", {
  tag: ["@J-EVENTS"],
}, async ({ page }) => {
  await week(page);
  const cal = page.locator("[data-dag-calendar]");
  const first = await cal.getAttribute("data-dag-calendar-first");
  await pressDay(page, "2031-03-12");
  await rowOn(page, "2031-03-12");
  await rowWords(page).fill("9:00 Launch");
  const create = (url: URL) => url.pathname === "/__board/create";
  let answer = () => {};
  const held = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route(create, async (route) => {
    await held;
    await route.fulfill({ status: 400, json: { error: "That name is refused." } });
  });

  /* Enter, the next week before the server answers, and then the refusal. */
  await rowWords(page).press("Enter");
  await page.locator("[data-dag-calendar-next]").click();
  await expect(cal).not.toHaveAttribute("data-dag-calendar-first", first ?? "");
  await expect(newRow(page)).toHaveCount(0);
  answer();
  const notMade = page.locator('[data-dag-caught-refused][role="alert"]');
  await expect(notMade).toContainText("Not made: Launch. That name is refused.");
  expect(read("Launch")).toBe("");

  /* Try again makes the event as it was typed, on its own day, from the toast. */
  await page.unroute(create);
  await notMade.locator("[data-dag-caught-retry]").click();
  await expect(notMade).toHaveCount(0);
  await expect(page.locator(`[data-dag-caught-event="${folder}/Launch"]`)).toBeVisible();
  expect(read("Launch")).toContain("start: 2031-03-12T09:00");
  await page.locator("[data-dag-calendar-prev]").click();
  await expect(made(page, "Launch")).toBeVisible();
  problems = problems.filter((p) => !p.startsWith("Failed to load resource"));
});

test("a row left empty makes no file, Escape leaves nothing, and a row with a name stays", async ({ page }) => {
  await week(page);
  /* Nothing in hand and today elsewhere: the day the week is around. */
  await page.keyboard.press("n");
  await rowOn(page, "2031-03-12");
  await page.keyboard.press("Escape");
  await expect(newRow(page)).toHaveCount(0);

  /* A time and no name is still empty: Enter makes nothing, and leaving it closes it. */
  await pressDay(page, "2031-03-14");
  await rowWords(page).fill("16:30 ");
  await rowWords(page).press("Enter");
  await rowOn(page, "2031-03-14");
  await rowWords(page).blur();
  await expect(newRow(page)).toHaveCount(0);

  /* A name is kept when the focus leaves, and goes with the row to another day pressed. */
  await pressDay(page, "2031-03-14");
  await rowWords(page).fill("Not yet");
  await rowWords(page).blur();
  await expect(rowWords(page)).toHaveValue("Not yet");
  await pressDay(page, "2031-03-11");
  await rowOn(page, "2031-03-11");
  await expect(rowWords(page)).toHaveValue("Not yet");
  await page.keyboard.press("Escape");
  await expect(newRow(page)).toHaveCount(0);
  await expect(page.locator("[data-dag-calendar-new], [role=dialog]")).toHaveCount(0);
  expect(fs.readdirSync(dir).sort()).toEqual(["anchor.note.md", "project.note.md"]);
});

test("a click on a month's day opens a row on it, and a drag across days one over them", async ({ page }) => {
  write("anchor", "Anchor", ["start: 2031-03-03"]);
  await calendar(page, "calendar=month&date=2031-03-15", `${folder}/anchor`);
  const b = (await page.locator('.dag-cal-month [data-dag-cal-day="2031-03-19"]').boundingBox())!;
  await page.mouse.click(b.x + b.width / 2, b.y + b.height - 10);
  await rowOn(page, "2031-03-19");
  await page.keyboard.press("Escape");
  await expect(newRow(page)).toHaveCount(0);

  /* A drag across three days is three days. */
  const to = (await page.locator('.dag-cal-month [data-dag-cal-day="2031-03-21"]').boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height - 10);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height - 10, { steps: 6 });
  await page.mouse.up();
  await rowOn(page, "2031-03-19");
  await expect(newRow(page)).toHaveCSS("grid-column-end", "span 3");
  await expect(readsAs(page)).toContainText("to Fri, Mar 21");
  await page.keyboard.type("Retreat");
  await page.keyboard.press("Enter");
  await expect(made(page, "Retreat")).toBeFocused();
  expect(read("Retreat")).toMatch(joined("kind: event\\nstart: 2031-03-19\\nend: 2031-03-21\\n"));
  expect(fs.readdirSync(dir).sort()).toEqual(["Retreat.md", "anchor.note.md", "project.note.md"]);
});

test("the header's New event opens the row on the day in hand, from the keyboard too", async ({ page }) => {
  write("anchor", "Anchor", ["start: 2031-03-03"]);
  await calendar(page, "calendar=month&date=2031-03-15", `${folder}/anchor`);
  /* The page header's main action (#668): today is not in view, so it is the day the view is on. */
  const button = page.locator("[data-dag-pageheader] [data-dag-calendar-make]");
  await expect(button).toHaveAccessibleName(/New( event)?/);
  await button.focus();
  await page.keyboard.press("Enter");
  await rowOn(page, "2031-03-15");
  await page.keyboard.press("Escape");
  await expect(button).toBeFocused();

  await page.keyboard.press("Enter");
  await page.keyboard.type("Kickoff");
  await page.keyboard.press("Enter");
  await expect(made(page, "Kickoff")).toBeFocused();
  expect(read("Kickoff")).toMatch(joined("kind: event\\nstart: 2031-03-15\\n"));
});

test("find and run opens the row, or makes the event typed, on the day in hand", async ({ page }) => {
  await week(page);
  await page.locator('[data-dag-cal-day-open="2031-03-11"]').focus();
  await page.keyboard.press("Control+KeyK");
  await expect(page.locator("[data-dag-find-input]")).toBeFocused();
  await page.keyboard.type("New event");
  await page.locator('[data-dag-find-command="app:new-event"]').click();
  await rowOn(page, "2031-03-11");
  await page.keyboard.press("Escape");

  await page.keyboard.press("Control+KeyK");
  /* The field has the focus before a key is typed: a key sent earlier is lost, and what is read is what is left. */
  await expect(page.locator("[data-dag-find-input]")).toBeFocused();
  await page.locator("[data-dag-find-input]").fill("16:30 Vet");
  await expect(page.locator("[data-dag-find-new-event]")).toHaveText("New event: 16:30 Vet", { useInnerText: true });
  await page.locator("[data-dag-find-new-event]").click();
  await expect(page.locator("[data-dag-find]")).toHaveCount(0);
  await expect(page.locator("[data-dag-caught-event]")).toContainText("Event, Tue, Mar 11, 2031, 16:30 – 17:30: Vet");
  await expect(made(page, "Vet")).toBeFocused();
  expect(read("Vet")).toMatch(
    joined("kind: event\\nstart: 2031-03-11T16:30[+-]\\d{2}:\\d{2}\\nend: 2031-03-11T17:30[+-]\\d{2}:\\d{2}\\n"),
  );
});

test("locked, no row opens and the header's New event says so", async ({ page }) => {
  await week(page);
  await page.keyboard.press("Control+Shift+L");
  await expect(page.locator("html[data-dag-locked]")).toHaveCount(1);
  const button = page.locator("[data-dag-calendar-make]");
  await expect(button).toHaveAttribute("data-dag-readonly-blocked", "");
  await button.click();
  await page.keyboard.press("n");
  await pressDay(page, "2031-03-12");
  await expect(newRow(page)).toHaveCount(0);
  await page.keyboard.press("Control+Shift+L");
});

test("an event made with a title shows it on its page, and editing starts from it", async ({ page }) => {
  write("anchor", "Anchor", ["start: 2031-03-12"]);
  await calendar(page, "calendar=month&date=2031-03-15", `${folder}/anchor`);
  const cell = page.locator('[data-dag-cal-day="2031-03-19"]');
  const b = (await cell.boundingBox())!;
  await page.mouse.click(b.x + b.width / 2, b.y + b.height - 10);

  await rowWords(page).fill("team offsite");
  await rowWords(page).press("Enter");
  await expect(newRow(page)).toHaveCount(0);

  /* `/create` names the file after the title and keeps the title once, in the name: the page has to
     read it off the name. */
  const created = path.join(dir, "team offsite.md");
  await expect.poll(() => (fs.existsSync(created) ? fs.readFileSync(created, "utf8") : "")).toContain("start: 2031-03-19");
  expect(fs.readFileSync(created, "utf8")).not.toMatch(/^title:/m);

  const item = page.locator(`[data-dag-cal-item="${folder}/team offsite"]`);
  await expect(item).toBeVisible({ timeout: 15_000 });
  await pressToOpen(page, item);
  await expect.poll(() => new URL(page.url()).searchParams.get("note")).toBe(`${folder}/team offsite`);

  const title = page.locator("[data-dag-note-title]");
  await expect(title).toHaveValue("team offsite");
  await expect(frontTitle(page)).toHaveText("team offsite");

  /* Editing starts from those words rather than from an empty *Untitled*, and the name follows. */
  await title.fill("team offsite lunch");
  await title.press("Enter");
  await expect.poll(() => new URL(page.url()).searchParams.get("note"), { timeout: 10_000 }).toBe(`${folder}/team offsite lunch`);
  await expect(frontTitle(page)).toHaveText("team offsite lunch");
  await expect(title).toHaveValue("team offsite lunch");
  await expect.poll(() => fs.existsSync(path.join(dir, "team offsite lunch.md"))).toBe(true);
  expect(fs.existsSync(created)).toBe(false);
});

test("New event makes one at the next hour, and its property line moves it and makes it all day", async ({ page }) => {
  await page.goto(`/?calendar=1`);
  await newFile(page, "event");
  await expect(lineWord(page, "when")).toHaveAttribute("data-dag-fileline-when", "timed", { timeout: 15_000 });
  const name = new URL(page.url()).searchParams.get("note")!;
  const leaf = name.slice(name.lastIndexOf("/") + 1);
  const at = path.join(BOARDS, `${name}.md`);
  const text = () => fs.readFileSync(at, "utf8");
  try {
    expect(text()).toMatch(
      /^---\nkind: event\nstart: \d{4}-\d{2}-\d{2}T\d{2}:00[+-]\d{2}:\d{2}\nend: \d{4}-\d{2}-\d{2}T\d{2}:00[+-]\d{2}:\d{2}\nid: [0-9a-z]{10}\n---\n$/,
    );
    /* Moving the start keeps how long it is: from the card its *when* opens on the property line. */
    const card = await lineCard(page, "when");
    await pickDay(page, card.locator("[data-dag-eventbar-start-day]"), "2031-03-12");
    await typeTime(card.locator("[data-dag-eventbar-start-time]"), "14:30");
    await expect.poll(text).toMatch(/start: 2031-03-12T14:30[+-]\d{2}:\d{2}\nend: 2031-03-12T15:30[+-]\d{2}:\d{2}\n/);
    await card.locator("[data-dag-eventbar-allday]").check();
    await expect.poll(text).toMatch(/^---\nkind: event\nstart: 2031-03-12\nid: [0-9a-z]{10}\n---\n$/);
    await expect(lineWord(page, "when")).toHaveAttribute("data-dag-fileline-when", "all-day");
    /* The way back is in the top bar's `⋯`: *Turn into a note* keeps the start, unread, and says
       `kind: note`, since a start with no kind reads as an event (#721). */
    await pageMore(page, "data-dag-eventbar-unevent");
    await expect.poll(text).toMatch(/^---\nkind: note\nstart: 2031-03-12\nid: [0-9a-z]{10}\n---\n$/);
    /* The way back is in the top bar's `⋯`. */
    await page.locator("[data-dag-page-more]").click();
    await expect(page.locator("[data-dag-note-make-event]")).toBeVisible();
    expect(leaf).toMatch(/^Untitled/);
  } finally {
    fs.rmSync(at, { force: true });
  }
});

test("a plain note is made an event from its row, and the row says so", async ({ page }) => {
  const note = plain("plain", "Meeting notes");
  await page.goto(`/?note=${encodeURIComponent(note)}`);
  await openSidebar(page);
  const row = page.locator(`[data-dag-sidebar-file="${note}"]`);
  await expect(row).toBeVisible({ timeout: 15_000 });
  await row.click({ button: "right" });
  await page.locator('[data-dag-sidebar-menu-item="turn-event"]').click();
  await expect.poll(() => read("plain")).toMatch(/start: \d{4}-\d{2}-\d{2}T\d{2}:00[+-]\d{2}:\d{2}\nend: /);
  await expect(row).toHaveAttribute("data-dag-sidebar-event", /T\d{2}:00/);
  /* An event turns into any other kind in one step (#721); it is not offered as itself. */
  await row.click({ button: "right" });
  await expect(page.locator('[data-dag-sidebar-menu-item="turn-task"]')).toBeVisible();
  await expect(page.locator('[data-dag-sidebar-menu-item="turn-event"]')).toHaveCount(0);
  await page.locator('[data-dag-sidebar-menu-item="turn-note"]').click();
  /* Only the kind changes: its times stay, unread, under `kind: note`. */
  await expect
    .poll(() => read("plain"))
    .toMatch(/^---\ntitle: "Meeting notes"\nkind: note\nstart: [^\n]+\nend: [^\n]+\n---\nWhat it is about\.\n$/);
});

test("a project's Details opens its calendar, and an event placed on a board or viewed read-only says when", async ({ page }) => {
  const home = project();
  const trip = write("trip", "Conference", ["start: 2031-03-12", "end: 2031-03-14"]);
  const pid = await idOf(page, home);
  const tid = await idOf(page, trip);
  await page.goto(`/?note=${encodeURIComponent(home)}`);
  await expect(lineWord(page, "project-state")).toBeVisible({ timeout: 15_000 });
  await toggleDetails(page);
  await page.locator("[data-dag-details] [data-dag-projectbar-calendar]").click();
  await expect.poll(() => new URL(page.url()).searchParams.get("project")).toBe(pid);
  await expect(page.locator("[data-dag-calendar]")).toBeVisible();
  await showMenu(page);
  await expect(page.locator("[data-dag-calendar-project]")).toHaveValue(home);

  fs.writeFileSync(
    path.join(dir, "board.board.md"),
    `---\ntitle: Trip board\n---\n\n\`\`\`md {#t1 x=0 y=0 w=360}\n![Conference](dag:${tid})\n\`\`\`\n`,
  );
  await page.goto(`/?board=${folder}/board`);
  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
  await expect(page.locator(`[data-dag-embed="${tid}"][data-dag-embed-kind="event"]`)).toContainText(
    "Event · Wed, Mar 12, 2031 – Fri, Mar 14, 2031",
  );

  await page.goto(`/?view=1&note=${encodeURIComponent(trip)}`);
  await expect(page.locator('[data-dag-eventline="2031-03-12"]')).toContainText("Mar 12, 2031");
  await expect(page.locator("[data-dag-fileline]")).toHaveCount(0);
});

/** Press on `from`, cross the slop, and let go `dx`/`dy` away — with `mid` run while it is held. */
async function drag(page: Page, from: { x: number; y: number }, dx: number, dy: number, mid?: () => Promise<void>) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 4, from.y + 4, { steps: 2 });
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 8 });
  if (mid) await mid();
  await page.mouse.up();
}

test("a task is drawn on the day it is picked for in a week, and in a month only its deadline", async ({ page }) => {
  const ship = write("ship", "Ship it", ["kind: task", "state: todo", "week: 2031-W11", "day: 2031-03-12", "due: 2031-03-14"]);
  await calendar(page, "calendar=week&date=2031-03-12", ship);
  const items = page.locator(`[data-dag-cal-item="${ship}"]`);
  await expect(items).toHaveCount(2);
  const onDay = page.locator(`[data-dag-cal-item="${ship}"][data-dag-cal-as="day"]`);
  const deadline = page.locator(`[data-dag-cal-item="${ship}"][data-dag-cal-as="deadline"]`);
  await expect(onDay).toHaveAttribute("title", /Picked for 2031-03-12/);
  await expect(deadline).toHaveAttribute("title", /Due 2031-03-14/);
  /* The pick is a row of Wednesday, the deadline one of Friday. */
  await expect(dayOfList(page, "2031-03-12").locator(`[data-dag-cal-item="${ship}"]`)).toHaveAttribute("data-dag-cal-as", "day");
  await expect(dayOfList(page, "2031-03-14").locator(`[data-dag-cal-item="${ship}"]`)).toHaveAttribute(
    "data-dag-cal-as",
    "deadline",
  );

  /* A month holds what is fixed (#744, C3.3): the deadline, and no pick. */
  await page.locator('[data-dag-calendar-view="month"]').click();
  await expect(items).toHaveCount(1);
  await expect(deadline).toHaveCount(1);
  /* There the deadline moves as a task's dates do, by a drag and by the keys (#747). */
  await expect(deadline).toHaveAttribute("data-movable", "");
});

test("a drag moves an event along the days, and a task with both its dates", async ({ page }) => {
  const trip = write("trip", "Conference", ["start: 2031-03-12", "end: 2031-03-14"]);
  const ship = write("ship", "Ship it", ["kind: task", "state: todo", "start: 2031-03-10", "due: 2031-03-11"]);
  await calendar(page, "calendar=month&date=2031-03-15", trip);
  const cell = async (d: string) => (await page.locator(`.dag-cal-month [data-dag-cal-day="${d}"]`).boundingBox())!;
  const step = (await cell("2031-03-13")).x - (await cell("2031-03-12")).x;

  const bar = page.locator(`[data-dag-cal-item="${trip}"]`);
  const b = (await bar.boundingBox())!;
  /* While it is held, the bar it came from is dimmed and the days it would land on are marked. */
  await drag(page, { x: b.x + 12, y: b.y + b.height / 2 }, step * 2, 0, async () => {
    await expect(bar).toHaveAttribute("data-dag-cal-moving", "");
    await expect(page.locator('[data-dag-cal-day="2031-03-16"][data-dag-cal-picked]')).toHaveCount(1);
    await expect(page.locator("[data-dag-cal-picked]")).toHaveCount(3);
  });
  await expect.poll(() => read("trip")).toContain("start: 2031-03-14\nend: 2031-03-16\n");
  /* The drop is not a click: the calendar is still what is open. */
  expect(new URL(page.url()).searchParams.get("note")).toBeNull();

  /* A Monday to the Sunday before it is a row up and across: the drag goes where the day is drawn. */
  const t = (await page.locator(`[data-dag-cal-item="${ship}"]`).boundingBox())!;
  const mon = await cell("2031-03-10");
  const sun = await cell("2031-03-09");
  await drag(page, { x: t.x + 12, y: t.y + t.height / 2 }, sun.x - mon.x, sun.y - mon.y);
  await expect.poll(() => read("ship")).toContain("state: todo\nstart: 2031-03-09\ndue: 2031-03-10\n");
});

test("an all-day event and one from Wednesday to Friday are one bar each, and a timed one with no end is an hour", async ({
  page,
}) => {
  /* `kind: event` (#735): a date is all day, three days are one event, and a place is shown as written. */
  const day = write("holiday", "Holiday", ["kind: event", "start: 2031-03-12"]);
  const trip = write("trip", "Offsite", ["kind: event", "start: 2031-03-12", "end: 2031-03-14", "where: 12 Rue Tarik Ibn Ziad"]);
  const call = write("call", "Call", ["kind: event", "start: 2031-03-13T09:00Z", "where: https://meet.example.com/abc"]);
  await calendar(page, "calendar=month&date=2031-03-12", trip);
  const bar = page.locator(`[data-dag-cal-item="${trip}"]`);
  await expect(bar).toHaveCount(1);
  await expect(bar).toHaveCSS("grid-column-end", "span 3");
  await expect(page.locator(`[data-dag-cal-item="${day}"]`)).toHaveCSS("grid-column-end", "span 1");
  await expect(bar.locator("[data-dag-cal-place]")).toHaveText("12 Rue Tarik Ibn Ziad");
  await expect(bar).toHaveAttribute("title", /12 Rue Tarik Ibn Ziad/);

  /* The week as lists: the trip is on each of its days, all day; the call at its time. */
  await page.goto(page.url().replace("calendar=month", "calendar=week"));
  for (const d of ["2031-03-12", "2031-03-13", "2031-03-14"])
    await expect(dayOfList(page, d).locator(`[data-dag-cal-item="${trip}"] .dag-cal-row__word`)).toHaveText("All day");
  await expect(page.locator(`[data-dag-cal-item="${call}"]`)).toHaveCount(1);
  /* A day has the room for the fact, which is the place. */
  await page.goto(page.url().replace("calendar=week", "calendar=day").replace("2031-03-12", "2031-03-13"));
  await expect(page.locator(`[data-dag-cal-item="${call}"] [data-dag-cal-place]`)).toHaveText("https://meet.example.com/abc");

  /* The hours (#743): the call is an hour tall. */
  await page.addInitScript(() => localStorage.setItem("dag:calendar-day-layout", "hours"));
  await page.reload();
  const grid = page.locator("[data-dag-cal-hrs]");
  const block = page.locator(`[data-dag-cal-hrs-column] [data-dag-cal-item="${call}"]`);
  await expect(block).toBeVisible({ timeout: 15_000 });
  const hours = Number(await grid.getAttribute("data-dag-cal-hrs-to")) - Number(await grid.getAttribute("data-dag-cal-hrs-from"));
  const hour = (await page.locator("[data-dag-cal-hrs-column]").boundingBox())!.height / hours;
  expect(Math.abs((await block.boundingBox())!.height - hour)).toBeLessThan(3);
});

test("an event's place is a field under its where: a link opens, an address is shown as written", async ({ page }) => {
  const call = write("call", "Call", ["kind: event", "start: 2031-03-13T09:00Z", "where: https://meet.example.com/abc"]);
  await page.goto(`/?note=${encodeURIComponent(call)}`);
  await expect(lineWord(page, "where")).toHaveText("https://meet.example.com/abc", { timeout: 15_000 });
  const card = await lineCard(page, "where");
  const field = card.locator("[data-dag-eventbar-where]");
  await expect(field).toHaveValue("https://meet.example.com/abc");
  const open = card.locator("[data-dag-eventbar-open]");
  await expect(open).toHaveAttribute("href", "https://meet.example.com/abc");
  await expect(open).toHaveAttribute("target", "_blank");

  /* An address: written when the field is left, and nothing to open. */
  await field.fill("12 Rue Tarik Ibn Ziad");
  await field.press("Enter");
  await expect.poll(() => read("call")).toContain("where: 12 Rue Tarik Ibn Ziad\n");
  await expect(open).toHaveCount(0);
  /* Escape puts back what was there, writes nothing, and shuts the card on the word it came from. */
  await field.fill("Somewhere else");
  await field.press("Escape");
  await expect(card).toHaveCount(0);
  await expect(lineWord(page, "where")).toBeFocused();
  await expect(lineWord(page, "where")).toHaveText("12 Rue Tarik Ibn Ziad");
  await page.waitForTimeout(300);
  expect(read("call")).toContain("where: 12 Rue Tarik Ibn Ziad\n");
  await lineCard(page, "where");
  await expect(field).toHaveValue("12 Rue Tarik Ibn Ziad");
  /* Emptied, the line goes. */
  await field.fill("");
  await field.press("Enter");
  await expect.poll(() => read("call")).not.toContain("where:");

  /* Read-only, a link is a link and an address its words. */
  fs.writeFileSync(file("call"), read("call").replace("---\nWhat", "where: https://meet.example.com/abc\n---\nWhat"));
  await page.goto(`/?view=1&note=${encodeURIComponent(call)}`);
  const place = page.locator("[data-dag-eventbar-place]");
  await expect(place).toHaveAttribute("href", "https://meet.example.com/abc", { timeout: 15_000 });
  await expect(place).toHaveText("https://meet.example.com/abc");
});

test("an end is pulled in a month: a bar's by days, and a task's due date", async ({ page }) => {
  const trip = write("trip", "Conference", ["start: 2031-03-12", "end: 2031-03-14"]);
  const ship = write("ship", "Ship it", ["kind: task", "state: todo", "start: 2031-03-10", "due: 2031-03-11"]);
  await calendar(page, "calendar=month&date=2031-03-15", trip);
  const cell = async (d: string) => (await page.locator(`.dag-cal-month [data-dag-cal-day="${d}"]`).boundingBox())!;
  const step = (await cell("2031-03-13")).x - (await cell("2031-03-12")).x;
  const mid = async (sel: string) => {
    const b = (await page.locator(sel).boundingBox())!;
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };

  /* The trip's last day two later; its first stays. */
  await drag(page, await mid(`[data-dag-cal-item="${trip}"] [data-dag-cal-edge="end"]`), step * 2, 0, async () => {
    await expect(page.locator("[data-dag-cal-picked]")).toHaveCount(5);
  });
  await expect.poll(() => read("trip")).toContain("start: 2031-03-12\nend: 2031-03-16\n");
  expect(new URL(page.url()).searchParams.get("note")).toBeNull();

  /* The task's due date two later; its start stays. */
  await drag(page, await mid(`[data-dag-cal-item="${ship}"] [data-dag-cal-edge="end"]`), step * 2, 0);
  await expect.poll(() => read("ship")).toContain("start: 2031-03-10\ndue: 2031-03-13\n");
});

/*
 * The item menu. A right-click on an item, the context-menu key, or `shift+F10` opens the sidebar's
 * menu control over the calendar: open it here or in a tab, copy it, or trash it. The menu is the
 * calendar's, so empty time still has none — a right-drag there is nothing, as it always was.
 */

test("right-clicking an event offers open, open in a new tab, duplicate, turn into, copy the link and move to trash", async ({
  page,
}) => {
  const trip = write("trip", "Conference", ["start: 2031-03-12", "end: 2031-03-14"]);
  await calendar(page, "calendar=month&date=2031-03-15", trip);
  await page.locator(`[data-dag-cal-item="${trip}"]`).first().click({ button: "right" });

  const menu = page.locator("[data-dag-cal-menu]");
  await expect(menu).toBeVisible();
  /* An event's menu is its own (#745, C5.0): *Turn into* is a row for each kind it can become. */
  await expect(menu.locator("[data-dag-cal-menu-item]")).toHaveCount(8);
  await expect(menu.locator('[data-dag-cal-menu-item="open"]')).toHaveText("Open");
  await expect(menu.locator('[data-dag-cal-menu-item="new-tab"]')).toHaveText("Open in a new tab");
  await expect(menu.locator('[data-dag-cal-menu-item="duplicate"]')).toHaveText("Duplicate");
  for (const to of ["note", "task", "project"]) await expect(menu.locator(`[data-dag-cal-menu-item="turn-${to}"]`)).toBeVisible();
  await expect(menu.locator('[data-dag-cal-menu-item="copy-link"]')).toHaveText("Copy the link");
  await expect(menu.locator('[data-dag-cal-menu-item="trash"]')).toHaveText("Move to trash");

  /* Open goes to the note, as a click on the item does. */
  await menu.locator('[data-dag-cal-menu-item="open"]').click();
  await expect.poll(() => new URL(page.url()).searchParams.get("note")).toBe(trip);
  expect(new URL(page.url()).searchParams.get("calendar")).toBeNull();
});

test("duplicate copies the file beside it and opens nothing, and trash leaves the calendar with an Undo", async ({ page }) => {
  const trip = write("trip", "Conference", ["start: 2031-03-12", "end: 2031-03-14"]);
  await calendar(page, "calendar=month&date=2031-03-15", trip);
  const bar = page.locator(`[data-dag-cal-item="${trip}"]`).first();

  /* A copy, named as the sidebar's Duplicate names one, and the page stays where it was. */
  await bar.click({ button: "right" });
  const menu = page.locator("[data-dag-cal-menu]");
  await expect(menu).toBeVisible();
  await menu.locator('[data-dag-cal-menu-item="duplicate"]').click();
  await expect(menu).toHaveCount(0);
  await expect.poll(() => fs.existsSync(path.join(dir, "trip 2.note.md"))).toBe(true);
  expect(new URL(page.url()).searchParams.get("note")).toBeNull();
  await expect(page.locator(`[data-dag-cal-item="${folder}/trip 2"]`)).toBeVisible({ timeout: 15_000 });

  /* Into the trash through the sidebar's own delete: the notice offers the way back. */
  await bar.click({ button: "right" });
  await expect(menu).toBeVisible();
  await menu.locator('[data-dag-cal-menu-item="trash"]').click();
  await expect(page.locator(`[data-dag-cal-item="${trip}"]`)).toHaveCount(0);
  await expect(page.locator("[data-dag-trash-notice]")).toBeVisible();
  await expect.poll(() => fs.existsSync(path.join(dir, "trip.note.md"))).toBe(false);

  await page.locator("[data-dag-trash-undo]").click();
  await expect(page.locator(`[data-dag-cal-item="${trip}"]`)).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => fs.existsSync(path.join(dir, "trip.note.md"))).toBe(true);
});

test("shift+F10 opens the menu on a focused item, and Open in new tab leaves this page where it was", async ({ page }) => {
  const trip = write("trip", "Conference", ["start: 2031-03-12", "end: 2031-03-14"]);
  await calendar(page, "calendar=month&date=2031-03-15", trip);
  const bar = page.locator(`[data-dag-cal-item="${trip}"]`).first();
  await bar.focus();
  await page.keyboard.press("Shift+F10");

  const menu = page.locator("[data-dag-cal-menu]");
  await expect(menu).toBeVisible();
  await expect(menu.locator('[data-dag-cal-menu-item="open"]')).toBeFocused();

  /* A tab of this window, behind the calendar (#264): the strip appears with the note in it, and
     the calendar is still the page in front. */
  await menu.locator('[data-dag-cal-menu-item="new-tab"]').click();
  await expect(page.locator('[data-dag-doctab-kind="note"]')).toHaveCount(1);
  await expect(page.locator('[data-dag-doctab-kind="calendar"]')).toHaveAttribute("aria-selected", "true");
  expect(new URL(page.url()).searchParams.get("note")).toBeNull();
  await expect(menu).toHaveCount(0);

  /* Escape shuts the menu and puts the focus back on the item that asked for it. */
  await bar.focus();
  await page.keyboard.press("Shift+F10");
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(bar).toBeFocused();
});

test("the menu is not opened on empty time, and a right-drag there still makes nothing", async ({ page }) => {
  const anchor = write("anchor", "Anchor", ["start: 2031-03-12"]);
  await calendar(page, "calendar=month&date=2031-03-15", anchor);
  const cell = async (d: string) => (await page.locator(`.dag-cal-month [data-dag-cal-day="${d}"]`).boundingBox())!;
  const from = await cell("2031-03-19");
  const at = { x: from.x + from.width / 2, y: from.y + from.height - 10 };

  await page.mouse.click(at.x, at.y, { button: "right" });
  await expect(page.locator("[data-dag-cal-menu]")).toHaveCount(0);

  const to = await cell("2031-03-21");
  await page.mouse.move(at.x, at.y);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(to.x + to.width / 2, to.y + to.height - 10, { steps: 6 });
  await page.mouse.up({ button: "right" });
  await expect(newRow(page)).toHaveCount(0);
  expect(fs.readdirSync(dir).sort()).toEqual(["anchor.note.md", "project.note.md"]);
});

/*
 * The frame (#741, decisions C3.0, C4.0 and C4.3): three ranges, the range last used, the plan's side
 * with next week at its foot, and the header's count of the week. The plan's tasks sit in weeks of
 * 2034 no other test plans for, because the header counts the whole week, not one project.
 */

test("the switch is Day, Week and Month; it opens on this week, and on the range last used here", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.removeItem("dag:calendar-view"));
  await calendar(page, "calendar=1");
  const cal = page.locator("[data-dag-calendar]");
  await expect(cal).toHaveAttribute("data-dag-calendar", "week");
  const first = await cal.getAttribute("data-dag-calendar-first");
  const last = await cal.getAttribute("data-dag-calendar-last");
  expect(first! <= today() && today() <= last!, `${first} to ${last} holds today`).toBe(true);

  /* Three ranges and nothing else: no Rows, no Days, no count of days. */
  await expect(page.getByRole("radiogroup", { name: "Range" }).getByRole("radio")).toHaveText(["Day", "Week", "Month"]);
  await expect(page.locator("[data-dag-calendar-count]")).toHaveCount(0);

  await page.locator('[data-dag-calendar-view="month"]').click();
  await expect(page).toHaveURL(/calendar=month/);
  await page.goto(page.url().replace("calendar=month", "calendar=1"));
  await expect(cal).toHaveAttribute("data-dag-calendar", "month", { timeout: 15_000 });

  /* What an older app remembered, Rows or a run of days, opens the week; so does an old address. */
  await page.evaluate(() => localStorage.setItem("dag:calendar-view", JSON.stringify({ view: "rows", days: 3 })));
  await page.reload();
  await expect(cal).toHaveAttribute("data-dag-calendar", "week", { timeout: 15_000 });
  await page.goto(page.url().replace("calendar=1", "calendar=days&days=3&date=2031-03-11"));
  await expect(cal).toHaveAttribute("data-dag-calendar", "week", { timeout: 15_000 });
  await expect(page.locator("[data-dag-cal-list] [data-dag-cal-day]")).toHaveCount(7);
  /* And back, so the next test in this browser profile is where it expects. */
  await page.evaluate(() => localStorage.removeItem("dag:calendar-view"));
});

test("an empty week, day and month are their days, and say nothing about what is not there", async ({ page }) => {
  await calendar(page, "calendar=week&date=2037-02-11");
  const cal = page.locator("[data-dag-calendar]");
  await expect(page.locator("[data-dag-cal-list] [data-dag-cal-day]")).toHaveCount(7);
  for (const range of ["week", "day", "month"]) {
    await page.goto(`${page.url().replace(/calendar=[a-z]+/, `calendar=${range}`)}`);
    await expect(cal).toHaveAttribute("data-dag-calendar", range, { timeout: 15_000 });
    await expect(page.locator("[data-dag-cal-day]").first()).toBeVisible();
    await expect(cal).not.toContainText(/nothing|no tasks|none/i);
  }
  await page.evaluate(() => localStorage.removeItem("dag:calendar-view"));
});

test("the side lists the week's tasks with no day, and next week at its foot opens next week", async ({ page }) => {
  const loose = write("loose", "Reply to the beta", ["kind: task", "state: todo", "week: 2034-W33"]);
  const picked = write("picked", "Interview", ["kind: task", "state: in-progress", "week: 2034-W33", "day: 2034-08-16"]);
  write("finished", "Book the room", ["kind: task", "state: done", "week: 2034-W33", "day: 2034-08-15"]);
  write("later", "Plan the offsite", ["kind: task", "state: todo", "week: 2034-W34"]);
  write("due", "Renew the domain", ["kind: task", "state: todo", "due: 2034-08-23"]);
  await calendar(page, "calendar=week&date=2034-08-16", picked);

  const side = page.locator("[data-dag-cal-side]");
  await expect(side).toBeVisible();
  /* This week's tasks with no day yet: the one picked for Wednesday is on Wednesday, not here. */
  await expect(side.locator("[data-dag-cal-side-task]")).toHaveCount(1);
  await expect(side.locator(`[data-dag-cal-side-task="${loose}"]`)).toContainText("Reply to the beta");
  await expect(side.locator("[data-dag-cal-side-noday]")).toContainText("no day yet");
  await expect(side.locator("[data-dag-cal-side-pull]")).toContainText(/Pull from Todo\s*\d+ waiting/);

  /* The header counts the week as the range answer does — `weekPlan`, *This week* in Tasks' count. */
  const asked = (await (await page.request.get("/__board/calendar?range=week&date=2034-08-16")).json()) as {
    week: { planned: number; done: number };
  };
  expect([asked.week.done, asked.week.planned]).toEqual([1, 3]);
  await expect(page.locator("[data-dag-cal-going]")).toHaveAttribute("data-dag-cal-going", "1/3");
  await expect(page.locator("[data-dag-cal-going]")).toContainText("1 of 3 done");

  /* Next week: how many tasks are planned for it, and what is fixed in it. */
  const next = side.locator("[data-dag-cal-side-next]");
  await expect(next).toHaveAttribute("data-dag-cal-side-next", "2034-08-21");
  await expect(next.locator("[data-dag-cal-side-next-tasks]")).toHaveText("1 task");
  await expect(next.locator('[data-dag-cal-side-mark="deadline"]')).toContainText("Due Renew the domain");
  await next.click();
  await expect(page.locator("[data-dag-calendar]")).toHaveAttribute("data-dag-calendar-first", "2034-08-21");
  await expect(page.locator("[data-dag-calendar]")).toHaveAttribute("data-dag-calendar", "week");
  await expect(side.locator(`[data-dag-cal-side-task="${folder}/later"]`)).toBeVisible();

  /* A day keeps the side; a month has none, and its weeks say what they hold. */
  await page.locator('[data-dag-calendar-view="day"]').click();
  await expect(side).toBeVisible();
  await page.locator('[data-dag-calendar-view="month"]').click();
  await expect(page.locator("[data-dag-calendar]")).toHaveAttribute("data-dag-calendar", "month");
  await expect(side).toHaveCount(0);
  await expect(page.locator("[data-dag-cal-going]")).toHaveCount(0);

  /* A task on the side opens its note; Pull from Todo opens Tasks on This week (#726), which pulls it. */
  await calendar(page, "calendar=week&date=2034-08-16");
  await expect(side.locator(`[data-dag-cal-side-task="${loose}"]`)).toBeVisible({ timeout: 15_000 });
  await pressToOpen(page, side.locator(`[data-dag-cal-side-task="${loose}"]`));
  await expect(page).toHaveURL(new RegExp(`note=${encodeURIComponent(loose)}`));
  await page.goBack();
  await side.locator("[data-dag-cal-side-pull]").click();
  await expect(page).toHaveURL(/tasks=week/);
  await expect(page.locator("[data-dag-week-pull]")).toBeVisible();
});

test("at 390px the range is a menu, and the plan is a sheet opened from the header", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const loose = write("loose", "Reply to the beta", ["kind: task", "state: todo", "week: 2034-W40"]);
  await calendar(page, "calendar=week&date=2034-10-04");

  await expect(page.locator("[data-dag-calendar-view]")).toHaveCount(0);
  const menu = page.locator("[data-dag-calendar-range]");
  await expect(menu).toHaveValue("week");
  await expect(menu.locator("option")).toHaveText(["Day", "Week", "Month"]);
  await expect(page.locator("[data-dag-cal-side]")).toHaveCount(0);

  const plan = page.locator("[data-dag-cal-plan]");
  await expect(plan).toHaveText("Plan 1", { timeout: 15_000 });
  await plan.click();
  const sheet = page.locator("[data-dag-cal-sheet]");
  await expect(sheet.locator(`[data-dag-cal-side-task="${loose}"]`)).toBeVisible();
  await expect(sheet.locator("[data-dag-cal-side-next]")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(plan).toBeFocused();

  await menu.selectOption("month");
  await expect(page.locator("[data-dag-calendar]")).toHaveAttribute("data-dag-calendar", "month");
  await expect(page.locator("[data-dag-cal-plan]")).toHaveCount(0);
});

/** A weekly series on the Fridays of March 2031, until the 28th, skipping the 21st: one file. */
function series(): string {
  return write("review", "Review", [
    "kind: event",
    "start: 2031-03-07",
    "repeat: weekly",
    "until: 2031-03-28",
    "skip: [2031-03-21]",
  ]);
}

test("an event that repeats is drawn on each of its days from one file, and a click opens the series", async ({ page }) => {
  const review = series();
  await calendar(page, "calendar=month&date=2031-03-15", review);
  const items = page.locator(`[data-dag-cal-item="${review}"]`);
  /* Fridays the 7th, 14th and 28th: the 21st is skipped, and `until:` ends it on the 28th, included. */
  await expect(items).toHaveCount(3);
  for (const d of ["2031-03-07", "2031-03-14", "2031-03-28"])
    await expect(page.locator(`[data-dag-cal-item="${review}"][data-dag-cal-occurrence="${d}"]`)).toHaveCount(1);
  await expect(items.first().locator(".dag-calendar__repeat")).toBeVisible();

  await pressToOpen(page, page.locator(`[data-dag-cal-item="${review}"][data-dag-cal-occurrence="2031-03-14"]`));
  await expect.poll(() => new URL(page.url()).searchParams.get("note")).toBe(review);
  await expect(lineWord(page, "repeat")).toHaveText("Weekly, until Fri, Mar 28, 2031");
});

test("moving one occurrence asks this one or all; this one is a file of its own, and the series skips it", async ({ page }) => {
  const review = series();
  await calendar(page, "calendar=month&date=2031-03-15", review);
  const cell = async (d: string) => (await page.locator(`.dag-cal-month [data-dag-cal-day="${d}"]`).boundingBox())!;
  const step = (await cell("2031-03-15")).x - (await cell("2031-03-14")).x;
  const one = page.locator(`[data-dag-cal-item="${review}"][data-dag-cal-occurrence="2031-03-14"]`);
  const b = (await one.boundingBox())!;
  await drag(page, { x: b.x + 12, y: b.y + b.height / 2 }, step, 0);

  /* The question, where it was let go: the menu control, its first row focused. */
  const ask = page.locator("[data-dag-cal-scope]");
  await expect(ask).toBeVisible();
  await expect(ask.locator('[data-dag-cal-scope-item="this"]')).toBeFocused();
  await ask.locator('[data-dag-cal-scope-item="this"]').click();
  await expect(ask).toHaveCount(0);

  await expect
    .poll(() => read("Review 2031-03-14"))
    .toMatch(
      /* The series' lines but its own day, its `project:` line with them: it is still in the project (#719). */
      new RegExp(
        `^---\\ntitle: "Review"\\nproject: ${called}\\nkind: event\\nstart: 2031-03-15\\nid: [0-9a-z]{10}\\n---\\nWhat it is about\\.\\n$`,
      ),
    );
  await expect.poll(() => read("review")).toContain("skip: [2031-03-14, 2031-03-21]\n");
  expect(read("review")).toContain("start: 2031-03-07\nrepeat: weekly\nuntil: 2031-03-28\n");
  /* The others did not move, and the one moved is its own file now, on the 15th. */
  await expect(page.locator(`[data-dag-cal-item="${review}"]`)).toHaveCount(2);
  await expect(page.locator(`[data-dag-cal-item="${folder}/Review 2031-03-14"]`)).toBeVisible();
});

test("answering all moves the series' one file and every occurrence follows; Escape writes nothing", async ({ page }) => {
  const review = series();
  await calendar(page, "calendar=month&date=2031-03-15", review);
  const was = read("review");
  const cell = async (d: string) => (await page.locator(`.dag-cal-month [data-dag-cal-day="${d}"]`).boundingBox())!;
  const step = (await cell("2031-03-15")).x - (await cell("2031-03-14")).x;
  const at = async () => (await page.locator(`[data-dag-cal-occurrence="2031-03-14"]`).boundingBox())!;

  let b = await at();
  await drag(page, { x: b.x + 12, y: b.y + b.height / 2 }, step, 0);
  const ask = page.locator("[data-dag-cal-scope]");
  await expect(ask).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(ask).toHaveCount(0);
  expect(read("review")).toBe(was);

  b = await at();
  await drag(page, { x: b.x + 12, y: b.y + b.height / 2 }, step, 0);
  await ask.locator('[data-dag-cal-scope-item="all"]').click();
  /* A day later, all of it: the start, the last day and the day it skips. */
  await expect.poll(() => read("review")).toContain("start: 2031-03-08\nrepeat: weekly\nuntil: 2031-03-29\nskip: [2031-03-22]\n");
  for (const d of ["2031-03-08", "2031-03-15", "2031-03-29"])
    await expect(page.locator(`[data-dag-cal-item="${review}"][data-dag-cal-occurrence="${d}"]`)).toHaveCount(1);
  await expect(page.locator(`[data-dag-cal-item="${review}"]`)).toHaveCount(3);
  expect(fs.readdirSync(dir).sort()).toEqual(["project.note.md", "review.note.md"]);
});

/* -- a week and a day, as lists (#742) --------------------------------------------------------- */

const list = (page: Page) => page.locator("[data-dag-cal-list]");
const dayOfList = (page: Page, day: string) => list(page).locator(`[data-dag-cal-day="${day}"]`);

/** The items a day of a list holds, from the top, by the note each opens. */
const heldBy = (page: Page, day: string): Promise<(string | null)[]> =>
  dayOfList(page, day)
    .locator("[data-dag-cal-item]")
    .evaluateAll((els) => els.map((el) => el.getAttribute("data-dag-cal-item")));

test("at 1440px a week is seven columns of one width, and every name is read whole", { tag: "@smoke" }, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(new Date("2031-03-13T12:00:00Z"));
  const long = write("long", "Quarterly planning with the whole finance department", [
    "start: 2031-03-11T09:00Z",
    "end: 2031-03-11T10:00Z",
  ]);
  write("due", "Photograph the studio and send the pictures", ["kind: task", "state: todo", "due: 2031-03-15"]);
  const done = write("done", "Old thing", ["kind: task", "state: done", "week: 2031-W11", "day: 2031-03-12"]);
  await calendar(page, "calendar=week&date=2031-03-13", long);

  await expect(list(page)).toHaveAttribute("data-dag-cal-list", "columns");
  /* A past day keeps its column and its width: Monday to Wednesday as wide as the rest. */
  const widths = await list(page)
    .locator("[data-dag-cal-day]")
    .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().width));
  expect(widths).toHaveLength(7);
  for (const w of widths) {
    expect(w).toBeGreaterThanOrEqual(119.5);
    expect(Math.abs(w - widths[0]!)).toBeLessThan(1.5);
  }
  await expect(dayOfList(page, "2031-03-12")).toHaveAttribute("data-past", "");

  /* No name is cut: the long one takes the lines it needs. */
  const cut = await list(page)
    .locator("[data-dag-cal-item]")
    .evaluateAll((els) =>
      els.flatMap((el) => {
        const name = el.querySelector(".dag-cal-row__name")!;
        const box = el.getBoundingClientRect();
        const out = [...name.getClientRects()].some((r) => r.right > box.right + 0.5);
        return el.scrollWidth > el.clientWidth + 1 || getComputedStyle(name).textOverflow === "ellipsis" || out
          ? [el.textContent]
          : [];
      }),
    );
  expect(cut).toEqual([]);
  expect((await page.locator(`[data-dag-cal-item="${long}"]`).boundingBox())!.height).toBeGreaterThan(40);

  /* Done is said by the state mark: nothing is struck through. */
  const finished = page.locator(`[data-dag-cal-item="${done}"]`);
  await expect(finished.getByRole("img", { name: "Done" })).toBeVisible();
  await expect(finished.locator(".dag-cal-row__name")).toHaveCSS("text-decoration-line", "none");
  /* Today is a filled disc on its number. */
  const disc = dayOfList(page, "2031-03-13").locator(".dag-cal-list__n");
  await expect(disc).toHaveCSS("border-radius", "50%");
  await expect(disc).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
});

/* Thursday at 1024px; and at 390px the week's last day, which has to reach the top too. */
for (const [width, height, today] of [
  [1024, 768, "2031-03-13"],
  [390, 844, "2031-03-16"],
] as const) {
  test(`at ${width}px the week is its days down the page, and opens at today`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.clock.setFixedTime(new Date(`${today}T12:00:00Z`));
    const names = [10, 11, 12, 13, 14, 15, 16].map((d) =>
      write(`on-${d}`, `Meeting of the ${d}th`, [`start: 2031-03-${d}T15:00Z`]),
    );
    await calendar(page, "calendar=week&date=2031-03-13", names[0]);

    await expect(list(page)).toHaveAttribute("data-dag-cal-list", "bands");
    const band = list(page).locator("[data-dag-cal-day][data-today]");
    await expect(band).toHaveAttribute("data-dag-cal-day", today);
    const offset = async () => (await band.boundingBox())!.y - (await list(page).boundingBox())!.y;
    await expect.poll(async () => Math.abs(await offset())).toBeLessThan(2);
    /* The earlier days are above it, a scroll away, and each band is as wide as the list. */
    await expect(dayOfList(page, "2031-03-10")).not.toBeInViewport();
    await list(page).evaluate((el) => el.scrollTo(0, 0));
    await expect(dayOfList(page, "2031-03-10")).toBeInViewport();
    const [a, b] = [(await dayOfList(page, "2031-03-10").boundingBox())!, (await band.boundingBox())!];
    expect(Math.abs(a.width - b.width)).toBeLessThan(1.5);
    /* Where the person scrolled is theirs: a change of size does not take it back. */
    await page.setViewportSize({ width, height: height - 60 });
    await expect(dayOfList(page, "2031-03-10")).toBeInViewport();
  });
}

test("a day holds its marks, its events by time, its tasks and the notes' count; what is over is quiet", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  /* Today, since a note is on the day it was really made; at noon, so one event is an hour over. */
  const day = today();
  await page.clock.setFixedTime(new Date(`${day}T12:00:00Z`));
  const due = write("due", "Report", ["kind: task", "state: todo", `due: ${day}`]);
  const later = write("later", "Review", [`start: ${day}T14:00Z`, `end: ${day}T15:00Z`]);
  const early = write("early", "Standup", [`start: ${day}T10:00Z`, `end: ${day}T11:00Z`]);
  const pick = write("pick", "Write it up", ["kind: task", "state: todo", `week: ${weekHolding(day, 1)}`, `day: ${day}`]);
  const idea = write("idea", "An idea");
  await calendar(page, `calendar=day&date=${day}`, due);

  await expect(list(page)).toHaveAttribute("data-dag-cal-list", "day");
  await expect.poll(() => heldBy(page, day)).toEqual([due, early, later, pick]);
  await expect(dayOfList(page, day).locator(".dag-cal-list__rule")).toHaveCount(1);
  const count = dayOfList(page, day).locator("[data-dag-cal-notes]");
  await expect(count).toHaveText("1 note made");
  const row = (name: string) => page.locator(`[data-dag-cal-item="${name}"]`);
  expect((await count.boundingBox())!.y).toBeGreaterThan((await row(pick).boundingBox())!.y);

  await expect(row(early)).toHaveAttribute("data-quiet", "");
  await expect(row(later)).not.toHaveAttribute("data-quiet", "");
  const ink = (name: string) => row(name).evaluate((el) => getComputedStyle(el).color);
  expect(await ink(early)).not.toBe(await ink(later));

  /* A day is a reading column, a row one line of time, name and fact. */
  expect((await dayOfList(page, day).locator(".dag-cal-list__rows").boundingBox())!.width).toBeLessThanOrEqual(651);
  await expect(row(early).locator(".dag-cal-row__fact")).toHaveText("1 h");

  /* The count unfolds the notes under it, from the keyboard, and its ring shows. */
  await count.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(count).toBeFocused();
  await expect(count).not.toHaveCSS("box-shadow", "none");
  await page.keyboard.press("Enter");
  await expect(count).toHaveAttribute("aria-expanded", "true");
  await expect.poll(() => heldBy(page, day)).toEqual([due, early, later, pick, idea]);
});

test("a day's heading opens the day, and the keyboard reaches it, each row and its menu", async ({ page }) => {
  const talk = write("talk", "Keynote", ["start: 2031-03-10T09:00Z"]);
  await calendar(page, "calendar=week&date=2031-03-10", talk);
  const head = page.locator('[data-dag-cal-day-open="2031-03-10"]');
  await expect(head).toHaveAccessibleName("Open Monday 10 March");
  const row = page.locator(`[data-dag-cal-item="${talk}"]`);

  await head.focus();
  await page.keyboard.press("Tab");
  await expect(row).toBeFocused();
  await expect(row).not.toHaveCSS("box-shadow", "none");
  await page.keyboard.press("Shift+Tab");
  await expect(head).toBeFocused();
  await expect(head).not.toHaveCSS("box-shadow", "none");

  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+F10");
  await expect(page.locator("[data-dag-cal-menu]")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(row).toBeFocused();

  await head.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-dag-calendar]")).toHaveAttribute("data-dag-calendar", "day");
  await expect(page.locator("[data-dag-calendar]")).toHaveAttribute("data-dag-calendar-first", "2031-03-10");
});

test("a press on the empty part of a day in a list opens a row on it, and a drag across days one over them", async ({ page }) => {
  write("anchor", "Anchor", ["start: 2031-03-10"]);
  await calendar(page, "calendar=week&date=2031-03-12", `${folder}/anchor`);
  await pressDay(page, "2031-03-12");
  await rowOn(page, "2031-03-12");
  await page.keyboard.press("Escape");
  await expect(newRow(page)).toHaveCount(0);

  const wed = (await dayOfList(page, "2031-03-12").boundingBox())!;
  const fri = (await dayOfList(page, "2031-03-14").boundingBox())!;
  await page.mouse.move(wed.x + wed.width / 2, wed.y + wed.height - 20);
  await page.mouse.down();
  await page.mouse.move(fri.x + fri.width / 2, fri.y + fri.height - 20, { steps: 6 });
  await page.mouse.up();
  await rowOn(page, "2031-03-12");
  await page.keyboard.type("Retreat");
  await page.keyboard.press("Enter");
  await expect.poll(() => read("Retreat")).toMatch(joined("kind: event\\nstart: 2031-03-12\\nend: 2031-03-14\\n"));
});

test.describe("a week's list under a finger", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("a swipe scrolls and opens nothing; a tap on the empty part of a day opens a row, a finger's height", async ({ page }) => {
    const names = [10, 11, 12, 13, 14, 15, 16].flatMap((d) =>
      [9, 11, 14].map((h) =>
        write(`at-${d}-${h}`, `Meeting ${d} at ${h}`, [`start: 2031-03-${d}T${String(h).padStart(2, "0")}:00Z`]),
      ),
    );
    await calendar(page, "calendar=week&date=2031-03-12", names[0]);
    await expect(list(page)).toHaveAttribute("data-dag-cal-list", "bands");
    /* Under a day's heading, beside its rows: nothing is there. */
    const empty = async (day: string) => {
      const b = (await dayOfList(page, day).boundingBox())!;
      return { x: b.x + 12, y: b.y + b.height - 8 };
    };

    const from = await empty("2031-03-12");
    const touch = await page.context().newCDPSession(page);
    const send = (type: "touchStart" | "touchMove" | "touchEnd", y?: number) =>
      touch.send("Input.dispatchTouchEvent", { type, touchPoints: y === undefined ? [] : [{ x: from.x, y }] });
    await send("touchStart", from.y);
    for (let up = 20; up <= 200; up += 20) await send("touchMove", from.y - up);
    await send("touchEnd");
    await expect.poll(() => list(page).evaluate((el) => el.scrollTop)).toBeGreaterThan(50);
    await expect(newRow(page)).toHaveCount(0);

    /* The fling runs on after the finger has gone: back to the top once it has stopped. */
    await expect(async () => {
      await list(page).evaluate((el) => el.scrollTo(0, 0));
      await page.waitForTimeout(200);
      expect(await list(page).evaluate((el) => el.scrollTop)).toBe(0);
    }).toPass({ timeout: 10_000 });
    const at = await empty("2031-03-12");
    await page.touchscreen.tap(at.x, at.y);
    await rowOn(page, "2031-03-12");
    expect((await rowWords(page).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    /* 16px, under which a phone zooms in on a field it focuses. */
    expect(Number.parseFloat(await rowWords(page).evaluate((el) => getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
});
