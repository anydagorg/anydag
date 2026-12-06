/**
 * The findings a person can see, driven in the real app as a person drives it, with a screenshot
 * before and after each: Turn into on a note whose frontmatter does not read (F-03), deleting a
 * table's columns (F-07), an `until` before the start (F-08), two writers making a loop (F-04).
 * WRITES to the vault it is pointed at: run it on a seeded scratch vault (qa/browser/seed.mjs).
 *
 *   BASE=http://127.0.0.1:3591 TOKEN=<the dev token> node qa/browser/journeys.mjs
 *
 * Writes qa/report/shots/j-*.png and qa/report/journeys.json.
 */
import fs from "node:fs";
import path from "node:path";

import { chromium } from "@playwright/test";

import { BASE, OUT } from "./common.mjs";

const n = encodeURIComponent;
const out = {};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const api = {
  get: async (p) => (await page.request.get(BASE + p)).json(),
  post: async (p, body) => {
    const r = await page.request.post(BASE + p, { data: body });
    return { status: r.status(), body: await r.json().catch(() => null) };
  },
};
const shot = async (name) => {
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(OUT, "shots", `${name}.png`) });
};

/* F-03 — Turn into a task, on a note whose title has a colon (YAML that does not read). */
await page.goto(`${BASE}/?note=${n("Budget Q1")}`, { waitUntil: "domcontentloaded" });
await page.locator("[data-dag-page-more]").first().click();
await shot("j-f03-menu");
await page.locator('[data-dag-page-more-item="turn-task"]').first().click();
await shot("j-f03-after");
const list = await api.get("/__board/list");
out.f03 = {
  notice: await page
    .locator("[data-dag-turn-notice]")
    .first()
    .textContent()
    .catch(() => null),
  isTask: Boolean(list.tasks?.["Budget Q1"]),
};

/* F-07 — delete both columns of a two-column table, as the column menu offers. */
await page.goto(`${BASE}/?table=${n("Deals")}`, { waitUntil: "domcontentloaded" });
await page.locator("[data-dag-grid-col]").first().waitFor();
await shot("j-f07-before");
for (let i = 0; i < 2; i++) {
  await page.locator("[data-dag-grid-col]").first().click();
  await page.locator('[data-dag-grid-delete-col=""]').click();
  if (i === 1) await shot("j-f07-confirm-last");
  await page.locator('[data-dag-grid-delete-col="confirm"]').click();
  await page.waitForTimeout(600);
}
await shot("j-f07-after");
out.f07 = { rows: (await api.get(`/__board/table?name=${n("Deals")}`)).tabs?.[0]?.rows?.length ?? null };

/* F-08 — an `until` before the start: the series is on no day, not even its first. */
await page.goto(`${BASE}/?calendar=week&date=2026-12-07`, { waitUntil: "domcontentloaded" });
await shot("j-f08-before");
out.f08 = { set: await api.post("/__board/event", { name: "Standup", until: "2026-11-01" }) };
await page.reload({ waitUntil: "domcontentloaded" });
await shot("j-f08-after");
await page.goto(`${BASE}/?note=Standup`, { waitUntil: "domcontentloaded" });
await shot("j-f08-event-page");

/* F-04 — the page and an agent, at once: #1 blocked by #4 and #4 blocked by #1. */
const answers = await Promise.all([
  api.post("/__board/task/blocked-by", { name: "Tasks/Ship the export", by: 4 }),
  api.post("/__board/task/blocked-by", { name: "Tasks/Call the printer", by: 1 }),
]);
out.f04 = answers.map((a) => a.status);
await page.goto(`${BASE}/?note=${n("Tasks/Ship the export")}`, { waitUntil: "domcontentloaded" });
await shot("j-f04-task-page");
await page.goto(`${BASE}/?tasks=1`, { waitUntil: "domcontentloaded" });
await shot("j-f04-all-tasks");

await browser.close();
fs.writeFileSync(path.join(OUT, "journeys.json"), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
