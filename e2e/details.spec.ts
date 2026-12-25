import fs from "node:fs";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";
import { openSidebar } from "./sidebar";
import { suiteVault } from "./vault";
import { expectDetails, toggleDetails } from "./more";

/**
 * Details is the one home for properties (#670, decisions 3.0, 2.3 and 5.0): on a board, the selected
 * item's or, with nothing selected, the board's (#1217); elsewhere the file's, in the side panel. A property is one line, its name quiet on the left and its
 * value on the right, pressed to change — on a board (the item, or the file), a note, a task, a project
 * and an event. Every value writes through the writer it had before, with the file's `base`, so a
 * write over another writer's change meets the 409 and keeps both.
 *
 * Every file lives in a folder of this check's own, cleaned up by name (`side-panel.spec.ts`).
 */

let folder = "";
const name = (file: string) => `${folder}/${file}`;
const at = (file: string) => path.join(BOARDS, folder, file);
const read = (file: string) => fs.readFileSync(at(file), "utf8");

const BOARD = "---\ntitle: Launch plan\n---\n\n```md {#why x=0 y=0 w=320}\nWhy now.\n```\n";
const SHAPES =
  '```sketch {#sk-a x=0 y=0}\nbox b "Hello"\n```\n\n```sketch {#sk-b x=400 y=0}\nellipse e "World" icon=redis\n```\n';
const NOTE = "---\ntitle: Field notes\ntags: [research]\n---\nWhat we heard.\n";
const PROJECT = "---\ntitle: Launch\nkind: project\nstate: active\n---\nThe launch.\n";
const EVENT = "---\ntitle: Review\nstart: 2026-12-10T14:00:00Z\nend: 2026-12-10T15:00:00Z\n---\nGo through it.\n";
const TASK = "---\ntitle: Write the copy\nkind: task\nstate: todo\n---\nThe landing page.\n\nThe release note.\n";

test.beforeEach(async ({ page }, info) => {
  folder = `e2e-details-${info.testId.toLowerCase().replace(/[^a-z0-9]+/g, "")}`;
  fs.mkdirSync(path.join(BOARDS, folder), { recursive: true });
  fs.writeFileSync(at("plan.board.md"), BOARD);
  fs.writeFileSync(at("shapes.board.md"), SHAPES);
  fs.writeFileSync(at("notes.note.md"), NOTE);
  fs.writeFileSync(at("launch.note.md"), PROJECT);
  fs.writeFileSync(at("review.note.md"), EVENT);
  fs.writeFileSync(at("copy.note.md"), TASK);
  const vault = await suiteVault(page.request);
  await expect
    .poll(
      async () => {
        const body = (await (await page.request.get("/__board/list", { params: { vault } })).json()) as {
          boards: string[];
          notes: string[];
        };
        return (
          ["plan", "shapes"].every((n) => body.boards.includes(name(n))) &&
          ["notes", "launch", "review", "copy"].every((n) => body.notes.includes(name(n)))
        );
      },
      { timeout: 10_000 },
    )
    .toBe(true);
});
test.afterEach(() => {
  if (folder) fs.rmSync(path.join(BOARDS, folder), { recursive: true, force: true });
  folder = "";
});

const column = (page: Page) => page.locator("[data-dag-sidepanel] [data-dag-details]");
const section = (page: Page, which: string) => column(page).locator(`[data-dag-details-section="${which}"]`);

async function note(page: Page, file: string) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/?note=${name(file)}`);
  await expect(page.locator(`[data-dag-note-view="${name(file)}"][data-dag-ready]`)).toBeVisible({ timeout: 10_000 });
}

/** Another writer changes the file while the page cannot hear about it: the next write's `base` is stale. */
async function external(page: Page, file: string, text: string): Promise<() => Promise<void>> {
  const asked: Promise<void>[] = [];
  let release = () => {};
  const held = new Promise<void>((r) => {
    release = r;
  });
  await page.route("**/__board/get*", (route) => {
    const sent = held.then(() => route.continue());
    asked.push(sent);
    return sent;
  });
  fs.writeFileSync(at(file), text);
  await expect.poll(() => asked.length, { timeout: 10_000 }).toBeGreaterThan(0);
  return async () => {
    release();
    await Promise.all(asked);
    await page.unroute("**/__board/get*");
  };
}

test("a board's Details: the item selected, or the board's own with nothing selected", { tag: "@smoke" }, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/?board=${name("plan")}`);
  const card = page.locator('[data-dag-item="why"]');
  await expect(card).toBeVisible({ timeout: 10_000 });

  /* Nothing selected: the board's properties alone, under its title. */
  await toggleDetails(page);
  await expect(column(page)).toHaveAttribute("data-dag-details", "board");
  await expect(section(page, "file").locator(".dag-details__label")).toHaveText("Launch plan");
  await expect(section(page, "file").locator('[data-dag-propline="flow-width"]')).toBeVisible();
  await expect(section(page, "file").locator('[data-dag-propline="backlinks"]')).toContainText("None");
  await expect(column(page).locator(".dag-inspector")).toHaveCount(0);

  /* An item picked while it is open is what it is about: no property of the board's under it (#1217). */
  await card.click();
  const inspector = column(page).locator(".dag-inspector");
  await expect(inspector).toBeVisible();
  await expect(section(page, "file")).toHaveCount(0);
  await expect(column(page).locator('[data-dag-propline="backlinks"]')).toHaveCount(0);

  /* The paper clicked: the selection is gone, and the board's properties are back. */
  await page.locator(".dag-viewport").click({ position: { x: 900, y: 600 } });
  await expect(inspector).toHaveCount(0);
  await expect(section(page, "file")).toBeVisible();

  /* Each line is 32px at the default text size: its name quiet on the left, its value on the right. */
  const line = section(page, "file").locator('[data-dag-propline="flow-gap"]');
  expect(Math.round((await line.boundingBox())!.height)).toBe(32);
  const label = await line.locator(".dag-propline__name").boundingBox();
  const value = await line.locator("[data-dag-board-flow-gap]").boundingBox();
  expect(label!.x).toBeLessThan(value!.x);

  /* The keyboard reaches a value, and the ring shows on it. */
  await page.locator("[data-dag-board-flow-width]").focus();
  await page.keyboard.press("Tab");
  await expect(page.locator("[data-dag-board-flow-gap]")).toBeFocused();
  expect(await page.locator("[data-dag-board-flow-gap]").evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe("none");
});

async function shapes(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/?board=${name("shapes")}`);
  await expect(page.locator('[data-dag-item="sk-a"]')).toBeVisible({ timeout: 10_000 });
}

test("a shape's panel is headed with its name: the words, the size, the colour, and no logos until asked", {
  tag: "@smoke",
}, async ({ page }) => {
  await shapes(page);
  await page.locator('[data-dag-item="sk-a"]').click();
  await page.keyboard.press("Enter");
  const panel = column(page).locator(".dag-inspector");
  const head = panel.locator(".dag-inspector__head");
  await expect(head).toHaveText("Box");
  await expect(panel).not.toContainText("sk-a");
  await expect(section(page, "file")).toHaveCount(0);

  const top = async (selector: string) => (await panel.locator(selector).first().boundingBox())!.y;
  const order = [];
  for (const at of ["[data-dag-prop-title]", "[data-dag-prop-w]", "[data-dag-prop-hue]", "[data-dag-prop-icon-open]"])
    order.push(await top(at));
  expect(order).toEqual([...order].sort((a, b) => a - b));

  /* The words and the size are the shape's own line. */
  await panel.locator("[data-dag-prop-title]").fill("Hello there");
  await panel.locator("[data-dag-prop-title]").press("Enter");
  await expect.poll(() => read("shapes.board.md"), { timeout: 5_000 }).toContain('box b "Hello there"\n');
  await panel.locator("[data-dag-prop-w]").fill("240");
  await panel.locator("[data-dag-prop-w]").press("Enter");
  await expect.poll(() => read("shapes.board.md"), { timeout: 5_000 }).toContain('box b "Hello there" w=240\n');

  /* The logos wait for *Add icon*, whose press leaves the caret in their search. */
  await expect(panel.locator("[data-dag-iconpick]")).toHaveCount(0);
  await panel.getByRole("button", { name: "Add icon" }).click();
  await expect(panel.locator("[data-dag-prop-icon]")).toBeFocused();
  await panel.locator("[data-dag-prop-icon]").fill("postgresql");
  await panel.locator('[data-dag-iconpick-opt="postgresql"]').click();
  await expect.poll(() => read("shapes.board.md"), { timeout: 5_000 }).toContain("w=240 icon=postgresql\n");
  await expect(panel.locator('[data-dag-prop-icon-worn="postgresql"]')).toBeVisible();

  /* The id is under *Advanced*, where it is changed. */
  await panel.locator("[data-dag-advanced-toggle]").click();
  await expect(panel.locator("[data-dag-item-id]")).toHaveValue("sk-a");
});

test("a shape with an icon shows it, with a way to change it and to take it off", async ({ page }) => {
  await shapes(page);
  await page.locator('[data-dag-item="sk-b"]').click();
  await page.keyboard.press("Enter");
  const panel = column(page).locator(".dag-inspector");
  await expect(panel.locator(".dag-inspector__head")).toHaveText("Ellipse");
  await expect(panel.locator('[data-dag-prop-icon-worn="redis"]')).toBeVisible();
  await expect(panel.locator("[data-dag-iconpick]")).toHaveCount(0);

  /* *Change icon* opens the logos and shuts them; half a name typed there is not written by shutting them. */
  const change = panel.getByRole("button", { name: "Change icon" });
  await change.click();
  await panel.locator("[data-dag-prop-icon]").fill("post");
  await change.click();
  await expect(panel.locator("[data-dag-iconpick]")).toHaveCount(0);
  expect(read("shapes.board.md")).toContain("icon=redis");

  await panel.getByRole("button", { name: "Remove icon" }).click();
  await expect.poll(() => read("shapes.board.md"), { timeout: 5_000 }).toContain('ellipse e "World"\n');
  await expect(panel.getByRole("button", { name: "Add icon" })).toBeFocused();
});

test("an open panel follows the selection, and what was typed is written on the shape it was typed for", async ({ page }) => {
  await shapes(page);
  await page.locator('[data-dag-item="sk-a"]').click();
  await page.keyboard.press("Enter");
  const head = column(page).locator(".dag-inspector__head");
  await expect(head).toHaveText("Box");

  /* A press on another shape takes the panel with the caret still in the first one's words. */
  await column(page).locator("[data-dag-prop-title]").fill("Typed");
  await page.locator('[data-dag-item="sk-b"]').click();
  await expect(head).toHaveText("Ellipse");
  await expect.poll(() => read("shapes.board.md"), { timeout: 5_000 }).toContain('box b "Typed"');
  expect(read("shapes.board.md")).toContain('ellipse e "World" icon=redis');

  /* Two selected is no one shape to change, and not the board either. */
  await page.locator('[data-dag-item="sk-a"]').click({ modifiers: ["Shift"] });
  await expect(column(page).locator("[data-dag-details-none]")).toHaveText("2 items selected. Select one to change it.");
  await expect(section(page, "file")).toHaveCount(0);

  /* Escape lets go of them and leaves the panel docked, on the board now. */
  await page.locator(".dag-viewport").focus();
  await page.keyboard.press("Escape");
  await expect(section(page, "file")).toBeVisible();
  await expect(column(page).locator(".dag-inspector")).toHaveCount(0);
});

test("a note's Details are its tags and what links here, and the property line stays under the title", async ({ page }) => {
  await note(page, "notes");
  await openSidebar(page);
  /* Shut by default: the tags are words on the line under the title (#679). */
  await expect(column(page)).toHaveCount(0);
  const word = page.locator('.dag-note-view [data-dag-fileline-tag="research"]');
  await expect(word).toBeVisible();

  await toggleDetails(page);
  await expectDetails(page, true);
  await expect(section(page, "file").locator(".dag-details__label")).toHaveText("Field notes");
  await expect(section(page, "file").locator('[data-dag-propline="tags"]')).toContainText("research");
  await expect(section(page, "file").locator('[data-dag-propline="backlinks"]')).toBeVisible();
  /* The line holds the key few and stays; Details holds them all, the tags' editor once. */
  await expect(word).toBeVisible();
  await expect(page.locator("[data-dag-note-tags]")).toHaveCount(1);

  /* A tag added in Details is written to the note. */
  const row = section(page, "file").locator("[data-dag-note-tags]");
  await row.locator("[data-dag-tag-add]").click();
  await row.locator("[data-dag-tag-input]").fill("launch");
  await page.keyboard.press("Enter");
  await expect.poll(() => read("notes.note.md"), { timeout: 5_000 }).toMatch(/tags: \[research, launch\]/);
});

test("a project's state is pressed to change it in Details, from the pointer and the keyboard", async ({ page }) => {
  await note(page, "launch");
  await openSidebar(page);
  await toggleDetails(page);
  const state = section(page, "project").locator("[data-dag-projectbar-state-pick]");
  await expect(state).toHaveText(/Active/);
  await expect(page.locator('.dag-note-view [data-dag-fileline-project-state="active"]')).toBeVisible();

  await state.click();
  await page.locator('[data-dag-projectbar-menu] [data-dag-projectbar-state="paused"]').click();
  await expect.poll(() => read("launch.note.md"), { timeout: 5_000 }).toContain("\nstate: paused\n");
  await expect(state).toHaveText(/Paused/);
  /* The line under the title says the same, from the same file. */
  await expect(page.locator('.dag-note-view [data-dag-fileline-project-state="paused"]')).toBeVisible();

  /* A key pressed first makes the next focus the keyboard's, which is when the ring shows. */
  await page.keyboard.press("Shift");
  await state.focus();
  expect(await state.evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe("none");
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-dag-projectbar-menu]")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-dag-projectbar-menu]")).toHaveCount(0);
});

test("an event's place is written from its line in Details", async ({ page }) => {
  await note(page, "review");
  await openSidebar(page);
  await toggleDetails(page);
  await expect(page.locator(".dag-note-view [data-dag-fileline-when]")).toBeVisible();
  const where = section(page, "event").locator("[data-dag-eventbar-where]");
  await where.click();
  await where.fill("Room 4");
  await page.keyboard.press("Enter");
  await expect.poll(() => read("review.note.md"), { timeout: 5_000 }).toContain("\nwhere: Room 4\n");
  await expect(page.locator(".dag-note-view [data-dag-fileline-where]")).toHaveText("Room 4");
  await expect(section(page, "event").locator("[data-dag-eventbar-start-day]")).toHaveAttribute("data-value", "2026-12-10");
});

test("a task's Details is its sheet, and a field written there over another writer's change meets the 409 and keeps both", async ({
  page,
}) => {
  await note(page, "copy");
  await openSidebar(page);
  /* A task has no side panel (#1167): *Details* shows every line of the sheet under its title. */
  const sheet = page.locator(".dag-note-view [data-dag-tasksheet]");
  await expect(sheet).toHaveAttribute("data-dag-tasksheet", "few");
  await toggleDetails(page);
  await expect(sheet).toHaveAttribute("data-dag-tasksheet", "all");
  await expect(page.locator("[data-dag-sidepanel]")).toHaveCount(0);
  await toggleDetails(page);
  await expect(sheet).toHaveAttribute("data-dag-tasksheet", "few");
  let refused = 0;
  page.on("response", (r) => {
    if (r.url().includes("/__board/put") && r.status() === 409) refused += 1;
  });

  const done = await external(page, "copy.note.md", TASK.replace("The release note.", "The release note, theirs."));
  await sheet.locator("[data-dag-taskbar-priority]").click();
  await page.locator('[data-dag-task-menu-priority="high"]').click();
  await expect.poll(() => read("copy.note.md"), { timeout: 5_000 }).toContain("\npriority: high\n");
  expect(refused).toBeGreaterThan(0);
  expect(read("copy.note.md")).toContain("The release note, theirs.");
  await expect(page.locator("[data-dag-note-conflict]")).toHaveCount(0);
  await done();
});

/** A day as the `YYYY-MM-DD` a task's `due:` says, counted from this machine's today. */
const dayFrom = (offset: number): string => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Shrink the side panel from its 360px to its 320px floor with the keyboard, as its separator takes it. */
async function panelToMinimum(page: Page) {
  const grip = page.locator("[data-dag-sidepanel-grip]");
  await grip.focus();
  await page.keyboard.press("Shift+ArrowRight");
  await expect.poll(async () => Math.round((await page.locator("[data-dag-sidepanel]").boundingBox())!.width)).toBe(320);
}

test("a task's date lines in its sheet are one 32px line, in a wide window and a narrow one", async ({ page }) => {
  /* One day left is the line that wrapped in Details (#856); a late task has the longest note. */
  fs.writeFileSync(at("copy.note.md"), TASK.replace("state: todo\n", `state: todo\nstart: ${dayFrom(-3)}\ndue: ${dayFrom(1)}\n`));
  await note(page, "copy");
  const task = page.locator(".dag-note-view [data-dag-tasksheet]");
  await expect(task.locator("[data-dag-taskbar-due]")).toHaveValue(dayFrom(1));
  await expect(task.locator("[data-dag-taskbar-distance]")).toHaveText("1 day left");

  /**
   * Each date line is one line: its value is `--chrome-row-prop` tall with every part side by side, and
   * what the line has to add (*1 day left*) is its own *said* text under it, never a part that wraps.
   */
  const oneLine = async (which: string) => {
    const line = task.locator(`[data-dag-propline="${which}"]`);
    await expect(line).toBeVisible();
    const width = page.viewportSize()!.width;
    const value = (await line.locator(".dag-propline__value").boundingBox())!;
    expect(Math.round(value.height), `${which} value at ${width}px`).toBe(32);
    expect(Math.round((await line.locator(".dag-propline__name").boundingBox())!.height), `${which} name at ${width}px`).toBe(32);
    const sheet = (await task.boundingBox())!;
    for (const part of await line.locator(".dag-propline__value > *").all()) {
      const b = (await part.boundingBox())!;
      expect(b.y, `${which} part at ${width}px`).toBeGreaterThanOrEqual(value.y - 1);
      expect(b.y + b.height, `${which} part at ${width}px`).toBeLessThanOrEqual(value.y + value.height + 1);
      expect(b.x + b.width, `${which} part at ${width}px`).toBeLessThanOrEqual(sheet.x + sheet.width + 1);
    }
    /* The clear button beside the date field, not over its picker mark (it would take the press). */
    const clear = line.locator("[data-dag-taskbar-clear-due]");
    if (await clear.count()) {
      const field = (await line.locator(".dag-propline__field").boundingBox())!;
      expect((await clear.boundingBox())!.x, `${which} clear at ${width}px`).toBeGreaterThanOrEqual(field.x + field.width - 1);
    }
    const said = line.locator(".dag-propline__said");
    if (await said.count()) expect((await said.boundingBox())!.y).toBeGreaterThanOrEqual(value.y + value.height - 1);
  };
  await oneLine("start");
  await oneLine("due");
  await expect(task.locator("[data-dag-taskbar-clear-due]")).toBeVisible();

  await page.setViewportSize({ width: 800, height: 900 });
  await oneLine("start");
  await oneLine("due");
  await expect(task.locator("[data-dag-taskbar-clear-due]")).toBeVisible();

  /* Overdue, the note is longer and the line still holds, or its note goes under it. */
  fs.writeFileSync(
    at("copy.note.md"),
    TASK.replace("state: todo\n", `state: todo\nstart: ${dayFrom(-300)}\ndue: ${dayFrom(-200)}\n`),
  );
  await note(page, "copy");
  await expect(task.locator("[data-dag-taskbar-distance]")).toHaveText("200 days late");
  await oneLine("due");
});

test("an event's time lines in Details are one 32px line too, at the default panel width and at its 320px floor", async ({
  page,
}) => {
  await note(page, "review");
  await openSidebar(page);
  await toggleDetails(page);
  const event = section(page, "event");
  const lines = ["start", "end"];
  for (const which of lines) await expect(event.locator(`[data-dag-propline="${which}"]`)).toBeVisible();
  const heights = async () =>
    Promise.all(
      lines.map(async (which) =>
        Math.round((await event.locator(`[data-dag-propline="${which}"] .dag-propline__value`).boundingBox())!.height),
      ),
    );
  expect(await heights()).toEqual([32, 32]);
  await panelToMinimum(page);
  expect(await heights()).toEqual([32, 32]);
});
