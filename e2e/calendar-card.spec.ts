import fs from "node:fs";
import path from "node:path";

import { BOARDS } from "./boards";
import { card, openFromCard, pickDay, pressForCard, typeTime } from "./card";
import { lineWord } from "./fileline";
import { expect, test, type Locator, type Page } from "./fixture";

/**
 * The card a press on a thing of the calendar opens (#745), and an event's page. A press opens a card
 * **beside** the thing — never over it, so a week keeps its seven columns — Enter again opens the page
 * in a tab, Escape gives the thing back in hand; a changed *when* writes the file and the row moves; a
 * repeating event asks *this one* or *all*; another calendar's event has only *Keep in the vault*; and
 * no browser date or time field draws anywhere an event is asked for.
 *
 * Like `calendar.spec.ts`, each test works inside a project of its own and its events sit in March
 * 2031, far from anybody else's today.
 */

let folder = "";
let dir = "";
let called = "";
let problems: string[] = [];

test.beforeEach(({ page }, info) => {
  folder = `e2e-card-${info.testId}`;
  dir = path.join(BOARDS, folder);
  called = `Card check ${info.testId}`;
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
const read = (leaf: string) => (fs.existsSync(file(leaf)) ? fs.readFileSync(file(leaf), "utf8") : "");

function write(leaf: string, title: string, lines: string[] = [], body = "What it is about, in a few words.\n"): string {
  fs.writeFileSync(
    file(leaf),
    `---\ntitle: ${JSON.stringify(title)}\nproject: ${called}\n${lines.map((l) => `${l}\n`).join("")}---\n${body}`,
  );
  return `${folder}/${leaf}`;
}

const project = () => {
  fs.writeFileSync(file("project"), `---\ntitle: ${JSON.stringify(called)}\nkind: project\nstate: active\n---\n`);
  return `${folder}/project`;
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

async function calendar(page: Page, query: string, expectItem: string) {
  const id = await idOf(page, project());
  await page.goto(`/?project=${id}&${query}`);
  await expect(page.locator("[data-dag-calendar]")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator(`[data-dag-cal-item="${expectItem}"]`).first()).toBeVisible({ timeout: 15_000 });
}

const WEEK = "calendar=week&date=2031-03-12";
const row = (page: Page, name: string) => page.locator(`[data-dag-cal-item="${name}"]`).first();
const dayOf = (page: Page, day: string) => page.locator(`[data-dag-cal-list] [data-dag-cal-day="${day}"]`);

/** Two rectangles share no pixel. */
async function apart(a: Locator, b: Locator): Promise<void> {
  const [x, y] = [(await a.boundingBox())!, (await b.boundingBox())!];
  const overlap = x.x < y.x + y.width && y.x < x.x + x.width && x.y < y.y + y.height && y.y < x.y + x.height;
  expect(overlap, `${JSON.stringify(x)} and ${JSON.stringify(y)} meet`).toBe(false);
}

test("a press on an event opens its card beside it, the week keeps its seven columns, Enter opens the page and Escape gives the row back", async ({
  page,
}, info) => {
  void info;
  await page.setViewportSize({ width: 1440, height: 900 });
  const talk = write("talk", "Keynote", ["start: 2031-03-12T09:00Z", "end: 2031-03-12T10:30Z", "where: Room 4"]);
  await calendar(page, WEEK, talk);
  const list = page.locator('[data-dag-cal-list="columns"]');
  await expect(list).toBeVisible();
  const days = list.locator("[data-dag-cal-day]");
  await expect(days).toHaveCount(7);
  const widths = await days.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().width)));

  const thing = row(page, talk);
  const open = await pressForCard(page, thing);
  await expect(open).toHaveAttribute("data-dag-calcard", "event");
  await expect(open.locator("[data-dag-calcard-title]")).toHaveText("Keynote");
  /* The line is the page's own, and the start of the text under it. */
  await expect(open.locator("[data-dag-fileline-where]")).toHaveText("Room 4");
  await expect(open.locator("[data-dag-calcard-text]")).toContainText("What it is about");
  /* Beside it, never over it, and the week is as wide as it was. */
  await apart(open, thing);
  await expect(days).toHaveCount(7);
  expect(await days.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().width)))).toEqual(widths);
  /* The thing in hand is told by a fill and a weight, not a hue. */
  await expect(thing).toHaveAttribute("data-dag-card-open", "");
  await expect(open.locator("[data-dag-calcard-open]")).toBeFocused();

  /* Escape closes the card, and the row is still in hand. */
  await page.keyboard.press("Escape");
  await expect(open).toHaveCount(0);
  await expect(thing).toBeFocused();
  await expect(thing).not.toHaveAttribute("data-dag-card-open", "");

  /* Enter on the row opens the card; Enter again opens the thing as a page. */
  await page.keyboard.press("Enter");
  await expect(open).toBeVisible();
  await page.keyboard.press("Enter");
  await expect.poll(() => new URL(page.url()).searchParams.get("note")).toBe(talk);
  await expect(lineWord(page, "when")).toBeVisible({ timeout: 15_000 });
});

test("the card is beside its thing at 1024px and 390px too", async ({ page }) => {
  const talk = write("talk", "Keynote", ["start: 2031-03-12T09:00Z", "end: 2031-03-12T10:30Z"]);
  for (const width of [1024, 390]) {
    await page.setViewportSize({ width, height: width > 700 ? 800 : 844 });
    await calendar(page, WEEK, talk);
    const open = await pressForCard(page, row(page, talk));
    await apart(open, row(page, talk));
    const box = (await open.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    await page.keyboard.press("Escape");
    await expect(open).toHaveCount(0);
  }
});

test("a changed when, set on the card, writes the file and the row moves", async ({ page }) => {
  const talk = write("talk", "Keynote", ["start: 2031-03-12T09:00Z", "end: 2031-03-12T10:30Z"]);
  await calendar(page, WEEK, talk);
  await expect(dayOf(page, "2031-03-12").locator(`[data-dag-cal-item="${talk}"]`)).toBeVisible();
  const open = await pressForCard(page, row(page, talk));
  await open.locator("[data-dag-fileline-when]").click();
  const when = page.locator('[data-dag-fileline-card="when"]');
  await expect(when).toBeVisible();
  /* A day is a word that opens the app's own menu, and a time is typed: no browser field draws either. */
  await expect(when.locator("input[type=date], input[type=time]")).toHaveCount(0);
  await pickDay(page, when.locator("[data-dag-eventbar-start-day]"), "2031-03-14");
  await typeTime(when.locator("[data-dag-eventbar-start-time]"), "16:30");
  await expect.poll(() => read("talk")).toMatch(/start: 2031-03-14T16:30[+-]\d{2}:\d{2}\n/);
  await expect(dayOf(page, "2031-03-14").locator(`[data-dag-cal-item="${talk}"]`)).toBeVisible();
  await expect(dayOf(page, "2031-03-12").locator(`[data-dag-cal-item="${talk}"]`)).toHaveCount(0);
});

test("a time that is no time is put back, and says what a time looks like", async ({ page }) => {
  const talk = write("talk", "Keynote", ["start: 2031-03-12T09:00Z", "end: 2031-03-12T10:30Z"]);
  await page.goto(`/?note=${encodeURIComponent(talk)}`);
  await lineWord(page, "when").click();
  const when = page.locator('[data-dag-fileline-card="when"]');
  const time = when.locator("[data-dag-eventbar-start-time]");
  const was = await time.inputValue();
  const before = read("talk");
  await typeTime(time, "5pm");
  await expect(when.locator("[data-dag-time-refused]")).toContainText("is not a time");
  await expect(time).toHaveValue(was);
  expect(read("talk")).toBe(before);
  /* 930 is a time: it is read as 09:30. */
  await typeTime(time, "930");
  await expect(time).toHaveValue("09:30");
  await expect.poll(() => read("talk")).toMatch(/start: 2031-03-12T09:30[+-]\d{2}:\d{2}\n/);
});

test("a task and a project's milestone open cards too, each with its own line", async ({ page }) => {
  const ship = write("ship", "Ship it", ["kind: task", "state: todo", "due: 2031-03-12"]);
  await calendar(page, WEEK, ship);
  const open = await pressForCard(page, row(page, ship));
  await expect(open).toHaveAttribute("data-dag-calcard", "task");
  await expect(open.locator("[data-dag-fileline-due]")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(open).toHaveCount(0);
  /* Another press, then *Open*: the task's page. */
  await pressForCard(page, row(page, ship));
  await openFromCard(page);
  await expect.poll(() => new URL(page.url()).searchParams.get("note")).toBe(ship);
});

test("a repeating event says how it repeats, and changing its time asks this one or all", async ({ page }) => {
  const review = write("review", "Review", [
    "kind: event",
    "start: 2031-03-07T09:00Z",
    "end: 2031-03-07T10:00Z",
    "repeat: weekly",
    "until: 2031-03-28",
    "skip: [2031-03-21]",
  ]);
  await calendar(page, "calendar=week&date=2031-03-14", review);
  const friday = page.locator(`[data-dag-cal-item="${review}"][data-dag-cal-occurrence="2031-03-14"]`);
  const open = await pressForCard(page, friday);
  await expect(open.locator("[data-dag-fileline-repeat]")).toContainText("Weekly");
  await expect(open.locator("[data-dag-fileline-skip]")).toBeVisible();

  /* A time changed asks: *this one* names the day, *all* moves the series' file. */
  await open.locator("[data-dag-fileline-when]").click();
  await typeTime(page.locator('[data-dag-fileline-card="when"] [data-dag-eventbar-start-time]'), "11:00");
  const ask = page.locator("[data-dag-cal-scope]");
  await expect(ask).toBeVisible();
  await expect(ask.locator('[data-dag-cal-scope-item="this"]')).toBeFocused();
  await ask.locator('[data-dag-cal-scope-item="all"]').click();
  await expect.poll(() => read("review")).toMatch(/start: 2031-03-07T11:00[+-]\d{2}:\d{2}\n/);
  expect(read("review")).toContain("repeat: weekly\nuntil: 2031-03-28\nskip: [2031-03-21]\n");

  /* Its rule is every occurrence's, and asks nothing. */
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  const again = await pressForCard(page, friday);
  await again.locator("[data-dag-fileline-repeat]").click();
  await page.locator('[data-dag-event-menu="repeat"] [data-dag-event-repeat="daily"]').click();
  await expect.poll(() => read("review")).toContain("repeat: daily\n");
  await expect(page.locator("[data-dag-cal-scope]")).toHaveCount(0);
});

test("a stop before the series starts is refused in words, and the file keeps its day", async ({ page }) => {
  const review = write("review", "Review", [
    "kind: event",
    "start: 2031-03-07T09:00Z",
    "end: 2031-03-07T10:00Z",
    "repeat: weekly",
    "until: 2031-03-28",
  ]);
  await calendar(page, "calendar=week&date=2031-03-14", review);
  const friday = page.locator(`[data-dag-cal-item="${review}"][data-dag-cal-occurrence="2031-03-14"]`);
  const open = await pressForCard(page, friday);
  await expect(open.locator("[data-dag-fileline-repeat]")).toContainText("Mar 28");
  /* *Stops on another day…*, then 1 February, before the series starts on 7 March. */
  await open.locator("[data-dag-fileline-repeat]").click();
  await page.locator('[data-dag-event-until="pick"]').click();
  const month = page.locator(".dag-datepick");
  await expect(month).toBeVisible();
  await month.locator("[data-dag-cal-jump-prev]").click();
  await month.locator('[data-dag-cal-jump-day="2031-02-01"]:not([data-out])').click();
  await expect(page.locator("[data-dag-calendar-refused]")).toContainText("is before the series starts");
  /* Nothing was written, and the card still says the day the series stops. */
  expect(read("review")).toContain("until: 2031-03-28");
  await expect(open.locator("[data-dag-fileline-repeat]")).toContainText("Mar 28");
});

test("an event's page has one line of words each a control, and no browser date or time field", async ({ page }) => {
  const talk = write("talk", "Keynote", ["start: 2031-03-12T09:00Z", "end: 2031-03-12T10:30Z", "where: Room 4"]);
  await page.goto(`/?note=${encodeURIComponent(talk)}`);
  await expect(lineWord(page, "when")).toBeVisible({ timeout: 15_000 });
  for (const w of ["when", "where", "remind"]) await expect(lineWord(page, w)).toBeVisible();
  await lineWord(page, "remind").click();
  await page.locator('[data-dag-event-remind="30m"]').click();
  await expect.poll(() => read("talk")).toMatch(/\nremind: /);
  await expect(lineWord(page, "remind")).toContainText("Reminder");
  await lineWord(page, "when").click();
  await expect(page.locator("input[type=date], input[type=time], input[type=datetime-local]")).toHaveCount(0);
});

test("everything the pointer reaches the keyboard reaches, and each control shows the focus ring", async ({ page }) => {
  const talk = write("talk", "Keynote", ["start: 2031-03-12T09:00Z", "end: 2031-03-12T10:30Z", "where: Room 4"]);
  await calendar(page, WEEK, talk);
  const thing = row(page, talk);
  await thing.focus();
  await page.keyboard.press("Enter");
  const open = card(page);
  await expect(open).toBeVisible();
  /* The focus starts on *Open*; backwards, the card's words, each with the one focus ring. */
  const seen: string[] = [];
  for (let i = 0; i < 6; i++) {
    const at = open.locator(":focus");
    if (await at.count()) {
      expect(
        await at.evaluate((el) => getComputedStyle(el).boxShadow),
        `${await at.getAttribute("class")} shows a ring`,
      ).not.toBe("none");
      seen.push((await at.evaluate((el) => Array.from(el.attributes).find((a) => a.name.startsWith("data-dag-"))?.name)) ?? "");
    }
    await page.keyboard.press("Shift+Tab");
  }
  expect(seen.length).toBeGreaterThanOrEqual(3);
  /* The line's words come before *Open* in the card's order, and all take Enter. */
  await open.locator("[data-dag-fileline-where]").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator('[data-dag-fileline-card="where"]')).toBeVisible();
});

test("the menu of an event offers open, open in a new tab, duplicate, turn into, copy the link and move to trash", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => undefined);
  const talk = write("talk", "Keynote", ["start: 2031-03-12T09:00Z", "end: 2031-03-12T10:30Z"]);
  await calendar(page, WEEK, talk);
  await row(page, talk).click({ button: "right" });
  const menu = page.locator("[data-dag-cal-menu]");
  const items = await menu.locator("[data-dag-cal-menu-item]").evaluateAll((els) => els.map((e) => e.textContent?.trim()));
  expect(items).toEqual([
    "Open",
    "Open in a new tab",
    "Duplicate",
    "Turn into a note",
    "Turn into a task",
    "Turn into a project",
    "Copy the link",
    "Move to trash",
  ]);
});

test("another calendar's event opens a card with its calendar and Keep in the vault, and nothing that changes it", async ({
  page,
}, info) => {
  const name = `e2e card ${info.testId}`;
  const title = `Outside ${info.testId}`;
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "BEGIN:VEVENT",
    `UID:card-${info.testId}@e2e`,
    `SUMMARY:${title}`,
    "DTSTART:20340509T090000Z",
    "DTEND:20340509T100000Z",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
  const remove = async () => {
    const listed = (await (await page.request.get("/api/calendars")).json()) as { calendars: { id: string; name: string }[] };
    for (const c of listed.calendars.filter((c) => c.name === name))
      await page.request.post("/api/calendars/remove", { data: { id: c.id } });
  };
  await remove();
  try {
    expect((await page.request.post("/api/calendars/add", { data: { name, text: ics } })).ok()).toBe(true);
    await page.goto("/?calendar=week&date=2034-05-09");
    const outside = page.locator("[data-outside]", { hasText: title });
    const open = await pressForCard(page, outside);
    await expect(open).toHaveAttribute("data-dag-calcard", "outside");
    await expect(open).toContainText(name);
    await expect(open.locator("[data-dag-calcard-keep]")).toBeVisible();
    /* Nothing on it changes the event: no word is a control, no field is drawn. */
    await expect(open.locator("[data-dag-fileline-when], input, textarea, select")).toHaveCount(0);
    await open.locator("[data-dag-calcard-keep]").click();
    const kept = path.join(BOARDS, `${title}.md`);
    await expect.poll(() => fs.existsSync(kept)).toBe(true);
    fs.rmSync(kept, { force: true });
  } finally {
    await remove();
    fs.rmSync(path.join(BOARDS, `${title}.md`), { force: true });
  }
});

test("a series' own page asks this one or all too, and names the day this one means", async ({ page }) => {
  const review = write("review", "Review", [
    "kind: event",
    "start: 2031-03-07T09:00Z",
    "end: 2031-03-07T10:00Z",
    "repeat: weekly",
    "until: 2031-03-28",
  ]);
  await page.goto(`/?note=${encodeURIComponent(review)}`);
  await lineWord(page, "when").click();
  const when = page.locator('[data-dag-fileline-card="when"]');
  await typeTime(when.locator("[data-dag-eventbar-start-time]"), "11:15");
  const ask = page.locator("[data-dag-cal-scope]");
  await expect(ask).toBeVisible();
  /* With no occurrence in hand, this one is the next from today: the question names it. */
  await expect(ask.locator('[data-dag-cal-scope-item="this"]')).toContainText("Mar 7");
  await ask.locator('[data-dag-cal-scope-item="this"]').click();
  await expect
    .poll(() => fs.existsSync(file("Review 2031-03-07")) || fs.existsSync(path.join(dir, "Review 2031-03-07.md")))
    .toBe(true);
  /* The series itself is not moved: it skips the day. */
  expect(read("review")).toContain("start: 2031-03-07T09:00Z");
  expect(read("review")).toContain("skip: [2031-03-07]");
});

/**
 * How the card looks, in every theme: the row in hand (`paper200` and heavy) and the card beside it,
 * cut out of the page so the sidebar and the other days do not make the picture. At 1440px in the four
 * themes, and at 390px in the two Paper ones, where the card is under its row and the column's width.
 */
for (const [theme, width] of [
  ["paper", 1440],
  ["paper-dark", 1440],
  ["neutral", 1440],
  ["neutral-dark", 1440],
  ["paper", 390],
  ["paper-dark", 390],
] as const) {
  test(`the card by its row, in ${theme} at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width > 700 ? 900 : 844 });
    const talk = write("talk", "Keynote", ["start: 2031-03-12T09:00Z", "end: 2031-03-12T10:30Z", "where: Room 4", "remind: 30m"]);
    const id = await idOf(page, project());
    await page.goto(`/?project=${id}&${WEEK}&theme=${theme}`);
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme, { timeout: 30_000 });
    await expect(row(page, talk)).toBeVisible({ timeout: 15_000 });
    const thing = row(page, talk);
    const open = await pressForCard(page, thing);
    await expect(open.locator("[data-dag-calcard-text]")).toBeVisible();
    const [a, b] = [(await thing.boundingBox())!, (await open.boundingBox())!];
    const x = Math.max(0, Math.min(a.x, b.x) - 8);
    const y = Math.max(0, Math.min(a.y, b.y) - 8);
    const clip = {
      x,
      y,
      width: Math.min(width - x, Math.max(a.x + a.width, b.x + b.width) + 8 - x),
      height: Math.max(a.y + a.height, b.y + b.height) + 8 - y,
    };
    await expect(page).toHaveScreenshot(`calendar-card-${theme}-${width}.png`, { clip });
  });
}
