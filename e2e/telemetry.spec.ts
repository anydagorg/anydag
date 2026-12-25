import fs from "node:fs";
import path from "node:path";

import { BOARDS } from "./boards";
import { expect, test, type Page } from "./fixture";
import { openSettings } from "./sidebar";

/**
 * The logs question: asked once, on Home and on no other page (#1221), before anything is sent;
 * answered either way, it goes; and Settings → Privacy changes it after.
 *
 * The answer is the dev server's home, which every worker shares and which `global-setup.ts`
 * answers *no* for the rest of the suite — so each check here stands in its own server with
 * `page.route`, and the requests the page makes are what is asserted.
 */

const BOARD = "---\ntitle: Telemetry scratch\n---\n\n```md {#one x=0 y=0 w=320}\nA note.\n```\n";

let name = "";
let file = "";
test.beforeEach(({}, info) => {
  name = `e2e-telemetry-${info.testId}`;
  file = path.join(BOARDS, `${name}.board.md`);
  fs.writeFileSync(file, BOARD);
});
test.afterEach(() => {
  if (name) fs.rmSync(file, { force: true });
});

/** A server whose answer starts as `consent`, records every PUT and every batch of events. */
async function fakeServer(page: Page, consent: boolean | null) {
  const state = { consent, puts: [] as unknown[], events: [] as unknown[] };
  await page.route("**/api/telemetry?**", (route) => answer(route));
  await page.route("**/api/telemetry", (route) => answer(route));
  await page.route("**/api/telemetry/events**", async (route) => {
    const body = route.request().postDataJSON() as { events: unknown[] };
    state.events.push(...body.events);
    await route.fulfill({ json: { accepted: body.events.length } });
  });
  async function answer(route: Parameters<Parameters<Page["route"]>[1]>[0]) {
    if (route.request().method() === "PUT") {
      const { enabled } = route.request().postDataJSON() as { enabled: boolean | null };
      state.puts.push(enabled);
      state.consent = enabled;
    }
    await route.fulfill({ json: { consent: state.consent, destination: "sync.example" } });
  }
  return state;
}

async function open(page: Page) {
  await page.goto(`/?board=${name}`);
  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
}

const ask = (page: Page) => page.locator("[data-dag-telemetry-ask]");

async function openHome(page: Page) {
  await page.goto("/");
  await expect(page.locator("[data-dag-welcome]")).toBeVisible({ timeout: 20_000 });
}

test("a board, a note and Settings show no question while it is unanswered", async ({ page }) => {
  const server = await fakeServer(page, null);
  const note = `${name}-note`;
  const noteFile = path.join(BOARDS, `${note}.note.md`);
  fs.writeFileSync(noteFile, "# Telemetry note\n\nA paragraph.\n");
  try {
    /* On the board, longer than the three seconds a file used to be open before the bar came up. */
    for (const [address, here, wait] of [
      [`/?board=${name}`, '[data-dag-item="one"]', 3500],
      [`/?note=${note}`, ".dag-note-view", 500],
    ] as const) {
      const read = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/telemetry");
      await page.goto(address);
      await expect(page.locator(here)).toBeVisible({ timeout: 20_000 });
      await read;
      await page.waitForTimeout(wait);
      await expect(ask(page)).toHaveCount(0);
      await expect(page.locator("[data-dag-toast]")).toHaveCount(0);
    }
    await openSettings(page, "privacy");
    await expect(page.locator("[data-dag-setting-telemetry]")).not.toBeChecked();
    await expect(ask(page)).toHaveCount(0);
    expect(server.puts).toEqual([]);
    expect(server.events).toEqual([]);
  } finally {
    fs.rmSync(noteFile, { force: true });
  }
});

test("Home asks as part of the page, sends nothing before, and a no is the end of it", {
  tag: ["@smoke", "@J-SETTINGS"],
}, async ({ page }) => {
  const server = await fakeServer(page, null);
  await openHome(page);
  await expect(ask(page)).toBeVisible();
  await expect(ask(page)).toContainText("Send anonymous logs to help fix crashes? Never your files or names.");
  /* The last section of Home's own column, not something laid over it. */
  await expect(page.locator(".dag-home__column > :last-child")).toHaveAttribute("data-dag-telemetry-ask", "");

  /* Nothing is sent before the answer — not even on the page going away. */
  await page.evaluate(() => dispatchEvent(new Event("pagehide")));
  expect(server.puts).toEqual([]);
  expect(server.events).toEqual([]);

  /* *What's sent* opens the full list; Escape there goes back to the page and answers nothing. */
  const opener = page.locator("[data-dag-telemetry-what]");
  await opener.click();
  const what = page.locator("#dag-telemetry-ask-what");
  await expect(what).toContainText("What is sent");
  await expect(what).toContainText("Never sent");
  await expect(what).toContainText("What you write");
  await page.keyboard.press("Escape");
  await expect(what).toHaveCount(0);
  await expect(opener).toBeFocused();
  expect(server.puts).toEqual([]);

  await ask(page).locator("[data-dag-telemetry-no]").click();
  await expect(ask(page)).toHaveCount(0);
  expect(server.puts).toEqual([false]);

  const read = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/telemetry");
  await openHome(page);
  await read;
  await page.waitForTimeout(500);
  await expect(ask(page)).toHaveCount(0);
  expect(server.events).toEqual([]);
});

test("Home asks again until it is answered, and the full list's own answer counts", async ({ page }) => {
  const server = await fakeServer(page, null);
  await openHome(page);
  await expect(ask(page)).toBeVisible();
  await open(page);
  await expect(ask(page)).toHaveCount(0);
  await openHome(page);
  await expect(ask(page)).toBeVisible();
  await page.locator("[data-dag-telemetry-what]").click();
  await page.locator("[data-dag-dialog] [data-dag-telemetry-no]").click();
  await expect(page.locator("[data-dag-dialog]")).toHaveCount(0);
  await expect(ask(page)).toHaveCount(0);
  expect(server.puts).toEqual([false]);
});

test("an answer that did not save says so, and the question stays", async ({ page }) => {
  await fakeServer(page, null);
  await openHome(page);
  await expect(ask(page)).toBeVisible();
  await page.route("**/api/telemetry**", (route) =>
    route.request().method() === "PUT" ? route.fulfill({ status: 500, json: { error: "no" } }) : route.fallback(),
  );
  await ask(page).locator("[data-dag-telemetry-yes]").click();
  await expect(ask(page).getByRole("alert")).toHaveText("That did not save. Try again in a moment.");
  await expect(ask(page).locator("[data-dag-telemetry-yes]")).toBeEnabled();
});

test("a yes sends events that name no document, and Privacy turns it off", async ({ page }) => {
  const server = await fakeServer(page, null);
  await openHome(page);
  await ask(page).locator("[data-dag-telemetry-yes]").click();
  await expect(ask(page)).toHaveCount(0);
  expect(server.puts).toEqual([true]);
  await open(page);
  /* What is held goes when the page does. */
  await page.evaluate(() => dispatchEvent(new Event("pagehide")));
  await expect.poll(() => JSON.stringify(server.events)).toContain('"page":"board"');
  const sent = JSON.stringify(server.events);
  expect(sent).toContain("app.open");
  expect(sent).not.toContain(name);
  expect(sent).not.toContain("Telemetry scratch");

  await openSettings(page, "privacy");
  const toggle = page.locator("[data-dag-setting-telemetry]");
  await expect(toggle).toBeChecked();
  await expect(page.locator("[data-dag-setting-telemetry-to]")).toContainText("sync.example");
  /* What the logs hold is folded here, and opens onto the lists the question on Home shows (#1210). */
  const what = page.locator("[data-dag-setting-telemetry-what]");
  await expect(what.getByText("Never sent")).toBeHidden();
  await what.locator("summary").press("Enter");
  await expect(what.getByText("Never sent")).toBeVisible();
  await expect(what).toContainText("What you write");
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  expect(server.puts).toEqual([true, false]);
});

test("a snapshot never asks and never sends", async ({ page }) => {
  const server = await fakeServer(page, null);
  let asked = false;
  page.on("request", (r) => {
    if (r.url().includes("/api/telemetry")) asked = true;
  });
  await page.goto(`/?board=${name}&snapshot=1`);
  await page.waitForFunction(() => document.documentElement.dataset.dagReady === "1");
  await expect(page.locator("[data-dag-telemetry-ask]")).toHaveCount(0);
  expect(asked).toBe(false);
  expect(server.puts).toEqual([]);
});
