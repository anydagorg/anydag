/**
 * A vault a person might have after a few weeks: tasks with sub-tasks and a blocker, a project, a
 * weekly event, notes written by Obsidian (an emptied properties block, a colon in a title, CRLF and
 * a byte-order mark), a table. `node qa/browser/seed.mjs <folder>` writes it into an empty folder.
 */
import fs from "node:fs";
import path from "node:path";

const root = process.argv[2];
if (!root) throw new Error("usage: node qa/browser/seed.mjs <empty folder>");
if (fs.existsSync(root) && fs.readdirSync(root).length) throw new Error(`${root} is not empty`);

const files = {
  "Tasks/Ship the export.md":
    "---\nkind: task\nnumber: 1\nstate: in-progress\npriority: high\nweek: 2026-W49\nday: 2026-12-07\n---\nThe export to PDF and PNG.\n",
  "Tasks/Write the docs.md": "---\nkind: task\nnumber: 2\nstate: todo\nparent: 1\n---\nDocs for the export.\n",
  "Tasks/Fix the margins.md": "---\nkind: task\nnumber: 3\nstate: backlog\nparent: 1\nblocked-by: 2\n---\n",
  "Tasks/Call the printer.md": "---\nkind: task\nnumber: 4\nstate: inbox\ndue: 2026-12-01\n---\nOverdue on purpose.\n",
  "Launch.md": '---\ntitle: "Launch"\nkind: project\nstate: active\ntarget: 2027-01-31\n---\nShip version one.\n',
  "Standup.md":
    "---\ntitle: Standup\nkind: event\nstart: 2026-12-07T09:00\nend: 2026-12-07T09:15\nrepeat: weekly\n---\nWhat each of us does today.\n",
  "Obsidian note.md": "---\n---\n# Meeting\nAgenda: budget\n\n---\n\nMore text after the rule.\n",
  "Budget Q1.md": "---\ntitle: Budget: Q1\n---\nNumbers for the first quarter.\n",
  "Windows note.md": "﻿---\r\ntitle: Windows note\r\n---\r\nWritten on Windows.\r\nSecond line.\r\n",
  "Deals.table.md":
    "---\ntitle: Deals\n---\n\n## Deals {#deals}\n\n| Name {#name} | Stage {#stage} |\n| --- | --- |\n| Acme {#r1} | Lead |\n| Globex {#r2} | Won |\n",
  "Plain note.md": "# A plain note\n\nWith a [[Launch]] link and #1.\n",
};
for (const [name, text] of Object.entries(files)) {
  fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
  fs.writeFileSync(path.join(root, name), text);
}
console.log(`seeded ${Object.keys(files).length} files in ${root}`);
