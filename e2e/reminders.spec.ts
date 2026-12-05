import fs from "node:fs";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";
import { openSettings } from "./sidebar";

/**
 * A reminder on an event (#737): `remind: 30m` notifies that long before the start, once, while the
 * app is open; pressing it opens the calendar on the event; Settings says it is silent when the app is
 * closed, and whether this browser may show it.
 *
 * The browser's `Notification` is replaced by a recorder before the page loads, so the check reads
 * what was shown and presses it, as a person would press the system's.
 */

let folder = "";
let dir = "";
let problems: string[] = [];

test.beforeEach(({ page }, info) => {
  folder = `e2e-remind-${info.testId}`;
  dir = path.join(BOARDS, folder);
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

/** A `Notification` that records what it was asked to show, allowed. */
async function recordNotifications(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const shown: { title: string; body: string; tag: string; onclick: (() => void) | null }[] = [];
    class Recorded {
      static permission = "granted";
      static requestPermission = () => Promise.resolve("granted");
      onclick: (() => void) | null = null;
      constructor(
        public title: string,
        options: { body?: string; tag?: string } = {},
      ) {
        Object.assign(this, { body: options.body ?? "", tag: options.tag ?? "" });
        shown.push(this as never);
      }
      close() {}
    }
    Object.assign(window, { Notification: Recorded, __shown: shown });
  });
}

const shown = (page: Page) =>
  page.evaluate(() =>
    ((window as unknown as { __shown?: { title: string; body: string; tag: string }[] }).__shown ?? []).map((n) => ({
      title: n.title,
      body: n.body,
      tag: n.tag,
    })),
  );

/** A time `minutes` from now, as a `start:` with its offset writes it, in UTC. */
const fromNow = (minutes: number) => `${new Date(Date.now() + minutes * 60_000).toISOString().slice(0, 16)}Z`;

test("a reminder due now is shown once, and pressing it opens the calendar on its event", async ({ page }) => {
  await recordNotifications(page);
  const name = `${folder}/standup`;
  fs.writeFileSync(
    path.join(dir, "standup.note.md"),
    `---\ntitle: Standup\nkind: event\nstart: ${fromNow(10)}\nwhere: Room 4\nremind: 30m\n---\nWhat it is about.\n`,
  );
  await page.goto("/");

  await expect
    .poll(async () => (await shown(page)).filter((n) => n.tag.startsWith(`${name}@`)).length, { timeout: 15_000 })
    .toBe(1);
  const [note] = (await shown(page)).filter((n) => n.tag.startsWith(`${name}@`));
  expect(note!.title).toBe("Standup");
  expect(note!.body).toMatch(/^Starts in (9|10) minutes · .+ · Room 4$/);

  /* The press: the calendar, on the event's day, with the event in front. */
  await page.evaluate((tag) => {
    const all = (window as unknown as { __shown: { tag: string; onclick: (() => void) | null }[] }).__shown;
    all.find((n) => n.tag === tag)!.onclick!();
  }, note!.tag);
  await expect.poll(() => new URL(page.url()).searchParams.get("calendar")).toBeTruthy();
  expect(new URL(page.url()).searchParams.get("date")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.getAttribute("data-dag-cal-item") ?? null), { timeout: 15_000 })
    .toBe(name);

  /* Once: a reload in the same minute shows nothing again. */
  await page.reload();
  await expect(page.locator("[data-dag-calendar]")).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(1_500);
  expect((await shown(page)).filter((n) => n.tag.startsWith(`${name}@`))).toEqual([]);
});

test("an event that has started, or has no reminder, shows nothing", async ({ page }) => {
  await recordNotifications(page);
  fs.writeFileSync(path.join(dir, "late.note.md"), `---\nkind: event\nstart: ${fromNow(-5)}\nremind: 30m\n---\n`);
  fs.writeFileSync(path.join(dir, "plain.note.md"), `---\nkind: event\nstart: ${fromNow(5)}\n---\n`);
  fs.writeFileSync(path.join(dir, "odd.note.md"), `---\nkind: event\nstart: ${fromNow(5)}\nremind: soon\n---\n`);
  /* The listing that carries the events, answered: the reminders are looked at as it lands. */
  await Promise.all([
    page.waitForResponse((r) => r.url().includes("/__board/list") && r.ok(), { timeout: 15_000 }),
    page.goto("/"),
  ]);
  await page.waitForTimeout(1_500);
  expect((await shown(page)).filter((n) => n.tag.startsWith(`${folder}/`))).toEqual([]);
});

test("Settings says a reminder is silent while the app is closed, and that this browser allows them", async ({ page }) => {
  await recordNotifications(page);
  await page.goto("/");
  await openSettings(page, "calendar");
  const row = page.locator("[data-dag-setting-reminders]");
  await expect(row).toContainText("only while AnyDag is open");
  await expect(row).toContainText("When the app is closed nothing is shown, then or later.");
  await expect(row.locator("[data-dag-setting-reminders-state]")).toHaveAttribute("data-dag-setting-reminders-state", "granted");
  await expect(row).toContainText("Allowed in this browser.");
  await expect(row.locator("[data-dag-setting-reminders-allow]")).toHaveCount(0);
});
