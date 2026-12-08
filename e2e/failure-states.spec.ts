import fs from "node:fs";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, type Locator, type Page, type Request, test } from "./fixture";
import { clickOnHover } from "./hover";
import { openSettings, openSidebar } from "./sidebar";

/**
 * **Every failure state shows the one form, keeps what was typed, and offers a next step** (#833).
 *
 * Check B3 of the QA bar (#814), and promises P6 (*nothing is lost by accident*) and P7 (*every
 * problem is told, with a next step*). This is a matrix: a column for each editor or page that
 * writes, a row for each way a write can fail, and one check per cell.
 *
 * **The rows** are the six failures a person meets, each injected with `page.route` or from outside
 * the page — the server is never changed, and nothing here needs it to misbehave:
 *
 * | row | how it is injected |
 * |---|---|
 * | `first read` | the read that opens the page answers 500, every time |
 * | `refused` | every write answers 400 with an `error`. A 413 takes the same branch in every client (`!r.ok`, not a 5xx), so 400 stands for both |
 * | `stale` | as the first write leaves the page, the file on disk is rewritten in the same place, so the real server answers 409 with text that cannot be merged |
 * | `deleted` | between typing and the write, the file goes to the trash through the server (`/__board/delete`), as another tab or an agent would send it |
 * | `server gone` | every request to the server is aborted (`connectionrefused`), the rejection a stopped server gives `fetch` |
 * | `locked` | between typing and the write, another tab of this browser locks the app (`dag:locked` and its `storage` event) |
 *
 * A column is an editor seen as **`enter`**, what is typed (or chosen), and **`commit`**, what
 * makes it go — Enter, leaving the field, a choice in a menu, or nothing for an editor that saves as
 * it is typed in. The failure is in place before `enter` for the rows that are the server's answer,
 * and arrives between the two for `deleted` and `locked`, which are somebody else's doing.
 *
 * **Each cell checks three things**, in `told`, `kept` and `next`:
 *
 * - **The one form is shown.** A problem is said in one of the two forms `DESIGN.md` names: the
 *   state form (`StateForm`, #665) of a page that failed — the file-problem page, the lost server —
 *   or the toast with an alert's role (`.dag-toast[role="alert"]`, #208) where a write failed under a
 *   page that still stands. The lock is the exception the lock itself defines
 *   (`docs/architecture/lock.md`): it is shown once, as the *Read only* pill, and a refusal shakes it.
 * - **What was typed is still there**: on the screen, where it was typed, after the failure was
 *   said. Two ways of keeping it count as well: a conflict's *Keep mine*, pressed, that puts it back;
 *   and, for `deleted`, a file-problem page that offers the trash when the text had been saved before
 *   the file went. `first read` types nothing and checks no text.
 * - **There is a next step**: a button in the form other than its ×, or a sentence that says the
 *   app tries again by itself. The lock's next step is its *Unlock*.
 *
 * **A cell that fails today is a `test.fail` naming its issue** (`KNOWN` below), so the matrix is
 * green while the bug is open and fails — a `test.fail` that passed — the day it is fixed, which is
 * the prompt to take the line out. A cell that cannot happen is not drawn, and `NOT_A_CELL` says why.
 *
 * **Every cell is named by its journey** (`J-NOTES`, `J-CANVAS`, …) first in its title, so the
 * journey map (#828) can pick them out with `--grep`. The spec belongs to the full suite, not
 * `@smoke`: it is fifty-odd pages failed on purpose.
 *
 * One folder per check, removed by its full name (`CLAUDE.md`, *Things that will bite*).
 */

type Row = "first read" | "refused" | "stale" | "deleted" | "server gone" | "locked";
const ROWS: readonly Row[] = ["first read", "refused", "stale", "deleted", "server gone", "locked"];

/** What a column is handed by the check that runs it. */
interface Cell {
  page: Page;
  /** The check's own folder on disk, and its name in the vault. */
  dir: string;
  folder: string;
}

interface Column {
  journey: string;
  /** The column's name in a cell's title. */
  name: string;
  /** Writes the files the column opens, before the page does. */
  setup(cell: Cell): void;
  /** Goes to the page, without waiting for anything on it. */
  visit(cell: Cell): Promise<void>;
  /** Waits until the page can be typed in. */
  settle(cell: Cell): Promise<void>;
  /** The read that opens the page. */
  isRead(url: URL): boolean;
  /** `first read`: what the page needs before it is visited for its read to be made at all. */
  arrange?(cell: Cell): Promise<void>;
  /** `first read`: where the column's page says its read failed, when that is not the page's own form. */
  place?(page: Page): Locator;
  /** `first read`: what a person does to see the part of the page that reads, when it is not in front (the sidebar's column). */
  look?(cell: Cell): Promise<void>;
  /** A write this column makes. */
  isWrite(request: Request): boolean;
  /** The column writes what is typed without a commit, a moment after the last key: `deleted` waits for that write. */
  writesAsTyped?: boolean;
  /**
   * `deleted`: the column's target is a row of the sidebar's listing, which the trash lists again. The listing is
   * held until the column's write has left the page, so the row, and the menu or box open on it, is still there to
   * commit (#942).
   */
  holdsListing?: boolean;
  /** Types `text`, or chooses it. */
  enter(cell: Cell, text: string): Promise<void>;
  /** Makes what was entered go to the server. */
  commit(cell: Cell): Promise<void>;
  /** Asserts `text` is still on the screen where it was typed. */
  kept(cell: Cell, text: string): Promise<void>;
  /** The file the column writes, for `stale` and `deleted`. */
  file?(cell: Cell): { path: string; name: string; kind: string };
  /** `stale`: the other writer's text, changing the same place the person is typing. */
  theirs?(cell: Cell): string;
}

/* ------------------------------------------------------------------------------------- the form */

/**
 * The one form for a failure: the state form of a page that failed (the file-problem page, the lost
 * server's page), or a toast in the alert role. The state form of an empty list is the same
 * component and is no problem, so it is not one of these.
 */
const form = (page: Page): Locator =>
  page.locator(
    '.dag-file-problem section.dag-state:visible, section.dag-state[role="alert"]:not([data-dag-sidebar-failed]):visible, .dag-toast[role="alert"]:visible',
  );

/**
 * Asserts the problem was told in the one form, and returns it. **The sidebar's own notice that its
 * listing failed is not a write's problem** and is not looked for here (a Settings check with the
 * sidebar docked would otherwise pass on it when the server goes); a column whose first read is the
 * listing says where to look, in `place`.
 */
async function told(page: Page, row: Row, place?: Locator): Promise<Locator> {
  const shown = row === "locked" ? page.locator("[data-dag-readonly]") : (place ?? form(page)).first();
  await expect(shown, "the one form for the problem").toBeVisible({ timeout: 10_000 });
  return shown;
}

/** Asserts the form offers a way on: a button that is not its ×, or the app's own retry, in words. */
async function next(page: Page, row: Row, shown: Locator): Promise<void> {
  if (row === "locked") {
    await expect(page.locator("[data-dag-readonly-unlock]"), "Unlock, the lock's next step").toBeVisible();
    return;
  }
  const buttons = shown.locator("button:not([data-dag-toast-dismiss])");
  const words = (await shown.innerText()).replace(/\s+/g, " ");
  const retries = /\btr(y|ying|ied) again\b/i.test(words);
  expect((await buttons.count()) > 0 || retries, `a next step in "${words}"`).toBe(true);
}

/** Asserts `text` was kept: on the screen, or put back by the conflict's own *Keep mine*. */
async function keptOrKeepMine(column: Column, cell: Cell, text: string, shown: Locator): Promise<void> {
  const mine = shown.getByRole("button", { name: /keep mine/i });
  const onScreen = await column.kept(cell, text).then(
    () => true,
    () => false,
  );
  if (onScreen) return;
  await expect(mine, `"${text}" is not on the screen, and nothing offers to keep it`).toBeVisible({ timeout: 1_000 });
  await mine.click();
  await column.kept(cell, text);
}

/* -------------------------------------------------------------------------------- the columns */

const ready = (page: Page) =>
  page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });

/**
 * Has the page load the rich field's editor, and waits for it (#946). A card's double-click and a quiz's field
 * open it, and the first time it is a chunk of BlockNote: the dev server transforms it on the request, which on a
 * loaded runner took more than the five seconds the editor is waited for. It is the app's own `preloadFieldEditor`,
 * so what the click finds is the editor, as it does for a person whose page has been open a while. A built app has
 * no `/src/` to import; there the call is a no-op and the page's own load stands.
 */
const warmFieldEditor = (page: Page) =>
  page.evaluate(async () => {
    try {
      const { preloadFieldEditor } = (await import("/src/blocks/index.ts")) as typeof import("@/blocks");
      await preloadFieldEditor();
    } catch {
      /* No source to import, or no chunk: the page loads it when it is asked to. */
    }
  });

const post = (request: Request, ...paths: string[]) =>
  request.method() === "POST" && paths.includes(new URL(request.url()).pathname);

const getsKind = (url: URL, kind: string) => url.pathname === "/__board/get" && url.searchParams.get("kind") === kind;

/** The note editor's block holding this text. */
const paragraph = (page: Page, text: string) => page.locator(".bn-block-content", { hasText: text }).first();

/** A note's page and a project's are one editor: the text is typed at the end of a paragraph, and saved as it is typed. */
function noteLike(journey: string, name: string, leaf: string, front: string, body: string, theirs: string): Column {
  const text = (said: string) => `---\n${front}---\nThe first paragraph.\n\n${said}\n`;
  return {
    journey,
    name,
    setup: ({ dir }) => fs.writeFileSync(path.join(dir, `${leaf}.note.md`), text(body)),
    visit: ({ page, folder }) => page.goto(`/?note=${folder}/${leaf}`).then(() => undefined),
    async settle({ page }) {
      await ready(page);
      await expect(paragraph(page, body)).toBeVisible();
    },
    isRead: (url) => getsKind(url, "note"),
    isWrite: (r) => post(r, "/__board/put"),
    writesAsTyped: true,
    async enter({ page }, typed) {
      await paragraph(page, body).click();
      await page.keyboard.press("End");
      await page.keyboard.type(` ${typed}`);
    },
    commit: async () => undefined,
    kept: ({ page }, typed) => expect(paragraph(page, typed)).toBeVisible({ timeout: 2_000 }),
    file: ({ dir, folder }) => ({ path: path.join(dir, `${leaf}.note.md`), name: `${folder}/${leaf}`, kind: "note" }),
    theirs: () => text(theirs),
  };
}

const note = noteLike(
  "J-NOTES",
  "note",
  "page",
  "title: Page\n",
  "The paragraph being written.",
  "The paragraph being written, by somebody else.",
);

const project = noteLike(
  "J-PROJECTS",
  "project",
  "launch",
  "title: Launch\nkind: project\nstate: active\n",
  "The goal being written.",
  "The goal, as somebody else wrote it.",
);

const BOARD = (body: string, title = "What runs where") =>
  `---\ntitle: Board\n---\n\n\`\`\`md {#card x=0 y=0 w=320}\n${body}\n\`\`\`\n\n\`\`\`arch {#infra x=0 y=400 title="${title}"}\nservice api "API"\n\`\`\`\n`;

/** What the two ways of editing a board share: the file, its read and its writes. */
const board = {
  journey: "J-CANVAS",
  setup: ({ dir }: Cell) => fs.writeFileSync(path.join(dir, "board.board.md"), BOARD("The card being written.")),
  visit: ({ page, folder }: Cell) => page.goto(`/?board=${folder}/board`).then(() => undefined),
  async settle({ page }: Cell) {
    await ready(page);
    await expect(page.locator('[data-dag-item="card"]')).toBeVisible();
  },
  isRead: (url: URL) => url.pathname === "/__board/get" && (url.searchParams.get("name") ?? "").endsWith("/board"),
  isWrite: (r: Request) => post(r, "/__board/patch", "/__board/put"),
  file: ({ dir, folder }: Cell) => ({ path: path.join(dir, "board.board.md"), name: `${folder}/board`, kind: "board" }),
};

/** A card's text, edited where it is drawn: a double-click, and typing, which is written as it goes. */
const boardInPlace: Column = {
  ...board,
  name: "board, in place",
  writesAsTyped: true,
  async enter({ page }, text) {
    await warmFieldEditor(page);
    await page.locator('[data-dag-item="card"]').dblclick();
    await expect(page.locator('[data-dag-card-text="card"] [contenteditable="true"]')).toBeFocused();
    await page.keyboard.press("Control+End");
    await page.keyboard.type(` ${text}`);
  },
  commit: async () => undefined,
  /* The card's editor while it is open, and the card once it has closed. */
  kept: ({ page }, text) =>
    expect(page.locator('[data-dag-card-text="card"], [data-dag-item="card"]').filter({ hasText: text }).first()).toBeVisible({
      timeout: 2_000,
    }),
  theirs: () => BOARD("The card being written, by somebody else."),
};

/** An item's title in the panel: Enter on the item, Advanced, the title, and Enter. */
const boardPanel: Column = {
  ...board,
  name: "board, the panel",
  async enter({ page }, text) {
    const at = (await page.locator('[data-dag-item="infra"]').boundingBox())!;
    await page.mouse.click(at.x + 40, at.y + 12);
    await page.keyboard.press("Enter");
    await page.locator("[data-dag-advanced-toggle]").click();
    await page.locator("[data-dag-item-title]").fill(text);
  },
  commit: ({ page }) => page.locator("[data-dag-item-title]").press("Enter"),
  /* In the field while the panel is open; on the diagram's header once the lock has closed the panel and written it (#848). */
  async kept({ page }, text) {
    const field = page.locator("[data-dag-item-title]");
    const header = page.locator('[data-dag-item="infra"]', { hasText: text });
    await expect
      .poll(async () => (await header.count()) > 0 || ((await field.count()) > 0 && (await field.inputValue()) === text), {
        timeout: 2_000,
      })
      .toBe(true);
  },
  theirs: () => BOARD("The card being written.", "Somebody else's name"),
};

const TABLE = (cell: string) =>
  `---\ntitle: Sheet\n---\n\n## Rows {#rows}\n\n| Name {#name} | Note {#note} |\n| --- | --- |\n| Acme {#racme} | ${cell} |\n`;

/** A cell of a table: typed into, and Enter. */
const table: Column = {
  journey: "J-TABLES",
  name: "table",
  setup: ({ dir }) => fs.writeFileSync(path.join(dir, "sheet.table.md"), TABLE("first")),
  visit: ({ page, folder }) => page.goto(`/?table=${encodeURIComponent(`${folder}/sheet`)}`).then(() => undefined),
  settle: ({ page }) => expect(page.locator("[data-dag-grid-wrap]")).toBeVisible({ timeout: 20_000 }),
  isRead: (url) => getsKind(url, "table"),
  isWrite: (r) => post(r, "/__board/put"),
  async enter({ page }, text) {
    await page.locator('[data-dag-grid-at="0:1"]').click();
    await page.keyboard.type(text);
  },
  commit: ({ page }) => page.keyboard.press("Enter"),
  kept: ({ page }, text) => expect(page.locator('[data-dag-grid-at="0:1"]')).toHaveText(text, { timeout: 2_000 }),
  file: ({ dir, folder }) => ({ path: path.join(dir, "sheet.table.md"), name: `${folder}/sheet`, kind: "table" }),
  theirs: () => TABLE("somebody else"),
};

const QUIZ = (prompt: string) => `---\ntitle: Drill\n---\n\n## ${prompt} {#qvac}\n\n- [ ] Index bloat only\n- [x] Dead tuples\n`;

/** A question's prompt: typed into, and left, which is when a field is written. */
const quiz: Column = {
  journey: "J-QUIZZES",
  name: "quiz",
  setup: ({ dir }) => fs.writeFileSync(path.join(dir, "drill.quiz.md"), QUIZ("What does VACUUM reclaim?")),
  visit: ({ page, folder }) => page.goto(`/?quiz=${encodeURIComponent(`${folder}/drill`)}`).then(() => undefined),
  settle: ({ page }) => expect(page.locator('[data-dag-quiz-question="qvac"]')).toBeVisible({ timeout: 20_000 }),
  isRead: (url) => getsKind(url, "quiz"),
  isWrite: (r) => post(r, "/__board/put"),
  writesAsTyped: true,
  async enter({ page }, text) {
    await warmFieldEditor(page);
    const card = page.locator('[data-dag-quiz-question="qvac"]');
    await card.locator("[data-dag-quiz-row]").click();
    await card.locator("[data-dag-quiz-prompt]").click();
    await page.keyboard.press("End");
    await page.keyboard.type(` ${text}`);
  },
  commit: ({ page }) => page.keyboard.press("Tab"),
  /* The form's field; or, locked, the sheet the quiz is drawn as, which shows what was typed once it is written (#848). */
  kept: ({ page }, text) =>
    expect(
      page
        .locator('[data-dag-quiz-question="qvac"] [data-dag-quiz-prompt], [data-dag-quiz-locked]')
        .filter({ hasText: text })
        .first(),
    ).toBeVisible({ timeout: 2_000 }),
  file: ({ dir, folder }) => ({ path: path.join(dir, "drill.quiz.md"), name: `${folder}/drill`, kind: "quiz" }),
  theirs: () => QUIZ("What does VACUUM reclaim, says somebody else?"),
};

/** The All tasks page's New task row: a title typed, and Enter. */
const task: Column = {
  journey: "J-TASKS",
  name: "task card",
  setup: ({ dir }) => fs.writeFileSync(path.join(dir, "anchor.note.md"), "---\ntitle: Anchor\nkind: task\nstate: todo\n---\n"),
  visit: ({ page }) => page.goto("/?tasks=1").then(() => undefined),
  settle: ({ page }) => expect(page.locator('[data-dag-task-add="inbox"]')).toBeVisible({ timeout: 15_000 }),
  isRead: (url) => url.pathname === "/__board/list",
  isWrite: (r) => post(r, "/__board/create"),
  enter: ({ page }, text) => page.locator('[data-dag-task-add="inbox"]').fill(text),
  commit: ({ page }) => page.locator('[data-dag-task-add="inbox"]').press("Enter"),
  kept: ({ page }, text) => expect(page.locator('[data-dag-task-add="inbox"]')).toHaveValue(text, { timeout: 2_000 }),
};

/** The Calendar's New event row: the header's New event, a title typed, and Enter. */
const event: Column = {
  journey: "J-EVENTS",
  name: "event card",
  setup: () => undefined,
  visit: ({ page }) => page.goto("/?calendar=week&date=2031-03-12").then(() => undefined),
  settle: ({ page }) => expect(page.locator("[data-dag-calendar]")).toBeVisible({ timeout: 15_000 }),
  /* The page draws its days from the listing (`src/calendar/range.ts` works the answer out over it);
     `GET /__board/calendar` is the API's and the MCP tool's, and this page never asks it (#851). */
  isRead: (url) => url.pathname === "/__board/list",
  isWrite: (r) => post(r, "/__board/create"),
  async enter({ page }, text) {
    await page.locator("[data-dag-pageheader] [data-dag-calendar-make]").click();
    const words = page.locator("[data-dag-cal-add-words]");
    await expect(words).toBeFocused();
    await words.fill(text);
  },
  commit: ({ page }) => page.locator("[data-dag-cal-add-words]").press("Enter"),
  kept: ({ page }, text) => expect(page.locator("[data-dag-cal-add-words]")).toHaveValue(text, { timeout: 2_000 }),
};

/** Settings: the export margin, a field whose value is the person's and is saved to the server. */
const settings: Column = {
  journey: "J-SETTINGS",
  name: "Settings",
  setup: () => undefined,
  visit: ({ page }) => page.goto("/?tasks=1").then(() => undefined),
  settle: ({ page }) => openSettings(page, "export"),
  isRead: (url) => url.pathname === "/api/settings",
  /* The suite starts every page with the settings' sync switched off (`dag:sync=off`, `global-setup.ts`), so
     the page never reads the saved copy at all; a person's browser has it on. */
  arrange: ({ page }) => page.addInitScript(() => localStorage.removeItem("dag:sync")),
  isWrite: (r) => r.method() === "PUT" && new URL(r.url()).pathname === "/api/settings",
  enter: ({ page }) => page.locator("[data-dag-setting-export-margin]").fill("37"),
  /* The saved copy is written 800 ms after the last change (`src/settings/sync.ts`). */
  commit: ({ page }) => page.waitForTimeout(1_200),
  kept: ({ page }) => expect(page.locator("[data-dag-setting-export-margin]")).toHaveValue("37", { timeout: 2_000 }),
};

/** The sidebar's Rename: F2 on the row, the title typed where it is drawn, and Enter. */
const rename: Column = {
  journey: "J-FILES",
  name: "rename",
  setup: ({ dir }) => fs.writeFileSync(path.join(dir, "page.note.md"), "---\ntitle: Page\n---\nA page to rename.\n"),
  visit: ({ page, folder }) => page.goto(`/?note=${folder}/page`).then(() => undefined),
  async settle({ page, folder }) {
    await ready(page);
    await openSidebar(page);
    await expect(page.locator(`[data-dag-sidebar-file="${folder}/page"]`)).toBeVisible();
  },
  isRead: (url) => url.pathname === "/__board/list",
  /* The suite starts with the sidebar put away: the listing it reads is what is looked at once it is docked. */
  look: ({ page }) => openSidebar(page),
  place: (page) => page.locator("[data-dag-sidebar-failed]"),
  isWrite: (r) => post(r, "/__board/retitle", "/__board/rename"),
  holdsListing: true,
  async enter({ page, folder }, text) {
    await page.locator(`[data-dag-sidebar-file="${folder}/page"]`).focus();
    await page.keyboard.press("F2");
    const box = page.locator("[data-dag-sidebar-name]");
    await expect(box).toBeFocused();
    await box.fill(text);
  },
  commit: ({ page }) => page.locator("[data-dag-sidebar-name]").press("Enter"),
  /* The title typed, on the row, still in its box, or named by the notice whose *Try again* asks for it (#852). */
  async kept({ page }, text) {
    const box = page.locator("[data-dag-sidebar-name]");
    const row = page.locator("[data-dag-sidebar-row]", { hasText: text });
    const retry = page.locator("[data-dag-rename-refused]", { hasText: text }).locator("[data-dag-rename-retry]");
    await expect
      .poll(
        async () =>
          (await row.count()) > 0 || (await retry.count()) > 0 || ((await box.count()) > 0 && (await box.inputValue()) === text),
        { timeout: 2_000 },
      )
      .toBe(true);
  },
  file: ({ dir, folder }) => ({ path: path.join(dir, "page.note.md"), name: `${folder}/page`, kind: "note" }),
};

/** The sidebar's Move to…: a folder chosen for the open note's row. What is kept is the file, and the page on it. */
const move: Column = {
  ...rename,
  name: "move",
  setup: ({ dir }) => {
    fs.writeFileSync(path.join(dir, "page.note.md"), "---\ntitle: Page\n---\nA page to move.\n");
    fs.mkdirSync(path.join(dir, "into"), { recursive: true });
    fs.writeFileSync(path.join(dir, "into", "other.note.md"), "---\ntitle: Other\n---\nKeeps the folder.\n");
  },
  isWrite: (r) => post(r, "/__board/rename"),
  async enter({ page, folder }) {
    await clickOnHover(page, `[data-dag-sidebar-file="${folder}/page"]`, `[data-dag-sidebar-more="${folder}/page"]`);
    await page.locator('[data-dag-sidebar-menu-item="move"]').click();
    await expect(page.locator("[data-dag-sidebar-move-to]")).toBeVisible();
  },
  commit: ({ page, folder }) =>
    page
      .locator("[data-dag-sidebar-move-to]")
      .selectOption(`${folder}/into`)
      .then(() => undefined),
  /* The file is listed where it is on disk, and the page open on it does not say it is missing. A file
     somebody else sent to the trash is not on disk to be listed: the trash is keeping it. */
  async kept({ page, dir, folder }) {
    const moved = fs.existsSync(path.join(dir, "into", "page.note.md"));
    if (!moved && !fs.existsSync(path.join(dir, "page.note.md"))) return;
    await expect(page.locator(`[data-dag-sidebar-file="${folder}/${moved ? "into/" : ""}page"]`)).toBeVisible({ timeout: 2_000 });
    await expect(page.locator('[data-dag-file-problem="missing"]'), "a page on a file that is there").toHaveCount(0);
  },
};

/* A task's other writes (#1115): its state from its menu, a line of its log, and a relation. */

/** A task, and one for it to wait on, named by the check's own folder so the picker finds only that one. */
const waitedOn = (folder: string) => `Waited on ${folder}`;
const choreRow = ({ page, folder }: Cell) => page.locator(`[data-dag-task-row="${folder}/chore"]`);
const choreFile = ({ dir }: Cell) => path.join(dir, "chore.note.md");

/** Nothing of the write is in the file; one somebody else sent to the trash is not there to read. */
function unwritten(cell: Cell, line: string): void {
  if (fs.existsSync(choreFile(cell))) expect(fs.readFileSync(choreFile(cell), "utf8"), "nothing was written").not.toContain(line);
}

const chore = {
  journey: "J-TASKS",
  setup: ({ dir, folder }: Cell) => {
    const text = (title: string, number: number) =>
      `---\ntitle: ${title}\nkind: task\nnumber: ${number}\nstate: todo\n---\n\nWhat there is to do.\n`;
    fs.writeFileSync(path.join(dir, "chore.note.md"), text("Chore", 88_001));
    fs.writeFileSync(path.join(dir, "other.note.md"), text(waitedOn(folder), 88_002));
  },
  file: (cell: Cell) => ({ path: choreFile(cell), name: `${cell.folder}/chore`, kind: "note" }),
};

/** All tasks, with the task's row on it. */
const onItsRow = {
  ...chore,
  visit: ({ page }: Cell) => page.goto("/?tasks=1").then(() => undefined),
  settle: (cell: Cell) => expect(choreRow(cell)).toBeVisible({ timeout: 15_000 }),
  isRead: (url: URL) => url.pathname === "/__board/list",
};

/** The row's menu, opened by its `⋯`. */
const rowMenu = async (cell: Cell) => {
  await choreRow(cell).hover();
  await cell.page.locator(`[data-dag-task-more="${cell.folder}/chore"]`).click();
};

const taskWrites: readonly Column[] = [
  /* The state, picked in the row's menu. What was chosen is kept by the notice's *Try again*; the row says what the file says. */
  {
    ...onItsRow,
    name: "task state",
    isWrite: (r) => post(r, "/__board/task"),
    async enter(cell) {
      await rowMenu(cell);
      await expect(cell.page.locator('[data-dag-task-menu-status="done"]')).toBeVisible();
    },
    commit: ({ page }) => page.locator('[data-dag-task-menu-status="done"]').click(),
    async kept(cell) {
      if (!fs.existsSync(choreFile(cell))) return;
      await expect(choreRow(cell).locator("[data-dag-task-status]")).toHaveAttribute("data-dag-task-status", "todo", {
        timeout: 2_000,
      });
      unwritten(cell, "state: done");
    },
  },
  /* A relation: *Blocked by…*, the other task typed in the picker, and Enter. */
  {
    ...onItsRow,
    name: "task relation",
    isWrite: (r) => post(r, "/__board/task/blocked-by"),
    async enter(cell) {
      await rowMenu(cell);
      await cell.page.locator('[data-dag-task-menu-relation="blocked-by"]').click();
      await cell.page.locator("[data-dag-taskpick-field]").fill(waitedOn(cell.folder));
      await expect(cell.page.locator('[data-dag-taskpick="88002"]')).toBeVisible();
    },
    commit: ({ page }) => page.locator("[data-dag-taskpick-field]").press("Enter"),
    async kept(cell) {
      await expect(cell.page.locator("[data-dag-taskpick-field]")).toHaveValue(waitedOn(cell.folder), { timeout: 2_000 });
      unwritten(cell, "blocked-by:");
    },
  },
  /* A line of the log, typed on the task's page. */
  {
    ...chore,
    name: "task log",
    visit: ({ page, folder }) => page.goto(`/?note=${folder}/chore`).then(() => undefined),
    async settle({ page }) {
      await ready(page);
      await expect(page.locator("[data-dag-tasklog-add]")).toBeVisible();
    },
    isRead: (url) => getsKind(url, "note"),
    isWrite: (r) => post(r, "/__board/task/log"),
    enter: ({ page }, text) => page.locator("[data-dag-tasklog-add]").fill(text),
    commit: ({ page }) => page.locator("[data-dag-tasklog-add]").press("Enter"),
    async kept(cell, text) {
      await expect(cell.page.locator("[data-dag-tasklog-add]")).toHaveValue(text, { timeout: 2_000 });
      unwritten(cell, text);
    },
  },
  /* The same line, typed over the list: `L` on the task's row. */
  {
    ...onItsRow,
    name: "task log, from the list",
    isWrite: (r) => post(r, "/__board/task/log"),
    async enter({ page, folder }, text) {
      await page.locator(`[data-dag-task-open="${folder}/chore"]`).focus();
      await page.keyboard.press("l");
      await page.locator("[data-dag-tasklog-field]").fill(text);
    },
    commit: ({ page }) => page.locator("[data-dag-tasklog-field]").press("Enter"),
    async kept(cell, text) {
      await expect(cell.page.locator("[data-dag-tasklog-field]")).toHaveValue(text, { timeout: 2_000 });
      unwritten(cell, text);
    },
  },
];

const COLUMNS: readonly Column[] = [
  note,
  boardInPlace,
  boardPanel,
  table,
  quiz,
  task,
  event,
  project,
  settings,
  rename,
  move,
  ...taskWrites,
];

/* ----------------------------------------------------------------------------------- the known */

/**
 * The cells that fail today, each with the open issue that will make it pass. Keyed by the cell's
 * title, `<journey> · <column> · <row>`.
 */
const KNOWN: Record<string, string> = {
  "J-SETTINGS · Settings · refused": "#616: a refused preferences save is treated as saved",
  "J-SETTINGS · Settings · server gone": "#616: a refused preferences save is treated as saved",
};

/** Why a task's one-line writes have no `stale` row. */
const NO_BASE =
  "the write names a task and carries no base: the server writes its line over the text that is there (`recompute`)";

/** The cells that are not drawn, and why: a row that cannot happen to that column. */
const NOT_A_CELL: Record<string, string> = {
  "J-TASKS · task card · stale": "a new task is a new file: its write carries no base, so it cannot be stale",
  "J-TASKS · task card · deleted": "a new task has no file to be deleted until it is made",
  "J-EVENTS · event card · stale": "a new event is a new file: its write carries no base, so it cannot be stale",
  "J-EVENTS · event card · deleted": "a new event has no file to be deleted until it is made",
  "J-SETTINGS · Settings · stale":
    "settings are written whole and the later `at` wins (`src/settings/sync.ts`): there is no base to be stale",
  "J-SETTINGS · Settings · deleted": "settings are the app home's, not a file of the vault",
  "J-SETTINGS · Settings · locked":
    "the lock keeps the vault's files; Settings stays open and working while it is on (`lock.md`)",
  "J-FILES · rename · stale": "a rename names a file and does not write its text: it carries no base",
  "J-FILES · move · stale": "a move names a file and does not write its text: it carries no base",
  "J-TASKS · task state · stale": NO_BASE,
  "J-TASKS · task relation · stale": NO_BASE,
  "J-TASKS · task log · stale": NO_BASE,
  "J-TASKS · task log, from the list · stale": NO_BASE,
};

/* ---------------------------------------------------------------------------------- the checks */

let dir = "";
let problems: string[] = [];

test.beforeEach(({ page }, info) => {
  /* A step that cannot happen on a failed page fails in seconds, not at the test's timeout. */
  page.setDefaultTimeout(8_000);
  dir = path.join(BOARDS, `e2e-failure-${info.testId}`);
  fs.mkdirSync(dir, { recursive: true });
  problems = [];
  page.on("pageerror", (e) => problems.push(String(e)));
});

test.afterEach(({}, info) => {
  /* Only the folder this check made, by its full name. */
  if (path.basename(dir).startsWith("e2e-failure-")) fs.rmSync(dir, { recursive: true, force: true });
  dir = "";
  /* A task or event that was made after all lands where the app puts new ones, named by what was
     typed: the word is this test's own, and an empty one is refused rather than matching every file. */
  const word = typed(info);
  if (word.length > "Typed-".length)
    for (const folder of [BOARDS, path.join(BOARDS, "Tasks")]) {
      if (!fs.existsSync(folder)) continue;
      for (const name of fs.readdirSync(folder)) if (name.startsWith(word)) fs.rmSync(path.join(folder, name), { force: true });
    }
  /* A failure is the point of every check here, and Chromium prints each refused request in its own
     words; what must not happen is the page throwing. */
  expect(problems, "uncaught errors").toEqual([]);
});

/** A request for the server: a document route or one of the app's. */
const toServer = (url: URL) => url.pathname.startsWith("/__board/") || url.pathname.startsWith("/api/");

/** A word nobody else would type, so a check can find it on the screen. */
const typed = (info: { testId: string }) => `Typed-${info.testId.slice(-8)}`;

/** Puts the row's failure in place: before `enter` for the server's answers, between `enter` and `commit` for the rest. */
async function inject(column: Column, row: Row, cell: Cell): Promise<void> {
  const { page } = cell;
  switch (row) {
    case "first read":
      return page.route(
        (url) => column.isRead(url),
        (route) =>
          route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "e2e: unreadable" }) }),
      );
    case "refused":
      return page.route(toServer, (route) =>
        column.isWrite(route.request())
          ? route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: "e2e: refused" }) })
          : route.fallback(),
      );
    case "stale": {
      const file = column.file!(cell);
      let once = false;
      return page.route(toServer, (route) => {
        if (!once && column.isWrite(route.request())) {
          once = true;
          fs.writeFileSync(file.path, column.theirs!(cell));
        }
        return route.fallback();
      });
    }
    case "deleted": {
      const file = column.file!(cell);
      const gone = await page.request.post("/__board/delete", { data: { name: file.name, kind: file.kind } });
      expect(gone.ok(), "the file went to the trash").toBe(true);
      return;
    }
    case "server gone":
      return page.route(toServer, (route) => route.abort("connectionrefused"));
    case "locked":
      /* Another tab of this browser locks the app: the key, and the `storage` event it hears it by. */
      await page.evaluate(() => {
        localStorage.setItem("dag:locked", "1");
        dispatchEvent(new StorageEvent("storage", { key: "dag:locked", newValue: "1" }));
      });
      return;
    default:
      throw new Error(`no row ${String(row)}`);
  }
}

/** How long the file is left alone once the page's own write is on disk, in ms: the feed lost a delete inside 30 ms and kept one at 100 (#947). */
const AFTER_A_WRITE = 500;

async function run(column: Column, row: Row, cell: Cell, text: string): Promise<void> {
  const { page } = cell;
  if (row === "first read") {
    await inject(column, row, cell);
    await column.arrange?.(cell);
    await column.visit(cell);
    await column.look?.(cell);
    await next(page, row, await told(page, row, column.place?.(page)));
    return;
  }
  await column.visit(cell);
  await column.settle(cell);
  const between = row === "deleted" || row === "locked";
  if (!between) await inject(column, row, cell);
  await column.enter(cell, text);
  /* What an editor that writes as it is typed in had saved before the file went: the trash has it. A quiz's field
     writes about a second after the last key, a second and a half on a loaded runner: a wait of 1.5 s was a toss-up
     whether its write landed before the file went or right after (#946). The wait ends the moment the text is there,
     and is only as long as that for a column that writes as it is typed in. */
  const saved =
    row === "deleted" &&
    (await expect
      .poll(() => fs.readFileSync(column.file!(cell).path, "utf8").includes(text), {
        timeout: column.writesAsTyped ? 4_000 : 1_500,
      })
      .toBe(true)
      .then(
        () => true,
        () => false,
      ));
  /* The cell is what the page says when the file goes after the page's write, or between typing and it; not the
     server's gap for a delete right next to a write, which the feed does not report (#947). The write was seen
     on disk a moment ago, before the page had its answer, so the wait starts from here. */
  if (saved) await page.waitForTimeout(AFTER_A_WRITE);
  /* The file going to the trash makes the sidebar list the vault again, and the row it had open goes with the answer:
     the Move-to select under it, before `commit` has picked the folder. A loaded runner lets the listing win (#942).
     So the listing waits, and is let go once the write this column makes has been sent. */
  let release = () => {};
  const held = row === "deleted" && column.holdsListing;
  if (held) {
    const hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(
      (url) => url.pathname === "/__board/list",
      async (route) => {
        await hold;
        await route.fallback();
      },
    );
  }
  const sent = held ? page.waitForRequest((r) => column.isWrite(r), { timeout: 3_000 }).catch(() => undefined) : undefined;
  try {
    if (between) await inject(column, row, cell);
    /* A commit the failed page no longer offers is not a failure of the check: what matters is what it says. */
    await column.commit(cell).catch(() => undefined);
    await sent;
  } finally {
    release();
  }

  const shown = await told(page, row);
  /* The way on is read first: a conflict's Keep mine, pressed to see what it keeps, closes the form. */
  await next(page, row, shown);
  if (saved && (await page.locator('[data-dag-file-problem-act="trash"]').isVisible())) return;
  await keptOrKeepMine(column, cell, text, shown);
}

for (const column of COLUMNS) {
  for (const row of ROWS) {
    const title = `${column.journey} · ${column.name} · ${row}`;
    if (title in NOT_A_CELL) continue;
    if ((row === "stale" && !column.theirs) || (row === "deleted" && !column.file)) continue;
    test(title, async ({ page }, info) => {
      const issue = KNOWN[title];
      test.fail(Boolean(issue), issue);
      const cell: Cell = { page, dir, folder: path.basename(dir) };
      column.setup(cell);
      await run(column, row, cell, typed(info));
    });
  }
}
