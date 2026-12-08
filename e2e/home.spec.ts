import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";
import { suiteVault } from "./vault";

/**
 * Home: the page an address that names no page draws (#675), and the AnyDag logo going back to it.
 *
 * Home is what the page shows when the address names no page — and, before this,
 * nothing took you back to it once anything was open. The logo now does: the column's own while it
 * is docked, the toolbar's while the column is away. Going home clears every page's key from the
 * address and **pushes** the history entry, so Back returns to the page that was left — the same
 * rule following a reference has always had.
 *
 * Each test owns a folder of its own, because the suite runs eight wide over one `boards/`, and
 * every page names the suite's vault, so none can pin whichever vault was opened last
 * (`e2e/vault.ts`).
 */

/* AI is off by default (#1066): these checks use it. */
test.use({ ai: true });

const BOARD = `---
title: Home plan
---

\`\`\`md {#a x=0 y=0 w=320}
hi
\`\`\`
`;
const NOTE = "# Idea\n\nA paragraph.\n";
const QUIZ = `---
title: Drill
---

## What does VACUUM reclaim? {#qvac}

- [x] The space of dead tuples
- [ ] Index bloat only
`;
const TABLE = `---
title: Pipeline
---

## Deals {#deals}

| Name {#name} | Stage {#stage} |
| --- | --- |
| Acme {#racme} | Won |
`;

let folder = "";
const board = () => `${folder}/plan`;
const note = () => `${folder}/idea`;
const quiz = () => `${folder}/drill`;
const table = () => `${folder}/grid`;

/** A day `by` days from today, here, written as a task's `due:` is. */
function day(by: number): string {
  const at = new Date();
  at.setDate(at.getDate() + by);
  return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`;
}

test.beforeEach(async ({ page }, info) => {
  folder = `e2e-home-${info.testId.toLowerCase().replace(/[^a-z0-9]+/g, "")}`;
  fs.mkdirSync(path.join(BOARDS, folder), { recursive: true });
  fs.writeFileSync(path.join(BOARDS, `${board()}.board.md`), BOARD);
  fs.writeFileSync(path.join(BOARDS, `${note()}.note.md`), NOTE);
  fs.writeFileSync(path.join(BOARDS, `${quiz()}.quiz.md`), QUIZ);
  fs.writeFileSync(path.join(BOARDS, `${table()}.table.md`), TABLE);
  /* **Writing a file is not the server knowing it.** The four fixtures land with `fs` and the
     watcher reports them a moment later; a page opened in that window asks about a file the
     listing does not name yet and draws *Nothing open* instead of the page this check is about.
     Waiting on the list is the same one-round-trip rule the rest of the suite follows. */
  const vault = await suiteVault(page.request);
  await expect
    .poll(
      async () => {
        const body = (await (await page.request.get("/__board/list", { params: { vault } })).json()) as {
          boards: string[];
          notes: string[];
          quizzes: string[];
          tables: string[];
        };
        const names = new Set([...body.boards, ...body.notes, ...body.quizzes, ...body.tables]);
        return [board(), note(), quiz(), table()].every((name) => names.has(name));
      },
      { timeout: 10_000 },
    )
    .toBe(true);
});
test.afterEach(() => {
  /* Only the folder this check made, and only when it knows which (`CLAUDE.md`, *Things that will bite*). */
  if (folder) fs.rmSync(path.join(BOARDS, folder), { recursive: true, force: true });
  folder = "";
});

/**
 * The one logo on the page: the column's. The rows above the page carry none (#667), and the suite
 * starts with the column away, so a check that presses it brings the column back first.
 */
const logo = (page: Page) => page.locator("[data-dag-sidebar-home]");
async function dock(page: Page): Promise<void> {
  if ((await logo(page).count()) === 0) await page.keyboard.press("Control+Backslash");
  await expect(logo(page)).toBeVisible();
}
const welcome = (page: Page) => page.locator("[data-dag-welcome]");

/** The page each address opens, and the element that says it has arrived. The addresses are
    functions: they name this test's folder, which exists only once `beforeEach` has made it. */
const PAGES: { what: string; url: () => string; here: (page: Page) => Promise<void> }[] = [
  {
    what: "a board",
    url: () => `/?board=${board()}`,
    here: (page) => expect(page.locator('[data-dag-item="a"]')).toBeVisible({ timeout: 10_000 }),
  },
  {
    what: "a note",
    url: () => `/?note=${note()}`,
    here: (page) => expect(page.locator(".dag-note-view")).toBeVisible({ timeout: 10_000 }),
  },
  {
    what: "a quiz",
    url: () => `/?quiz=${quiz()}`,
    here: (page) => expect(page.locator("[data-dag-quiz-question]")).toBeVisible({ timeout: 10_000 }),
  },
  {
    what: "a table",
    url: () => `/?table=${table()}`,
    here: (page) => expect(page.locator("[data-dag-grid]")).toBeVisible({ timeout: 10_000 }),
  },
  {
    what: "the calendar",
    url: () => "/?calendar=1",
    here: (page) => expect(page.locator("[data-dag-calendar]")).toBeVisible({ timeout: 10_000 }),
  },
  {
    what: "tasks",
    url: () => "/?tasks=1",
    here: (page) => expect(page.locator("[data-dag-tasks]")).toBeVisible({ timeout: 10_000 }),
  },
  {
    what: "the assistant",
    url: () => "/?chat=new",
    here: (page) => expect(page.locator("[data-dag-chat-welcome]")).toBeVisible({ timeout: 10_000 }),
  },
];

for (const { what, url, here } of PAGES) {
  test(`the logo goes home from ${what}, and Back returns to it`, async ({ page }) => {
    await page.goto(url());
    await here(page);
    await expect(welcome(page)).toHaveCount(0);
    /* The page's address once it has settled, which names the vault it pinned. Read after it
       arrived rather than off the string handed to `goto`, so this compares what the tab did. */
    const search = new URL(page.url()).search;

    await dock(page);
    await logo(page).click();
    await expect(welcome(page)).toBeVisible();
    /* Home is an address that names no page — and still names this vault. */
    const q = new URL(page.url()).searchParams;
    expect([...q.keys()]).toEqual(["vault"]);

    /* A normal navigation, not a replacement: Back is the page that was left. Compared a pair at a
        time, not as a string — `go` re-serialises the address, and `/` comes back as `%2F`. */
    await page.goBack();
    const pairs = (s: string) =>
      [...new URLSearchParams(s).entries()]
        .map(([k, v]) => `${k}=${v}`)
        .sort()
        .join("&");
    expect(pairs(new URL(page.url()).search)).toBe(pairs(search));
    await here(page);
  });
}

test("pressing Enter on the logo goes home from a note", async ({ page }) => {
  await page.goto(`/?note=${note()}`);
  await expect(page.locator(".dag-note-view")).toBeVisible({ timeout: 10_000 });

  await dock(page);
  await logo(page).focus();
  await expect(logo(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(welcome(page)).toBeVisible();
});

test("the logo says it can be clicked", async ({ page }) => {
  await page.goto("/?tasks=1");
  await expect(page.locator("[data-dag-tasks]")).toBeVisible({ timeout: 10_000 });
  await dock(page);

  /* Named for what it does — and, since #203, holding the wordmark it shows, because a spoken
     name must contain the visible one (WCAG 2.5.3, label in name). */
  await expect(logo(page)).toHaveAttribute("aria-label", "AnyDag home");
  /* A hand over it sees a pointer and a fill, and the keyboard reaches it. */
  const fill = () => logo(page).evaluate((el) => getComputedStyle(el).backgroundColor);
  const resting = await fill();
  await logo(page).hover();
  await expect.poll(fill).not.toBe(resting);
  await logo(page).focus();
  await expect(logo(page)).toBeFocused();
});

test.describe("docked", () => {
  /*
   * The suite's own session, less the one key `global-setup.ts` seeds to put the sidebar away — so
   * this one check sees the column docked, where its own logo is the one on the page.
   */
  test.use({
    storageState: async ({}, use) => {
      const seeded = JSON.parse(fs.readFileSync(path.resolve("e2e/.auth/state.json"), "utf8"));
      for (const o of seeded.origins) o.localStorage = o.localStorage.filter((e: { name: string }) => e.name !== "dag:sidebar");
      await use(seeded);
    },
  });

  test("the column's own logo goes home from a board", async ({ page }) => {
    await page.goto(`/?board=${board()}`);
    await expect(page.locator('[data-dag-item="a"]')).toBeVisible({ timeout: 10_000 });
    await expect(page.locator(".dag-toolbar__logo")).toHaveCount(0);

    await page.locator("[data-dag-sidebar-home]").click();
    await expect(welcome(page)).toBeVisible();
    await page.goBack();
    await expect(page.locator('[data-dag-item="a"]')).toBeVisible({ timeout: 10_000 });
  });
});

test("opening three files and going home lists them newest first", async ({ page }) => {
  await page.goto(`/?board=${board()}`);
  await expect(page.locator('[data-dag-item="a"]')).toBeVisible({ timeout: 10_000 });
  await page.goto(`/?note=${note()}`);
  await expect(page.locator(".dag-note-view")).toBeVisible({ timeout: 10_000 });
  await page.goto(`/?quiz=${quiz()}`);
  await expect(page.locator("[data-dag-quiz-question]")).toBeVisible({ timeout: 10_000 });

  await dock(page);
  await logo(page).click();
  await expect(welcome(page)).toBeVisible();

  const rows = page.locator("[data-dag-home-recent-item]");
  await expect(rows).toHaveCount(3);
  /* The stored order, not the list's: the newest file first — the quiz, the note, then the board. */
  expect(await rows.evaluateAll((els) => els.map((el) => el.getAttribute("data-dag-home-recent-item")))).toEqual([
    quiz(),
    note(),
    board(),
  ]);

  /* A row opens what it names. */
  await rows.first().click();
  await expect(page.locator("[data-dag-quiz-question]")).toBeVisible({ timeout: 10_000 });
});

test("what is overdue and due today is under Today; tomorrow's and a done one are not", async ({ page }) => {
  const task = (name: string, title: string, state: string, due: string) =>
    fs.writeFileSync(
      path.join(BOARDS, `${folder}/${name}.note.md`),
      `---\ntitle: ${title}\nkind: task\nstate: ${state}\ndue: ${due}\n---\n`,
    );
  task("rent", "Pay rent", "todo", day(0));
  task("late", "File the taxes", "todo", day(-2));
  task("soon", "Book the train", "todo", day(1));
  task("settled", "Already settled", "done", day(0));

  await page.goto("/");
  /* The watcher may report the files a moment after the page's first listing; the row arrives when
     the list does, which is what `useBoardList` redraws on. Other workers share the vault, so this
     looks for its own rows rather than counting the list. */
  const today = page.locator('[data-dag-home-section="today"]');
  const due = today.locator(`[data-dag-home-due-item="${folder}/rent"]`);
  await expect(due).toBeVisible({ timeout: 10_000 });
  await expect(due).toContainText("Pay rent");
  await expect(due).toContainText("Due today");
  /* Overdue is said in words and weight, and comes first. */
  const late = today.locator(`[data-dag-home-due-item="${folder}/late"]`);
  await expect(late).toContainText("Overdue");
  await expect(late).toHaveAttribute("data-needs", "");
  const order = await today
    .locator("[data-dag-home-due-item]")
    .evaluateAll((els) => els.map((el) => el.getAttribute("data-dag-home-due-item")));
  expect(order.indexOf(`${folder}/late`)).toBeLessThan(order.indexOf(`${folder}/rent`));
  await expect(page.locator(`[data-dag-home-due-item="${folder}/soon"]`)).toHaveCount(0);
  await expect(page.locator(`[data-dag-home-due-item="${folder}/settled"]`)).toHaveCount(0);

  /* A row opens what it names. */
  await due.click();
  await expect.poll(() => new URL(page.url()).searchParams.get("note")).toBe(`${folder}/rent`);
});

/** A theme token's computed colour, resolved on the page so it is the value the surface wears. */
const tokenColour = (page: Page, variable: string) =>
  page.evaluate((v) => {
    const probe = document.createElement("span");
    probe.style.color = `var(${v})`;
    document.body.append(probe);
    const value = getComputedStyle(probe).color;
    probe.remove();
    return value;
  }, variable);

/* #855: Home said an overdue task in the fact voice (regular, slate), the same as *Due today* under it;
   on All tasks and in a project the same words are heavy and `dangerText`. It is the *needs you* state,
   so the words at the row's end are heavy and `dangerText` in every theme, and the name stays regular. */
for (const theme of ["paper", "paper-dark", "neutral", "neutral-dark"]) {
  test(`an overdue task on Home is the needs you state: heavy, in dangerText, in words · ${theme}`, async ({ page }) => {
    const task = (name: string, title: string, due: string) =>
      fs.writeFileSync(
        path.join(BOARDS, `${folder}/${name}.note.md`),
        `---\ntitle: ${title}\nkind: task\nstate: todo\ndue: ${due}\n---\n`,
      );
    task("late", "File the taxes", day(-2));
    task("rent", "Pay rent", day(0));

    await page.goto(`/?theme=${theme}`);
    const today = page.locator('[data-dag-home-section="today"]');
    const late = today.locator(`[data-dag-home-due-item="${folder}/late"]`);
    await expect(late).toBeVisible({ timeout: 10_000 });
    await expect(late).toHaveAttribute("data-needs", "");
    const end = late.locator(".dag-listrow__end > span");
    await expect(end).toContainText("Overdue");
    expect(Number(await end.evaluate((el) => getComputedStyle(el).fontWeight))).toBeGreaterThanOrEqual(600);
    expect(await end.evaluate((el) => getComputedStyle(el).color)).toBe(await tokenColour(page, "--dag-color-dangerText"));
    /* Heavy means needs you, and only those words: the name stays regular. */
    expect(Number(await late.locator(".dag-home__open").evaluate((el) => getComputedStyle(el).fontWeight))).toBeLessThan(600);

    /* *Due today* is not that state: it stays the quiet fact. */
    const due = today.locator(`[data-dag-home-due-item="${folder}/rent"]`);
    await expect(due).toBeVisible();
    await expect(due).not.toHaveAttribute("data-needs", "");
    const quiet = due.locator(".dag-listrow__end > span");
    expect(Number(await quiet.evaluate((el) => getComputedStyle(el).fontWeight))).toBeLessThan(600);
    expect(await quiet.evaluate((el) => getComputedStyle(el).color)).toBe(await tokenColour(page, "--dag-color-slate"));
  });
}

test("Home is headed by the date, in one column the same at 1440, 1024 and 390 px", async ({ page }) => {
  await page.goto("/");
  const date = page.locator("[data-dag-home-date]");
  await expect(date).toBeVisible({ timeout: 10_000 });
  const iso = await date.getAttribute("data-dag-home-date");
  expect(iso).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  const words = await page.evaluate(
    (d) =>
      new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(
        new Date(`${d}T12:00:00Z`),
      ),
    iso!,
  );
  await expect(date).toHaveText(words);
  await expect(page.locator("[data-dag-pageheader] [data-dag-open-boards]")).toHaveText("Home");

  for (const width of [1440, 1024, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const column = page.locator(".dag-home__column");
    const box = (await column.boundingBox())!;
    const page_ = (await page.locator(".dag-home").boundingBox())!;
    /* 650 px at most, centred in what the page has: the same column, never a second layout. */
    expect(box.width).toBeLessThanOrEqual(650.5);
    if (page_.width > 650) expect(Math.abs(box.x - page_.x - (page_.width - box.width) / 2)).toBeLessThan(1.5);
    else expect(box.width).toBeCloseTo(page_.width, 0);
    /* No sideways scroll at any width. */
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

test("the keyboard reaches a row on Home and Start, and the focus ring shows on each", async ({ page }) => {
  await page.goto(`/?note=${note()}`);
  await expect(page.locator(".dag-note-view")).toBeVisible({ timeout: 10_000 });
  await page.goto("/");
  const row = page.locator(`[data-dag-home-recent-item="${note()}"]`);
  await expect(row).toBeVisible({ timeout: 10_000 });

  const open = row.locator(".dag-home__open");
  await open.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(open).toBeFocused();
  await expect.poll(() => row.evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe("none");

  const board = page.locator('[data-dag-home-section="start"] [data-dag-welcome-new]');
  await board.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(board).toBeFocused();
  await expect.poll(() => board.evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe("none");

  /* Enter on the row opens what it names. */
  await open.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".dag-note-view")).toBeVisible({ timeout: 10_000 });
});

/**
 * A vault of its own, made under the system's temp folder and forgotten after: what the checks on
 * the empty vault and on a vault of boards need, since the suite's own is shared with every worker.
 * Opening a vault makes it the server's default, so the suite's own is put back at once, as
 * `vaults.spec.ts` does.
 */
async function ownVault(page: Page, run: (dir: string, id: string) => Promise<void>): Promise<void> {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-e2e-home-"));
  const name = `own-${test
    .info()
    .testId.toLowerCase()
    .replace(/[^a-z0-9]+/g, "")}`;
  let made = "";
  try {
    const r = await page.request.post("/api/vaults/create", { data: { parent, name } });
    expect(r.ok(), await r.text()).toBe(true);
    const vault = ((await r.json()) as { vault: { id: string; path: string } }).vault;
    made = vault.id;
    await page.request.post("/api/vaults/open", { data: { path: fs.realpathSync(BOARDS) } });
    await run(vault.path, made);
  } finally {
    /* Off the page first: closing the vault a tab is in sends it elsewhere, with a 404 on the way. */
    await page.goto("about:blank").catch(() => undefined);
    await page.request.post("/api/vaults/open", { data: { path: fs.realpathSync(BOARDS) } }).catch(() => undefined);
    if (made) await page.request.post("/api/vaults/close", { data: { id: made, forget: true } }).catch(() => undefined);
    fs.rmSync(parent, { recursive: true, force: true });
  }
}

/** Every file and folder under `dir`, with each file's bytes — what "writes nothing" is compared on. */
function tree(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (at: string) => {
    for (const e of fs.readdirSync(at, { withFileTypes: true })) {
      const full = path.join(at, e.name);
      const rel = path.relative(dir, full);
      if (e.isDirectory()) {
        out[`${rel}/`] = "";
        walk(full);
      } else out[rel] = fs.readFileSync(full).toString("base64");
    }
  };
  walk(dir);
  return out;
}

test("an empty vault is Home with Start grown, writes no byte, and shows a file another program writes", async ({ page }) => {
  await ownVault(page, async (dir, id) => {
    const before = tree(dir);

    await page.goto(`/?vault=${id}`);
    await expect(welcome(page)).toBeVisible({ timeout: 15_000 });
    await expect(page.locator("[data-dag-welcome-empty]")).toBeVisible();
    await expect(welcome(page)).toContainText("This vault is empty");

    /* Every kind is a row that says what it is for, and the two ways a vault fills by itself. */
    const starts = page.locator('[data-dag-home-section="start"] [data-dag-welcome-start]');
    await expect(starts).toHaveCount(6);
    await expect(page.locator('[data-dag-home-section="start"] .dag-listrow')).toHaveCount(6);
    await expect(page.locator('[data-dag-home-section="start"]')).toContainText("A reading list or a tracker.");
    await expect(page.locator("[data-dag-home-open-folder]")).toBeVisible();
    await expect(page.locator("[data-dag-home-agent]")).toBeVisible();
    /* Only Start, with no date and no empty section; the tree says nothing of its own. */
    await expect(page.locator("[data-dag-home-section]")).toHaveCount(2);
    await expect(page.locator("[data-dag-home-date]")).toHaveCount(0);
    await expect(page.getByText("Nothing here yet")).toHaveCount(0);

    /* Opening it wrote nothing: the folder is what it was, byte for byte — after the page has had
       a moment more than a listing, the change feed and the tabs' half-second save take. */
    await page.waitForTimeout(1_500);
    expect(tree(dir)).toEqual(before);

    /* Another program writes a note into the folder: it is on Home without a reload. */
    fs.writeFileSync(path.join(dir, "From the agent.md"), "# From the agent\n\nWritten outside.\n");
    const row = page.locator('[data-dag-home-new-item="From the agent"]');
    await expect(row).toBeVisible({ timeout: 15_000 });
    await expect(page.locator("[data-dag-welcome-empty]")).toHaveCount(0);
    await expect(page.locator("[data-dag-home-date]")).toBeVisible();
  });
});

test("a first run: an empty vault writes nothing, the first note and the first board are each one file, named as typed", {
  tag: ["@smoke", "@J-HOME"],
}, async ({ page }) => {
  await ownVault(page, async (dir, id) => {
    const files = () => Object.keys(tree(dir)).filter((f) => !f.startsWith(".anydag"));
    const before = tree(dir);

    /* First open: Home with Start grown, and not a byte of the folder moved. */
    await page.goto(`/?vault=${id}`);
    await expect(page.locator("[data-dag-welcome-empty]")).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(1_000);
    expect(tree(dir)).toEqual(before);

    /* The first note: made by the Start row, named in its own title, and the file is there under it. */
    await page.locator('[data-dag-welcome-start="note"]').click();
    const title = page.locator("[data-dag-note-title]");
    await expect(title).toBeFocused({ timeout: 15_000 });
    await page.keyboard.type("First note");
    await page.keyboard.press("Enter");
    await expect.poll(() => new URL(page.url()).searchParams.get("note"), { timeout: 10_000 }).toBe("First note");
    await expect.poll(() => fs.existsSync(path.join(dir, "First note.md"))).toBe(true);
    await page.locator(".bn-block-content").first().click();
    await page.keyboard.type("Hello from the first run.");
    await expect.poll(() => fs.readFileSync(path.join(dir, "First note.md"), "utf8")).toContain("Hello from the first run.");
    expect(files()).toEqual(["First note.md"]);

    /* Home again: the vault is no longer empty, and the first board is one more file. */
    await page.goto(`/?vault=${id}`);
    await expect(
      page.locator('[data-dag-home-new-item="First note"], [data-dag-home-recent-item="First note"]').first(),
    ).toBeVisible({
      timeout: 15_000,
    });
    await page.locator('[data-dag-welcome-start="board"]').click();
    await expect.poll(() => files().length, { timeout: 15_000 }).toBe(2);
    const board = files().find((f) => f.endsWith(".board.md"))!;
    expect(board).toBeTruthy();
    /* What the page made is a board file the page can read back: it opens, and the note is untouched. */
    await expect(page.locator("[data-dag-board], .dag-viewport").first()).toBeVisible({ timeout: 15_000 });
    expect(fs.readFileSync(path.join(dir, "First note.md"), "utf8")).toContain("Hello from the first run.");
  });
});

test("a vault with no tasks, events or quizzes shows no empty section", async ({ page }) => {
  await ownVault(page, async (dir, id) => {
    fs.writeFileSync(path.join(dir, "map.board.md"), BOARD);
    await page.goto(`/?vault=${id}`);
    await expect(page.locator('[data-dag-home-new-item="map"]')).toBeVisible({ timeout: 15_000 });
    /* Continue and Start, and nothing else: no Today, no Practise, not even as a heading. */
    await expect(page.locator("[data-dag-home-section]")).toHaveCount(2);
    expect(
      await page
        .locator("[data-dag-home-section]")
        .evaluateAll((els) => els.map((el) => el.getAttribute("data-dag-home-section"))),
    ).toEqual(["continue", "start"]);
  });
});

test("a quiz with questions in Mistakes is under Practise, and its row starts the practice", async ({ page }) => {
  await ownVault(page, async (dir, id) => {
    fs.writeFileSync(path.join(dir, "drill.quiz.md"), QUIZ);
    let quizId = "";
    await expect
      .poll(
        async () => {
          const body = (await (await page.request.get("/__board/list", { params: { vault: id } })).json()) as {
            ids: Record<string, string>;
          };
          quizId = body.ids.drill ?? "";
          return quizId;
        },
        { timeout: 10_000 },
      )
      .not.toBe("");
    const r = await page.request.post("/api/practice", {
      params: { vault: id },
      data: { events: [{ quiz: quizId, question: "qvac", correct: false, run: "quiz" }] },
    });
    expect(r.ok(), await r.text()).toBe(true);

    await page.goto(`/?vault=${id}`);
    const row = page.locator('[data-dag-home-section="practise"] [data-dag-home-practise-item="drill"]');
    await expect(row).toBeVisible({ timeout: 15_000 });
    await expect(row).toContainText("Drill");
    await expect(row).toContainText("1 question");
    await row.click();
    await expect.poll(() => new URL(page.url()).searchParams.get("run")).toBe("1");
    await expect(page.getByRole("heading", { name: "What does VACUUM reclaim?" })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("Question 1 of 1")).toBeVisible();
  });
});
