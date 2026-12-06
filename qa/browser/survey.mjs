/**
 * The app in a real browser, one page per journey: each page opened at desktop and phone width,
 * screenshotted, run through axe (critical and serious, as e2e/axe.ts blocks on), and its console
 * errors and failed requests kept. Read-only: it opens pages and writes nothing to the vault.
 *
 *   BASE=http://127.0.0.1:3591 node qa/browser/survey.mjs   # against `npm run dev` on a seeded vault
 *
 * Writes qa/report/shots/<id>-<width>.png and qa/report/survey.json.
 */
import fs from "node:fs";
import path from "node:path";

import AxeBuilder from "@axe-core/playwright";
import { chromium } from "@playwright/test";

import { BASE, OUT } from "./common.mjs";

const n = encodeURIComponent;
const PAGES = [
  ["home", "/", "J-SHELL"],
  ["tasks-inbox", "/?tasks=inbox", "J-TASKS"],
  ["tasks-all", "/?tasks=1", "J-TASKS"],
  ["tasks-week", "/?tasks=week", "J-PLAN"],
  ["tasks-projects", "/?tasks=projects", "J-PROJECTS"],
  ["task-page", `/?note=${n("Tasks/Ship the export")}`, "J-TASKS"],
  ["project-page", `/?note=${n("Launch")}`, "J-PROJECTS"],
  ["event-page", `/?note=${n("Standup")}`, "J-EVENTS"],
  ["calendar-week", "/?calendar=week", "J-EVENTS"],
  ["calendar-month", "/?calendar=month", "J-EVENTS"],
  ["note-obsidian", `/?note=${n("Obsidian note")}`, "J-NOTES"],
  ["note-colon", `/?note=${n("Budget Q1")}`, "J-NOTES"],
  ["note-windows", `/?note=${n("Windows note")}`, "J-NOTES"],
  ["note-plain", `/?note=${n("Plain note")}`, "J-NOTES"],
  ["table", `/?table=${n("Deals")}`, "J-TABLES"],
  ["search", `/?search=${n("export")}`, "J-SEARCH"],
  ["trash", "/?trash=1", "J-FILES"],
  ["graph", "/?graph=1", "J-GRAPH"],
  ["board", "/?board=demo", "J-BOARDS"],
];
const WIDTHS = [
  [1280, 800],
  [390, 844],
];

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? undefined });
const results = [];
for (const [id, url, journey] of PAGES) {
  for (const [w, h] of WIDTHS) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    const errors = [];
    page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 300)));
    page.on("pageerror", (e) => errors.push(`pageerror: ${String(e).slice(0, 300)}`));
    page.on("response", (r) => r.status() >= 500 && errors.push(`${r.status()} ${r.url()}`));
    await page.goto(BASE + url, { waitUntil: "networkidle" }).catch((e) => errors.push(`goto: ${e}`));
    await page.waitForTimeout(800);
    const shot = `shots/${id}-${w}.png`;
    await page.screenshot({ path: path.join(OUT, shot) });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    let axe = [];
    if (w === 1280) {
      const r = await new AxeBuilder({ page })
        .analyze()
        .catch((e) => ({ violations: [{ id: "axe-failed", impact: "n/a", help: String(e), nodes: [] }] }));
      axe = r.violations
        .filter((v) => v.impact === "critical" || v.impact === "serious")
        .map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 3).map((x) => x.target.join(" ")) }));
    }
    results.push({ id, url, journey, width: w, shot, errors, axe, overflow });
    console.log(`${id}@${w}: ${errors.length} errors, ${axe.length} axe, overflow ${overflow}px`);
    await page.close();
  }
}
await browser.close();
fs.writeFileSync(path.join(OUT, "survey.json"), JSON.stringify(results, null, 2));
