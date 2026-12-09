import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";
import { openDisplay } from "./header";
import { openSettings } from "./sidebar";

/**
 * Other calendars (#738): one added in Settings → This computer → Other calendars, its events drawn on
 * the calendar among the vault's — dashed, not a link, not moved — and removed again.
 *
 * The calendars are this machine's, so every test in the suite shares them: each test names its own
 * calendar after its id, puts its events in March 2033, a month no other spec draws, and removes what it
 * added afterwards whether it passed or not. Other calendar specs filter to a project of their own,
 * which leaves an outside event out. An address is never read here — the server refuses everything on
 * this machine — so what an address does is the unit suite's (`test/server/calendars.test.ts`); here,
 * that the page says the server's refusal and adds nothing.
 */

let name = "";
let problems: string[] = [];

const ics = (calname: string) =>
  [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `X-WR-CALNAME:${calname}`,
    "BEGIN:VEVENT",
    "UID:standup@e2e",
    "SUMMARY:Weekly sync",
    "DTSTART:20330301T090000Z",
    "DTEND:20330301T093000Z",
    "RRULE:FREQ=WEEKLY;COUNT=4",
    "END:VEVENT",
    "BEGIN:VEVENT",
    "UID:html@e2e",
    'SUMMARY:<img src=x onerror="window.__ran=1">Offsite',
    "DTSTART;VALUE=DATE:20330310",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");

async function removeMine(page: Page): Promise<void> {
  const listed = (await (await page.request.get("/api/calendars")).json()) as { calendars: { id: string; name: string }[] };
  for (const c of listed.calendars.filter((c) => c.name === name))
    await page.request.post("/api/calendars/remove", { data: { id: c.id } });
}

test.beforeEach(({ page }, info) => {
  name = `e2e ${info.testId}`;
  problems = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") problems.push(msg.text());
  });
  page.on("pageerror", (e) => problems.push(String(e)));
});

test.afterEach(async ({ page }) => {
  if (name) await removeMine(page);
  name = "";
  /* A refused add is a 400 the browser prints; nothing else may be. */
  expect(problems.filter((p) => !/the server responded with a status of (400|502)/.test(p))).toEqual([]);
});

/**
 * This test's own outside events: the other calendars are the whole suite's, and the two tests here
 * draw the same repeat in the same month, so a test counts only what its calendar says it is from.
 */
const mine = (page: Page, text: string) => page.locator(`[data-outside][title*="From ${name}, read"]`, { hasText: text });

/** The March 2033 month, every kind shown, no project. */
async function march(page: Page): Promise<void> {
  await page.goto("/?calendar=month&date=2033-03-15");
  await expect(page.locator("[data-dag-calendar]")).toBeVisible({ timeout: 15_000 });
}

test("a calendar added in Settings draws its events on the calendar, and removing it takes them away", {
  tag: ["@smoke", "@J-CALENDARS"],
}, async ({ page }) => {
  await page.goto("/");
  await openSettings(page, "calendars");
  const pane = page.locator('[data-dag-settings-pane="calendars"]');

  /* An address the server will not read is refused in its words, and nothing is added. */
  await pane.locator("[data-dag-calendars-name]").fill(name);
  await pane.locator("[data-dag-calendars-address]").fill("http://calendar.example/team.ics");
  await pane.locator("[data-dag-calendars-add]").click();
  await expect(pane.locator("[data-dag-calendars-problem]")).toContainText("Only an https:// or webcal:// address is read.");
  await pane.locator("[data-dag-calendars-address]").fill("https://127.0.0.1/team.ics");
  await pane.locator("[data-dag-calendars-add]").click();
  await expect(pane.locator("[data-dag-calendars-problem]")).toContainText("on this computer or its own network");
  await expect(pane.locator(`[data-dag-calendars-row]`, { hasText: name })).toHaveCount(0);
  await expect(pane.locator("[data-dag-calendars-address]")).toHaveAttribute("type", "password");

  /*
   * A calendar file, read once. The file stays until its row is drawn (#953): the browser is handed
   * the path, not the bytes, and reads it when the page asks `File.text()`, after `setInputFiles`
   * returns — removed before that, the page rightly says it could not be read and adds nothing.
   */
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-ics-"));
  const file = path.join(dir, "team.ics");
  fs.writeFileSync(file, ics(name));
  const row = pane.locator("[data-dag-calendars-row]", { hasText: name });
  try {
    await pane.locator("[data-dag-calendars-address]").fill("");
    await pane.locator("[data-dag-calendars-file-input]").setInputFiles(file);
    await expect(row).toBeVisible();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  await expect(row).toContainText("From a file, read");
  await page.keyboard.press("Escape");

  await march(page);
  const sync = mine(page, "Weekly sync");
  /* A repeat on each of its four Tuesdays. */
  await expect(sync).toHaveCount(4);
  const first = sync.first();
  /* Not a link, not moved, and it says where it is from. */
  expect(await first.evaluate((el) => el.tagName)).toBe("SPAN");
  await expect(first).not.toHaveAttribute("data-movable", "");
  await expect(first).toHaveAttribute("title", new RegExp(`From ${name}, read `));
  await expect(first).toHaveCSS("border-top-style", "dashed");

  /* A stranger's title is drawn as text: nothing in it is run or loaded. */
  const offsite = mine(page, "Offsite");
  await expect(offsite).toContainText('<img src=x onerror="window.__ran=1">Offsite');
  await expect(page.locator("[data-dag-calendar] img")).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __ran?: number }).__ran)).toBeUndefined();

  /* A press on it opens nothing and starts no event. */
  await first.click();
  await expect(page.locator("[data-dag-calendar]")).toBeVisible();
  expect(new URL(page.url()).searchParams.get("note")).toBeNull();

  await openSettings(page, "calendars");
  await page
    .locator('[data-dag-settings-pane="calendars"] [data-dag-calendars-row]', { hasText: name })
    .locator("[data-dag-calendars-remove]")
    .click();
  await page.locator("[data-dag-calendars-remove-confirm]").click();
  await expect(page.locator('[data-dag-settings-pane="calendars"] [data-dag-calendars-row]', { hasText: name })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(mine(page, "Weekly sync")).toHaveCount(0);
});

test("a calendar file dropped on the calendar is added, read once", async ({ page }) => {
  await march(page);
  const dropped = await page.evaluateHandle((text) => {
    const dt = new DataTransfer();
    dt.items.add(new File([text], "team.ics", { type: "text/calendar" }));
    return dt;
  }, ics(name));
  await page.dispatchEvent("[data-dag-calendar]", "dragover", { dataTransfer: dropped });
  await page.dispatchEvent("[data-dag-calendar]", "drop", { dataTransfer: dropped });
  await expect(page.locator("[data-dag-cal-dropped]")).toContainText(`Added ${name}, read once from the file.`);
  await expect(mine(page, "Weekly sync")).toHaveCount(4);
});

test("Display lists each other calendar by name, and turning one off hides its events and nothing else", async ({
  page,
}, info) => {
  /* A note of the vault's own on the same Tuesday, so what stays is seen to stay. */
  const folder = `e2e-calsoff-${info.testId}`;
  const dir = path.join(BOARDS, folder);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "kept.note.md"), '---\ntitle: "Kept here"\nkind: event\nstart: 2033-03-01\n---\n');
  try {
    await march(page);
    const dropped = await page.evaluateHandle((text) => {
      const dt = new DataTransfer();
      dt.items.add(new File([text], "team.ics", { type: "text/calendar" }));
      return dt;
    }, ics(name));
    await page.dispatchEvent("[data-dag-calendar]", "dragover", { dataTransfer: dropped });
    await page.dispatchEvent("[data-dag-calendar]", "drop", { dataTransfer: dropped });
    await expect(mine(page, "Weekly sync")).toHaveCount(4);
    const kept = page.locator(`[data-dag-cal-item="${folder}/kept"]`);
    await expect(kept).toBeVisible({ timeout: 15_000 });
    const listed = (await (await page.request.get("/api/calendars")).json()) as { calendars: { id: string; name: string }[] };
    const id = listed.calendars.find((c) => c.name === name)!.id;

    await openDisplay(page, "data-dag-calendar-show", "data-dag-calendar-show-menu");
    const row = page.locator(`[data-dag-calendar-outside="${id}"]`);
    await expect(row).toContainText(name);
    await expect(row).toContainText("Read ");
    await expect(row).toHaveAttribute("aria-pressed", "true");
    await row.click();
    await expect(row).toHaveAttribute("aria-pressed", "false");
    await expect(mine(page, "Weekly sync")).toHaveCount(0);
    await expect(mine(page, "Offsite")).toHaveCount(0);
    await expect(kept).toBeVisible();
    /* Kept in this browser, and said on Display as a number. */
    await page.reload();
    await expect(kept).toBeVisible({ timeout: 15_000 });
    await expect(mine(page, "Weekly sync")).toHaveCount(0);
    await expect(page.locator("[data-dag-calendar-show]")).toHaveAccessibleName("Display, 1 on");
    await openDisplay(page, "data-dag-calendar-show", "data-dag-calendar-show-menu");
    await page.locator(`[data-dag-calendar-outside="${id}"]`).click();
    await expect(mine(page, "Weekly sync")).toHaveCount(4);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
