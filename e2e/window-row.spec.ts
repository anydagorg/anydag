import fs from "node:fs";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Locator, type Page } from "./fixture";
import { detailsRow, expectDetails, toggleDetails } from "./more";
import { suiteVault } from "./vault";

/**
 * The two rows above every page (#667, decisions 3.2 and 5.0): the window row — Back, Forward, the
 * tabs, *Details* and *Assistant* — and the page header — where you are, the page's views, its
 * controls, More. 40px each; a header never wraps, and gives things up in `foldHeader`'s order.
 *
 * Every file lives in a folder of this check's own, cleaned up by name (`history.spec.ts`). The
 * board's title is long on purpose: it is what a narrower window has to make room for.
 */

let folder = "";
const LONG = "Candidates, jobs and the tenant they live in, as the schema has them";
const name = (file: string) => `${folder}/${file}`;

test.beforeEach(async ({ page }, info) => {
  folder = `e2e-windowrow-${info.testId.toLowerCase().replace(/[^a-z0-9]+/g, "")}`;
  fs.mkdirSync(path.join(BOARDS, folder), { recursive: true });
  fs.writeFileSync(
    path.join(BOARDS, folder, "a.board.md"),
    `---\ntitle: ${LONG}\n---\n\n\`\`\`md {#a x=0 y=0 w=320}\nA\n\`\`\`\n`,
  );
  fs.writeFileSync(path.join(BOARDS, folder, "b.board.md"), "---\ntitle: B\n---\n\n```md {#b x=0 y=0 w=320}\nB\n```\n");
  fs.writeFileSync(path.join(BOARDS, folder, "idea.note.md"), "---\ntitle: Idea\n---\n# Idea\n\nStart.\n");
  fs.writeFileSync(
    path.join(BOARDS, folder, "drill.quiz.md"),
    "---\ntitle: Drill\n---\n\nShort.\n\n## Yes? {#qyes}\n- [x] y\n- [ ] n\n",
  );
  const vault = await suiteVault(page.request);
  await expect
    .poll(
      async () => {
        const body = (await (await page.request.get("/__board/list", { params: { vault } })).json()) as {
          boards: string[];
          notes: string[];
        };
        return body.boards.includes(name("a")) && body.boards.includes(name("b")) && body.notes.includes(name("idea"));
      },
      { timeout: 10_000 },
    )
    .toBe(true);
});
test.afterEach(() => {
  if (folder) fs.rmSync(path.join(BOARDS, folder), { recursive: true, force: true });
  folder = "";
});

const row = (page: Page) => page.locator("[data-dag-windowrow]");
const header = (page: Page) => page.locator("[data-dag-pageheader]");
const item = (page: Page, id: string) => page.locator(`[data-dag-item="${id}"]`);

/** The rows between the window's top and the page's first pixel: each bar's box, top to bottom. */
async function rowsAbove(page: Page): Promise<{ top: number; height: number }[]> {
  return page.evaluate(() => {
    const docs = document.querySelector(".dag-docs");
    const frame = document.querySelector(".dag-docs__page:not([data-dag-docs-away])");
    const app = frame?.querySelector(".dag-app");
    const bars = [
      ...(docs ? Array.from(docs.children).filter((el) => el.matches("[data-dag-windowrow]")) : []),
      ...(app ? Array.from(app.children).filter((el) => el.matches("header")) : []),
    ];
    return bars.map((el) => {
      const r = el.getBoundingClientRect();
      return { top: Math.round(r.top), height: Math.round(r.height) };
    });
  });
}

const PAGES = [
  {
    what: "a board",
    url: () => `/?board=${name("a")}`,
    here: (page: Page) => expect(item(page, "a")).toBeVisible({ timeout: 10_000 }),
  },
  {
    what: "a note",
    url: () => `/?note=${name("idea")}`,
    here: (page: Page) => expect(page.locator(".dag-note-view")).toBeVisible({ timeout: 10_000 }),
  },
];

for (const { what, url, here } of PAGES) {
  test(`${what} has one 40px row above it at every width from 720px, and its controls are a corner on the page under it`, async ({
    page,
  }) => {
    await page.goto(url());
    await here(page);
    for (const width of [1440, 1280, 1024, 900, 800, 720]) {
      await page.setViewportSize({ width, height: 800 });
      /* The bar under the tabs went (#1150): the window row alone, and the page from its foot. */
      await expect.poll(() => rowsAbove(page), { message: `${width}px` }).toEqual([{ top: 0, height: 40 }]);
      await expect(header(page)).toHaveAttribute("data-dag-corner", "corner");
      /* The corner is inside the page, under the row, at its right, and nothing in it spills out of it. */
      const fits = await header(page).evaluate((corner) => {
        const box = corner.getBoundingClientRect();
        const page = corner.closest(".dag-docs__page")!.getBoundingClientRect();
        const inside = box.top >= 40 && box.right <= page.right + 0.5 && box.right > page.right - 40;
        const spill = Array.from(corner.querySelectorAll<HTMLElement>("button, input"))
          .filter((el) => el.offsetParent !== null)
          .some((el) => {
            const r = el.getBoundingClientRect();
            return r.top < box.top - 0.5 || r.bottom > box.bottom + 0.5 || r.right > box.right + 0.5 || r.left < box.left - 0.5;
          });
        return inside && !spill;
      });
      expect(fits, `${width}px`).toBe(true);
    }
  });
}

test("a board's long title is its tab's, and no folders or title are drawn over the canvas", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto(`/?board=${name("a")}`);
  await expect(item(page, "a")).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('[data-dag-doctab][aria-selected="true"]')).toHaveText(LONG);
  await expect(header(page).locator("[data-dag-crumb], [data-dag-open-boards]")).toHaveCount(0);
  /* Each control in the corner has a name, and says what it does on hover. */
  for (const control of await header(page).locator("button").all()) {
    if (!(await control.isVisible())) continue;
    await expect(control).toHaveAccessibleName(/\S/);
  }
});

test("Back and Forward are in the window row, and walk across tabs", async ({ page }) => {
  await page.goto(`/?board=${name("a")}`);
  await expect(item(page, "a")).toBeVisible({ timeout: 10_000 });
  const back = row(page).locator("[data-dag-history-back]");
  const forward = row(page).locator("[data-dag-history-forward]");
  await expect(header(page).locator("[data-dag-history-back]")).toHaveCount(0);

  /* A second tab, made from the row's `+`, and the first brought back: two entries, across two tabs. */
  await row(page).locator("[data-dag-doctab-new]").click();
  await expect(page.locator("[data-dag-welcome]")).toBeVisible();
  await expect(page.locator("[data-dag-doctab]")).toHaveCount(2);
  await back.click();
  await expect(item(page, "a")).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('[data-dag-doctab][aria-selected="true"]')).toHaveText(LONG);
  await expect(forward).toBeEnabled();
  await forward.click();
  await expect(page.locator("[data-dag-welcome]")).toBeVisible();
  await expect(forward).toBeDisabled();
});

test("Details is a row of the board's More, not a button of the window row, and opens the panel on the item selected", async ({
  page,
}) => {
  await page.goto(`/?board=${name("a")}`);
  await expect(item(page, "a")).toBeVisible({ timeout: 10_000 });
  const panel = page.locator(".dag-inspector");
  /* The window row holds the window's things only since #1150. */
  await expect(row(page).locator("[data-dag-details-toggle]")).toHaveCount(0);

  /* Nothing selected: a row of the corner's `⋯`, and it opens on the board's own properties (#670). */
  const details = await detailsRow(page);
  await expect(details).toBeEnabled();
  await expect(details).toHaveAttribute("title", /^Details \(/);
  await details.click();
  await expect(page.locator('[data-dag-details="board"] [data-dag-details-section="file"]')).toBeVisible();
  await expect(panel).toHaveCount(0);
  await toggleDetails(page);
  await expect(page.locator("[data-dag-details]")).toHaveCount(0);

  await item(page, "a").click();
  await expectDetails(page, false);
  await toggleDetails(page);
  await expect(panel).toBeVisible();
  await expectDetails(page, true);

  /* The keyboard reaches it: the `⋯`, its ring, the row, and Enter shuts the panel again. */
  const more = page.locator(".dag-docs__page:not([data-dag-docs-away]) [data-dag-page-more]");
  await page.keyboard.press("Shift");
  await more.focus();
  expect(await more.evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe("none");
  await page.keyboard.press("Enter");
  const tick = page.locator("[data-dag-page-more-menu] [data-dag-details-toggle]");
  await tick.focus();
  await page.keyboard.press("Enter");
  await expect(panel).toHaveCount(0);
  await expectDetails(page, false);
});

test("under 720px the tabs fold into the title and a count, and the count lists them", async ({ page }) => {
  await page.goto(`/?board=${name("a")}`);
  await expect(item(page, "a")).toBeVisible({ timeout: 10_000 });
  await row(page).locator("[data-dag-doctab-new]").click();
  await expect(page.locator("[data-dag-doctab]")).toHaveCount(2);
  await page.locator("[data-dag-doctab]").first().click();
  await expect(item(page, "a")).toBeVisible({ timeout: 10_000 });

  await page.setViewportSize({ width: 390, height: 844 });
  const fold = row(page).locator("[data-dag-doctabs-fold]");
  await expect(row(page).locator("[data-dag-doctabs]")).toBeHidden();
  await expect(fold).toBeVisible();
  await expect(fold).toContainText("2 tabs");
  await expect(fold).not.toContainText("open");
  await expect(fold).toHaveAttribute("aria-label", `${LONG}: 2 tabs`);
  /* One row above the page, the window row, a finger's height: the board's controls are its corner (#1150). */
  await expect.poll(() => rowsAbove(page)).toEqual([{ top: 0, height: 52 }]);

  await fold.focus();
  await page.keyboard.press("Enter");
  const menu = page.locator("[data-dag-doctabs-fold-menu]");
  await expect(menu).toBeVisible();
  await expect(menu.locator("[data-dag-doctabs-fold-item]")).toHaveCount(3);
  await expect(menu.getByRole("menuitemradio", { name: LONG })).toHaveAttribute("aria-checked", "true");
  await menu.getByRole("menuitemradio", { name: "Home" }).click();
  await expect(page.locator("[data-dag-welcome]")).toBeVisible();
  await expect(fold).toHaveAttribute("aria-label", "Home: 2 tabs");
});

/**
 * Every place on the page header (#668): Tasks, the calendar, the Graph, Quizzes and the trash draw
 * their controls on the one header — no bar of their own under it, nothing floating over the page —
 * so above each there are the same two 40px rows. Their view options are one button called
 * *Display*, never *Show* or *Colour*, reached by the keyboard as by the pointer, ringed when focused.
 */
const PLACES = [
  { what: "Tasks", url: "/?tasks=1", here: "[data-dag-tasks]", display: "[data-dag-tasks-display-button]" },
  { what: "This week", url: "/?tasks=week", here: '[data-dag-tasks="week"]', display: "[data-dag-tasks-display-button]" },
  {
    what: "the calendar",
    url: "/?calendar=month&date=2031-03-15",
    here: "[data-dag-calendar]",
    display: "[data-dag-calendar-show]",
  },
  { what: "the Graph", url: "/?graph=1", here: "[data-dag-graph-page]", display: "[data-dag-graph-display]" },
  { what: "Quizzes", url: "/?quizzes=1", here: "[data-dag-quizzes]", display: null },
  { what: "the trash", url: "/?trash=1", here: "[data-dag-trash]", display: null },
];

/** The places that keep the bar under the tabs (#1150, decision 3.5): the Calendar and the Tasks pages. */
const barred = (url: string) => /[?&](tasks|calendar)=/.test(url);
const rowsFor = (url: string) =>
  barred(url)
    ? [
        { top: 0, height: 40 },
        { top: 40, height: 40 },
      ]
    : [{ top: 0, height: 40 }];

/** The focused element's ring: a `box-shadow` in the accent, as `chrome.css` draws it. */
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

for (const { what, url, here, display } of PLACES) {
  test(`${what}: its controls in one box, the bar only on Tasks and the Calendar, and Display by the keyboard`, async ({
    page,
  }) => {
    await page.goto(url);
    await expect(page.locator(here)).toBeVisible({ timeout: 15_000 });
    for (const width of [1440, 1024]) {
      await page.setViewportSize({ width, height: 800 });
      await expect.poll(() => rowsAbove(page), { message: `${width}px` }).toEqual(rowsFor(url));
      const spill = await header(page).evaluate((bar) => {
        const box = bar.getBoundingClientRect();
        return Array.from(bar.querySelectorAll<HTMLElement>("button, nav, input, select"))
          .filter((el) => el.offsetParent !== null)
          .some((el) => {
            const r = el.getBoundingClientRect();
            return r.top < box.top - 0.5 || r.bottom > box.bottom + 0.5 || r.right > box.right + 0.5;
          });
      });
      expect(spill, `${width}px`).toBe(false);
    }
    /* No view option goes by another name. */
    await expect(header(page).getByRole("button", { name: /^(Show|Colour)\b/ })).toHaveCount(0);
    if (!display) return;

    /* Display: focused from the keyboard it wears the ring, Enter opens it, Escape shuts it. */
    const button = header(page).locator(display);
    await expect(button).toHaveAccessibleName(/^Display\b/);
    await button.focus();
    await expect.poll(() => ringed(page)).toBe(true);
    await page.keyboard.press("Enter");
    await expect(button).toHaveAttribute("aria-expanded", "true");
    /* The card or the menu took the focus, so its first option is the next key away. */
    await expect(button).not.toBeFocused();
    await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest("[role='dialog'], [role='menu']"))).toBe(true);
    await page.keyboard.press("Escape");
    await expect(button).toHaveAttribute("aria-expanded", "false");
    await expect(button).toBeFocused();
  });
}

/**
 * What a page drew as a top bar of its own: a strip right under the page header — or the window row,
 * on a page with none since #1150 — nearly as wide, holding a control and ruled off at its foot.
 */
function ownBars(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const frame = document.querySelector(".dag-docs__page:not([data-dag-docs-away])");
    const app = (frame ?? document).querySelector(".dag-app")!;
    const header = app.querySelector(":scope > header");
    const under = (header ?? document.querySelector("[data-dag-windowrow]")!).getBoundingClientRect();
    const wide = app.getBoundingClientRect().width;
    return Array.from(app.querySelectorAll<HTMLElement>("*"))
      .filter((el) => !header?.contains(el))
      .filter((el) => {
        const r = el.getBoundingClientRect();
        if (Math.abs(r.top - under.bottom) > 1 || r.width < wide * 0.9 || r.height < 20 || r.height > 64) return false;
        return parseFloat(getComputedStyle(el).borderBottomWidth) > 0 && !!el.querySelector("button, input, select");
      })
      .map((el) => el.className);
  });
}

test("no page draws a top bar of its own: Quizzes, a quiz, a practice run and the places, with or without the bar", async ({
  page,
}) => {
  const pages = [
    ...PLACES.map(({ url, here }) => ({ url, here })),
    { url: `/?quiz=${name("drill")}`, here: "[data-dag-quiz-question]" },
    { url: `/?quiz=${name("drill")}&run=1`, here: '[data-dag-run="asking"]' },
    { url: `/?quizzes=1&run=${encodeURIComponent(`folder:${folder}`)}`, here: '[data-dag-run="asking"]' },
  ];
  for (const { url, here } of pages) {
    await page.goto(url);
    await expect(page.locator(here).first()).toBeVisible({ timeout: 15_000 });
    await expect.poll(() => rowsAbove(page), { message: url }).toEqual(rowsFor(url));
    expect(await ownBars(page), url).toEqual([]);
  }
});

test("a quiz's controls are in the page header and reached by the keyboard, ring and all", async ({ page }) => {
  const reach = async (control: Locator) => {
    await control.focus();
    await expect.poll(() => ringed(page)).toBe(true);
  };

  /* New quiz asks the title first: shut without one, nothing is written. */
  await page.goto("/?quizzes=1");
  const make = header(page).locator("[data-dag-quizzes-make]");
  await reach(make);
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-dag-quizzes-new]")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-dag-quizzes-dialog]")).toHaveCount(0);

  await page.goto(`/?quiz=${name("drill")}`);
  const practise = header(page).locator("[data-dag-quiz-practice]");
  await expect(page.locator("[data-dag-quiz-question]")).toBeVisible({ timeout: 15_000 });
  await reach(practise);
  await page.keyboard.press("Enter");
  await expect(page.locator('[data-dag-run="asking"]')).toBeVisible();

  const about = header(page).locator("[data-dag-run-about-show]");
  await reach(about);
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-dag-run-about]")).toContainText("Short.");
  await page.keyboard.press("Escape");
  await expect(about).toBeFocused();
  await reach(header(page).locator("[data-dag-run-exit]"));
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-dag-quiz-question]")).toBeVisible();
});

/**
 * The folded tabs' count says what it counts (#825). At 390px, with three tabs open, All tasks read
 * *All tasks 3 open*: the window row's count sat beside the page's title and read as a count of
 * the page. It says *3 tabs* on every page that draws the window row, never a bare "open".
 */
const PHONE_PAGES = [
  { what: "All tasks", url: "/?tasks=1" },
  { what: "the calendar", url: "/?calendar=month&date=2031-03-15" },
  { what: "the Graph", url: "/?graph=1" },
  { what: "a board", url: () => `/?board=${name("a")}` },
  { what: "a note", url: () => `/?note=${name("idea")}` },
  { what: "Settings", url: "/?settings=1" },
];
for (const p of PHONE_PAGES) {
  test(`at 390px the folded tabs say "3 tabs" on ${p.what}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(typeof p.url === "string" ? p.url : p.url());
    const fold = row(page).locator("[data-dag-doctabs-fold]");
    await expect(fold).toBeVisible({ timeout: 10_000 });
    await expect(fold).toContainText("1 tab");
    for (const n of [2, 3]) {
      await fold.click();
      await page.locator('[data-dag-doctabs-fold-item="new"]').click();
      await expect(fold).toContainText(`${n} tabs`);
    }
    await fold.click();
    await page.locator("[data-dag-doctabs-fold-item]").first().click();
    await expect(fold).toHaveText(/3 tabs$/);
    await expect(fold).toHaveAttribute("aria-label", /: 3 tabs$/);
    await expect(row(page)).not.toContainText(/\bopen\b/);
  });
}
