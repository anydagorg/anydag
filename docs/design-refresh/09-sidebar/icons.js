/**
 * Writes icons.json beside itself: the app's own Lucide marks as SVG, for the greyscale drawings of
 * build.py. Run once from the repository root with `node docs/design-refresh/09-sidebar/icons.js`.
 */
import { writeFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as L from "lucide-react";

const NAMES = [
  "PanelLeft",
  "Search",
  "SquarePen",
  "Plus",
  "Home",
  "ListTodo",
  "Inbox",
  "CalendarRange",
  "ListChecks",
  "FolderKanban",
  "CalendarDays",
  "GraduationCap",
  "Waypoints",
  "Workflow",
  "FileText",
  "Folder",
  "ChevronRight",
  "ChevronDown",
  "ChevronsUpDown",
  "ListFilter",
  "Trash2",
  "MessageCircleWarning",
  "Settings2",
  "Star",
  "Briefcase",
  "Cloud",
  "MoreHorizontal",
  "Check",
  "ArrowLeftRight",
  "FolderPlus",
  "Layers",
  "Keyboard",
];
const out = {};
for (const n of NAMES) {
  if (!L[n]) throw new Error(`no icon ${n}`);
  out[n] = renderToStaticMarkup(createElement(L[n], { size: 16, strokeWidth: 1.75, "aria-hidden": "true" }));
}
writeFileSync(new URL("./icons.json", import.meta.url), `${JSON.stringify(out, null, 1)}\n`);
console.log(Object.keys(out).length, "icons");
