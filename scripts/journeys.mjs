#!/usr/bin/env node
/**
 * **The journey map** (#828): which journeys of the QA baseline a changed path reaches, and what tests
 * each journey — its e2e specs and its `qa/` tests. One map, read three ways:
 *
 *   - `scripts/e2e-plan.mjs` adds the reached journeys' specs to a pull request's browser selection,
 *     and names the `qa/` tests its `unit` job runs (`QA_SELECT`, read by `vitest.config.ts`);
 *   - `scripts/release-report.mjs` counts the journeys that clear *The bar* (`bar` below);
 *   - `test/journeys.test.ts` holds it to `qa/workflows.md`, every `e2e/*.spec.ts` and every
 *     `qa/**\/*.test.ts` — the coverage check, which `npm run checks` runs.
 *
 *     node scripts/journeys.mjs --check                   the coverage check, alone
 *     node scripts/journeys.mjs --files src/quiz/parse.ts  the journeys a list of paths reaches
 *
 * The journeys themselves, what a person does in each and which promises and machines it leans on,
 * are `qa/workflows.md`; the properties are `qa/properties.md`. This file says only what tests them
 * and which code reaches them.
 *
 * **Safe by default.** A path is, in this order:
 *
 *   1. a `qa/` test — it reaches itself; another file `qa/` runs (a generator, the harness, the config)
 *      reaches every `qa/` test; `qa/browser/` and the lists reach none;
 *   2. something every journey stands on (`package.json`, the lockfile, `vite.config.ts`,
 *      `src/App.tsx`, …) — every journey;
 *   3. something no journey runs (prose, CI config, unit tests, `e2e/` — which `e2e-plan.mjs` traces
 *      itself —, the tooling in `scripts/`, the desktop shell, which the browser cannot see) — none;
 *   4. under a journey's `paths` — those journeys, every one whose globs it matches;
 *   5. **anything else — every journey.** A path the map does not know is never a reason to run less.
 *
 * And the `@smoke` tier always runs for a change the browser suite can see (`e2e-plan.mjs`).
 *
 * **This file imports nothing but Node's own modules**: CI's plan jobs read it before `npm ci`, and
 * `release-report.mjs` loads the copy a release was tagged with.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/**
 * The six checks of *The bar* (`qa/README.md`). A journey is **baselined** when each one passes or has
 * a written exception.
 */
export const CHECKS = ["B1", "B2", "B3", "B4", "B5", "B6"];

/**
 * Every journey of `qa/workflows.md`.
 *
 *   paths  globs (`*`, `**`, `{a,b}`) of the code that reaches it
 *   specs  the `e2e/` specs that walk it — every spec belongs to at least one journey
 *   qa     the `qa/` tests that hold it: its properties (B4) and its model tests (B2)
 *   bar    the checks of *The bar* it clears: `true`, or the number of the issue that holds its
 *          written exception. A check not named is missing. **The pull request that lands a check
 *          for a journey records it here**; the release report counts from it.
 *   phase  2 for J-SYNC, which waits for phase 2 (#840) and is not counted in phase 1
 */
export const JOURNEYS = {
  "J-VAULT": {
    paths: ["server/routes/vaults.ts", "src/vault/**", "src/ui/{Vaults,NoVaultPage,Welcome}.tsx", "core/**", "server/core.ts"],
    specs: ["vaults.spec.ts", "credential.spec.ts", "vault-open.spec.ts", "failure-states.spec.ts"],
    qa: ["qa/props/core-listing.test.ts", "qa/props/markdown-core.test.ts", "qa/server/opening.test.ts"],
    bar: { B1: true, B2: 1108, B3: true, B4: true, B5: 1106, B6: 1112 },
  },
  "J-SHELL": {
    paths: [
      "src/ui/{Shell,Sidebar,SidePanel,Dock,Logo,PageFoot,PageMore,HeaderPopover,PlaceRow,Home}.tsx",
      "src/ui/{sidePanelRule,sidePanelWidth,headerFold,history,recents,places,regions,windowInset,bottomBars,sections}.ts",
      "src/ui/{appKeys,useAppKeys,shellCommands,tablistKeys,tree,homeLists,textSize,chrome}.ts",
      "src/ui/{FileLine,FileMark,KindMark}.tsx",
      "src/ui/tabs/**",
      "src/settings/tabs.ts",
      "src/styles/{base,chrome}.css",
      "src/styles/chrome/**",
      "src/theme/**",
      "themes/**",
      "icons/**",
      "public/**",
      "index.html",
    ],
    specs: [
      "axe.spec.ts",
      "brand.spec.ts",
      "colour-roles.spec.ts",
      "contrast.spec.ts",
      "controls.spec.ts",
      "dock.spec.ts",
      "doctab-marks.spec.ts",
      "doctabs-keys.spec.ts",
      "doctabs-memory.spec.ts",
      "doctabs-restore.spec.ts",
      "doctabs-state.spec.ts",
      "doctabs.spec.ts",
      "focus-ring.spec.ts",
      "history.spec.ts",
      "home.spec.ts",
      "layers.spec.ts",
      "motion.spec.ts",
      "page-header.spec.ts",
      "shortcuts.spec.ts",
      "side-panel.spec.ts",
      "sidebar-current.spec.ts",
      "sidebar-places.spec.ts",
      "sidebar-room.spec.ts",
      "sidebar-virtual.spec.ts",
      "sidebar.spec.ts",
      "surfaces.spec.ts",
      "text-size.spec.ts",
      "touch-targets.spec.ts",
      "type.spec.ts",
      "window-row.spec.ts",
      "phone-controls.spec.ts",
      "toast-phone.spec.ts",
    ],
    qa: ["qa/ui/window-row.test.ts"],
    bar: { B1: true, B2: 1108, B3: 1109, B4: 1110, B5: 1106, B6: 1112 },
  },
  "J-NOTES": {
    paths: [
      "src/note/**",
      "src/blocks/**",
      "src/ui/{NoteView,NoteTitle,PropLine,TemplatePicker}.tsx",
      "src/ui/templates.ts",
      "src/styles/{blocks,markdown}.css",
      "server/routes/templates.ts",
      "server/frontmatter.ts",
      "server/markdown.ts",
    ],
    specs: [
      "notes.spec.ts",
      "callouts.spec.ts",
      "code-colours.spec.ts",
      "code-copy.spec.ts",
      "math.spec.ts",
      "templates.spec.ts",
      "property-line.spec.ts",
      "wikilinks.spec.ts",
      "failure-states.spec.ts",
    ],
    qa: ["qa/props/front.test.ts", "qa/props/note-body.test.ts", "qa/props/save-model.test.ts", "qa/props/markdown-core.test.ts"],
    bar: { B1: true, B2: true, B3: true, B4: true, B5: 1106, B6: true },
  },
  "J-DIAGRAM": {
    paths: [
      "src/dsl/**",
      "src/layout/**",
      "src/render/**",
      "src/quality/**",
      "src/board/**",
      "src/theme/**",
      "src/styles/{items,nodes}.css",
      "server/{grammar,grammar-worker,handle,parsing,parse-farm,parse-store}.ts",
      "src/ui/{Problems.tsx,problemList.ts}",
      "plugins/icons.ts",
      "boards/**",
      "themes/**",
      "icons/**",
    ],
    specs: [
      "reference.spec.ts",
      "chart.spec.ts",
      "problems.spec.ts",
      "quality.spec.ts",
      "figures.spec.ts",
      "size-describe.spec.ts",
      "links.spec.ts",
      "boards.spec.ts",
      "pages.spec.ts",
      "cli.spec.ts",
    ],
    qa: ["qa/props/grammar.test.ts", "qa/props/layout.test.ts"],
    // B3: the page writes a board only through J-CANVAS's two columns, both green (decided 8 Dec 2026, #1117).
    bar: { B1: true, B2: true, B3: true, B4: true, B5: 1106, B6: true },
  },
  "J-CANVAS": {
    paths: [
      "src/edit/**",
      "src/canvas/**",
      "src/board/**",
      "src/styles/canvas.css",
      "src/ui/{ZoomBar,BoardDetails}.tsx",
      "src/ui/{pointerDrag,cardPress}.ts",
      "plugins/generate/**",
    ],
    specs: [
      "build.spec.ts",
      "drag.spec.ts",
      "edge-forms.spec.ts",
      "edit.spec.ts",
      "group.spec.ts",
      "groups.spec.ts",
      "guides.spec.ts",
      "library.spec.ts",
      "mindmap.spec.ts",
      "gitgraph.spec.ts",
      "pen.spec.ts",
      "pick.spec.ts",
      "prompt.spec.ts",
      "reach.spec.ts",
      "resize.spec.ts",
      "rewrite.spec.ts",
      "select.spec.ts",
      "selbar.spec.ts",
      "sequence.spec.ts",
      "shapes.spec.ts",
      "tidy.spec.ts",
      "components.spec.ts",
      "board-settings.spec.ts",
      "body-race.spec.ts",
      "offline-write.spec.ts",
      "navigate.spec.ts",
      "details.spec.ts",
      "props.spec.ts",
      "timeline-panel.spec.ts",
      "failure-states.spec.ts",
      "board-not-saved.spec.ts",
      "board-carry.spec.ts",
      "pointercancel.spec.ts",
      "undo-burst.spec.ts",
      "undo-panel.spec.ts",
    ],
    qa: ["qa/ui/reply.test.ts", "qa/props/files.test.ts"],
    bar: { B1: true, B2: 1108, B3: true, B4: true, B5: 1106, B6: true },
  },
  "J-FILES": {
    paths: [
      "src/files/**",
      "server/routes/{files,folders,trash}.ts",
      "server/{trash,uploads,fetch}.ts",
      "src/ui/{Trash,TrashNotice,FileProblem,NotMade}.tsx",
      "src/ui/trashApi.ts",
    ],
    specs: ["attachments.spec.ts", "folders.spec.ts", "trash.spec.ts", "file-problem.spec.ts", "failure-states.spec.ts"],
    qa: ["qa/props/files.test.ts", "qa/server/files.test.ts", "qa/server/history.test.ts", "qa/server/index.test.ts"],
    bar: { B1: true, B2: 1108, B3: true, B4: true, B5: 1106, B6: true },
  },
  "J-AGENT": {
    paths: ["server/mcp/**", "server/{connect,openapi}.ts", "server/schema/**", "cli/**"],
    specs: ["cli.spec.ts", "agent.spec.ts"],
    qa: ["qa/server/mcp.test.ts", "qa/server/refuse.test.ts", "qa/server/stale.test.ts"],
    // B3: PR18 R1–R3 and PR19 M2 — the agent's failure state is a 400 or a refusal in words (decided 8 Dec 2026, #1117).
    bar: { B1: true, B2: 1108, B3: true, B4: true, B5: 1106, B6: true },
  },
  "J-TASKS": {
    paths: [
      "src/note/{task,tasklog,taskview,relations,handoff,log}.ts",
      "src/ui/{Task,task}*",
      "src/ui/{Inbox,NewTask,NotMade,capture,PlaceTasks,TasksBar,TasksMenu,Tasks,EffortPicker}.tsx",
      "src/ui/{useTaskBoard,useTaskDrag}.ts",
      "server/routes/{relations,handoff}.ts",
      "server/{handoff,tasknumber}.ts",
    ],
    specs: [
      "tasks.spec.ts",
      "task-beside.spec.ts",
      "task-capture.spec.ts",
      "task-colours.spec.ts",
      "task-hand.spec.ts",
      "task-keys.spec.ts",
      "tasks-board.spec.ts",
      "tasks-virtual.spec.ts",
      "inbox.spec.ts",
      "property-line.spec.ts",
      "failure-states.spec.ts",
      "first-read.spec.ts",
      "phone-controls.spec.ts",
    ],
    qa: ["qa/server/tasks-model.test.ts"],
    bar: { B1: true, B2: true, B3: true, B4: true, B5: 1106, B6: 1112 },
  },
  "J-LINK": {
    paths: ["src/refs/**", "server/{relink,ids}.ts"],
    specs: ["refs.spec.ts", "wikilinks.spec.ts"],
    qa: ["qa/server/renames.test.ts"],
    bar: { B1: true, B2: 1108, B3: 1109, B4: true, B5: 1106, B6: true },
  },
  "J-CONVERT": {
    paths: ["src/note/{turn,convert,kind}.ts", "server/routes/turn.ts", "src/ui/turn.tsx"],
    specs: ["turn.spec.ts"],
    qa: ["qa/props/turn.test.ts", "qa/server/turn.test.ts"],
    bar: { B1: true, B2: true, B3: 1109, B4: true, B5: 1106, B6: true },
  },
  "J-PLAN": {
    paths: ["src/note/{plan,week}.ts", "server/routes/week.ts", "src/ui/{ThisWeek,TaskPlan}.tsx", "src/ui/weekModel.ts"],
    specs: ["this-week.spec.ts", "task-keys.spec.ts", "calendar-keys.spec.ts"],
    qa: ["qa/server/tasks-model.test.ts"],
    bar: { B1: true, B2: true, B3: 1109, B4: true, B5: 1106, B6: true },
  },
  "J-PROJECTS": {
    paths: ["src/note/project.ts", "server/routes/projects.ts", "server/projects.ts", "src/ui/{Project,project}*"],
    specs: ["projects.spec.ts"],
    qa: [],
    bar: { B1: true, B2: true, B3: 1109, B4: 1111, B5: 1106, B6: true },
  },
  "J-EVENTS": {
    paths: [
      "src/note/{event,repeat,series,remind,zone}.ts",
      "src/calendar/**",
      "src/ui/{Calendar,calendar,useCalendar}*",
      "src/ui/{EventBar,EventRow,DateTime,useSeriesQuestion}.tsx",
      "src/ui/{eventMake,useReminders}.ts",
      "server/routes/calendar.ts",
    ],
    specs: [
      "calendar.spec.ts",
      "calendar-card.spec.ts",
      "calendar-colours.spec.ts",
      "calendar-hours.spec.ts",
      "calendar-keys.spec.ts",
      "calendar-month.spec.ts",
      "calendar-range.spec.ts",
      "first-read.spec.ts",
      "reminders.spec.ts",
    ],
    qa: ["qa/props/series.test.ts", "qa/server/events.test.ts"],
    bar: { B1: true, B2: true, B3: 1109, B4: true, B5: 1106, B6: true },
  },
  "J-TABLES": {
    paths: ["src/table/**", "src/ui/table/**"],
    specs: ["tables.spec.ts", "failure-states.spec.ts"],
    qa: ["qa/props/table-model.test.ts", "qa/props/save-model.test.ts"],
    bar: { B1: true, B2: 1108, B3: true, B4: true, B5: 1106, B6: true },
  },
  "J-SEARCH": {
    paths: [
      "src/search/**",
      "src/ui/{SearchPage,FindRun,Palette}.tsx",
      "src/ui/findMatch.ts",
      "server/{searching,upkeep,words,markdown}.ts",
    ],
    specs: ["search.spec.ts", "find-run.spec.ts", "shared-keys.spec.ts"],
    qa: ["qa/props/markdown-core.test.ts"],
    bar: { B1: true, B2: 1108, B3: 1109, B4: 1110, B5: 1106, B6: 1113 },
  },
  "J-SETTINGS": {
    paths: [
      "src/settings/**",
      "src/telemetry/**",
      "src/feedback/**",
      "server/routes/{prefs,telemetry,feedback}.ts",
      "server/{telemetry,feedback,features}.ts",
      "src/features.ts",
    ],
    specs: [
      "settings.spec.ts",
      "settings-names.spec.ts",
      "settings-phone.spec.ts",
      "settings-contrast.spec.ts",
      "telemetry.spec.ts",
      "feedback.spec.ts",
      "cloud.spec.ts",
      "first-read.spec.ts",
    ],
    qa: [],
    bar: { B1: true, B2: 1108, B3: 1109, B4: 1110, B5: 1106, B6: 1112 },
  },
  "J-LOCK": {
    paths: ["src/view/**", "src/ui/Lock.tsx", "src/settings/lock.ts"],
    specs: ["lock.spec.ts", "view.spec.ts", "failure-states.spec.ts"],
    qa: [],
    bar: { B1: true, B2: 1108, B3: 1109, B4: 1110, B5: 1106, B6: 1112 },
  },
  "J-HOME": {
    paths: ["src/ui/{Welcome,Home,TemplatePicker}.tsx", "src/ui/homeLists.ts", "src/note/starters.ts"],
    specs: ["home.spec.ts", "vaults.spec.ts", "templates.spec.ts", "telemetry.spec.ts"],
    qa: [],
    bar: { B1: true, B2: 1108, B3: 1109, B4: 1111, B5: 1106, B6: 1112 },
  },
  "J-VIEWS": {
    paths: [
      "src/note/keptview.ts",
      "server/routes/views.ts",
      "server/views.ts",
      "src/ui/KeptViews.tsx",
      "src/ui/{keptStore,viewMemory}.ts",
    ],
    specs: ["kept-views.spec.ts"],
    qa: [],
    bar: { B1: true, B2: 1108, B3: 1109, B4: 1111, B5: 1106, B6: true },
  },
  "J-CALENDARS": {
    paths: [
      "src/note/kept.ts",
      "src/calendar/{kept,useKept,outside,useOutside,ics}.ts",
      "server/routes/{calendars,kept}.ts",
      "server/calendars.ts",
    ],
    specs: ["calendars.spec.ts", "kept-event.spec.ts"],
    qa: [],
    bar: { B1: true, B2: 1108, B3: 1109, B4: 1111, B5: 1106, B6: 1112 },
  },
  "J-TAGS": {
    paths: ["src/note/tags.ts", "src/ui/tags/**", "src/ui/tagFilter.ts", "server/routes/tags.ts", "server/tags.ts"],
    specs: ["tags.spec.ts", "tag-filter.spec.ts", "tag-manager.spec.ts", "tag-search.spec.ts"],
    qa: [],
    bar: { B1: true, B2: 1108, B3: 1109, B4: 1111, B5: 1106, B6: true },
  },
  "J-QUIZZES": {
    paths: ["src/quiz/**", "src/ui/quiz/**", "server/practice.ts"],
    specs: [
      "quizzes.spec.ts",
      "quiz-builder.spec.ts",
      "quiz-flashcards.spec.ts",
      "quiz-generate.spec.ts",
      "quiz-runs.spec.ts",
      "failure-states.spec.ts",
    ],
    qa: ["qa/props/save-model.test.ts"],
    bar: { B1: true, B2: 1108, B3: 1109, B4: 1111, B5: 1106, B6: true },
  },
  "J-ASSIST": {
    paths: [
      "src/assistant/**",
      "server/chat/**",
      "server/routes/chat.ts",
      "server/mcp/chat.ts",
      "src/ui/{LlmSentence,ModelPicker,ProviderMark,TaskHand}.tsx",
      "src/ui/modelList.ts",
      "src/settings/{aiFeature,aiSwitch,llmReason,modelChoice,providerNames,providerStatus,useAi,useProviders}.ts",
      "src/settings/ModelChip.tsx",
      "plugins/generate/**",
    ],
    specs: [
      "assistant.spec.ts",
      "assistant-panel.spec.ts",
      "ai-switches.spec.ts",
      "prompt.spec.ts",
      "rewrite.spec.ts",
      "task-hand.spec.ts",
      "assistant-composer.spec.ts",
    ],
    qa: [],
    bar: { B1: true, B2: 1107, B3: 1107, B4: 1107, B5: 1106, B6: 1107 },
  },
  "J-GRAPH": {
    paths: ["src/graph/**", "src/ui/graph/**", "server/graph.ts"],
    specs: ["graph.spec.ts"],
    qa: [],
    bar: { B1: true, B2: 1108, B3: 1109, B4: 1110, B5: 1106, B6: 1113 },
  },
  "J-EXPORT": {
    paths: ["src/export/**", "src/ui/Export.tsx", "src/dsl/from-mermaid.ts", "src/files/exportBundle.ts"],
    specs: ["export.spec.ts", "export-menu.spec.ts", "io.spec.ts"],
    qa: [],
    bar: { B1: true, B2: 1108, B3: 1109, B4: 1111, B5: 1106, B6: 1113 },
  },
  "J-DESKTOP": {
    paths: ["src/ui/updates.ts"],
    specs: ["update.spec.ts"],
    qa: [],
    bar: { B1: true, B2: 1108, B3: 1109, B4: 1110, B5: 1106, B6: 1112 },
  },
  "J-SYNC": {
    phase: 2,
    paths: ["api/**", "deploy/**", "server/sync/**", "server/routes/sync.ts", "src/sync/**", "src/settings/sync.ts"],
    specs: ["sync.spec.ts"],
    qa: ["qa/phase2/sync.test.ts"],
    bar: {},
  },
};

/**
 * Journey ids `qa/workflows.md` still names that are not journeys any more, and what they became.
 * J-BOARDS was split in two (Q5 of #814).
 */
export const RETIRED = { "J-BOARDS": ["J-DIAGRAM", "J-CANVAS"] };

/**
 * Tests a journey names before they exist — `qa/` tests and e2e specs, by repository path: each is
 * landed by an open pull request of #814, and the coverage check lets it be missing until then, so
 * that pull request does not fail it when it lands. Take a line out once its file has landed.
 */
export const LANDING = {
  "e2e/first-read.spec.ts": 851,
  "e2e/board-not-saved.spec.ts": 846,
  "e2e/assistant-composer.spec.ts": 863,
  "e2e/phone-controls.spec.ts": 857,
  "qa/props/core-listing.test.ts": 838,
  "qa/props/layout.test.ts": 838,
  "qa/ui/reply.test.ts": 835,
  "qa/props/save-model.test.ts": 834,
  "qa/server/mcp.test.ts": 837,
  "qa/server/refuse.test.ts": 837,
  "qa/server/stale.test.ts": 837,
};

/** What every journey stands on: a change here reaches all of them. */
const EVERYWHERE = [
  /^package(-lock)?\.json$/,
  /^(vite\.config\.ts|tsconfig(\.worker)?\.json)$/,
  /^src\/(App|main)\.tsx$/,
  /^scripts\/dev\.sh$/,
];

/** What no journey runs: a change here alone reaches none. */
const NOWHERE = [
  /* Prose. Under `boards/` a `.md` is a fixture the suite draws, and is J-DIAGRAM's. */
  /^(?!boards\/).*\.md$/,
  /^(docs|spec|site|skills|test|e2e|desktop|\.github|\.githooks|\.claude)\//,
  /* Tooling: the gate, the queue, the reports, the bench. `scripts/dev.sh` is above. */
  /^scripts\//,
  /^(LICENSE[^/]*|CODEOWNERS|VERSION|\.gitignore|\.gitattributes|\.editorconfig|\.gitleaks\.toml|\.jscpd\.json)$/,
  /^(biome\.jsonc?|knip\.jsonc|eslint\.config\.mjs|tsconfig\.eslint\.json|playwright\.config\.ts|renovate\.json)$/,
];

/** A `qa/` path: a test reaches itself, the rest of what `qa/` runs reaches every `qa/` test. */
function qaReach(file) {
  if (!file.startsWith("qa/") && file !== "vitest.config.ts") return null;
  if (/^qa\/browser\//.test(file) || /\.md$/.test(file)) return { qa: [] };
  if (/\.test\.ts$/.test(file)) return { qa: [file] };
  return { qa: "all" };
}

const globCache = new Map();
/** A glob as a regular expression: `**` any depth, `*` within one segment, `{a,b}` either. */
export function globRe(glob) {
  let re = globCache.get(glob);
  if (re) return re;
  let out = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*" && glob[i + 1] === "*") {
      out += glob[i + 2] === "/" ? "(?:.*/)?" : ".*";
      i += glob[i + 2] === "/" ? 2 : 1;
    } else if (c === "*") out += "[^/]*";
    else if (c === "{") out += "(?:";
    else if (c === "}") out += ")";
    else if (c === ",") out += "|";
    else out += c.replace(/[\\^$.+?()[\]|]/g, "\\$&");
  }
  re = new RegExp(`^${out}$`);
  globCache.set(glob, re);
  return re;
}

/**
 * What one changed path reaches: `{ journeys: [...] | "all", qa?: [...] | "all", why }`.
 * `qa` is set only for a path under `qa/`.
 */
export function reachOf(file) {
  const qa = qaReach(file);
  if (qa) return { journeys: [], ...qa, why: "qa" };
  if (EVERYWHERE.some((re) => re.test(file))) return { journeys: "all", why: "everything stands on it" };
  if (NOWHERE.some((re) => re.test(file))) return { journeys: [], why: "no journey runs it" };
  const ids = Object.keys(JOURNEYS).filter((id) => JOURNEYS[id].paths.some((g) => globRe(g).test(file)));
  if (ids.length > 0) return { journeys: ids, why: "mapped" };
  return { journeys: "all", why: "unknown to the map" };
}

/**
 * The selection for a list of changed paths.
 *
 * @param {string[]} files  repository-relative paths
 * @param {(f: string) => boolean} [exists]  whether a `qa/` test is there to run (a `LANDING` one may
 *        not be yet); the default asks the disk, relative to the working directory
 * @returns {{ journeys: string[] | "all", specs: string[] | "all", qa: string[] | "all", unknown: string[] }}
 *          `specs` are `e2e/` file names; `qa` repository paths; `unknown` the paths that made it all
 */
export function select(files, exists = (f) => fs.existsSync(f)) {
  const { journeys, qa, unknown, allQa } = gather(files);
  if (unknown.length > 0) return { journeys: "all", specs: "all", qa: "all", unknown };
  const specs = new Set();
  for (const id of journeys) {
    for (const s of JOURNEYS[id].specs) specs.add(s);
    for (const t of JOURNEYS[id].qa) if (exists(t)) qa.add(t);
  }
  return {
    journeys: [...journeys].sort(),
    specs: [...specs].sort(),
    qa: allQa ? "all" : [...qa].sort(),
    unknown,
  };
}

/** Each path's reach, added up: the journeys, the `qa/` tests named, and the paths that reach all. */
function gather(files) {
  const journeys = new Set();
  const qa = new Set();
  const unknown = [];
  let allQa = false;
  for (const f of files) {
    const r = reachOf(f);
    if (r.journeys === "all") unknown.push(f);
    else for (const id of r.journeys) journeys.add(id);
    if (r.qa === "all") allQa = true;
    else for (const t of r.qa ?? []) qa.add(t);
  }
  return { journeys, qa, unknown, allQa };
}

/* ── The coverage check ───────────────────────────────────────────────────────────────────────── */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function walk(dir, keep, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, keep, out);
    else if (keep(e.name)) out.push(p);
  }
  return out;
}

/** The journey ids `qa/workflows.md` names in its tables. */
export function workflowIds(text) {
  return [...new Set([...text.matchAll(/^\| (J-[A-Z0-9]+) \|/gm)].map((m) => m[1]))];
}

/**
 * Everything wrong with the map, as sentences; none means it covers every journey, spec and `qa/`
 * test. Reads the tree under `root`.
 */
export function coverage(root = ROOT, map = JOURNEYS) {
  const rel = (p) => path.relative(root, p).split(path.sep).join("/");
  const ids = Object.keys(map);
  const listed = workflowIds(fs.readFileSync(path.join(root, "qa", "workflows.md"), "utf8"));
  const specs = fs.readdirSync(path.join(root, "e2e")).filter((f) => f.endsWith(".spec.ts"));
  const qaTests = walk(path.join(root, "qa"), (n) => n.endsWith(".test.ts")).map(rel);
  const tracked = trackedFiles(root);
  return [
    ...listed
      .filter((id) => !(id in map) && !(id in RETIRED))
      .map((id) => `${id} is a journey in qa/workflows.md and not in the map`),
    ...ids.filter((id) => !listed.includes(id)).map((id) => `${id} is in the map and not a journey in qa/workflows.md`),
    ...unclaimed(
      specs,
      ids.flatMap((id) => map[id].specs),
    ).map((s) => `e2e/${s} belongs to no journey`),
    ...unclaimed(
      qaTests,
      ids.flatMap((id) => map[id].qa),
    ).map((t) => `${t} belongs to no journey`),
    ...ids.flatMap((id) => journeyProblems(id, map[id], { specs, qaTests, tracked })),
  ];
}

/**
 * B1 of *The bar* (#839): every phase-1 journey has a `@smoke` test that walks it, and says so in its
 * own tag — `{ tag: ["@smoke", "@J-NOTES"] }` — in a spec the journey names. Everything wrong, as
 * sentences; none means each journey has one, and each tag names a journey whose spec it is in. A
 * test with a journey tag and no `@smoke` is not counted: the tier is what runs on every pull request.
 */
export function smokeCoverage(root = ROOT, map = JOURNEYS) {
  const { tagged, problems } = smokeTags(root, map);
  for (const [id, j] of Object.entries(map)) {
    if ((j.phase ?? 1) !== 1) continue;
    const has = tagged.has(id);
    if (!has) problems.push(`${id} has no @smoke test tagged @${id}`);
    if (has && j.bar?.B1 !== true) problems.push(`${id} has a @smoke test, so its bar says B1: true`);
    if (!has && j.bar?.B1 === true) problems.push(`${id}'s bar says B1: true and no @smoke test is tagged @${id}`);
  }
  return problems;
}

/** The journey ids each spec tags on a `@smoke` test, and the tags that name no journey or a spec it does not list. */
function smokeTags(root, map) {
  const problems = [];
  const tagged = new Map();
  for (const spec of fs.readdirSync(path.join(root, "e2e")).filter((f) => f.endsWith(".spec.ts"))) {
    const text = fs.readFileSync(path.join(root, "e2e", spec), "utf8");
    for (const [, list] of text.matchAll(/\btag:\s*\[([^\]]*)\]/g)) {
      if (!list.includes('"@smoke"')) continue;
      for (const [, id] of list.matchAll(/"@(J-[A-Z0-9]+)"/g)) {
        const problem = tagProblem(spec, id, map);
        if (problem) problems.push(problem);
        else tagged.set(id, [...(tagged.get(id) ?? []), spec]);
      }
    }
  }
  return { tagged, problems };
}

/** What is wrong with one journey tag in one spec, or `null`. */
function tagProblem(spec, id, map) {
  if (!(id in map)) return `e2e/${spec} tags @${id}, which is not a journey in the map`;
  if (!map[id].specs.includes(spec)) return `e2e/${spec} tags @${id}, and ${id} does not name that spec`;
  return null;
}

/** The files no journey names. */
function unclaimed(files, named) {
  const claimed = new Set(named);
  return files.filter((f) => !claimed.has(f));
}

/** What one journey names that is not there, and a bar entry that is not a check's pass or exception. */
function journeyProblems(id, j, { specs, qaTests, tracked }) {
  const problems = [];
  for (const s of j.specs) {
    if (!specs.includes(s) && !(`e2e/${s}` in LANDING)) problems.push(`${id} names e2e/${s}, which does not exist`);
  }
  for (const t of j.qa) {
    if (!qaTests.includes(t) && !(t in LANDING)) problems.push(`${id} names ${t}, which does not exist`);
  }
  for (const g of j.paths) {
    if (!tracked.some((f) => globRe(g).test(f))) problems.push(`${id}'s path ${g} matches no file`);
  }
  for (const [check, v] of Object.entries(j.bar ?? {})) {
    if (!CHECKS.includes(check)) problems.push(`${id}'s bar names ${check}, which is not a check of The bar`);
    else if (v !== true && !(Number.isInteger(v) && v > 0)) {
      problems.push(`${id}'s ${check} is ${JSON.stringify(v)}: true, or the issue that holds its exception`);
    }
  }
  return problems;
}

/**
 * The files git tracks under `root`, or every file there when it is not a checkout. A git hook sets
 * `GIT_DIR` and `GIT_INDEX_FILE`, which would answer for the repository whatever `cwd` is: git is
 * asked without them, so it finds the checkout from `root`.
 */
function trackedFiles(root) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")));
  try {
    return execFileSync("git", ["ls-files"], { cwd: root, env, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })
      .split("\n")
      .filter(Boolean);
  } catch {
    return walk(root, () => true)
      .map((p) => path.relative(root, p).split(path.sep).join("/"))
      .filter((p) => !/(^|\/)(node_modules|\.git|dist)\//.test(p));
  }
}

/**
 * Where each journey stands against *The bar*: the checks it is missing and the exceptions it
 * leans on. Phase 2's journeys are left out.
 */
export function baseline(map = JOURNEYS) {
  const journeys = {};
  let baselined = 0;
  for (const [id, j] of Object.entries(map)) {
    if ((j.phase ?? 1) !== 1) continue;
    const missing = CHECKS.filter((c) => !(c in (j.bar ?? {})));
    const exceptions = Object.fromEntries(Object.entries(j.bar ?? {}).filter(([, v]) => v !== true));
    journeys[id] = { missing, exceptions };
    if (missing.length === 0) baselined += 1;
  }
  return { baselined, total: Object.keys(journeys).length, journeys };
}

function main(argv) {
  if (argv.includes("--check")) {
    const problems = [...coverage(), ...smokeCoverage()];
    for (const p of problems) console.error(`journeys: ${p}`);
    if (problems.length > 0) {
      console.error(`journeys: ${problems.length} problem${problems.length === 1 ? "" : "s"} — the map is scripts/journeys.mjs`);
      process.exit(1);
    }
    console.log(
      `journeys: the map covers every journey, every e2e spec and every qa/ test, and each journey has its @smoke test`,
    );
    return;
  }
  const i = argv.indexOf("--files");
  if (i >= 0) {
    const files = (argv[i + 1] ?? "").split(",").filter(Boolean);
    console.log(JSON.stringify(select(files), null, 2));
    return;
  }
  console.error("usage: node scripts/journeys.mjs --check | --files <a,b,…>");
  process.exit(2);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
