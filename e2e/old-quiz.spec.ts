import fs from "node:fs";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";
import { openSidebar } from "./sidebar";

/**
 * A `.quiz.md` file, which was a kind of its own until 0.14, is a note (#1211): the tree lists it under
 * its full name, it opens in the note editor with no byte written, a link made while it was a quiz
 * still opens it, and an edit changes the block it is in and nothing else.
 */

/* Stars, a wrapped quote and headings with `{…}`: what the note's house form would write otherwise. */
const DECK = `---
shuffle: true
---

A short drill.

## What does VACUUM reclaim? {#qvac}

* [ ] Index bloat only
* [x] The space of dead tuples

> Dead tuples stay until VACUUM
marks their space reusable.

## TTL {#qttl card}

> Time to live.
`;

let folder = "";
let problems: string[] = [];
const file = () => path.join(BOARDS, folder, "deck.quiz.md");
const read = () => fs.readFileSync(file(), "utf8");

test.beforeEach(({ page }, info) => {
  folder = `e2e-oldquiz-${info.testId}`;
  fs.mkdirSync(path.join(BOARDS, folder), { recursive: true });
  fs.writeFileSync(file(), DECK);
  problems = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") problems.push(msg.text());
  });
  page.on("pageerror", (e) => problems.push(String(e)));
});
test.afterEach(() => {
  /* Only the folder this check made, and only when it knows which (`CLAUDE.md`, *Things that will bite*). */
  if (folder) fs.rmSync(path.join(BOARDS, folder), { recursive: true, force: true });
  folder = "";
  expect(problems, "console output").toEqual([]);
});

const ready = (page: Page) =>
  page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
const block = (page: Page, text: string) => page.locator(".bn-block-content", { hasText: text }).first();

test("an old quiz file is listed by its full name and opens as a note, unchanged", async ({ page }) => {
  await page.goto(`/?note=${encodeURIComponent(`${folder}/deck.quiz`)}`);
  await ready(page);
  await expect(block(page, "What does VACUUM reclaim? {#qvac}")).toBeVisible();
  await expect(block(page, "The space of dead tuples")).toBeVisible();

  await openSidebar(page);
  const row = page.locator(`[data-dag-sidebar-file="${folder}/deck.quiz"]`);
  await expect(row).toBeVisible({ timeout: 15_000 });
  await expect(row).toContainText("deck.quiz");
  await expect(row).toHaveAttribute("aria-current", "page");
  expect(read()).toBe(DECK);

  await block(page, "A short drill.").click();
  await page.keyboard.press("End");
  await page.keyboard.type(" Ten minutes.");
  await expect.poll(read, { timeout: 5_000 }).toContain("Ten minutes.");
  expect(read()).toBe(DECK.replace("A short drill.", "A short drill. Ten minutes."));
});

test("a link made while it was a quiz opens the note, and the Quizzes page's is Home", async ({ page }) => {
  await page.goto(`/?quiz=${encodeURIComponent(`${folder}/deck`)}&run=1`);
  await ready(page);
  await expect(block(page, "A short drill.")).toBeVisible();
  expect(new URL(page.url()).searchParams.get("note")).toBe(`${folder}/deck.quiz`);
  expect(new URL(page.url()).searchParams.has("quiz")).toBe(false);

  await page.goto("/?quizzes=1");
  await expect(page.locator("[data-dag-welcome]")).toBeVisible({ timeout: 15_000 });
  expect(read()).toBe(DECK);
});
