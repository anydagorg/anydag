/**
 * The calendar's audit pictures (#652, the calendar, depth C1): the calendar as it ships, from the
 * running app, on a week that holds what one person's week holds.
 *
 *     npm run dev                                   # in another terminal
 *     node docs/design-refresh/calendar/01-brief/capture.js [only-this-name …]
 *
 * It makes a vault of its own under ANYDAG_CAPTURE_DIR (the system's temp folder unless it is set),
 * forgets it when it is done and leaves the folder where it is. Pictures land as PNG in
 * ANYDAG_CAPTURE_OUT (`screens/` unless it is set); `magick` turns them to the WebP that is committed. The dates are counted from the day it runs.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "@playwright/test";

import { BASE, day, LAPTOP, PHONE, shooter } from "../../capture-kit.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = process.env.ANYDAG_CAPTURE_OUT ?? path.join(HERE, "screens");
const ONLY = process.argv.slice(2);

const event = (title, start, end, text = "") => `---\nstart: ${start}\n${end ? `end: ${end}\n` : ""}---\n# ${title}\n${text}`;
const task = (title, lines) => `---\n${lines}\n---\n# ${title}\n`;

const FILES = {
  "Field notes.md": "---\ntags: [launch]\n---\nFive customers interviewed this week. The export came up in every interview.\n",
  "Pricing ideas.md": "Twelve a seat, or a flat price for a team of five.\n",
  "launch/Launch.md": "---\nproject: active\nhue: teal\n---\n# Launch\n\nThe spring release.\n",
  "launch/Customer call, Acme.md": event(
    "Customer call, Acme",
    `${day(0)}T10:00`,
    `${day(0)}T10:45`,
    "\nAsk where the export stops them.\n",
  ),
  "launch/Customer call, Globex.md": event("Customer call, Globex", `${day(0)}T10:30`, `${day(0)}T11:15`),
  "launch/Design review.md": event("Design review", `${day(-2)}T09:30`, `${day(-2)}T10:30`),
  "launch/Launch review.md": event("Launch review", `${day(1)}T14:00`, `${day(1)}T15:00`),
  "launch/Beta closes.md": event("Beta closes", day(4), ""),
  "Dentist.md": event("Dentist", `${day(0)}T16:30`, `${day(0)}T17:15`),
  "Dinner with Sam.md": event("Dinner with Sam", `${day(-1)}T19:30`, `${day(-1)}T21:30`),
  "Offsite in Lisbon.md": event("Offsite in Lisbon", day(5), day(7)),
  "launch/Write the copy.md": task("Write the copy", `status: todo\ndue: ${day(1)}\npriority: high`),
  "launch/Interview customers.md": task("Interview customers", `status: in-progress\ndue: ${day(0)}`),
  "launch/Record the demo.md": task("Record the demo", `status: todo\nstart: ${day(2)}\ndue: ${day(4)}`),
  "launch/Book the room.md": task("Book the room", "status: done"),
  "Fix the export.md": task("Fix the export", `status: todo\ndue: ${day(-2)}\npriority: high`),
  "Renew the domain.md": task("Renew the domain", `status: todo\ndue: ${day(9)}`),
};

const browser = await chromium.launch();
const api = await browser.newContext({ baseURL: BASE });

const parent = fs.mkdtempSync(path.join(process.env.ANYDAG_CAPTURE_DIR ?? os.tmpdir(), "anydag-calendar-"));
const before = (await (await api.request.get("/api/vaults")).json()).vaults.find((v) => v.default);
const made = await api.request.post("/api/vaults/create", { data: { parent, name: "Studio" } });
if (!made.ok()) throw new Error(await made.text());
const vault = (await made.json()).vault;
for (const [file, text] of Object.entries(FILES)) {
  const at = path.join(vault.path, file);
  fs.mkdirSync(path.dirname(at), { recursive: true });
  fs.writeFileSync(at, text);
}
/* Creating a vault makes it the server's default; the dev vault goes back at once. */
if (before) await api.request.post("/api/vaults/open", { data: { path: before.path } });

const shots = [];

const shot = shooter({ browser, api, out: OUT, only: ONLY, home: vault.id, shots });

fs.mkdirSync(OUT, { recursive: true });

await shot("month", { query: "calendar=month" });
await shot("week", { query: "calendar=week" });
await shot("rows", { query: "calendar=rows" });
await shot("days", { query: "calendar=days&days=3" });
await shot("show", {
  query: "calendar=week",
  act: async (page) => {
    await page.locator("[data-dag-calendar-show]").click();
    await page.waitForTimeout(300);
  },
});
await shot("item-menu", {
  query: "calendar=week",
  act: async (page) => {
    await page.locator("[data-dag-cal-item]", { hasText: "Dentist" }).first().click({ button: "right" });
    await page.waitForTimeout(300);
  },
});
await shot("new", {
  query: "calendar=week",
  act: async (page) => {
    /* A drag down an empty stretch of the second column, as a person makes an event. */
    const box = await page.locator("[data-dag-cal-column]").nth(1).boundingBox();
    const x = box.x + box.width / 2;
    /* The column is a whole day tall and scrolled, so the press is placed on the window: 12:30 to 13:30. */
    await page.mouse.move(x, 495);
    await page.mouse.down();
    await page.mouse.move(x, 543, { steps: 6 });
    await page.mouse.up();
    await page.locator("[data-dag-calendar-new]").waitFor({ timeout: 5000 });
    await page.locator("[data-dag-calendar-new-title]").fill("Call the printer");
    await page.waitForTimeout(300);
  },
});
await shot("event", {
  query: `note=${encodeURIComponent("launch/Launch review")}`,
  act: (page) => page.locator("[data-dag-note-view]").waitFor(),
});
await shot("laptop-week", { size: LAPTOP, query: "calendar=week" });
await shot("phone-month", { size: PHONE, query: "calendar=month" });
await shot("phone-week", { size: PHONE, query: "calendar=week" });

await api.request.post("/api/vaults/close", { data: { id: vault.id, forget: true } }).catch(() => undefined);
await browser.close();
console.log(`${shots.length} pictures in ${OUT}; the vault's folder is left at ${parent}`);
