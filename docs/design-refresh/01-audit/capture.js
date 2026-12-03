/**
 * The audit's screenshots (#652, depth 1): every surface of the chrome as it ships, from the
 * running app, at a wide desktop window, a small laptop window and a phone.
 *
 *     npm run dev                                   # in another terminal
 *     node docs/design-refresh/01-audit/capture.js [only-this-name …]
 *
 * It makes a vault of its own in a temp folder — the dev vault's boards (`boards/local/`) plus the
 * notes, tasks, events, quiz and table `e2e/surfaces.spec.ts` uses — so nothing is written to the
 * fixtures, and closes it again. Pictures land in `screens/` as PNG; `magick` turns them to WebP.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "@playwright/test";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../../..");
const OUT = path.join(HERE, "screens");
const BASE = process.env.ANYDAG_URL ?? "http://127.0.0.1:3500";
const ONLY = process.argv.slice(2);

const WIDE = { width: 1440, height: 900 };
const LAPTOP = { width: 1024, height: 700 };
const PHONE = { width: 390, height: 844 };

/** Today, and days from it, as the frontmatter writes a day. */
const day = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

const NOTE = `---
tags: [launch, writing]
---
Five customers interviewed this week. What they asked for, in order: an export that keeps the
links, a dark theme, and [[Launch plan]] shared read-only.

## What to do with it

- Write the copy before the review.
- Price it at $p = 12$ a seat, and check the sum $\\sum_i p_i$ against the plan.
- Ask [[Interview customers]] for two more names.

> The export came up in every interview.

## Open questions

The export keeps \`[[wikilinks]]\` as relative links, which is what Obsidian reads. Whether a board
embedded in a note exports as an image or as its source is still open: see [[demo]].
`;

const TABLE = `---
title: Pipeline
---

Deals this quarter.

## Deals {#deals}

| Name {#name} | Amount {#amount number} | Stage {#stage select options="Lead, Won, Lost"} | Signed {#signed checkbox} |
| --- | ---: | --- | --- |
| Acme {#racme} | 1200 | Won | [x] |
| Globex {#rglob} | 300 | Lead | [ ] |
| Initech {#rinit} | 900 | Lost | [ ] |
| Umbrella {#rumbr} | 2400 | Lead | [ ] |
`;

const QUIZ = `---
title: Postgres basics
---

A short drill.

## What does VACUUM reclaim? {#qvac}

* [ ] Index bloat only
* [x] The space of dead tuples
* [ ] Old WAL segments

> Dead tuples stay until VACUUM marks their space reusable.

## Which fields decide visibility? {#qvis}

- [x] \`xmin\`
- [x] \`xmax\`
- [ ] \`ctid\`
`;

const PLAN = `---
title: Launch plan
pages: [Plan, Risks]
---

\`\`\`flow {#steps x=0 y=0}
lane team "Team" hue=teal {
  step 01 "Draft the copy" "docs · v2"
  decision 02 "Approved?"
  step 03 "Ship it" "beta · 14th" done
}
01 --> 02
02 --> 03 "yes"
\`\`\`

\`\`\`md {#why x=0 y=260 w=360}
**Why now.** The beta closes on the 14th, and the copy is the last thing open.
\`\`\`

\`\`\`md {#risk x=0 y=0 w=360 page=Risks}
**Risks.** The export is not done, and two interviews are still to come.
\`\`\`
`;

const FILES = {
  "Launch plan.board.md": PLAN,
  "Field notes.md": NOTE,
  "Pipeline.table.md": TABLE,
  "Postgres basics.quiz.md": QUIZ,
  "launch/Launch.md": "---\nproject: active\nhue: teal\n---\n# Launch\n\nThe spring release.\n",
  "launch/Write the copy.md": `---\nstatus: todo\ndue: ${day(1)}\npriority: high\ntags: [writing]\n---\n# Write the copy\n\nThe landing page and the release note.\n`,
  "launch/Interview customers.md": `---\nstatus: in-progress\ndue: ${day(0)}\n---\n# Interview customers\n`,
  "launch/Book the room.md": "---\nstatus: done\n---\n# Book the room\n",
  "launch/Launch review.md": `---\nstart: ${day(2)}T14:00+00:00\nend: ${day(2)}T15:00+00:00\n---\n# Launch review\n`,
  "launch/Beta closes.md": `---\nstart: ${day(4)}\n---\n# Beta closes\n`,
  "Renew the domain.md": `---\nstatus: todo\ndue: ${day(9)}\n---\n# Renew the domain\n`,
  "Fix the export.md": `---\nstatus: todo\ndue: ${day(-2)}\npriority: high\n---\n# Fix the export\n`,
  "Templates/Meeting.md": "---\ntags: [meeting]\n---\n# {{title}}\n\n## Attendees\n\n## Notes\n\n## Actions\n",
};

/** Copies the dev vault's boards in, so the tree and the canvas hold what a developer's vault holds. */
function seed(dir) {
  for (const [file, text] of Object.entries(FILES)) {
    const at = path.join(dir, file);
    fs.mkdirSync(path.dirname(at), { recursive: true });
    fs.writeFileSync(at, text);
  }
  const from = path.join(ROOT, "boards", "local");
  fs.copyFileSync(path.join(from, "demo.board.md"), path.join(dir, "demo.board.md"));
  fs.mkdirSync(path.join(dir, "reference"), { recursive: true });
  for (const f of fs.readdirSync(path.join(from, "reference")))
    if (f.endsWith(".board.md")) fs.copyFileSync(path.join(from, "reference", f), path.join(dir, "reference", f));
}

const browser = await chromium.launch();
const api = await browser.newContext({ baseURL: BASE });

async function makeVault(name, fill) {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-audit-"));
  const before = (await (await api.request.get("/api/vaults")).json()).vaults.find((v) => v.default);
  const r = await api.request.post("/api/vaults/create", { data: { parent, name } });
  if (!r.ok()) throw new Error(await r.text());
  const v = (await r.json()).vault;
  if (fill) seed(v.path);
  /* Creating a vault makes it the server's default; the dev vault goes back at once. */
  if (before) await api.request.post("/api/vaults/open", { data: { path: before.path } });
  return { id: v.id, parent };
}

const vault = await makeVault("Studio", true);
const empty = await makeVault("Empty", false);

const shots = [];

/**
 * One picture: a fresh context at `size`, `go` a query in `vaultId`, then `act` on the page.
 * `sidebar` false starts with the column put away, as the e2e suite does.
 */
async function shot(name, { size = WIDE, query = "", vaultId = vault.id, sidebar = true, logs = false, act } = {}) {
  if (ONLY.length && !ONLY.includes(name)) return;
  /* The window's tabs are kept in the app's home by vault, so each picture would open on the last
     one's: forgotten first, and a picture that is about the tabs opens its own. */
  await api.request.put(`/api/tabs?vault=${vaultId}`, { data: { tabs: null } });
  const ctx = await browser.newContext({ baseURL: BASE, viewport: size, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  /* The logs question is asked once per install; only the first-run picture is asked it. */
  const said = (route) => route.fulfill({ json: { consent: logs ? null : false, destination: logs ? "logs.anydag.com" : "" } });
  await page.route("**/api/telemetry", said);
  await page.route("**/api/telemetry?**", said);
  /* Preferences sync to the app's home, so a library left open by one picture would be open in the
     next: off, as `e2e/global-setup.ts` has it, and every picture starts from the defaults. */
  await page.addInitScript((away) => {
    localStorage.setItem("dag:sync", "off");
    if (away) localStorage.setItem("dag:sidebar", "0");
  }, !sidebar);
  try {
    await page.goto(`/?${query}${query ? "&" : ""}vault=${vaultId}`);
    await page.locator("html[data-theme]").waitFor({ timeout: 30_000 });
    await page.waitForTimeout(900);
    if (act) await act(page);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(OUT, `${name}.png`) });
    shots.push(name);
    console.log("ok  ", name);
  } catch (e) {
    console.log("FAIL", name, String(e).split("\n")[0]);
    await page.screenshot({ path: path.join(OUT, `${name}.FAILED.png`) }).catch(() => undefined);
  }
  await ctx.close();
}

const ready = (page) => page.waitForFunction(() => document.documentElement.dataset.dagReady === "1", null, { timeout: 20_000 });
const board = (name) => `board=${encodeURIComponent(name)}`;
const note = (name) => `note=${encodeURIComponent(name)}`;

fs.mkdirSync(OUT, { recursive: true });

/* ── Pages, wide ────────────────────────────────────────────────────────────────────────────── */

await shot("home", {});
await shot("home-empty-vault", { vaultId: empty.id });
await shot("board", { query: board("demo"), act: ready });
await shot("board-no-sidebar", { query: board("demo"), sidebar: false, act: ready });
await shot("board-selected", {
  query: board("Launch plan"),
  act: async (page) => {
    await ready(page);
    await page.locator('[data-dag-item="steps"], .dag-item').first().click();
    await page.waitForTimeout(300);
  },
});
await shot("board-inspector", {
  query: board("Launch plan"),
  act: async (page) => {
    await ready(page);
    await page.locator(".dag-item").first().click();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(500);
  },
});
await shot("board-library", {
  query: board("Launch plan"),
  act: async (page) => {
    await ready(page);
    await page.locator("[data-dag-library-toggle]").click();
    await page.waitForTimeout(500);
  },
});
await shot("board-dock-more", {
  query: board("Launch plan"),
  act: async (page) => {
    await ready(page);
    await page.locator("[data-dag-more]").click();
    await page.waitForTimeout(300);
  },
});
await shot("board-page-more", {
  query: board("Launch plan"),
  act: async (page) => {
    await ready(page);
    await page.locator("[data-dag-page-more]").click();
    await page.waitForTimeout(300);
  },
});
await shot("board-shortcuts", {
  query: board("Launch plan"),
  act: async (page) => {
    await ready(page);
    await page.locator(".dag-viewport").click({ position: { x: 40, y: 40 } });
    await page.keyboard.press("Space");
    await page.keyboard.press("?");
    await page.waitForTimeout(500);
  },
});
await shot("board-assistant-panel", {
  query: board("Launch plan"),
  act: async (page) => {
    await ready(page);
    await page.locator("[data-dag-assistant-toggle]").click();
    await page.waitForTimeout(600);
  },
});
/** The library and the inspector open on one board, and the Assistant's panel too when `assistant`. */
const panels = (assistant) => async (page) => {
  await ready(page);
  await page.locator("[data-dag-library-toggle]").click();
  await page.locator(".dag-item").first().click();
  await page.keyboard.press("Enter");
  if (assistant) await page.locator("[data-dag-assistant-toggle]").click();
  await page.waitForTimeout(600);
};
await shot("board-all-panels", { query: board("Launch plan"), act: panels(true) });
await shot("note", { query: note("Field notes"), act: (page) => page.locator("[data-dag-note-view]").waitFor() });
await shot("note-page-more", {
  query: note("Field notes"),
  act: async (page) => {
    await page.locator("[data-dag-note-view]").waitFor();
    await page.locator("[data-dag-page-more]").click();
    await page.waitForTimeout(300);
  },
});
await shot("task-note", { query: note("launch/Write the copy"), act: (page) => page.locator("[data-dag-note-view]").waitFor() });
await shot("project-note", { query: note("launch/Launch"), act: (page) => page.locator("[data-dag-note-view]").waitFor() });
await shot("table", { query: "table=Pipeline", act: (page) => page.locator("[data-dag-grid-wrap]").waitFor() });
await shot("quiz", { query: `quiz=${encodeURIComponent("Postgres basics")}` });
await shot("quizzes", { query: "quizzes=1" });
await shot("tasks", { query: "tasks=1", act: (page) => page.locator("[data-dag-task-row]").first().waitFor() });
await shot("tasks-new", {
  query: "tasks=1",
  act: async (page) => {
    await page.locator("[data-dag-task-row]").first().waitFor();
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.keyboard.press("c");
    await page.waitForTimeout(400);
  },
});
await shot("tasks-panel", {
  query: "tasks=1",
  act: async (page) => {
    await page.locator("[data-dag-task-row]").first().waitFor();
    await page.locator("[data-dag-task-row]").first().click();
    await page.waitForTimeout(500);
  },
});
await shot("calendar-month", { query: "calendar=month" });
await shot("calendar-week", { query: "calendar=week" });
await shot("graph", {
  query: "graph=1",
  act: (page) => page.locator('[data-dag-graph="rest"]').waitFor({ timeout: 30_000 }),
});
await shot("assistant", { query: "chat=1" });
await shot("trash", {
  query: "trash=1",
  act: async (page) => {
    const r = await page.request.post(`/__board/create?vault=${vault.id}`, { data: { name: "Old plan", text: PLAN } });
    if (r.ok()) await page.request.post(`/__board/delete?vault=${vault.id}`, { data: { name: (await r.json()).name } });
    await page.reload();
    await page.waitForTimeout(1200);
  },
});

/* ── Overlays, wide ─────────────────────────────────────────────────────────────────────────── */

await shot("search", {
  query: board("demo"),
  act: async (page) => {
    await ready(page);
    await page.locator("[data-dag-open-boards]").first().click();
    await page.locator("[data-dag-boards] input").fill("launch");
    await page.waitForTimeout(900);
  },
});
await shot("search-empty-query", {
  query: board("demo"),
  act: async (page) => {
    await ready(page);
    await page.locator("[data-dag-open-boards]").first().click();
    await page.waitForTimeout(700);
  },
});
await shot("new-menu", {
  query: board("demo"),
  act: async (page) => {
    await ready(page);
    await page.locator("[data-dag-sidebar-new]").click();
    await page.waitForTimeout(300);
  },
});
await shot("row-menu", {
  query: board("demo"),
  act: async (page) => {
    await ready(page);
    await page.locator('[data-dag-sidebar-file="Field notes"]').click({ button: "right" });
    await page.waitForTimeout(300);
  },
});
await shot("tree-filter", {
  query: board("demo"),
  act: async (page) => {
    await ready(page);
    await page.locator("[data-dag-sidebar-filter]").first().click();
    await page.waitForTimeout(300);
  },
});
await shot("vault-switcher", {
  query: board("demo"),
  act: async (page) => {
    await ready(page);
    await page.locator("[data-dag-vault-switcher]").click();
    await page.waitForTimeout(300);
  },
});
await shot("templates", {
  query: note("Field notes"),
  act: async (page) => {
    await page.locator("[data-dag-sidebar-new]").click();
    await page.locator("[data-dag-sidebar-new-template]").click();
    await page.waitForTimeout(500);
  },
});
await shot("doc-tabs", {
  query: board("demo"),
  act: async (page) => {
    await ready(page);
    for (const f of ["Field notes", "Pipeline", "Launch plan"]) {
      await page.locator(`[data-dag-sidebar-file="${f}"]`).click({ button: "middle" });
      await page.waitForTimeout(250);
    }
    await page.waitForTimeout(400);
  },
});
await shot("doc-tabs-overflow", {
  query: board("demo"),
  act: async (page) => {
    await ready(page);
    await page.locator('[data-dag-sidebar-folder="launch"], [data-dag-sidebar-file="launch"]').first().click();
    const files = ["Field notes", "Pipeline", "Launch plan", "Postgres basics", "Fix the export", "Renew the domain"];
    for (const f of [...files, "launch/Launch", "launch/Write the copy", "launch/Launch review"]) {
      await page
        .locator(`[data-dag-sidebar-file="${f}"]`)
        .click({ button: "middle" })
        .catch(() => undefined);
      await page.waitForTimeout(200);
    }
    await page.locator("[data-dag-doctab]").last().click();
    await page.waitForTimeout(500);
  },
});
const settings = (tab) => async (page) => {
  await ready(page);
  await page.locator("[data-dag-settings-toggle]").click();
  await page.locator("[data-dag-settings]").waitFor();
  await page.locator(`[data-dag-settings-tab-button="${tab}"]`).click();
  await page.waitForTimeout(500);
};
for (const tab of [
  "appearance",
  "ai",
  "providers",
  "vault-general",
  "vault-files",
  "agent-access",
  "board-layout",
  "shortcuts",
  "about",
])
  await shot(`settings-${tab}`, { query: board("Launch plan"), act: settings(tab) });

/* ── A small laptop window: where the regions start to fight ────────────────────────────────── */

await shot("laptop-board-all-panels", { size: LAPTOP, query: board("Launch plan"), act: panels(false) });
await shot("laptop-note", { size: LAPTOP, query: note("Field notes") });
await shot("laptop-tasks", { size: LAPTOP, query: "tasks=1" });
await shot("laptop-calendar", { size: LAPTOP, query: "calendar=month" });

/* ── A phone ────────────────────────────────────────────────────────────────────────────────── */

await shot("phone-home", { size: PHONE });
await shot("phone-sidebar", {
  size: PHONE,
  query: board("demo"),
  act: async (page) => {
    await ready(page);
    await page.locator("[data-dag-sidebar-toggle]").click();
    await page.waitForTimeout(500);
  },
});
await shot("phone-board", { size: PHONE, query: board("demo"), act: ready });
await shot("phone-note", { size: PHONE, query: note("Field notes") });
await shot("phone-tasks", { size: PHONE, query: "tasks=1" });
await shot("phone-calendar", { size: PHONE, query: "calendar=month" });
await shot("phone-graph", { size: PHONE, query: "graph=1" });
await shot("phone-settings", {
  size: PHONE,
  query: board("demo"),
  act: async (page) => {
    await ready(page);
    await page.locator("[data-dag-sidebar-toggle]").click();
    await page.locator("[data-dag-settings-toggle]").click();
    await page.waitForTimeout(500);
  },
});
await shot("phone-search", {
  size: PHONE,
  query: board("demo"),
  act: async (page) => {
    await ready(page);
    await page.locator("[data-dag-sidebar-toggle]").click();
    await page.locator("[data-dag-sidebar] [data-dag-open-boards], [data-dag-sidebar-search]").first().click();
    await page.waitForTimeout(600);
  },
});

/* ── Away again ─────────────────────────────────────────────────────────────────────────────── */

for (const v of [vault, empty]) {
  await api.request.post("/api/vaults/close", { data: { id: v.id, forget: true } }).catch(() => undefined);
  /* Only the temp folder this run made, named in full. */
  if (v.parent.startsWith(os.tmpdir()) && v.parent.length > os.tmpdir().length + 1)
    fs.rmSync(v.parent, { recursive: true, force: true });
}
await browser.close();
console.log(`${shots.length} pictures in ${path.relative(ROOT, OUT)}`);
