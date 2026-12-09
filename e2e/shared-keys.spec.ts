import fs from "node:fs";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";
import { lead } from "./keys";
import { detailsRow } from "./more";
import { openSidebar } from "./sidebar";
import { suiteVault } from "./vault";

/**
 * The keys every page shares (#681, decisions 6.0, 6.2 and 6.3): `Ctrl/⌘+K` find and run — a link
 * in a note with text selected —, `Ctrl/⌘+Shift+\` Details, `Ctrl/⌘+J` the Assistant, `F6` and
 * `Shift+F6` the regions, and Escape closing one thing at a time, innermost first. The board's
 * leader is untouched, and `space O` still opens the field there.
 *
 * Every file lives in a folder of this check's own, cleaned up by name (`side-panel.spec.ts`).
 */

/* AI is off by default (#1066): these checks use it. */
test.use({ ai: true });

let folder = "";
const name = (file: string) => `${folder}/${file}`;

test.beforeEach(async ({ page }, info) => {
  folder = `e2e-keys-${info.testId.toLowerCase().replace(/[^a-z0-9]+/g, "")}`;
  fs.mkdirSync(path.join(BOARDS, folder), { recursive: true });
  fs.writeFileSync(
    path.join(BOARDS, folder, "a.board.md"),
    "---\ntitle: A\n---\n\n```md {#a x=0 y=0 w=320}\nA\n```\n\n```md {#b x=400 y=0 w=320}\nB\n```\n",
  );
  fs.writeFileSync(path.join(BOARDS, folder, "plain.note.md"), "---\ntitle: Plain\n---\nSome words to link.\n");
  const vault = await suiteVault(page.request);
  await expect
    .poll(
      async () => {
        const body = (await (await page.request.get("/__board/list", { params: { vault } })).json()) as {
          boards: string[];
          notes: string[];
        };
        return body.boards.includes(name("a")) && body.notes.includes(name("plain"));
      },
      { timeout: 10_000 },
    )
    .toBe(true);
});
test.afterEach(() => {
  if (folder) fs.rmSync(path.join(BOARDS, folder), { recursive: true, force: true });
  folder = "";
});

const find = (page: Page) => page.locator("[data-dag-find]");
const frame = (page: Page) => page.locator("[data-dag-sidepanel]");
const chat = (page: Page) => page.locator("[data-dag-assistant-panel]");
const selected = (page: Page) => page.locator("[data-dag-selected]");
const viewport = (page: Page) => page.locator(".dag-viewport");

async function board(page: Page): Promise<void> {
  await page.goto(`/?board=${name("a")}`);
  await expect(page.locator('[data-dag-item="a"]')).toBeVisible({ timeout: 10_000 });
}

/** Both items selected from the keyboard, with the focus on the board. */
async function selectAll(page: Page): Promise<void> {
  await viewport(page).focus();
  await page.keyboard.press("Control+a");
  await expect(selected(page)).toHaveCount(2);
}

test("Ctrl+K opens find and run on a board, and Escape gives the focus back to it", { tag: "@smoke" }, async ({ page }) => {
  await board(page);
  await viewport(page).focus();
  await page.keyboard.press("Control+k");
  await expect(find(page)).toBeVisible();
  await expect(page.locator("[data-dag-find-input]")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(find(page)).toHaveCount(0);
  await expect(viewport(page)).toBeFocused();

  /* The leader is the board's, unchanged: `space O` opens the same field. */
  await lead(page, "o");
  await expect(find(page)).toBeVisible();
});

test("in a note, Ctrl+K opens the field with nothing selected and makes a link with text selected", async ({ page }) => {
  await page.goto(`/?note=${name("plain")}`);
  const text = page.locator('.bn-editor[contenteditable="true"]');
  await expect(text).toBeVisible({ timeout: 10_000 });
  await text.locator("p").first().click();
  await page.keyboard.press("End");
  await page.keyboard.press("Control+k");
  await expect(find(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(find(page)).toHaveCount(0);
  /* Back in the text, where the chord was pressed. */
  await expect(text).toBeFocused();

  /* A word selected in the text. */
  await expect(async () => {
    await text
      .locator("p")
      .first()
      .dblclick({ position: { x: 20, y: 8 } });
    expect(await page.evaluate(() => String(getSelection()).trim())).not.toBe("");
  }).toPass({ timeout: 10_000 });
  await page.keyboard.press("Control+k");
  /* BlockNote's link field, not find and run. */
  await expect(page.locator(".mantine-Popover-dropdown input").first()).toBeFocused();
  await expect(find(page)).toHaveCount(0);
});

test("Ctrl+Shift+\\ shows and hides Details, Ctrl+J the Assistant, and Escape leaves a docked panel open", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await board(page);
  await page.locator('[data-dag-item="a"]').click();
  await expect(await detailsRow(page)).toBeEnabled();
  await page.keyboard.press("Escape");
  /* The chords are pressed from the board, where the Escape that shut the `⋯` did not leave the focus. */
  await viewport(page).focus();

  await page.keyboard.press("Control+Shift+Backslash");
  await expect(frame(page)).toHaveAttribute("data-dag-sidepanel", "details");
  await page.keyboard.press("Control+j");
  await expect(frame(page)).toHaveAttribute("data-dag-sidepanel", "assistant");
  await expect(chat(page)).toBeVisible();
  /* Docked, Escape never closes it — from the board or from inside it. */
  await viewport(page).focus();
  await page.keyboard.press("Escape");
  await expect(chat(page)).toBeVisible();
  await page.locator("[data-dag-chat-input]").focus();
  await page.keyboard.press("Escape");
  await expect(chat(page)).toBeVisible();
  /* The chord closes it, and the focus goes back where the chord that opened it was pressed. */
  await page.keyboard.press("Control+j");
  await expect(chat(page)).toHaveCount(0);
  await expect(frame(page)).toBeHidden();
  await expect(viewport(page)).toBeFocused();

  /* The Escape pressed on the board let go of the selection, its own layer; Details is on an item. */
  await page.locator('[data-dag-item="a"]').click();
  await page.keyboard.press("Control+Shift+Backslash");
  await expect(frame(page)).toHaveAttribute("data-dag-sidepanel", "details");
  await page.keyboard.press("Control+Shift+Backslash");
  await expect(frame(page)).toBeHidden();
});

test("F6 and Shift+F6 walk the open regions in reading order, and the ring shows where the focus landed", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await board(page);
  await openSidebar(page);
  await page.locator("[data-dag-assistant-toggle]").click();
  await expect(chat(page)).toBeVisible();
  await viewport(page).focus();

  /** The region the focus is in, and whether it shows the ring. */
  const where = () =>
    page.evaluate(() => {
      const at = document.activeElement as HTMLElement | null;
      const regions: [string, string][] = [
        ["panel", ".dag-sidepanel"],
        ["sidebar", "[data-dag-sidebar]"],
        ["window", "[data-dag-windowrow]"],
        ["controls", "[data-dag-pageheader]"],
        ["page", ".dag-docs__page"],
      ];
      const region = regions.find(([, sel]) => at?.closest(sel))?.[0] ?? "none";
      const current = at?.getAttribute("aria-current") ?? at?.getAttribute("aria-selected");
      return { region, ring: at?.matches(":focus-visible") ?? false, current };
    });

  const walked = [];
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press("F6");
    walked.push(await where());
  }
  expect(walked.map((w) => w.region)).toEqual(["panel", "sidebar", "window", "controls", "page"]);
  /* The board's controls are its corner over the canvas, not a bar (#1150), and F6 stops there. */
  expect(await page.evaluate(() => Boolean(document.activeElement?.closest('[data-dag-corner="corner"]')))).toBe(false);
  expect(walked.every((w) => w.ring)).toBe(true);
  /* Each region's current thing: the open file's row, the tab in front, the Assistant's field. */
  expect(walked[1]!.current).toBe("page");
  expect(walked[2]!.current).toBe("true");
  expect(walked[0]).toMatchObject({ region: "panel" });
  await expect(viewport(page)).toBeFocused();

  await page.keyboard.press("Shift+F6");
  expect((await where()).region).toBe("controls");
  expect(await page.evaluate(() => Boolean(document.activeElement?.closest('[data-dag-corner="corner"]')))).toBe(true);

  /* A closed region is skipped: with the panel shut, F6 from the page goes round to the sidebar. */
  await page.locator("[data-dag-assistant-toggle]").click();
  await expect(frame(page)).toBeHidden();
  await viewport(page).focus();
  await page.keyboard.press("F6");
  expect((await where()).region).toBe("sidebar");
});

test("one Escape closes one thing: a tooltip, then the tray, then the selection", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await board(page);
  await selectAll(page);

  /* A tooltip, over a control the pointer rests on, goes first and alone. */
  await page.locator("[data-dag-assistant-toggle]").hover();
  await expect(page.locator("[data-dag-tip]")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-dag-tip]")).toHaveCount(0);
  await expect(selected(page)).toHaveCount(2);
  await page.mouse.move(700, 600);

  /* Find and run, then the tray, then the selection. */
  await viewport(page).focus();
  await lead(page, "l");
  await expect(page.locator("[data-dag-library]")).toBeVisible();
  await viewport(page).focus();
  await page.keyboard.press("Control+k");
  await expect(find(page)).toBeVisible();
  /* The dialog takes the focus in an effect after it is drawn; a key sent before then goes to the board. */
  await expect(page.locator("[data-dag-find-input]")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(find(page)).toHaveCount(0);
  await expect(page.locator("[data-dag-library]")).toBeVisible();
  await expect(selected(page)).toHaveCount(2);
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-dag-library]")).toHaveCount(0);
  await expect(selected(page)).toHaveCount(2);
  await page.keyboard.press("Escape");
  await expect(selected(page)).toHaveCount(0);
});

test("on a phone the side panel is a drawer, and Escape closes it before the selection", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await board(page);
  await selectAll(page);
  await page.keyboard.press("Control+j");
  await expect(chat(page)).toBeVisible();
  /* F6 stays in the drawer: nothing under the sheet can be seen. */
  await page.keyboard.press("F6");
  await expect(page.locator("[data-dag-chat-input]")).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(chat(page)).toHaveCount(0);
  await expect(selected(page)).toHaveCount(2);
  await expect(viewport(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(selected(page)).toHaveCount(0);
});

test("the sidebar's field, find and run's commands and the tooltips say the chords", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await board(page);
  await openSidebar(page);
  /* Find and run is an icon in the sidebar's head (#995): its chord is in its tooltip and said to a
     screen reader. */
  const findIcon = page.locator("[data-dag-sidebar-search]");
  await expect(findIcon).toHaveAttribute("aria-keyshortcuts", "Control+K");
  await findIcon.hover();
  await expect(page.locator("[data-dag-tip]")).toHaveText("Find and run (Ctrl+K)");

  await page.locator("[data-dag-assistant-toggle]").hover();
  await expect(page.locator("[data-dag-tip]")).toHaveText("Assistant (Ctrl+J)");
  await page.mouse.move(700, 600);

  await viewport(page).focus();
  await page.keyboard.press("Control+k");
  await page.locator("[data-dag-find-input]").fill("assistant");
  await expect(find(page).locator('[aria-label="Shortcut: Ctrl+J"]').first()).toBeVisible();
  await page.locator("[data-dag-find-input]").fill("sidebar");
  await expect(find(page).locator('[aria-label="Shortcut: Ctrl+\\\\"]').first()).toBeVisible();
});
