import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";

/**
 * A task handed to the Assistant (#733, decisions T1.2 and T6.2): *Hand to* on the task's property
 * line and in a row's menu; the mark turns while it is worked, and stops with reduced motion; the task
 * comes back In review saying *Waiting for you*; *Take back* stops the work; *Send back…* returns it
 * to whoever had it with a line; and with no model, *Hand to* says what is missing and writes nothing.
 * With the Assistant switched off, no menu and no page offers it (#1075).
 *
 * Against the **fake harness** (`ANYDAG_CHAT_FAKE=1`, `assistant.spec.ts`): the task's text is the
 * turn's script, so a description of `wait` is a turn that works until it is stopped. A server that
 * is not the fake skips the file, so no check reaches a real model.
 *
 * **Every test is in a vault of its own** (`task-beside.spec.ts`'s way), and the chat a hand-over
 * makes lives in that vault, so closing it takes the chat too.
 */

/* AI is off by default (#1066): these checks use it. */
test.use({ ai: true });

let id = "";
let root = "";
let made: string[] = [];
let parents: string[] = [];
let problems: string[] = [];
let fake = false;

test.beforeAll(async ({ request }) => {
  const models = (await (await request.get("/__board/chat/models")).json()) as { fake?: boolean };
  fake = models.fake === true;
});

test.beforeEach(({ page }, info) => {
  info.skip(!fake, "the server is not running the fake harness (ANYDAG_CHAT_FAKE=1)");
  id = info.testId
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .slice(-10);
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
  for (const v of made) await page.request.post("/api/vaults/close", { data: { id: v, forget: true } }).catch(() => undefined);
  for (const p of parents)
    if (p.startsWith(os.tmpdir()) && p.length > os.tmpdir().length + 1) fs.rmSync(p, { recursive: true, force: true });
  expect(problems, "console output").toEqual([]);
});

const file = (name: string) => path.join(root, `${name}.md`);
const read = (name: string) => fs.readFileSync(file(name), "utf8");

const FRONT = (title: string, lines: string[]) =>
  `---\ntitle: ${JSON.stringify(title)}\nkind: task\n${lines.map((l) => `${l}\n`).join("")}---\n`;

/** A vault of the test's own holding these files, and the suite's put back as the one a bare `/` opens. */
async function vault(page: Page, files: Record<string, string>): Promise<string> {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-e2e-hand-"));
  parents.push(parent);
  const r = await page.request.post("/api/vaults/create", { data: { parent, name: `hand${id}` } });
  expect(r.ok(), await r.text()).toBe(true);
  const v = ((await r.json()) as { vault: { id: string; path: string } }).vault;
  made.push(v.id);
  root = v.path;
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(file(name), text);
  await page.request.post("/api/vaults/open", { data: { path: BOARDS } });
  return v.id;
}

/** The Tasks page of a vault holding `files`, once `first`'s row has arrived. */
async function tasksPage(page: Page, files: Record<string, string>, first: string) {
  const ws = await vault(page, files);
  await page.goto(`/?tasks=1&vault=${ws}`);
  await expect(page.locator(`[data-dag-task-row="${first}"]`)).toBeVisible({ timeout: 15_000 });
  return ws;
}

/** A task's own page, once its property line is drawn. */
async function taskPage(page: Page, files: Record<string, string>, name: string) {
  const ws = await vault(page, files);
  await page.goto(`/?note=${name}&vault=${ws}`);
  await expect(page.locator("[data-dag-fileline-who]")).toBeVisible({ timeout: 15_000 });
  return ws;
}

/** The task's log, as its lines' words. */
const logLines = (name: string) => [...read(name).matchAll(/^- \d{4}-\d\d-\d\d \d\d:\d\d {2}(.*)$/gm)].map((m) => m[1]);

/**
 * A row's `⋯` menu, open: the `⋯` is there under the pointer. The list is still settling as the files
 * are listed and a row can move under the press (`task-beside.spec.ts`'s `press`), so it tries again
 * until the menu is open.
 */
async function rowMenu(page: Page, name: string) {
  const menu = page.locator(`[data-dag-task-menu="${name}"]`);
  await expect(async () => {
    if (await menu.isVisible()) return;
    await page.locator(`[data-dag-task-row="${name}"]`).hover();
    await page.locator(`[data-dag-task-more="${name}"]`).click();
    await expect(menu).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 10_000 });
}

test("Hand to on the property line: the Assistant works the task, and it comes back In review, Waiting for you", {
  tag: "@smoke",
}, async ({ page }) => {
  await taskPage(
    page,
    { pricing: `${FRONT("Draft the pricing page", ["number: 28", "state: todo"])}Three sections.\n` },
    "pricing",
  );
  const who = page.locator("[data-dag-fileline-who]");
  await expect(who).toHaveText("Hand to");
  await expect(who).toHaveAttribute("data-unset", "");

  /* The keyboard reaches it: the word opens its menu, and the menu's row hands the task over. */
  await who.focus();
  await page.keyboard.press("Enter");
  const menu = page.locator("[data-dag-hand-menu]");
  await expect(menu).toBeVisible();
  await menu.locator('[data-dag-task-menu-hand="assistant"]').click();

  /* The fake echoes the brief and ends: the task is back, with what was done in its log. */
  await expect.poll(() => read("pricing"), { timeout: 15_000 }).toMatch(/^state: in-review$/m);
  expect(read("pricing")).not.toMatch(/^who:/m);
  expect(logLines("pricing")).toEqual([
    "Todo to In progress",
    "Handed to assistant",
    "You said: #28 Draft the pricing page You said: Three sections.",
    "In progress to In review",
    "Back from assistant",
  ]);
  await expect(who).toHaveText("Back from the Assistant");
  /* The chat it ran in is the panel's. */
  await expect(page.locator("[data-dag-chat-subject]").first()).toBeVisible();

  await page.goto(`/?tasks=1&vault=${made[0]}`);
  const row = page.locator('[data-dag-task-row="pricing"]');
  await expect(row.locator("[data-dag-task-waiting]")).toHaveText("Waiting for you");
  await expect(row.locator("[data-dag-task-glyph-turning]")).toHaveCount(0);
});

test("the mark turns while the Assistant works a task, stops with reduced motion, and Take back hands it back In review", async ({
  page,
}) => {
  await tasksPage(page, { long: `${FRONT("Write the long report", ["number: 5", "state: todo"])}wait\n` }, "long");
  await rowMenu(page, "long");
  await page.locator('[data-dag-task-menu-hand="assistant"]').click();

  const row = page.locator('[data-dag-task-row="long"]');
  const mark = row.locator("[data-dag-task-glyph-turning]");
  await expect(mark).toHaveCount(1, { timeout: 15_000 });
  expect(read("long")).toMatch(/^who: assistant$/m);
  expect(read("long")).toMatch(/^state: in-progress$/m);
  expect(await mark.evaluate((el) => getComputedStyle(el).animationName)).toBe("dag-task-turn");
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await mark.evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
  await page.emulateMedia({ reducedMotion: "no-preference" });

  /* While it is worked, the menu offers the chat and taking it back, not handing it again. */
  await page.keyboard.press("Escape");
  await rowMenu(page, "long");
  await expect(page.locator('[data-dag-task-menu-hand="assistant"]')).toHaveCount(0);
  await expect(page.locator('[data-dag-task-menu-hand="chat"]')).toBeVisible();
  await page.locator('[data-dag-task-menu-hand="back"]').click();

  await expect.poll(() => read("long"), { timeout: 15_000 }).toMatch(/^state: in-review$/m);
  expect(read("long")).not.toMatch(/^who:/m);
  expect(logLines("long").slice(-2)).toEqual(["In progress to In review", "Back from assistant"]);
  await expect(mark).toHaveCount(0);
  await expect(row.locator("[data-dag-task-waiting]")).toHaveText("Waiting for you");
});

test("Send back returns a task to whoever had it, In progress, with the line first in its log", async ({ page }) => {
  const LOG = "## Log\n- 2026-12-01 09:00  Handed to codex\n- 2026-12-01 10:00  Back from codex\n";
  await taskPage(page, { cut: `${FRONT("Cut the bundle", ["number: 12", "state: in-review"])}Half of it.\n\n${LOG}` }, "cut");
  const who = page.locator("[data-dag-fileline-who]");
  await expect(who).toHaveText("Back from codex");
  await who.click();
  await page.locator('[data-dag-task-menu-hand="send"]').click();

  const dialog = page.locator("[data-dag-sendback]");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("It goes back to codex");
  const line = dialog.locator("[data-dag-sendback-line]");
  await expect(line).toBeFocused();
  await line.fill("Keep the icons, drop the charts.");
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveCount(0);

  await expect.poll(() => read("cut"), { timeout: 15_000 }).toMatch(/^who: codex$/m);
  expect(read("cut")).toMatch(/^state: in-progress$/m);
  expect(logLines("cut").slice(-3)).toEqual(["Keep the icons, drop the charts.", "In review to In progress", "Handed to codex"]);
  await expect(who).toHaveText("With codex");
  await expect(page.locator("[data-dag-task-glyph-turning]")).toHaveCount(1);
});

test("with no model set up, Hand to says what is missing and changes nothing", async ({ page }) => {
  await page.route("**/__board/chat/models*", async (route) => {
    const got = (await (await route.fetch()).json()) as { providers: { available: boolean; why?: string }[] };
    const providers = got.providers.map((p) => ({ ...p, available: false, why: "Claude Code is not signed in" }));
    await route.fulfill({ json: { ...got, providers } });
  });
  const text = `${FRONT("Draft the pricing page", ["number: 28", "state: todo"])}Three sections.\n`;
  await taskPage(page, { pricing: text }, "pricing");
  await page.locator("[data-dag-fileline-who]").click();
  const missing = page.locator("[data-dag-hand-missing]");
  await expect(missing).toContainText("No model is set up: Claude Code is not signed in");
  await page.locator('[data-dag-task-menu-hand="assistant"]').click();
  await expect(page.locator("[data-dag-hand-notice]")).toContainText("No model is set up");
  expect(read("pricing")).toBe(text);
});

/** The Assistant's own switch turned off, the master on, before any page of the check loads. */
async function assistantOff(page: Page) {
  /* Not on `about:blank`, where the end of a check goes and storage is refused. */
  await page.addInitScript(() => {
    if (location.protocol !== "about:")
      localStorage.setItem("dag:ai", JSON.stringify({ features: { ai: true, assistant: false } }));
  });
}

const came = (who: string) => `## Log\n- 2026-12-01 09:00  Handed to ${who}\n- 2026-12-01 10:00  Back from ${who}\n`;

/** One task of each shape whose menu differs: the person's own, held by the Assistant, and back from each. */
const EVERY = {
  own: `${FRONT("Draft the pricing page", ["number: 1", "state: todo"])}Three sections.\n`,
  held: `${FRONT("Write the long report", ["number: 2", "state: in-progress", "who: assistant"])}Long.\n`,
  mine: `${FRONT("Cut the bundle", ["number: 3", "state: in-review"])}Half.\n\n${came("assistant")}`,
  theirs: `${FRONT("Fix the build", ["number: 4", "state: in-review"])}Green.\n\n${came("codex")}`,
  review: `${FRONT("Read the draft", ["number: 5", "state: in-review"])}Mine.\n`,
};

/** The hand-over's rows a row's menu holds, and the menu shut again. */
async function rowOffers(page: Page, name: string) {
  await rowMenu(page, name);
  const menu = page.locator(`[data-dag-task-menu="${name}"]`);
  const got = await menu
    .locator("[data-dag-task-menu-hand]")
    .evaluateAll((els) => els.map((el) => el.getAttribute("data-dag-task-menu-hand")));
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  return got;
}

for (const on of [false, true])
  test(`with the Assistant ${on ? "on, a task offers it" : "off, no task menu or page offers it"}`, async ({ page }) => {
    if (!on) await assistantOff(page);
    const ws = await tasksPage(page, EVERY, "own");

    expect(await rowOffers(page, "own")).toEqual(on ? ["assistant"] : []);
    expect(await rowOffers(page, "held")).toEqual(on ? ["chat", "back"] : ["back"]);
    expect(await rowOffers(page, "mine")).toEqual(on ? ["assistant", "send"] : []);
    expect(await rowOffers(page, "theirs")).toEqual(on ? ["assistant", "send"] : ["send"]);
    expect(await rowOffers(page, "review")).toEqual(on ? ["assistant", "send"] : []);

    /* The task's own page: the *Who* line of its sheet, and what it opens. */
    const who = page.locator("[data-dag-fileline-who]");
    const open = async (name: string) => {
      await page.goto(`/?note=${name}&vault=${ws}`);
      await expect(page.locator("[data-dag-tasksheet] [data-dag-taskbar-status]")).toBeVisible({ timeout: 15_000 });
    };
    const offers = async () => {
      await who.click();
      const rows = page.locator("[data-dag-hand-menu] [data-dag-task-menu-hand]");
      await expect(rows.first()).toBeVisible();
      const got = await rows.evaluateAll((els) => els.map((el) => el.getAttribute("data-dag-task-menu-hand")));
      await expect(page.locator("[data-dag-hand-missing]")).toHaveCount(0);
      return got;
    };

    await open("own");
    if (on) {
      await expect(who).toHaveText("Hand to");
      expect(await offers()).toEqual(["assistant"]);
    } else {
      await expect(who).toHaveCount(0);
    }

    await open("held");
    await expect(who).toHaveText("With the Assistant");
    expect(await offers()).toEqual(on ? ["chat", "back"] : ["back"]);

    await open("mine");
    await expect(who).toHaveText("Back from the Assistant");
    if (on) expect(await offers()).toEqual(["assistant", "send"]);
    else expect(await who.evaluate((el) => el.tagName)).not.toBe("BUTTON");

    await open("theirs");
    await expect(who).toHaveText("Back from codex");
    expect(await offers()).toEqual(on ? ["assistant", "send"] : ["send"]);
  });
