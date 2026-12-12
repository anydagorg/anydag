import fs from "node:fs";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";
import { openSidebar } from "./sidebar";
import { suiteVault } from "./vault";

/**
 * A thing is told by one mark wherever it is drawn (#862, decisions 2.0 and 5.0, *Icons* in
 * `DESIGN.md`): the window row's tab for a task, a project or an event wears the mark the file's
 * sidebar row wears — the task's status ring, the project's briefcase, the event's calendar clock —
 * and not the note's. Both are drawn by `FileMark` (`src/ui/FileMark.tsx`).
 *
 * Every file lives in a folder of this check's own, cleaned up by name (`history.spec.ts`).
 */

let folder = "";
const note = (title: string, lines: readonly string[]): string =>
  `---\ntitle: ${title}\n${lines.join("\n")}${lines.length ? "\n" : ""}---\n# ${title}\n\nText.\n`;
const FILES: Readonly<Record<string, string>> = {
  "idea.note.md": note("Idea", []),
  "write.note.md": note("Write the copy", ["kind: task", "state: todo"]),
  "launch.note.md": note("Launch", ["kind: project", "state: active"]),
  "talk.note.md": note("Keynote", ["kind: event", "start: 2031-03-12T09:00Z", "end: 2031-03-12T10:30Z"]),
};

test.beforeEach(async ({ page }, info) => {
  folder = `e2e-tabmarks-${info.testId.toLowerCase().replace(/[^a-z0-9]+/g, "")}`;
  fs.mkdirSync(path.join(BOARDS, folder), { recursive: true });
  for (const [f, text] of Object.entries(FILES)) fs.writeFileSync(file(f), text);
  const vault = await suiteVault(page.request);
  await expect
    .poll(
      async () => {
        const body = (await (await page.request.get("/__board/list", { params: { vault } })).json()) as {
          notes: string[];
          tasks: Record<string, unknown>;
          projects: Record<string, unknown>;
          events: Record<string, unknown>;
        };
        return (
          body.notes.includes(name("idea.note.md").replace(".note.md", "")) &&
          Boolean(body.tasks[name("write")] && body.projects[name("launch")] && body.events[name("talk")])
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

const name = (f: string) => `${folder}/${f}`;
const file = (f: string) => path.join(BOARDS, folder, f);
const row = (page: Page, f: string) => page.locator(`[data-dag-sidebar-file="${name(f)}"]`);
const tab = (page: Page, label: string) => page.locator("[data-dag-doctab]").filter({ hasText: new RegExp(`^${label}$`) });
/** A mark as the page drew it: the svg's markup, which is the same for the same mark at the same size. */
const markOf = (where: ReturnType<Page["locator"]>) =>
  where
    .locator("svg")
    .first()
    .evaluate((el) => el.outerHTML);
const ready = (page: Page) =>
  page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });

const KINDS = [
  ["write", "Write the copy", "a task"],
  ["launch", "Launch", "a project"],
  ["talk", "Keynote", "an event"],
] as const;

test("a task, a project and an event tab draw the mark their sidebar row draws, not the note's", async ({ page }) => {
  /* The task is the one in front: one with no project is in Files only while it is open (#1171). */
  await page.goto(`/?note=${name("write")}`);
  await ready(page);
  await openSidebar(page);
  for (const f of ["idea", "launch", "talk"]) await row(page, f).click({ button: "middle" });
  for (const [, label] of KINDS) await expect(tab(page, label)).toHaveCount(1);

  const plain = await markOf(tab(page, "Idea"));
  expect(plain, "the plain note's tab still wears the note's mark").toBe(await markOf(row(page, "idea")));
  for (const [f, label, what] of KINDS) {
    const mark = await markOf(tab(page, label));
    expect(mark, `${what}'s tab wears its row's mark`).toBe(await markOf(row(page, f)));
    expect(mark, `${what}'s tab is not the note's mark`).not.toBe(plain);
  }
});

test("a task's tab follows its state while the tab is open", async ({ page }) => {
  await page.goto(`/?note=${name("write")}`);
  await ready(page);
  await openSidebar(page);
  await row(page, "idea").click({ button: "middle" });
  await expect(tab(page, "Idea")).toHaveCount(1);

  const todo = await markOf(tab(page, "Write the copy"));
  expect(todo).toBe(await markOf(row(page, "write")));
  fs.writeFileSync(file("write.note.md"), FILES["write.note.md"]!.replace("state: todo", "state: in-progress"));
  await expect.poll(() => markOf(tab(page, "Write the copy")), { timeout: 10_000 }).not.toBe(todo);
  expect(await markOf(tab(page, "Write the copy"))).toBe(await markOf(row(page, "write")));
});

test("the folded tabs' menu and title wear the same marks", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(`/?note=${name("write")}`);
  await ready(page);
  await expect(page.locator("[data-dag-doctabs-fold] [data-dag-task-glyph-ring]")).toHaveCount(1);
});
