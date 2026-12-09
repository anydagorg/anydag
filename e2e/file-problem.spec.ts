import fs from "node:fs";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";
import { frontTitle } from "./more";

/**
 * A file that cannot be opened says why and offers a way forward.
 *
 * The same page stands in for every document kind: `?board=does-not-exist` and
 * `?note=does-not-exist` are one `missing` page with the two ways to find the file, and a board
 * whose read reaches no server is `unreachable` with *Try again*. The code and the raw message are
 * behind *Details for a bug report*, never in the sentence a person reads.
 *
 * The unreachable case is a `fetch` rejected with `page.route`, the same rejection a stopped server
 * gives `fetch` — the suite cannot stop the dev server a check is running against.
 */

const BOARD = `---
title: File problem
---

\`\`\`md {#one x=0 y=0 w=280}
Still here.
\`\`\`
`;

let file = "";
/* Folders a check made, each named in full — never a prefix, which once emptied the vault. */
let folders: string[] = [];

test.afterEach(() => {
  if (file) fs.rmSync(file, { force: true });
  file = "";
  for (const dir of folders) if (path.basename(dir)) fs.rmSync(dir, { recursive: true, force: true });
  folders = [];
});

const card = (page: Page, reason: "missing" | "unreachable" | "unreadable") =>
  page.locator(`[data-dag-file-problem="${reason}"]`);

/**
 * A failed file is named, by its tab — its title when the vault lists one, else its name — and by the
 * card, which says the name asked for (#860); its corner has a ⋯ (#1150), over the card. The file is
 * no file to rename or tag, so the ⋯ has none of a file's own rows.
 */
async function asksFor(page: Page, name: string): Promise<void> {
  await expect(frontTitle(page)).toHaveText(/\S/);
  await expect(page.locator("[data-dag-file-problem]")).toContainText(name.slice(name.lastIndexOf("/") + 1));
  const corner = page.locator("[data-dag-pageheader]");
  await expect(corner.locator("[data-dag-page-more]")).toBeVisible();
  await corner.locator("[data-dag-page-more]").click();
  await expect(page.locator("[data-dag-page-more-menu]")).toBeVisible();
  await expect(
    page.locator("[data-dag-page-more-menu]").locator("[data-dag-toolbar-rename], [data-dag-toolbar-copy-link]"),
  ).toHaveCount(0);
  await page.keyboard.press("Escape");
}

test("a missing board says which board and offers search and trash", { tag: "@smoke" }, async ({ page }, info) => {
  const name = `e2e-file-problem-${info.testId}`;
  await page.goto(`/?board=${name}`);

  const shown = card(page, "missing");
  await expect(shown).toBeVisible({ timeout: 20_000 });
  await expect(shown.getByRole("heading", { level: 1 })).toHaveText(`There's no board called \u201c${name}\u201d`);
  await expect(shown.locator(".dag-state__sentence")).toHaveText("It may have been renamed, moved or trashed.");
  /* One form, two actions at most (decision 5.0). */
  await expect(shown.locator(".dag-state__acts button")).toHaveCount(2);
  for (const action of ["search", "trash"]) await expect(page.locator(`[data-dag-file-problem-act="${action}"]`)).toBeVisible();

  /* The header says what was asked for — and offers no rename of a file that is not there. */
  await asksFor(page, name);

  await page.locator('[data-dag-file-problem-act="trash"]').click();
  await expect(page.locator("[data-dag-trash]")).toBeVisible();
});

test("a missing note draws the same page, with the same two actions", async ({ page }, info) => {
  const name = `e2e-file-problem-note-${info.testId}`;
  await page.goto(`/?note=${name}`);

  const shown = card(page, "missing");
  await expect(shown).toBeVisible({ timeout: 20_000 });
  await expect(shown).toContainText(`There's no note called \u201c${name}\u201d`);
  for (const action of ["search", "trash"]) await expect(page.locator(`[data-dag-file-problem-act="${action}"]`)).toBeVisible();
  await asksFor(page, name);

  await page.locator('[data-dag-file-problem-act="search"]').click();
  await expect(page.locator("[data-dag-search-page]")).toBeVisible();
});

test("a missing quiz and a missing table are the same card", async ({ page }, info) => {
  const stem = `e2e-file-problem-kind-${info.testId}`;
  await page.goto(`/?quiz=${stem}`);
  await expect(card(page, "missing")).toContainText(`There's no quiz called \u201c${stem}\u201d`, { timeout: 20_000 });
  for (const action of ["search", "trash"]) await expect(page.locator(`[data-dag-file-problem-act="${action}"]`)).toBeVisible();
  await asksFor(page, stem);

  await page.goto(`/?table=${stem}`);
  await expect(card(page, "missing")).toContainText(`There's no table called \u201c${stem}\u201d`, { timeout: 20_000 });
  for (const action of ["search", "trash"]) await expect(page.locator(`[data-dag-file-problem-act="${action}"]`)).toBeVisible();
  await asksFor(page, stem);
});

test("a board with no server says so, keeps its code in Details, and Try again reads it", async ({ page }, info) => {
  const name = `e2e-file-problem-offline-${info.testId}`;
  file = path.join(BOARDS, `${name}.board.md`);
  fs.writeFileSync(file, BOARD);

  await page.route("**/__board/get?*", (route) => route.abort("connectionrefused"));
  await page.goto(`/?board=${name}`);

  const shown = card(page, "unreachable");
  await expect(shown).toBeVisible({ timeout: 20_000 });
  await expect(shown).toContainText(`Couldn't open \u201c${name}\u201d`);
  await expect(shown).toContainText("AnyDag's server isn't answering. The file is safe on disk.");
  await expect(page.locator('[data-dag-file-problem-act="retry"]')).toBeVisible();
  /* A read that failed names the file too, so the bar over the page is not blank. */
  await asksFor(page, name);

  /*
   * No code in anything a person reads. The disclosure is shut, so its rows are not on screen
   * either — this asks the card's own text with the details removed, which is what an eye gets.
   */
  const prose = await shown.evaluate((el) => {
    const copy = el.cloneNode(true) as HTMLElement;
    for (const details of copy.querySelectorAll("details")) details.remove();
    return copy.textContent ?? "";
  });
  expect(prose).not.toContain("EB_");
  await expect(shown).toContainText("Details for a bug report");
  await expect(page.locator("[data-dag-file-problem-code]")).toHaveText("EB_UNREADABLE");

  /* What was a dead server is reachable again: the retry asks once and the board opens. */
  await page.unroute("**/__board/get?*");
  await page.locator('[data-dag-file-problem-act="retry"]').click();
  await expect(page.locator('[data-dag-item="one"]')).toBeVisible({ timeout: 10_000 });
  await expect(card(page, "unreachable")).toHaveCount(0);
});

test("a board the server cannot read is unreadable, not missing, and has no search for it", async ({ page }, info) => {
  const name = `e2e-file-problem-unreadable-${info.testId}`;
  await page.route("**/__board/get?*", (route) =>
    route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "the disk refused it" }) }),
  );
  await page.goto(`/?board=${name}`);

  const shown = card(page, "unreadable");
  await expect(shown).toBeVisible({ timeout: 20_000 });
  await expect(shown).toContainText(`Couldn't open \u201c${name}\u201d`);
  await expect(shown).toContainText("The file is there, but AnyDag couldn't read it.");
  await expect(page.locator('[data-dag-file-problem-act="home"]')).toBeVisible();
  await expect(page.locator('[data-dag-file-problem-act="search"]')).toHaveCount(0);
  await expect(page.locator('[data-dag-file-problem-act="trash"]')).toHaveCount(0);
  await expect(page.locator("[data-dag-file-problem-code]")).toHaveText("EB_UNREADABLE");
  await asksFor(page, name);
});

test("home from a state that offers it is the welcome page", async ({ page }, info) => {
  const name = `e2e-file-problem-home-${info.testId}`;
  await page.route("**/__board/get?*", (route) =>
    route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "the disk refused it" }) }),
  );
  await page.goto(`/?board=${name}`);
  await expect(card(page, "unreadable")).toBeVisible({ timeout: 20_000 });
  await page.locator('[data-dag-file-problem-act="home"]').click();
  await expect(page.locator("[data-dag-welcome]")).toBeVisible();
});

/*
 * #403. A folder moved by another program — a file manager, a shell — is one watcher event at the
 * folder's own path, and the page holding a board inside it heard nothing: it went on drawing the
 * board as if live, and every edit was a 404 the card snapped back from without a word.
 */
test("a board whose folder is renamed on disk says it is gone", async ({ page }, info) => {
  const folder = `e2e-file-problem-folder-${info.testId}`;
  const from = path.join(BOARDS, folder);
  const to = path.join(BOARDS, `${folder}-moved`);
  folders.push(from, to);
  fs.mkdirSync(from, { recursive: true });
  fs.writeFileSync(path.join(from, "one.board.md"), BOARD);

  await page.goto(`/?board=${folder}/one`);
  await expect(page.locator('[data-dag-item="one"]')).toBeVisible({ timeout: 20_000 });
  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });

  fs.renameSync(from, to);
  await expect(card(page, "missing")).toBeVisible({ timeout: 10_000 });
  await expect(card(page, "missing")).toContainText(`There's no board called \u201c${folder}/one\u201d`);
  /* Its folder went: the header says which file it was, with the folder it was in. */
  await asksFor(page, `${folder}/one`);
});

test("an edit the server answers with a 404 says the board is gone rather than snapping back", async ({ page }, info) => {
  const name = `e2e-file-problem-write-${info.testId}`;
  file = path.join(BOARDS, `${name}.board.md`);
  fs.writeFileSync(file, BOARD);

  await page.goto(`/?board=${name}`);
  const one = page.locator('[data-dag-item="one"]');
  await expect(one).toBeVisible({ timeout: 20_000 });
  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });

  /* The file going is the feed's to say; this is the write finding out on its own, as it must when
     the feed said nothing. */
  await page.route("**/__board/patch?*", (route) =>
    route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: "no such board" }) }),
  );
  const at = (await one.boundingBox())!;
  await page.mouse.click(at.x + 40, at.y + 12);
  await expect(page.locator("[data-dag-selected]")).toHaveAttribute("data-dag-item", "one");
  await page.keyboard.press("ArrowRight");

  await expect(card(page, "missing")).toBeVisible({ timeout: 10_000 });
  await expect(card(page, "missing")).toContainText(`There's no board called \u201c${name}\u201d`);
});
