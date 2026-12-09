import fs from "node:fs";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";

/**
 * An outside event kept in the vault (#739), beside `calendars.spec.ts`: *Keep in the vault* on an
 * outside event's menu makes one file and one row; when the outside event moves, the row is drawn at
 * the new time and offers to follow it, and the file's bytes do not change until that offer is taken;
 * when it is gone, the file stays and its row says so.
 *
 * The other calendars are this machine's, shared by the whole suite: this test names its calendar and
 * its event after its id, puts them in May 2034, a month no other spec draws, and removes the calendar
 * and the one file it made afterwards. "The calendar file read again" is the calendar removed and added
 * once more under the same name, which is what a calendar read from a file allows.
 */

let name = "";
let title = "";
let problems: string[] = [];

/** The calendar file: the review at `at` (`YYYYMMDDTHHMMSS`, UTC, an hour long), or none. */
const ics = (uid: string, at: string | null) =>
  [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    ...(at
      ? [
          "BEGIN:VEVENT",
          `UID:${uid}`,
          `SUMMARY:${title}`,
          `DTSTART:${at}Z`,
          `DTEND:${at.slice(0, 9)}${String(Number(at.slice(9, 11)) + 1).padStart(2, "0")}${at.slice(11)}Z`,
          "END:VEVENT",
        ]
      : []),
    "BEGIN:VEVENT",
    "UID:other@e2e",
    "SUMMARY:Something else",
    "DTSTART;VALUE=DATE:20340501",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");

async function removeMine(page: Page): Promise<void> {
  const listed = (await (await page.request.get("/api/calendars")).json()) as { calendars: { id: string; name: string }[] };
  for (const c of listed.calendars.filter((c) => c.name === name))
    await page.request.post("/api/calendars/remove", { data: { id: c.id } });
}

/** This test's calendar, from `text`, in place of the one it had. */
async function calendar(page: Page, text: string): Promise<void> {
  await removeMine(page);
  const res = await page.request.post("/api/calendars/add", { data: { name, text } });
  expect(res.ok()).toBe(true);
}

const file = () => path.join(BOARDS, `${title}.md`);

test.beforeEach(({ page }, info) => {
  name = `e2e kept ${info.testId}`;
  title = `Review ${info.testId}`;
  problems = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") problems.push(msg.text());
  });
  page.on("pageerror", (e) => problems.push(String(e)));
});

test.afterEach(async ({ page }) => {
  if (name) await removeMine(page);
  /* Only the one file this test made, by its own name (`CLAUDE.md`, *Things that will bite*). */
  if (title) fs.rmSync(file(), { force: true });
  name = "";
  title = "";
  expect(problems, "console output").toEqual([]);
});

async function week(page: Page): Promise<void> {
  await page.goto("/?calendar=week&date=2034-05-09");
  await expect(page.locator("[data-dag-calendar]")).toBeVisible({ timeout: 15_000 });
}

test("an outside event kept in the vault is one file and one row, and follows its event only when asked", {
  tag: ["@smoke", "@J-CALENDARS"],
}, async ({ page }) => {
  const uid = `review-${title.replace(/\W+/g, "-")}@e2e`;
  await calendar(page, ics(uid, "20340509T090000"));
  await week(page);

  const outside = page.locator("[data-outside]", { hasText: title });
  await expect(outside).toHaveCount(1);
  await outside.click({ button: "right" });
  await page.locator('[data-dag-cal-menu] [data-dag-cal-menu-item="keep"]').click();

  /* One file, and one row: the file's, standing for the outside event too. */
  const row = page.locator(`[data-dag-cal-item="${title}"]`);
  await expect(row).toHaveAttribute("data-dag-cal-kept", "same");
  await expect(outside).toHaveCount(0);
  const kept = fs.readFileSync(file(), "utf8");
  expect(kept).toContain(`from: ${name}\nuid: ${uid}\n`);
  expect(kept).not.toMatch(/https?:|webcal:/);

  /* The outside event moves a day on: the row is drawn there and says so; the file is as it was. */
  await calendar(page, ics(uid, "20340510T130000"));
  await week(page);
  await expect(row).toHaveAttribute("data-dag-cal-kept", "moved");
  await expect(row.locator("[data-dag-cal-kept-said]")).toHaveText("Moved");
  await expect(page.locator("[data-outside]", { hasText: title })).toHaveCount(0);
  expect(fs.readFileSync(file(), "utf8")).toBe(kept);

  /* Taking the offer moves the file to the new time, and nothing else in it. */
  await row.click({ button: "right" });
  await page.locator('[data-dag-cal-menu] [data-dag-cal-menu-item="follow"]').click();
  await expect.poll(() => fs.readFileSync(file(), "utf8")).toContain("start: 2034-05-10");
  await expect(row).toHaveAttribute("data-dag-cal-kept", "same");
  expect(fs.readFileSync(file(), "utf8")).toContain(`from: ${name}\nuid: ${uid}\n`);

  /* Gone from its calendar: the file stays, and its row says so in words. */
  await calendar(page, ics(uid, null));
  await week(page);
  await expect(row).toHaveAttribute("data-dag-cal-kept", "gone");
  await expect(row.locator("[data-dag-cal-kept-said]")).toHaveText(`Gone from ${name}`);
  expect(fs.existsSync(file())).toBe(true);

  /* Not added on this machine: a plain event at its own time, nothing said. */
  await removeMine(page);
  await week(page);
  await expect(row).toBeVisible();
  await expect(row).not.toHaveAttribute("data-dag-cal-kept", /.+/);
});

test("in a week's list another calendar's event is told from the vault's own by its shape", async ({ page }) => {
  await calendar(page, ics(`shape-${title.replace(/\W+/g, "-")}@e2e`, "20340509T090000"));
  fs.writeFileSync(file(), `---\nkind: event\nstart: 2034-05-09T11:00Z\n---\n`);
  const outside = page.locator("[data-dag-cal-list] [data-outside]", { hasText: title });
  const own = page.locator(`[data-dag-cal-item="${title}"]`);

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await week(page);
    await expect(outside).toHaveCount(1);
    await expect(own).toBeVisible();
    /* A line style, which is there with the colours off: dashed down the side, and no link. */
    await expect(outside).toHaveCSS("border-left-style", "dashed");
    await expect(outside).toHaveCSS("border-left-width", "2px");
    await expect(own).not.toHaveCSS("border-left-style", "dashed");
    expect(await outside.getAttribute("href")).toBeNull();
    expect(await own.getAttribute("href")).toContain("note=");
  }
});
