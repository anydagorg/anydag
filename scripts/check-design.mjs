#!/usr/bin/env node
/**
 * `DESIGN.md`'s names, checked against the code (#218).
 *
 * `DESIGN.md` says which token to reach for and which component to use, and it is only worth
 * reading while every name in it is real. A renamed token or a deleted class would leave it
 * confidently wrong, and nothing would fail. `check-skill.mjs` handles `SKILL.md` the same way: it
 * does not try to judge the prose, only the closed sets the prose names, and a list of names is
 * the part that goes stale.
 *
 * What is checked, wherever it appears in the file:
 *
 * - **Every `--dag-*` variable** is one every theme provides. The names come from the same walk
 *   over `theme.json` that `check-theme.mjs` does, which mirrors `src/theme/applyTheme.ts`.
 * - **Every theme path in backticks** (`color.shadow`, `ui.layer.toast`, `metric.radius.chip`)
 *   resolves in every theme.
 * - **Every class and data attribute in backticks** (`dag-toast`, `.dag-button--primary`,
 *   `data-dag-toast-dismiss`) appears somewhere under `src/`.
 * - **Every repository path in backticks** (`src/ui/Toast.tsx`) exists.
 *
 * A trailing `*` or `…`, or a `<placeholder>`, makes a name a prefix (`--dag-ui-text-*`,
 * `var(--dag-color-…)`, `dag-button--<variant>`): at least one real name has to start with it.
 *
 * `PROPOSED` lists the names `DESIGN.md` mentions because they do not exist yet: its open decisions.
 * Those names must stay missing. When one is added to the themes, this check fails until
 * `DESIGN.md` stops calling it an open question.
 */
import fs from "node:fs";
import path from "node:path";
import { root } from "./lib/change.mjs";
import { MOST_WORDS, overCount, tooLong } from "./lib/descriptions.mjs";

const at = (...p) => path.join(root, ...p);

/** Names `DESIGN.md` records as not existing, each an open decision for the owner. None is open. */
const PROPOSED = new Set();

const designPath = at("DESIGN.md");
if (!fs.existsSync(designPath)) {
  console.error("DESIGN.md is missing: it is the chrome's design system, and src/styles/chrome.css cites it");
  process.exit(1);
}
const design = fs.readFileSync(designPath, "utf8");

const themeNames = fs
  .readdirSync(at("themes"), { withFileTypes: true })
  .filter((e) => e.isDirectory())
  .map((e) => e.name)
  .sort();
const themes = themeNames.map((name) => ({ name, json: JSON.parse(fs.readFileSync(at("themes", name, "theme.json"), "utf8")) }));

/* ---- What exists ---- */

/** Every `--dag-*` a theme provides: the walk `check-theme.mjs` does, which mirrors `applyTheme.ts`. */
function provides(theme) {
  const out = new Set();
  const walk = (prefix, value) => {
    if (value === null || value === undefined) return;
    if (typeof value === "string" || typeof value === "number") out.add(prefix);
    else if (Array.isArray(value)) value.forEach((v, i) => walk(`${prefix}-${i}`, v));
    else for (const [k, v] of Object.entries(value)) walk(`${prefix}-${k}`, v);
  };
  walk("--dag-color", theme.color);
  walk("--dag-type", theme.type);
  walk("--dag-metric", theme.metric);
  walk("--dag-ui", theme.ui);
  out.add("--dag-font-sans");
  out.add("--dag-font-mono");
  for (const hue of Object.keys(theme.color.hues)) out.add(`--dag-tint-${hue}`);
  return out;
}
const vars = themes.map((t) => ({ name: t.name, has: provides(t.json) }));

/** Every leaf path of a theme, dotted: `color.shadow`, `ui.layer.toast`. Objects count too. */
function paths(theme) {
  const out = new Set();
  const walk = (prefix, value) => {
    out.add(prefix);
    if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) walk(`${prefix}.${k}`, v);
  };
  for (const [k, v] of Object.entries(theme)) walk(k, v);
  return out;
}
const tokens = themes.map((t) => ({ name: t.name, has: paths(t.json) }));

/** Every source file under `src/`, as one string, for the classes and attributes in it. */
function sourceText(dir) {
  let text = "";
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) text += sourceText(p);
    else if (/\.(css|tsx?)$/.test(e.name)) text += `\n${fs.readFileSync(p, "utf8")}`;
  }
  return text;
}
/* Whole names only: `dag-toast__act` is not there just because `dag-toast__acts` is. */
const classes = new Set(sourceText(at("src")).match(/(?:data-)?dag-[a-z0-9_-]*[a-z0-9]/g));

/* ---- What DESIGN.md names ---- */

const problems = [];
const note = (what, name) => problems.push(`${what}: ${name}`);

/** `--dag-ui-text-*`, `--dag-color-…` and `dag-button--<variant>` are prefixes; anything else is a whole name. */
const prefixOf = (name) => {
  const cut = name.search(/[*<…]/);
  return cut === -1 ? null : name.slice(0, cut);
};

const matches = (name, set) => {
  const prefix = prefixOf(name);
  if (prefix === null) return set.has(name);
  for (const n of set) if (n.startsWith(prefix)) return true;
  return false;
};

const spans = [...design.matchAll(/`([^`\n]+)`/g)].map((m) => m[1].trim());

/* Variables: anywhere in the file, in backticks or not. */
const named = new Set([...design.matchAll(/--dag-[A-Za-z0-9-]+(?:\*|…|<[a-z-]+>(?:-<[a-z-]+>)*)?/g)].map((m) => m[0]));
for (const name of named) {
  if (PROPOSED.has(name)) {
    for (const t of vars) if (t.has.has(name)) note(`DESIGN.md calls this an open decision, but ${t.name} has it now`, name);
    continue;
  }
  for (const t of vars) if (!matches(name, t.has)) note(`no such variable in ${t.name}`, name);
}

for (const span of spans) {
  /* Theme paths: `color.shadow`, `ui.layer.toast`, `ui.text.*`. */
  const token = /^(color|type|metric|ui|fonts|icons)\.[A-Za-z0-9.]+(?:\.\*|\.<[a-z-]+>)?$/.exec(span);
  if (token) {
    if (PROPOSED.has(span)) {
      for (const t of tokens) if (t.has.has(span)) note(`DESIGN.md calls this an open decision, but ${t.name} has it now`, span);
      continue;
    }
    const name = span.replace(/\.(\*|<[a-z-]+>)$/, ".*");
    for (const t of tokens) {
      const ok = name.endsWith(".*") ? [...t.has].some((p) => p.startsWith(name.slice(0, -1))) : t.has.has(name);
      if (!ok) note(`no such token in ${t.name}`, span);
    }
    continue;
  }

  /* Classes and data attributes: `dag-toast`, `.dag-button--primary`, `data-dag-toast-dismiss`. */
  const cls = /^\.?((?:data-)?dag-[a-z0-9_-]+(?:<[a-z-]+>|\*)?(?:[a-z0-9_-]*)?)(?:=.*)?$/.exec(span);
  if (cls) {
    if (!matches(cls[1], classes)) note("no such class or attribute under src/", span);
    continue;
  }

  /* Repository paths. */
  const file = /^((?:src|scripts|themes|docs|e2e|test|icons|desktop|server)\/[A-Za-z0-9_./-]+?)(?::\d+)?$/.exec(span);
  if (file && !file[1].includes("*") && !fs.existsSync(at(file[1]))) note("no such file", file[1]);
}

/* ---- A list row's states are not told by hue (#664) ---- */

/*
 * `ListRow` (`src/ui/ListRow.tsx`) draws seven states, and DESIGN.md's *A list row* says each has its
 * own means so that every one reads in greyscale. Two parts of that are closed enough to hold: every
 * state is drawn in the chrome by rules that set something besides a `color` (a fill, a weight, an
 * outline, a ring, an opacity), and no rule for a list row strikes a name through, which is how done
 * was told before and is a mark a second state (needs you) could not share.
 */
const LIST_ROW_STATES = [
  { name: "under the pointer", selector: /\.dag-listrow:hover/ },
  { name: "current", selector: /\.dag-listrow\[data-current\]/ },
  { name: "selected", selector: /\.dag-listrow\[data-selected\]/ },
  { name: "focus", selector: /\.dag-listrow:has\(\.dag-listrow__main:focus-visible\)/ },
  { name: "needs you", selector: /\.dag-listrow\[data-needs\]/ },
  { name: "done", selector: /\.dag-listrow\[data-done\]/ },
  { name: "refused", selector: /\.dag-listrow\[data-refused\]/ },
];
/** The rows that are list rows: `ListRow` itself and the lists that draw one. */
const LIST_ROWS = /\.dag-(?:listrow|tasks__row|tasks__card|trash__row)\b/;

/** Every rule in the chrome's stylesheets, as a selector and its declarations, `@media` blocks opened. */
function chromeRules() {
  const dir = at("src", "styles", "chrome");
  const out = [];
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".css"))) {
    const css = fs.readFileSync(path.join(dir, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    let depth = 0;
    let start = 0;
    let selector = "";
    for (let i = 0; i < css.length; i++) {
      if (css[i] === "{") {
        selector = css.slice(start, i).trim().replace(/\s+/g, " ");
        depth++;
        start = i + 1;
      } else if (css[i] === "}") {
        if (!selector.startsWith("@")) out.push({ file, selector, decls: css.slice(start, i) });
        selector = "";
        depth = Math.max(0, depth - 1);
        start = i + 1;
      }
    }
  }
  return out;
}
const rowProblems = [];
const rowNote = (what, name) => rowProblems.push(`${what}: ${name}`);
const rules = chromeRules();
for (const state of LIST_ROW_STATES) {
  const props = new Set(
    rules.filter((r) => state.selector.test(r.selector)).flatMap((r) => [...r.decls.matchAll(/([a-z-]+)\s*:/g)].map((m) => m[1])),
  );
  if (!props.size) rowNote("a list row's state is drawn by no rule in src/styles/chrome/", state.name);
  else if ([...props].every((p) => p === "color"))
    rowNote("a list row's state is told by a colour alone, which greyscale loses", state.name);
}
for (const r of rules)
  if (LIST_ROWS.test(r.selector) && /line-through/.test(r.decls))
    rowNote(`a list row's name is struck through (${r.file}); done is a filled mark and a quiet name`, r.selector);

/* ---- Colour roles: the accent means act, current is grey and weight (#683) ---- */

/*
 * DESIGN.md's *Colour roles* and *The map from each surface to its role*: the accent has one job —
 * the primary action, the focus ring, a selection, a drop target and a link — and where you are is
 * grey and weight. The map's surfaces are closed here: a current row and the current tab do not
 * read the accent (a focus ring may), a row under the pointer is `paper200` on a strip and
 * `paper100` on the page, and a selected list row draws its outline and tick in the accent. The
 * segmented switch already reads `paper200` for its choice; the toggle keeps #666's fill.
 */
const colourProblems = [];
const hasDeclaration = (match, declaration) => rules.some((r) => match(r.selector) && r.decls.includes(declaration));
/** A rule that spends the accent on something other than its focus ring. `accentSoft` is not the accent. */
const accentOutsideFocus = (r) => !/:focus/.test(r.selector) && /--dag-color-accent(?![\w-])/.test(r.decls);
for (const current of [
  {
    name: "the current sidebar row",
    match: (s) => /(^|[,\s])\.dag-sidebar__row--on(?![\w-])/.test(s),
    surface: "background: var(--dag-color-card)",
  },
  {
    name: "the current place in the sidebar",
    match: (s) => s.includes('.dag-sidebar__act[aria-current="page"]'),
    surface: "background: var(--dag-color-card)",
  },
  {
    name: "the current tab",
    match: (s) => s.includes(".dag-doctabs__wrap--on .dag-doctabs__tab"),
    surface: "background: var(--dag-color-paper)",
  },
]) {
  const own = rules.filter((r) => current.match(r.selector));
  if (!own.some((r) => r.decls.includes(current.surface)))
    colourProblems.push(
      `${current.name} is not drawn on ${current.surface.slice("background: ".length)}; where you are is grey and weight`,
    );
  if (!own.some((r) => r.decls.includes("font-weight: var(--dag-ui-weight-strong)")))
    colourProblems.push(`${current.name} is not heavy`);
  if (own.some(accentOutsideFocus)) colourProblems.push(`${current.name} reads the accent; the accent means act`);
}
for (const hover of [
  {
    name: "a row under the pointer in the sidebar",
    match: (s) => s.includes(".dag-sidebar__row:hover"),
    fill: "--dag-color-paper200",
  },
  { name: "a tab under the pointer", match: (s) => s.includes(".dag-doctabs__tab:hover"), fill: "--dag-color-paper200" },
  { name: "a list row under the pointer", match: (s) => s.includes(".dag-listrow:hover"), fill: "--dag-color-paper100" },
  /* The favourites' well is a card on the strip (#995, decision 9.1), so its rows follow the page's map. */
  {
    name: "a favourite under the pointer, on its well",
    match: (s) => s.includes(".dag-sidebar__favs .dag-sidebar__row:hover"),
    fill: "--dag-color-paper100",
  },
  {
    name: "the open file among the favourites, on their well",
    match: (s) => s.includes(".dag-sidebar__favs .dag-sidebar__row--on"),
    fill: "--dag-color-paper200",
  },
  { name: "the favourites' well", match: (s) => /(^|[,\s])\.dag-sidebar__favs\s*$/.test(s), fill: "--dag-color-card" },
])
  if (!hasDeclaration(hover.match, `background: var(${hover.fill})`))
    colourProblems.push(`${hover.name} is not drawn on ${hover.fill}`);
/* The segmented switch is the map's fourth surface; the `dag-switch` toggle is a setting. */
if (!hasDeclaration((s) => s.includes('.dag-tasks__layout-choice[aria-checked="true"]'), "background: var(--dag-color-paper200)"))
  colourProblems.push("a segmented switch's chosen view (.dag-tasks__layout-choice) is not drawn on --dag-color-paper200");
if (!hasDeclaration((s) => s.includes(".dag-listrow[data-current]"), "background: var(--dag-color-paper200)"))
  colourProblems.push("a current list row is not drawn on --dag-color-paper200");
if (!hasDeclaration((s) => s.includes(".dag-listrow[data-selected]"), "1px var(--dag-color-accent)"))
  colourProblems.push("a selected list row's outline is not the accent, so selection and current share a means");
if (!hasDeclaration((s) => s.includes(".dag-listrow__tick"), "color: var(--dag-color-accent)"))
  colourProblems.push("a selected list row's tick is not the accent");

/* ---- A task's row: three slots that keep their place, and heavy means needs you (#723) ---- */

/*
 * DESIGN.md's *A task's row*: project, priority and date each sit in a slot of a fixed width, so the
 * dates line up down a list and an empty slot keeps its room; and in a task's row only what needs the
 * person — *Overdue*, *Waiting for you*, *Blocked by* — is heavy. Both are closed enough to hold: each slot's own
 * rule sets a fixed `width` (a length, not `auto`), and no rule for a part of a task's row sets the strong weight unless its
 * selector is a needs-you one (`data-needs`, `data-overdue`, the *Blocked by* words' own).
 */
const TASK_SLOTS = ["project", "priority", "date"];
for (const slot of TASK_SLOTS) {
  const own = rules.filter((r) => r.selector === `.dag-tasks__slot--${slot}`);
  if (!own.some((r) => /(^|[;\s])width\s*:\s*\d/.test(r.decls)))
    rowNote("a task row's slot has no width of its own, so the slots do not keep their place", slot);
}
const TASK_ROW_PARTS = /\.dag-tasks__(?:row|card|title|num|sub|slot|pri|waiting|blocked|items|page)\b|\.dag-task-due\b/;
const NEEDS_YOU = /\[data-(?:needs|overdue)\]|^\.dag-tasks__blocked$/;
for (const r of rules)
  if (
    TASK_ROW_PARTS.test(r.selector) &&
    /font-weight\s*:\s*var\(--dag-ui-weight-strong\)/.test(r.decls) &&
    !NEEDS_YOU.test(r.selector)
  )
    rowNote(`a part of a task's row is heavy and does not need the person (${r.file})`, r.selector);

/* ---- A list drawn as a board: a card's states, and the column that takes it (#732) ---- */

/*
 * DESIGN.md's *A list drawn as a board*: a card keeps a row's states by its own means, and a column
 * that would take a card, or is folded, says so with more than a tint. The heavy weight and the line
 * through a title are held above, with a row's: a card is one of a task's parts. Done is not here: a
 * card has no mark, and its column says it.
 */
const CARD_STATES = [
  { name: "a card under the pointer", selector: /\.dag-tasks__card:hover/ },
  { name: "a selected card", selector: /\.dag-tasks__card\[data-selected\]/ },
  { name: "a card with the focus", selector: /\.dag-tasks__card:has\(> \.dag-tasks__card-title:focus-visible\)/ },
  { name: "a card that needs you", selector: /\.dag-tasks__card\[data-needs\]/ },
  { name: "a column taking a card", selector: /\.dag-tasks__column\[data-dag-tasks-over\]/ },
  { name: "a folded column", selector: /\.dag-tasks__column\[data-folded\]/ },
];
for (const state of CARD_STATES) {
  const props = new Set(
    rules.filter((r) => state.selector.test(r.selector)).flatMap((r) => [...r.decls.matchAll(/([a-z-]+)\s*:/g)].map((m) => m[1])),
  );
  if (!props.size) rowNote("a state of the board is drawn by no rule in src/styles/chrome/", state.name);
  else if ([...props].every((p) => p === "background" || /(?:^|-)color$/.test(p)))
    rowNote("a state of the board is told by a colour alone, which greyscale loses", state.name);
}

/* ---- The task screens: the marks and *Overdue* have a hue beside the accent (#734, #1152) ---- */

/*
 * DESIGN.md's *The task screens* (decisions T7.0 to T7.2, T7.1 as amended by #1152). Closed rules over every chrome rule
 * for a part of a task screen: the only hues it reads are the accent, `dangerText` and, on a state
 * mark or a priority's bars alone, that mark's own role (`MARK_HUES`), and never a
 * tag's or a project's `--dag-h`; the accent is on a focus ring, a drop target, a menu's tick or a
 * selected card (a selected row's and a link's are the shared row's and the primary button's, held above); and
 * `dangerText` is on an overdue date, or on the words of a write that failed. Then the table's
 * surfaces each read their role. The calendar's own task parts are held with the calendar, below.
 */
const TASK_SCREEN = /\.dag-(?:task|week|project|facts|embed--task)|\[data-dag-(?:task|week|fileline-due)/;
const TASK_NEUTRALS = new Set([
  "ink",
  "slate",
  "paper",
  "paper100",
  "paper200",
  "card",
  "outline",
  "outlineSoft",
  "mutedBorder",
  "shadow",
]);
/* A state's and a priority's hue: each is read by its own mark and by no other part of a task screen. */
const MARK_HUES = {
  stateInbox: '.dag-task-glyph[data-status="inbox"]',
  stateBacklog: '.dag-task-glyph[data-status="backlog"]',
  stateTodo: '.dag-task-glyph[data-status="todo"]',
  stateInProgress: '.dag-task-glyph[data-status="in-progress"]',
  stateInReview: '.dag-task-glyph[data-status="in-review"]',
  stateDone: '.dag-task-glyph[data-status="done"]',
  stateCancelled: '.dag-task-glyph[data-status="cancelled"]',
  priorityUrgent: '.dag-task-priority[data-priority="urgent"]',
  priorityHigh: '.dag-task-priority[data-priority="high"]',
};
const TASK_ACCENT_ON =
  /:focus|\[data-dag-tasks-over\]|\[data-dag-taskdrop="yes"\]|\.dag-tasks-menu__(?:tick|box\[data-on\])|\.dag-tasks__card(?:\[data-selected\]|-tick)/;
const TASK_DANGER_ON = /\[data-(?:overdue|late|dag-fileline-due)\]|(?:-|__)(?:problem|refused)/;
const TASK_ROLES = [
  [".dag-tasks", "background", "paper"],
  [".dag-tasks__card", "background", "card"],
  [".dag-tasks__column", "background", "paper100"],
  [".dag-tasks__groups .dag-tasks__head", "background", "paper100"],
  [".dag-week__todo-head", "background", "paper100"],
  [".dag-sidebar", "background", "paper100"],
  [".dag-tasks__column[data-dag-tasks-over]", "background", "accentSoft"],
  [".dag-tasks__column[data-dag-tasks-over]", "border-color", "accent"],
  [".dag-button--primary", "background", "accent"],
  [".dag-button--primary", "color", "card"],
  ...Object.entries(MARK_HUES).map(([token, selector]) => [selector, "color", token]),
  [".dag-task-priority", "color", "slate"],
  [".dag-tasks__bar-fill", "background", "slate"],
  [".dag-tasks__num", "color", "slate"],
  [".dag-task-due", "color", "slate"],
  [".dag-task-due[data-overdue]", "color", "dangerText"],
  [".dag-fileline__word[data-needs][data-dag-fileline-due]", "color", "dangerText"],
  [".dag-tasks__waiting", "color", "ink"],
  [".dag-tasks__blocked", "color", "ink"],
  [".dag-tasks__row[data-done], .dag-tasks__row[data-done] .dag-tag", "color", "slate"],
];
const taskColourProblems = [];
for (const r of rules) {
  if (!TASK_SCREEN.test(r.selector)) continue;
  const where = `${r.selector} (${r.file})`;
  if (/var\(--dag-(?:h\b|tint-)/.test(r.decls))
    taskColourProblems.push(`a tag's or a project's hue is on a task screen: ${where}`);
  for (const [, token] of r.decls.matchAll(/--dag-color-([A-Za-z0-9-]+)/g)) {
    if (TASK_NEUTRALS.has(token)) continue;
    if (token === "accent" || token === "accentSoft") {
      if (!TASK_ACCENT_ON.test(r.selector))
        taskColourProblems.push(`the accent is not on a focus ring, a drop target, a menu's tick or a selected card: ${where}`);
    } else if (token === "dangerText") {
      if (!TASK_DANGER_ON.test(r.selector)) taskColourProblems.push(`dangerText is not on *Overdue* or a failure: ${where}`);
    } else if (MARK_HUES[token]) {
      if (r.selector !== MARK_HUES[token])
        taskColourProblems.push(`--dag-color-${token} is on a part of a task screen that is not its own mark: ${where}`);
    } else taskColourProblems.push(`--dag-color-${token} is a hue a task screen does not have: ${where}`);
  }
}
for (const [selector, property, token] of TASK_ROLES) {
  const declared = new RegExp(`(?:^|;)\\s*${property}\\s*:[^;]*var\\(--dag-color-${token}\\)`);
  if (!rules.some((r) => r.selector === selector && declared.test(r.decls)))
    taskColourProblems.push(`${selector} does not read --dag-color-${token} as its ${property}`);
}
for (const selector of [".dag-task-due[data-overdue]", ".dag-tasks__blocked"])
  if (!rules.some((r) => r.selector === selector && /font-weight\s*:\s*var\(--dag-ui-weight-strong\)/.test(r.decls)))
    taskColourProblems.push(`${selector} is not heavy; it needs the person`);

/* ---- The keys and the drags (#729) ---- */

/*
 * DESIGN.md's *The keys and the drags* (decision T6.0): the section names every key of `TASK_KEYS`,
 * which is the one table; no task page answers `W`, `T` or `L` for itself, so a key means the same on
 * every list; a drop target that takes a drag is the accent's wash inside a solid ring and one that
 * refuses it a dashed ring, told apart by line; and a task's drag is pointer events, never the
 * browser's drag and drop.
 */
const moveProblems = [];
const keysSection = /^### The keys and the drags$([\s\S]*?)^## /m.exec(design)?.[1] ?? "";
if (!keysSection) moveProblems.push("DESIGN.md has no section *The keys and the drags*");
const taskKeys = [...fs.readFileSync(at("src", "ui", "taskKeys.ts"), "utf8").matchAll(/\bcap: "([^"]+)"/g)].flatMap((m) =>
  m[1].split(" "),
);
if (!taskKeys.length) moveProblems.push("no key was read out of src/ui/taskKeys.ts");
for (const key of taskKeys)
  if (!keysSection.includes(`\`${key}\``)) moveProblems.push(`*The keys and the drags* does not name \`${key}\` (TASK_KEYS)`);
for (const page of ["Tasks.tsx", "Inbox.tsx", "ThisWeek.tsx"])
  if (/\bkey\s*===?\s*"[wtlWTL]"/.test(fs.readFileSync(at("src", "ui", page), "utf8")))
    moveProblems.push(`src/ui/${page} answers W, T or L itself; the list's keys are useListKeys'`);
for (const [state, wanted] of [
  ["yes", [/background\s*:\s*var\(--dag-color-accentSoft\)/, /outline\s*:\s*2px solid var\(--dag-color-accent\)/]],
  ["no", [/outline\s*:\s*2px dashed var\(--dag-color-slate\)/]],
]) {
  const rule = rules.find((r) => r.selector.endsWith(`[data-dag-taskdrop="${state}"]`));
  if (!rule || !wanted.every((w) => w.test(rule.decls)))
    moveProblems.push(`a drop target marked "${state}" does not read the mark DESIGN.md gives it`);
}
for (const file of ["useTaskDrag.ts", "taskDropDom.ts", "TaskFileDrop.tsx"])
  if (/\bdraggable\b|\bonDrag(?:Start|Over)?\b|\bdataTransfer\b/.test(fs.readFileSync(at("src", "ui", file), "utf8")))
    moveProblems.push(`src/ui/${file} uses the browser's drag and drop; a task's drag is pointer events (pointerDrag.ts)`);

/* ---- The calendar's keys and drags (#747) ---- */

/*
 * DESIGN.md's *The calendar's keys and drags* (decision C5.0): the section names every key of
 * `CAL_KEYS`, the one table the shortcuts sheet and find and run print; on a task, the keys of Tasks
 * are Tasks' own functions, so no calendar file types `W`, `T`, `S`, `P`, `D`, `M` or `L` as a key of
 * its own but through `taskKey`; a calendar drag is pointer events, never the browser's drag and
 * drop; and a block held in Hours is drawn dashed, told from an event by line.
 */
const calKeysSection = /^### The calendar's keys and drags$([\s\S]*?)^## /m.exec(design)?.[1] ?? "";
if (!calKeysSection) moveProblems.push("DESIGN.md has no section *The calendar's keys and drags*");
const calKeys = [...fs.readFileSync(at("src", "ui", "calendarKeys.ts"), "utf8").matchAll(/\bcap: "([^"]+)"/g)].flatMap((m) =>
  m[1].split(" "),
);
if (!calKeys.length) moveProblems.push("no key was read out of src/ui/calendarKeys.ts");
for (const key of calKeys)
  if (!calKeysSection.includes(`\`${key}\``))
    moveProblems.push(`*The calendar's keys and drags* does not name \`${key}\` (CAL_KEYS)`);
if (!calKeysSection.includes("`TASK_KEYS`"))
  moveProblems.push("*The calendar's keys and drags* does not say that a task's keys are `TASK_KEYS`");
for (const file of ["useCalendarDrag.ts", "calendarMoves.ts", "useCalendarKeys.ts"])
  if (/\bonDrag(?:Start|Over)?\b|\bdataTransfer\b/.test(fs.readFileSync(at("src", "ui", file), "utf8")))
    moveProblems.push(`src/ui/${file} uses the browser's drag and drop; the calendar's drag is pointer events (pointerDrag.ts)`);
{
  const ghost = rules.find((r) => r.selector === ".dag-cal-hrs__ghost");
  if (!ghost || !/border\s*:\s*2px dashed var\(--dag-color-accent\)/.test(ghost.decls))
    moveProblems.push("the block held in Hours (.dag-cal-hrs__ghost) is not a dashed accent outline");
}

/* ---- One reading column (#675, decision 4.0) ---- */

/*
 * Text pages share one column, 650px wide, the same at every width: DESIGN.md's *Home* and *States*.
 * The width is written once, as `--chrome-column` in `01-base.css`, so a page cannot drift to its own
 * 640 or 680 and still look like it follows the rule. Two parts are closed enough to hold: no rule in
 * the chrome types `650px` but that one, and the pages the rule names read the column.
 */
const COLUMN_READERS = [
  ".dag-home__column",
  ".dag-state",
  /* The pages of #680: an attachment and the Assistant's turns. */
  ".dag-file__head, .dag-file__body",
  ".dag-assistant .dag-chat-turns",
  /* A day as a list (#742). */
  '[data-dag-cal-list="day"] .dag-cal-list__rows',
  /* A note, a task, a project and an event (#679), which are one page, a note's, and its read-only title and lines. */
  ".dag-note-view__page",
  ".dag-note-view > .dag-note-title--read, .dag-note-view > .dag-taskbar--read",
];
const columnProblems = [];
for (const r of rules) {
  if (!/\b650px\b/.test(r.decls)) continue;
  if (r.selector === ":root" && /--chrome-column\s*:\s*650px/.test(r.decls)) continue;
  columnProblems.push(`${r.selector} (${r.file}) types the reading column's width; read var(--chrome-column)`);
}
if (!rules.some((r) => r.selector === ":root" && /--chrome-column\s*:/.test(r.decls)))
  columnProblems.push("--chrome-column is not declared in src/styles/chrome/");
for (const reader of COLUMN_READERS)
  if (!rules.some((r) => r.selector === reader && /max-width\s*:\s*var\(--chrome-column\)/.test(r.decls)))
    columnProblems.push(`${reader} does not read the reading column (max-width: var(--chrome-column))`);

/* A list drawn as a board is the page that does not read it (#994): its columns are one set width,
   `--chrome-board-column`, on the Tasks page and on a project's alike (*A list drawn as a board*). */
const BOARD_COLUMN_READERS = [".dag-tasks__column:not([data-folded])", ".dag-projectpage .dag-tasks__column:not([data-folded])"];
if (!rules.some((r) => r.selector === ":root" && /--chrome-board-column\s*:/.test(r.decls)))
  columnProblems.push("--chrome-board-column is not declared in src/styles/chrome/");
for (const reader of BOARD_COLUMN_READERS)
  if (!rules.some((r) => r.selector === reader && /flex\s*:\s*0 0 var\(--chrome-board-column\)/.test(r.decls)))
    columnProblems.push(`${reader} does not read the board's column width (flex: 0 0 var(--chrome-board-column))`);

/* ---- A project wears no colour (#728, decision T7.2) ---- */

/*
 * DESIGN.md's *Projects*: a project is told by a name, a mark's shape, words and a bar's length. So no
 * rule for a part of one — its chip, its glyph, its bar, the Projects page, a project's page — reads a
 * theme colour with a hue in it.
 */
const PROJECT_PARTS = /\.dag-(?:project(?:s|page|bar|line)?|milestone)(?![a-z0-9])/;
const NEUTRAL = new Set(["ink", "slate", "paper", "paper100", "paper200", "card", "outline", "outlineSoft"]);
const projectProblems = [];
const projectRules = rules.filter((r) => PROJECT_PARTS.test(r.selector));
if (!projectRules.some((r) => /\.dag-project-bar \.dag-tasks__bar-fill/.test(r.selector) && /--dag-color-slate/.test(r.decls)))
  projectProblems.push("a project's progress bar is not filled in slate, so it takes the check items' hue");
for (const r of projectRules)
  for (const [, token] of r.decls.matchAll(/--dag-color-([A-Za-z0-9]+)/g))
    if (!NEUTRAL.has(token)) projectProblems.push(`a project wears a colour, --dag-color-${token} (${r.file}): ${r.selector}`);

/* ---- The property line: quiet words under a file's title (#679) ---- */

/*
 * DESIGN.md's *The property line*: a note's page draws its key properties as one `FileLine` of words
 * under its title, whether Details is open or not, and none of the bars and the line of pills it had;
 * a word is a control with a fill under the pointer and the focus ring, heavy only where it needs the
 * person, never a chip (no border); the dot between two words is the style's; and under 720px a word
 * is a finger's 44px.
 */
const LINE_PARTS = [
  {
    what: "a fill under the pointer",
    selector: '.dag-fileline__word:hover:not(:disabled), .dag-fileline__word[aria-expanded="true"]',
    decl: /background\s*:/,
  },
  { what: "the focus ring", selector: ".dag-fileline__word:focus-visible", decl: /box-shadow\s*:\s*var\(--focus-ring\)/ },
  {
    what: "heavy where it needs you",
    selector: ".dag-fileline__word[data-needs]",
    decl: /font-weight\s*:\s*var\(--dag-ui-weight-strong\)/,
  },
  { what: "no outline round a word (it is not a chip)", selector: ".dag-fileline__word", decl: /border\s*:\s*0/ },
  { what: "the dot between two words", selector: ".dag-fileline__item:has(~ .dag-fileline__item)::after", decl: /content\s*:/ },
];
const lineProblems = [];
for (const part of LINE_PARTS)
  if (!rules.some((r) => r.selector === part.selector && part.decl.test(r.decls)))
    lineProblems.push(`the property line has no rule for ${part.what} (${part.selector})`);
for (const r of rules)
  if (
    /^\.dag-fileline__word/.test(r.selector) &&
    !/data-needs/.test(r.selector) &&
    /font-weight\s*:\s*var\(--dag-ui-weight-strong\)/.test(r.decls)
  )
    lineProblems.push(`${r.selector} (${r.file}) makes a word heavy that does not need the person`);
{
  const css = fs.readFileSync(at("src/styles/chrome/22-details.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const phone = [...css.matchAll(/@media \(max-width: 719px\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]).join("\n");
  if (!/\.dag-fileline__word[^{]*\{[^}]*min-height\s*:\s*var\(--dag-ui-control-touch\)/.test(phone))
    lineProblems.push("under 720px a word on the property line is not 44px tall (--dag-ui-control-touch)");
  const note = fs.readFileSync(at("src/ui/NoteView.tsx"), "utf8");
  if (!/<FileLine\b/.test(note)) lineProblems.push("a note's page (src/ui/NoteView.tsx) draws no property line (FileLine)");
  if (/sidePanel \? null : \(\s*<UnderTitle/.test(note))
    lineProblems.push(
      "a note's property line gives way to Details (src/ui/NoteView.tsx): it is drawn whether Details is open or not",
    );
  for (const [file, gone] of [
    ["src/ui/TaskPanel.tsx", /\bTaskPropsLine\b|dag-taskline-pills/],
    ["src/ui/ProjectBar.tsx", /\bexport function ProjectBar\b/],
    ["src/ui/EventBar.tsx", /\bexport function EventBar\b/],
    ["src/ui/NoteView.tsx", /dag-tagbar/],
  ])
    if (gone.test(fs.readFileSync(at(file), "utf8")))
      lineProblems.push(`${file} still draws a bar or a line of pills under the title; the property line replaced them`);
}

/* ---- Every place on the page header, and Display the one name for view options (#668) ---- */

/*
 * DESIGN.md's *Every place on the page header*: no page draws a bar of its own under the header, and
 * view options are called Display everywhere. Three parts of that are closed enough to hold: each
 * page listed is handed a `PageHeader` and calls it; none of them draws the bar it had; and no control
 * in `src/` is worded with the names the view options had before.
 */
const HEADER_PAGES = [
  { page: "Tasks", file: "src/ui/Tasks.tsx", bar: "dag-tasks__bar" },
  { page: "This week", file: "src/ui/ThisWeek.tsx", bar: null },
  { page: "the Calendar", file: "src/ui/Calendar.tsx", bar: "dag-calendar__bar" },
  { page: "the Graph", file: "src/ui/graph/GraphPage.tsx", bar: "dag-graph__hint" },
  { page: "the Trash", file: "src/ui/Trash.tsx", bar: "dag-trash__bar" },
];
/** The words a view option was called before Display, as a control's whole label. */
const OLD_NAMES = /(?:>\s*|aria-label="|label: ")(Show|Colour|Colour by|Colour and filter)\s*(?:<|")/;
const headerProblems = [];
for (const { page, file, bar } of HEADER_PAGES) {
  const text = fs.readFileSync(at(file), "utf8");
  if (!/header\??: PageHeader/.test(text) || !/header\(\{/.test(text))
    headerProblems.push(`${page} (${file}) does not hand its controls to the page header through a PageHeader`);
  if (bar && text.includes(`className="${bar}"`))
    headerProblems.push(`${page} (${file}) draws a bar of its own under the header: ${bar}`);
}
/* The two pages that own their header and had a strip under it (#680): each draws the one header. */
for (const { page, file, bar } of [
  { page: "a table", file: "src/ui/table/TablePage.tsx", bar: "dag-tablepage__bar" },
  { page: "the Assistant", file: "src/assistant/Page.tsx", bar: "dag-assistant__head" },
]) {
  const text = fs.readFileSync(at(file), "utf8");
  if (!/<Toolbar\b/.test(text)) headerProblems.push(`${page} (${file}) does not draw the page header`);
  if (text.includes(`className="${bar}"`))
    headerProblems.push(`${page} (${file}) draws a bar of its own under the header: ${bar}`);
}
/** Every file under `dir` whose name passes `wanted`, handed to `visit` with its path. */
function eachSource(dir, wanted, visit) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) eachSource(p, wanted, visit);
    else if (wanted(e.name)) visit(p);
  }
}
eachSource(
  at("src"),
  (name) => name.endsWith(".tsx"),
  (p) => {
    const lines = fs.readFileSync(p, "utf8").split("\n");
    lines.forEach((line, i) => {
      const m = OLD_NAMES.exec(line);
      if (m)
        headerProblems.push(
          `${path.relative(root, p)}:${i + 1} names a view option "${m[1]}"; view options are Display on every page`,
        );
    });
  },
);

/* ---- The Calendar's frame (#741) ---- */

/*
 * DESIGN.md's *The Calendar's frame*: three ranges and nothing else, the range in the header's title
 * place, the plan's side and its sheet, and no small month. Read off the sources that write them.
 */
const calendarProblems = [];
{
  const model = fs.readFileSync(at("src", "calendar", "model.ts"), "utf8");
  const views = /export const VIEWS = \[([^\]]*)\] as const/.exec(model);
  const ranges = views
    ? views[1]
        .split(",")
        .map((v) => v.trim().replace(/"/g, ""))
        .filter(Boolean)
    : [];
  if (ranges.join(",") !== "day,week,month")
    calendarProblems.push(`the calendar's ranges are ${ranges.join(", ") || "not found"}; they are day, week and month`);
  const page = fs.readFileSync(at("src", "ui", "Calendar.tsx"), "utf8");
  if (!/\bwhere: \{/.test(page)) calendarProblems.push("the Calendar does not hand the header its range as `where`");
  for (const part of ["<PlanSide", "<PlanSheet", "<RangeSwitch", "<WeekGoing"])
    if (!page.includes(part)) calendarProblems.push(`the Calendar does not draw ${part.slice(1)}`);
  eachSource(
    at("src"),
    (name) => /\.(tsx?|css)$/.test(name),
    (p) => {
      if (/dag-cal-mini|MiniMonth/.test(fs.readFileSync(p, "utf8")))
        calendarProblems.push(`${path.relative(root, p)} still draws the small month; the range's words open the month`);
    },
  );
  /* *Hours* (#743): offered beside *List*, never less than 09:00 to 18:00, drawn, and never scrolled. */
  if (!/const CAL_LAYOUTS = \["list", "hours"\] as const/.test(model))
    calendarProblems.push("a week's and a day's layouts are not List and Hours");
  if (!/LAYOUTS: [^\n]*= \{ week: CAL_LAYOUTS, day: CAL_LAYOUTS \}/.test(model))
    calendarProblems.push("a week and a day do not each offer List and Hours");
  const hours = fs.readFileSync(at("src", "calendar", "hours.ts"), "utf8");
  if (!/HOURS_AT_LEAST = \{ from: 9, to: 18 \} as const/.test(hours))
    calendarProblems.push("the hours drawn are not never less than 09:00 to 18:00");
  if (!page.includes("<CalendarHours")) calendarProblems.push("the Calendar does not draw CalendarHours");
  const sheet = fs.readFileSync(at("src", "styles", "chrome", "14-calendar.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  for (const [, selector, body] of sheet.matchAll(/([^{}]+)\{([^{}]*)\}/g))
    if (
      /\.dag-cal-hrs(?:__body|__column|__gutter)?(?![\w-])/.test(selector) &&
      /overflow(?:-[xy])?:\s*(?:auto|scroll)/.test(body)
    )
      calendarProblems.push(`the Hours grid scrolls (${selector.trim()}); it is fitted to the window`);
}

/* ---- A week and a day, as lists (#742) ---- */

/*
 * DESIGN.md's *A week and a day, as lists*: the list drawn, a week that turns where a column would be
 * too narrow, and rows told by shape. Read off the page, the list's arithmetic and the calendar's sheet.
 * That a range offers *List* beside *Hours* is the frame's check above.
 */
const listProblems = [];
{
  if (!fs.readFileSync(at("src", "ui", "Calendar.tsx"), "utf8").includes("<CalendarList"))
    listProblems.push("the Calendar does not draw CalendarList");
  const list = fs.readFileSync(at("src", "calendar", "list.ts"), "utf8");
  if (!/export const WEEK_COLUMN_MIN = 120;/.test(list) || !/width >= 7 \* WEEK_COLUMN_MIN/.test(list))
    listProblems.push("a week does not turn to bands where a column would be under WEEK_COLUMN_MIN, 120px");
  const sheet = rules.filter((r) => r.file.endsWith("14-calendar.css"));
  const has = (selector, decl) =>
    sheet.some((r) => r.selector.split(",").some((s) => s.trim() === selector) && decl.test(r.decls));
  if (
    !has(".dag-cal-list__day[data-today] .dag-cal-list__n", /background\s*:\s*var\(--dag-color-ink\)[^]*border-radius\s*:\s*50%/)
  )
    listProblems.push("today's number is not a filled disc");
  if (!has('[data-dag-cal-list="columns"] .dag-cal-row[data-dag-cal-mark]', /border\s*:\s*1px solid/))
    listProblems.push("a mark is not outlined in a week's column");
  if (!has('[data-dag-cal-list="bands"] .dag-cal-row__word', /border\s*:\s*1px solid/))
    listProblems.push("a mark's word is not outlined in a line");
  if (!has(".dag-cal-row[data-outside]", /border-left\s*:\s*2px dashed/))
    listProblems.push("another calendar's row has no dashed rule");
  for (const r of sheet) {
    if (/line-through/.test(r.decls)) listProblems.push(`${r.selector} strikes a line through; done is said by the state mark`);
    if (/\.dag-cal-row/.test(r.selector) && /--dag-ui-weight-strong/.test(r.decls) && !/\[data-overdue\]$/.test(r.selector))
      listProblems.push(`${r.selector} is heavy; in a day's rows only Overdue is`);
  }
}

/* ---- The card where a thing was pressed, and one clock (#745) ---- */

/*
 * DESIGN.md's *The card where a thing was pressed*: the Calendar draws the card, the card is a popover
 * on `card` with an `outline` border, the thing it is about is `paper200` and heavy, it is placed by
 * `placeCard` and no other way, and no event or calendar surface draws a browser date or time field.
 */
const cardProblems = [];
{
  if (!fs.readFileSync(at("src", "ui", "Calendar.tsx"), "utf8").includes("useCalendarCard"))
    cardProblems.push("the Calendar does not open the card (useCalendarCard)");
  const cardSource = fs.readFileSync(at("src", "ui", "CalendarCard.tsx"), "utf8");
  if (!/placeCard\(/.test(cardSource)) cardProblems.push("the card is not placed by placeCard");
  const sheet = rules.filter((r) => r.file.endsWith("24-calendar-card.css"));
  const has = (selector, decl) =>
    sheet.some((r) => r.selector.split(",").some((s) => s.trim() === selector) && decl.test(r.decls));
  if (
    !has(
      ".dag-calcard",
      /z-index\s*:\s*var\(--dag-ui-layer-popover\)[^]*background\s*:\s*var\(--dag-color-card\)[^]*border\s*:\s*1px solid var\(--dag-color-outline\)/,
    )
  )
    cardProblems.push("the card is not a popover on card with an outline border");
  if (
    !sheet.some(
      (r) =>
        /\[data-dag-card-open\]/.test(r.selector) &&
        /--dag-ui-weight-strong/.test(r.decls) &&
        /--dag-color-paper200/.test(r.decls),
    )
  )
    cardProblems.push("the thing a card is about is not paper200 and heavy");
  for (const f of [
    ["src", "ui", "CalendarCard.tsx"],
    ["src", "ui", "Calendar.tsx"],
    ["src", "ui", "EventBar.tsx"],
    ["src", "ui", "DateTime.tsx"],
    ["src", "ui", "NoteView.tsx"],
  ]) {
    const text = fs.readFileSync(at(...f), "utf8");
    if (/type=["'{]+\s*["']?(?:date|time|datetime-local)\b/.test(text))
      cardProblems.push(`${f.join("/")} draws a browser date or time field; a date is a word, a time is typed (DateTime.tsx)`);
  }
}

/* ---- The month (#744) ---- */

/*
 * DESIGN.md's *The month*: three lines to a day, no task on the day it is picked for, the week's cell
 * and the phone's month drawn, today a filled disc on its number, and a phone's event a dot, a mark a
 * square. Read off the sources that write them.
 */
const monthProblems = [];
{
  const read = (...p) => fs.readFileSync(at(...p), "utf8");
  const month = read("src", "calendar", "month.ts");
  if (!/export const MONTH_LINES = 3;/.test(month)) monthProblems.push("a month's day is not three lines");
  if (!/item\.as !== "day"/.test(month)) monthProblems.push("a month draws a task on the day it is picked for");
  const drawing = read("src", "ui", "CalendarMonth.tsx");
  for (const part of ["dag-cal-weekof", "dag-cal-dots__week", "data-dag-cal-more", "dag-cal-day__num"])
    if (!drawing.includes(part)) monthProblems.push(`the month does not draw ${part}`);
  if (!read("src", "ui", "Calendar.tsx").includes("<DotMonth")) monthProblems.push("the Calendar has no month for a phone");
  const css = read("src", "styles", "chrome", "14-calendar.css");
  for (const [what, rule] of [
    [
      "today's number is not a disc filled with the ink",
      /\.dag-cal-day\[data-today\] \.dag-cal-day__num \{[^}]*background: var\(--dag-color-ink\)/,
    ],
    ["a phone's event is not a dot", /i\[data-sign="event"\] \{[^}]*border-radius: 50%/],
    ["a mark in a month is not outlined", /\.dag-cal-week > \.dag-calendar__item\[data-mark\] \{ border: 1px solid/],
  ])
    if (!rule.test(css)) monthProblems.push(what);
  if (/i\[data-sign="mark"\] \{[^}]*border-radius/.test(css)) monthProblems.push("a phone's mark is not a square");
}

/* ---- The calendar's surfaces: only what is overdue has a hue beside the accent (#748) ---- */

/*
 * DESIGN.md's *The calendar's surfaces* (decisions C6.0 and C6.1). Over every chrome rule for a part
 * of the calendar: the only hues it reads are the accent and `dangerText`, and never a tag's or a
 * project's `--dag-h`; the accent is on a focus ring, a day a drag marks, the block a drag would
 * land as (Hours' ghost), the one strong button and a link; `dangerText` is on *Overdue*, or on a destructive row of a menu. Then each surface of the
 * table reads its role. The card a thing opens as (#745) and a row being typed (#746) join the list
 * when they are drawn.
 */
const CALENDAR_PART = /\.dag-(?:calendar|calside|cal-|eventbar)|\[data-dag-(?:calendar|cal-|eventbar)/;
const CALENDAR_NEUTRALS = new Set(["ink", "slate", "paper", "paper100", "paper200", "card", "outline", "outlineSoft", "shadow"]);
const CALENDAR_ACCENT_ON =
  /:focus|\[data-dag-cal-picked\]|^\.dag-cal-hrs__ghost$|^\.dag-cal-add__words$|^\.dag-cal-hrs__column > \.dag-cal-add$|^\.dag-cal-hrs__drawing$|^a\.dag-eventbar__place$/;
const CALENDAR_DANGER_ON = /overdue\]|="overdue"\]|\.dag-cal-menu__danger/;
const CALENDAR_TODAY = [
  ".dag-cal-day[data-today] .dag-cal-day__num",
  ".dag-cal-list__day[data-today] .dag-cal-list__n",
  ".dag-cal-hrs__day[data-today] .dag-cal-hrs__n",
  ".dag-cal-dots__day[data-today] .dag-cal-dots__num",
];
const CALENDAR_OVERDUE = [
  ".dag-cal-row__fact[data-overdue]",
  ".dag-cal-hrs__word[data-overdue]",
  '.dag-cal-month__word[data-dag-cal-word="overdue"]',
];
const CALENDAR_PICKED = [
  ".dag-cal-day[data-dag-cal-picked]",
  ".dag-cal-list[data-dag-cal-list] .dag-cal-list__day[data-dag-cal-picked]",
];
const CALENDAR_ROLES = [
  [".dag-calendar", "background", "paper"],
  [".dag-calside", "background", "paper100"],
  [".dag-calside--sheet", "background", "paper100"],
  [".dag-cal-week__cell", "background", "paper100"],
  ['[data-dag-cal-list="columns"] .dag-cal-list__day[data-today]', "background", "paper100"],
  ['[data-dag-cal-list="bands"] .dag-cal-list__day[data-today]', "background", "paper100"],
  [".dag-calendar__item", "color", "ink"],
  [".dag-cal-hrs__column > .dag-calendar__item", "background", "paper200"],
  [".dag-cal-hrs__column > .dag-calendar__item", "border-left", "slate"],
  [".dag-calendar__item[data-over]", "color", "slate"],
  [".dag-cal-hrs__column > .dag-calendar__item[data-over]:not([data-outside])", "background", "paper100"],
  [".dag-calendar__item[data-outside]", "background", "paper"],
  [".dag-calendar__item[data-outside]", "color", "slate"],
  [".dag-calendar__item[data-outside]", "border", "outline"],
  [".dag-cal-row[data-outside]", "color", "slate"],
  [".dag-cal-row[data-outside]", "border-left", "outline"],
  [".dag-cal-week > .dag-calendar__item[data-mark]", "border", "outline"],
  [".dag-cal-hrs .dag-calendar__item[data-mark]:not([data-outside])", "border", "outline"],
  ['[data-dag-cal-list="columns"] .dag-cal-row[data-dag-cal-mark]', "border", "outline"],
  ['[data-dag-cal-list="bands"] .dag-cal-row__word', "border", "outline"],
  [".dag-cal-week > .dag-calendar__item[data-all-day]:not([data-outside])", "background", "paper200"],
  [".dag-cal-hrs .dag-calendar__item[data-all-day]:not([data-outside])", "background", "paper200"],
  ...CALENDAR_OVERDUE.map((s) => [s, "color", "dangerText"]),
  ...CALENDAR_TODAY.flatMap((s) => [
    [s, "background", "ink"],
    [s, "color", "paper"],
  ]),
  [".dag-cal-jump__day[data-today]", "box-shadow", "ink"],
  [".dag-cal-hrs__now", "background", "ink"],
  [".dag-cal-hrs__now::before", "background", "ink"],
  [".dag-cal-menu", "background", "card"],
  [".dag-cal-menu", "border", "outline"],
  ...CALENDAR_PICKED.flatMap((s) => [
    [s, "background", "accentSoft"],
    [s, "box-shadow", "accent"],
  ]),
  [".dag-cal-hrs__ghost", "background", "accentSoft"],
  [".dag-cal-hrs__ghost", "border", "accent"],
  [".dag-cal-add__words", "background", "card"],
  [".dag-cal-add__words", "border", "accent"],
  [".dag-cal-hrs__column > .dag-cal-add", "background", "accentSoft"],
  [".dag-cal-hrs__drawing", "background", "accentSoft"],
  [".dag-cal-hrs__drawing", "border", "accent"],
  [".dag-task-glyph", "color", "slate"],
  [".dag-cal-going__fill", "background", "slate"],
];
const calendarColourProblems = [];
/** Whether a rule for exactly `selector`, alone or in a list, sets `property` to something `value` matches. */
const sets = (selector, property, value) => {
  const declared = new RegExp(`(?:^|;)\\s*${property}\\s*:[^;]*${value}`);
  return rules.some((r) => r.selector.split(",").some((s) => s.trim() === selector) && declared.test(r.decls));
};
/** What is wrong with a calendar rule reading the theme colour `token`, or nothing. */
const calendarHue = (token, selector) => {
  if (CALENDAR_NEUTRALS.has(token)) return null;
  if (token === "accent" || token === "accentSoft")
    return selector.split(",").every((s) => CALENDAR_ACCENT_ON.test(s.trim()))
      ? null
      : "the accent is not on a focus ring, a drop target, the one strong button or a link";
  if (token === "dangerText")
    return CALENDAR_DANGER_ON.test(selector) ? null : "dangerText is not on *Overdue* or a menu's destructive row";
  return `--dag-color-${token} is a hue the calendar does not have`;
};
for (const r of rules) {
  if (!CALENDAR_PART.test(r.selector)) continue;
  const where = `${r.selector} (${r.file})`;
  if (/var\(--dag-(?:h\b|tint-)/.test(r.decls))
    calendarColourProblems.push(`a tag's or a project's hue is on the calendar: ${where}`);
  for (const [, token] of r.decls.matchAll(/--dag-color-([A-Za-z0-9-]+)/g)) {
    const wrong = calendarHue(token, r.selector);
    if (wrong) calendarColourProblems.push(`${wrong}: ${where}`);
  }
}
for (const [selector, property, token] of CALENDAR_ROLES)
  if (!sets(selector, property, `var\\(--dag-color-${token}\\)`))
    calendarColourProblems.push(`${selector} does not read --dag-color-${token} as its ${property}`);
for (const selector of CALENDAR_OVERDUE)
  if (!sets(selector, "font-weight", "var\\(--dag-ui-weight-strong\\)")) calendarColourProblems.push(`${selector} is not heavy`);
for (const selector of [".dag-calendar__item[data-outside]", ".dag-cal-row[data-outside]"])
  if (!sets(selector, "border(?:-left)?", "dashed"))
    calendarColourProblems.push(`${selector} is not dashed; it is told by its shape`);
for (const selector of [".dag-cal-menu"])
  if (!sets(selector, "box-shadow", "var\\(--dag-ui-elevation-overlay\\)"))
    calendarColourProblems.push(`${selector} does not wear a menu's shadow`);
if (!/variant="primary"[^<>]*?className="dag-calendar__make"/.test(fs.readFileSync(at("src", "ui", "Calendar.tsx"), "utf8")))
  calendarColourProblems.push("New event is not the primary button, the one strong shape");

/* ---- An event is made as a row to type in (#746, decision C5.2) ---- */

/*
 * DESIGN.md's *Making an event*: one row, drawn by every layout where the event will stand, a leading
 * time read only with its colon, and no card of fields left anywhere.
 */
const makingProblems = [];
{
  const read = (...p) => fs.readFileSync(at(...p), "utf8");
  for (const drawing of ["CalendarList.tsx", "CalendarHours.tsx", "CalendarMonth.tsx"])
    if (!/<EventRow\b/.test(read("src", "ui", drawing))) makingProblems.push(`src/ui/${drawing} does not draw EventRow`);
  if (!read("src", "ui", "EventRow.tsx").includes('id: "app:new-event"'))
    makingProblems.push("the Calendar does not publish app:new-event, so New event in find and run is not its row");
  const lead = /const LEAD = \/(.*)\/;/.exec(read("src", "calendar", "typed.ts"))?.[1] ?? "";
  if (!lead.startsWith("^(\\d{1,2}):(\\d{2})"))
    makingProblems.push("a leading time is not read by its colon (LEAD, src/calendar/typed.ts)");
  const css = read("src", "styles", "chrome", "14-calendar.css");
  for (const [what, rule] of [
    [
      "the row's field does not wear the accent's border",
      /\.dag-cal-add__words \{[^}]*border: 1px solid var\(--dag-color-accent\)/,
    ],
    ["the row's field has no focus ring", /\.dag-cal-add__words:focus-visible \{[^}]*box-shadow: var\(--focus-ring-inset\)/],
    [
      "the hours a drag draws are not the drop target's tint",
      /\.dag-cal-hrs__drawing \{[^}]*background: var\(--dag-color-accentSoft\)/,
    ],
  ])
    if (!rule.test(css)) makingProblems.push(what);
  eachSource(
    at("src"),
    (name) => /\.(tsx?|css)$/.test(name),
    (p) => {
      if (fs.readFileSync(p, "utf8").includes("dag-calendar__new"))
        makingProblems.push(`${path.relative(root, p)} still draws the card a new event was set up in`);
    },
  );
}

/* ---- What gives way when the window narrows (#671, decision 3.4) ---- */

/*
 * DESIGN.md's *What gives way*: the page's floor and the phone's width are one file's numbers
 * (`src/ui/giveWay.ts`), DESIGN.md says the same two, and the shell reads that file's answer rather
 * than a breakpoint of its own — the only width a stylesheet asks about is the phone's.
 */
const giveWayProblems = [];
{
  const rule = fs.readFileSync(at("src", "ui", "giveWay.ts"), "utf8");
  const floor = /export const PAGE_FLOOR = (\d+);/.exec(rule)?.[1];
  const phone = /export const PHONE_UNDER = (\d+);/.exec(rule)?.[1];
  if (!floor || !phone) giveWayProblems.push("src/ui/giveWay.ts does not say PAGE_FLOOR and PHONE_UNDER");
  const section = /## What gives way\n([\s\S]*?)\n## /.exec(design)?.[1] ?? "";
  if (!section) giveWayProblems.push("DESIGN.md has no *What gives way* section");
  else {
    if (floor && !section.includes(`floor of ${floor}px`))
      giveWayProblems.push(`DESIGN.md's *What gives way* does not say the page's floor of ${floor}px`);
    if (phone && !section.includes(`under ${phone}px`))
      giveWayProblems.push(`DESIGN.md's *What gives way* does not say what happens under ${phone}px`);
  }
  const shell = fs.readFileSync(at("src", "ui", "Shell.tsx"), "utf8");
  if (!/\bgiveWay\(/.test(shell)) giveWayProblems.push("the shell does not read giveWay's answer");
  if (/\bmatchMedia\(/.test(shell)) giveWayProblems.push("the shell asks a media query of its own instead of giveWay");
  if (!fs.readFileSync(at("src", "ui", "SidePanel.tsx"), "utf8").includes("data-dag-sidepanel-at"))
    giveWayProblems.push("the side panel does not say where it is drawn (data-dag-sidepanel-at)");
  eachSource(
    at("src"),
    (name) => name.endsWith(".css"),
    (p) => {
      for (const [, px] of fs.readFileSync(p, "utf8").matchAll(/@media[^{]*\b(?:max|min)-width:\s*(\d+)px/g))
        if (phone && Number(px) !== Number(phone) - 1 && Number(px) !== Number(phone))
          giveWayProblems.push(`${path.relative(root, p)} asks about a ${px}px window; only the phone's width is a breakpoint`);
    },
  );
}

/* ---- Find and run is one field, in three groups (#676) ---- */

/*
 * DESIGN.md's *Find and run*: three groups under label-voice labels, in a fixed order, then the last
 * row that opens Search; and every row a `ListRow`, so the field draws no row of its own. Read off the
 * component's source, which is where the order is written.
 */
const findProblems = [];
{
  const file = at("src", "ui", "FindRun.tsx");
  const src = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  if (!src) findProblems.push("src/ui/FindRun.tsx is missing");
  else {
    const labels = ['"Files and places"', '"Commands"', '"In the text"'];
    const where = labels.map((l) => src.search(new RegExp(`section\\("[a-z]+", ${l}`)));
    if (where.some((i) => i < 0))
      findProblems.push(`a group's label is not drawn by section(): ${labels.filter((_, i) => where[i] < 0).join(", ")}`);
    else if (!where.every((i, k) => k === 0 || where[k - 1] < i))
      findProblems.push("the groups are not in the order Files and places, Commands, In the text");
    const last = src.indexOf('"data-dag-find-search"');
    if (last < 0 || last < Math.max(...where))
      findProblems.push("the last row (data-dag-find-search) is not drawn after the three groups");
    if (!/className="dag-find__label dag-voice-label"/.test(src))
      findProblems.push("a group's label is not in the label voice (dag-voice-label)");
    if (!/<ListRow\b/.test(src)) findProblems.push("the field's rows are not ListRow");
    for (const other of ["dag-board", "dag-hit", "dag-board-row"])
      if (new RegExp(`className=["{][^>]*\\b${other}\\b(?![-_])`).test(src))
        findProblems.push(`the field draws a row of its own: ${other}`);
    /* A task made from the field (#730), and an event (#746): their rows, the key that makes a task,
       and where it lands. */
    const lastGroup = src.slice(src.indexOf("dag-find__last"));
    const search = lastGroup.indexOf('"data-dag-find-search"');
    for (const [what, hook] of [
      ["New event", '"data-dag-find-new-event"'],
      ["New task", '"data-dag-find-new-task"'],
    ]) {
      const row = lastGroup.indexOf(hook);
      if (row < 0 || row > search)
        findProblems.push(`${what} (${hook.slice(1, -1)}) is not drawn in the last group, above Search`);
    }
    const first = src.match(/function firstOf\([^]*?\n}/)?.[0] ?? "";
    if (!first || /"(task|event)"/.test(first)) findProblems.push("Enter in the field (firstOf) may take New task or New event");
    if (!/isAppChord\(\w+, "newTask"\)/.test(src)) findProblems.push("the field's chord for a task is not APP_CHORDS' newTask");
    const capture = at("src", "ui", "capture.tsx");
    if (!fs.existsSync(capture) || !fs.readFileSync(capture, "utf8").includes("landingOf({})"))
      findProblems.push("a task made from the field does not land by landingOf (src/ui/capture.tsx)");
  }
}

/* ---- Search is a page in a tab (#677) ---- */

/*
 * DESIGN.md's *Search, a page*: the page is not a dialog; its results are `ListRow`s grouped under
 * a file's label in the label voice, and the tab it opens in says the query. Read off the page and
 * the tab model, which is where the order and the name are written.
 */
const searchProblems = [];
{
  const file = at("src", "ui", "SearchPage.tsx");
  const src = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  if (!src) searchProblems.push("src/ui/SearchPage.tsx is missing");
  else {
    if (!/<ListRow\b/.test(src)) searchProblems.push("the page's results are not ListRow");
    if (!/className="dag-voice-label"/.test(src))
      searchProblems.push("a file's group heading is not in the label voice (dag-voice-label)");
    if (/data-dag-boards|BoardBrowser/.test(src)) searchProblems.push("the page still draws the search dialog");
    if (/from "\.\/Dialog"/.test(src)) searchProblems.push("Search is drawn as a Dialog, not a page");
  }
  const tabs = at("src", "ui", "tabs", "model.ts");
  const tabSrc = fs.existsSync(tabs) ? fs.readFileSync(tabs, "utf8") : "";
  if (!/q\.has\("search"\)/.test(tabSrc)) searchProblems.push("the address has no search place");
  if (!/`Search: \$\{query\}`/.test(tabSrc)) searchProblems.push("the tab does not say the query");
}

/* ---- The keys every page shares (#681) ---- */

/*
 * DESIGN.md's *The keys every page shares*: its table names each chord `APP_CHORDS` holds
 * (`src/ui/appKeys.ts`), written as the table writes them, and its two orders — the regions `F6`
 * walks and the layers Escape closes — are `REGIONS` and `ESCAPE_ORDER`, in the same order.
 */
const keyProblems = [];
{
  const read = (...p) => (fs.existsSync(at(...p)) ? fs.readFileSync(at(...p), "utf8") : "");
  const flat = (text) => text.replace(/\s+/g, " ");
  const section = flat(design.split("## The keys every page shares")[1]?.split("\n## ")[0] ?? "");
  if (!section) keyProblems.push("DESIGN.md has no section *The keys every page shares*");
  const keys = read("src", "ui", "appKeys.ts");
  const chords = [...keys.matchAll(/(\w+): \{\s*mod: (true|false),\s*shift: (true|false),[^]*?cap: ("(?:[^"\\]|\\.)*")/g)].map(
    (m) => ({
      name: m[1],
      written: `${m[2] === "true" ? "Ctrl/⌘+" : ""}${m[3] === "true" ? "Shift+" : ""}${JSON.parse(m[4])}`,
    }),
  );
  if (chords.length < 8)
    keyProblems.push(`src/ui/appKeys.ts: APP_CHORDS has ${chords.length} chord(s), not the eight the table lists`);
  for (const { name, written } of chords)
    if (!section.includes(`\`${written}\``)) keyProblems.push(`the table does not name ${name}'s chord, ${written}`);
  const order = (file, name) => {
    const m = read(...file).match(new RegExp(`export const ${name} = \\[([^\\]]*)\\]`));
    return m ? [...m[1].matchAll(/"([a-z]+)"/g)].map((x) => x[1]) : [];
  };
  const regions = order(["src", "ui", "regions.ts"], "REGIONS");
  const REGION_WORDS = {
    sidebar: "sidebar",
    window: "window row",
    controls: "the page's controls",
    page: "page",
    panel: "side panel",
  };
  const saidRegions = regions.map((r) => REGION_WORDS[r] ?? r).join(", ");
  if (regions.join() !== "sidebar,window,controls,page,panel" || !section.includes(`reading order**: ${saidRegions} (`))
    keyProblems.push(`F6's regions are not walked in the order DESIGN.md says: ${regions.join(", ")}`);
  const layers = order(["src", "ui", "escape.ts"], "ESCAPE_ORDER");
  const LAYER_WORDS = {
    menu: "a menu, popover or tooltip",
    dialog: "find and run or a dialog",
    tray: "the dock's tray",
    drawer: "the side panel when it is a drawer",
    selection: "then what is selected",
  };
  if (
    layers.join() !== "menu,dialog,tray,drawer,selection" ||
    !section.includes(`: ${layers.map((l) => LAYER_WORDS[l]).join("; ")}.`)
  )
    keyProblems.push(`Escape does not close things in the order DESIGN.md says: ${layers.join(", ")}`);
  if (!section.includes("A docked side panel is not closed by Escape."))
    keyProblems.push("DESIGN.md no longer says a docked side panel is not closed by Escape");
  if (!/appChordOf/.test(read("src", "ui", "useAppKeys.ts"))) keyProblems.push("the window's handler does not match APP_CHORDS");
}

/* ---- This week: four bands, three answers, a count told by length (#726) ---- */

/*
 * DESIGN.md's *This week*: the bands come in one order under one name each, a carried row offers its
 * three answers in one order, and the header's bar is a `progressbar` that says its value, so the
 * count is never told by a hue. Read off the model and the page, which is where they are written.
 */
const WEEK_BANDS = ["Carried over", "Today", "Left this week", "Done this week"];
const WEEK_ANSWERS = ["Keep", "Backlog", "Cancel"];
const weekProblems = [];
{
  const read = (file) => (fs.existsSync(at(file)) ? fs.readFileSync(at(file), "utf8") : "");
  const model = read("src/ui/weekModel.ts");
  const page = read("src/ui/ThisWeek.tsx");
  const keys = [...(/BANDS = \[([^\]]*)\]/.exec(model)?.[1] ?? "").matchAll(/"([a-z]+)"/g)].map((m) => m[1]);
  const bands = keys.map((k) => new RegExp(`\\b${k}: "([^"]+)"`).exec(model)?.[1]);
  if (bands.join() !== WEEK_BANDS.join()) weekProblems.push(`the bands are ${bands.join(", ") || "not found"}`);
  const answers = [...(/const ANSWERS[^=]*= \[([\s\S]*?)\n\];/.exec(page)?.[1] ?? "").matchAll(/label: "([^"]+)"/g)].map(
    (m) => m[1],
  );
  if (answers.join() !== WEEK_ANSWERS.join())
    weekProblems.push(`a carried row's answers are ${answers.join(", ") || "not found"}`);
  if (!/role="progressbar"/.test(page) || !/aria-valuenow=/.test(page))
    weekProblems.push("the header's bar is not a progressbar that says its value");
}

/* ---- A task beside the list, and its page (#727) ---- */

/*
 * DESIGN.md's *A task beside the list, and its page*: every page that lists tasks draws its list in
 * the split; the narrow list keeps only the mark, the number and the title; the width under which a
 * task opens as its page is one exported number, the one DESIGN.md says; and the editor is handed the
 * description alone, the log added by the server's append — never written by the page.
 */
const SPLIT_PAGES = ["src/ui/Tasks.tsx", "src/ui/ThisWeek.tsx", "src/ui/Inbox.tsx"];
const besideProblems = [];
{
  const read = (file) => (fs.existsSync(at(file)) ? fs.readFileSync(at(file), "utf8") : "");
  for (const file of SPLIT_PAGES) if (!/<TaskSplit\b/.test(read(file))) besideProblems.push(`${file} lists tasks with no split`);
  const narrow = rules.filter((r) => r.selector.includes("[data-dag-tasks-split]") && /display:\s*none/.test(r.decls));
  for (const part of ["dag-listrow__facts", "dag-listrow__end"])
    if (!narrow.some((r) => r.selector.includes(part))) besideProblems.push(`the narrow list does not hide .${part}`);
  const beside = read("src/ui/TaskBeside.tsx");
  const min = /^const TASK_BESIDE_MIN = (\d+);/m.exec(beside)?.[1];
  if (!min) besideProblems.push("TASK_BESIDE_MIN is not one number in src/ui/TaskBeside.tsx");
  else if (!design.includes(`\`TASK_BESIDE_MIN\` (${min}px)`))
    besideProblems.push(`DESIGN.md does not say TASK_BESIDE_MIN is ${min}px`);
  const view = read("src/ui/NoteView.tsx");
  if (!/\blogParts\(/.test(view)) besideProblems.push("a task's page does not cut the log out of what the editor holds");
  if (!/\blogTask\(/.test(view)) besideProblems.push("a task's page does not add a log line through the route");
  if (/\bwithLogEntry\b/.test(view)) besideProblems.push("a task's page writes the log itself");
}

/* ---- A task handed to the Assistant (#733) ---- */

/*
 * DESIGN.md's *A task handed to an agent*: the mark turns only while an agent works the task — one
 * rule, read off the file by `worked`, on every page that draws the mark — at the one named period,
 * stopped by reduced motion, and with no colour of its own; the property line's *who* is the hand-over's
 * word; and the page hands a task over through the server's routes, never by writing the file itself.
 */
const TURNING_PAGES = ["src/ui/Tasks.tsx", "src/ui/TaskBoard.tsx", "src/ui/TaskPanel.tsx"];
const handProblems = [];
{
  const read = (file) => (fs.existsSync(at(file)) ? fs.readFileSync(at(file), "utf8") : "");
  const turning = rules.filter((r) => r.selector.includes("[data-dag-task-glyph-turning]"));
  if (!turning.some((r) => /animation:\s*dag-task-turn var\(--motion-turn\)/.test(r.decls)))
    handProblems.push("the turning mark does not read --motion-turn");
  if (turning.some((r) => /(?:^|;)\s*(?:color|background|fill|stroke)\s*:/.test(r.decls)))
    handProblems.push("the turning mark has a colour of its own: it is told by its movement and its shape");
  const motion = read("src/styles/chrome/24-motion.css");
  const reduced = /@media \(prefers-reduced-motion: reduce\) \{([\s\S]*)\}\s*$/.exec(motion)?.[1] ?? "";
  if (!reduced.includes(".dag-task-glyph[data-dag-task-glyph-turning]"))
    handProblems.push("reduced motion does not stop the turning mark");
  if (!/data-dag-task-glyph-turning/.test(read("src/ui/TaskGlyph.tsx"))) handProblems.push("TaskGlyph has no turning state");
  for (const file of TURNING_PAGES)
    if (!/turning=\{worked\(/.test(read(file))) handProblems.push(`${file} turns the mark by something other than worked()`);
  if (!/<HandWord\b/.test(read("src/ui/TaskPanel.tsx"))) handProblems.push("a task's property line has no Hand to word");
  const hand = read("src/ui/TaskHand.tsx");
  if (!/\buseAi\(\)/.test(hand) || !/on\.assistant/.test(hand))
    handProblems.push("the hand-over does not follow the Assistant's switch");
  for (const route of ["task/hand", "task/back", "task/take"])
    if (!hand.includes(`"${route}"`)) handProblems.push(`the page does not hand a task over through /__board/${route}`);
  if (/\b(?:withTask|handedTo|handedBack|withLogEntry)\(/.test(hand)) handProblems.push("the page writes a hand-over itself");
}

/* ---- Kept views: remembered on the device, kept in the vault, said in words (#731) ---- */

/*
 * DESIGN.md's *Kept views*: what a place remembers is in neither list of preferences that travels and
 * its store sends no request, find and run lists kept views with the places, and a changed view says
 * so in words.
 */
const keptProblems = [];
{
  const read = (file) => (fs.existsSync(at(file)) ? fs.readFileSync(at(file), "utf8") : "");
  const prefs = read("src/settings/prefs.ts");
  const list = (name) => new RegExp(`export const ${name} = \\[([\\s\\S]*?)\\] as const`).exec(prefs)?.[1] ?? "";
  for (const name of ["PREF_KEYS", "VAULT_PREF_KEYS"]) {
    if (!list(name)) keptProblems.push(`${name} was not found in src/settings/prefs.ts`);
    else if (/\bTASKS_PLACES\b/.test(list(name))) keptProblems.push(`what a place remembers travels: TASKS_PLACES is in ${name}`);
  }
  const memory = read("src/ui/viewMemory.ts");
  if (!/\bwriteLocal\(TASKS_PLACES\b/.test(memory) || /\bwritePref\b|\bfetch\(/.test(memory))
    keptProblems.push("src/ui/viewMemory.ts does not remember a place with writeLocal alone");
  const find = read("src/ui/FindRun.tsx");
  const files = find.slice(find.indexOf('section("files"'), find.indexOf('section("commands"'));
  if (!files.includes("found.views.map(viewRow)") || !find.includes('"data-dag-find-view"'))
    keptProblems.push("find and run does not list kept views with the places");
  const page = read("src/ui/PlaceTasks.tsx");
  for (const words of ["a kept view of All tasks", "Changed from the kept view", "Keep changes"])
    if (!page.includes(words)) keptProblems.push(`a kept view's page does not say “${words}”`);
}

/* ---- One line or nothing: the descriptions that are longer than the rule allows (#1210) ---- */

/*
 * DESIGN.md's *One line or nothing*: a description is one line of at most eight words, or it is not
 * there. What a description is, and how its words are counted, is `lib/descriptions.mjs`; the ones
 * the chrome still has over that are held as two numbers in `chrome-descriptions.json`, the way
 * `chrome-literals.json` holds the typed lengths: a count may only go down. The diagram's own
 * components (`src/render/`) are not the chrome.
 */
const DESCRIPTIONS = "scripts/chrome-descriptions.json";
const descriptionsHeld = JSON.parse(fs.readFileSync(at(DESCRIPTIONS), "utf8"));
const chromeSources = fs
  .readdirSync(at("src"), { recursive: true })
  .map((f) => `src/${String(f).split(path.sep).join("/")}`)
  .filter((f) => /\.tsx?$/.test(f) && !f.startsWith("src/render/"))
  .sort()
  .map((file) => ({ file, source: fs.readFileSync(at(file), "utf8") }));
const longDescriptions = tooLong(chromeSources);
const descriptionProblems = overCount(descriptionsHeld, longDescriptions);

if (problems.length) {
  console.error(`DESIGN.md names ${problems.length} thing(s) the code does not have:\n`);
  for (const p of problems) console.error(`  ${p}`);
  console.error("\nRename them in DESIGN.md to what the code calls them now, or add the name to PROPOSED in");
  console.error("scripts/check-design.mjs if DESIGN.md is proposing it.");
  process.exit(1);
}
if (keyProblems.length) {
  console.error(`the keys every page shares are not as DESIGN.md says (*The keys every page shares*):\n`);
  for (const p of keyProblems) console.error(`  ${p}`);
  process.exit(1);
}
if (findProblems.length) {
  console.error(`find and run is not drawn as DESIGN.md says (*Find and run*):\n`);
  for (const p of findProblems) console.error(`  ${p}`);
  process.exit(1);
}
if (searchProblems.length) {
  console.error(`Search is not drawn as DESIGN.md says (*Search, a page*):\n`);
  for (const p of searchProblems) console.error(`  ${p}`);
  process.exit(1);
}
if (colourProblems.length) {
  console.error(`${colourProblems.length} colour role problem(s):\n`);
  for (const p of colourProblems) console.error(`  ${p}`);
  console.error(
    "\nThe accent means act; current is grey and weight (DESIGN.md, *Colour roles* and *The map from each surface to its role*).",
  );
  process.exit(1);
}
if (rowProblems.length) {
  console.error(`${rowProblems.length} list row problem(s): a state told by hue, a name struck through, a slot or a weight:\n`);
  for (const p of rowProblems) console.error(`  ${p}`);
  console.error("\nEach of a list row's states has its own means besides a colour (DESIGN.md, *A list row*), and a");
  console.error("task's row keeps three fixed slots with only what needs the person heavy (*A task's row*), as a");
  console.error("board's card does (*A list drawn as a board*).");
  process.exit(1);
}
if (projectProblems.length) {
  console.error(`${projectProblems.length} project colour problem(s):\n`);
  for (const p of projectProblems) console.error(`  ${p}`);
  console.error(
    "\nNo project wears a colour: it is told by a name, a mark's shape, words and a bar's length (DESIGN.md, *Projects*).",
  );
  process.exit(1);
}
if (taskColourProblems.length) {
  console.error(`${taskColourProblems.length} task screen colour problem(s):\n`);
  for (const p of taskColourProblems) console.error(`  ${p}`);
  console.error(
    "\nOnly what is overdue has a hue beside the accent, and a project has no colour (DESIGN.md, *The task screens*).",
  );
  process.exit(1);
}
if (weekProblems.length) {
  console.error(`This week is not drawn as DESIGN.md says (*This week*):\n`);
  for (const p of weekProblems) console.error(`  ${p}`);
  process.exit(1);
}
if (besideProblems.length) {
  console.error(`a task beside the list is not as DESIGN.md says (*A task beside the list, and its page*):\n`);
  for (const p of besideProblems) console.error(`  ${p}`);
  process.exit(1);
}
if (handProblems.length) {
  console.error(`a task handed over is not drawn as DESIGN.md says (*A task handed to an agent*):\n`);
  for (const p of handProblems) console.error(`  ${p}`);
  process.exit(1);
}
if (keptProblems.length) {
  console.error(`kept views are not as DESIGN.md says (*Kept views*):\n`);
  for (const p of keptProblems) console.error(`  ${p}`);
  process.exit(1);
}
if (columnProblems.length) {
  console.error(`${columnProblems.length} reading column problem(s):\n`);
  for (const p of columnProblems) console.error(`  ${p}`);
  console.error("\nText pages share one column, written once as --chrome-column (DESIGN.md, *Home*), and a board of");
  console.error("tasks has one width a column, --chrome-board-column (*A list drawn as a board*).");
  process.exit(1);
}
/*
 * DESIGN.md's *Details*: the one home for a thing's properties (#670). Every part Details draws is made
 * of the one property line, so a page cannot grow a grid of labels of its own beside it; the line's
 * height is the row size; and Settings has no tab for one document's properties.
 */
const DETAILS_PARTS = [
  { what: "a board's own properties", file: "src/ui/BoardDetails.tsx" },
  { what: "a task's", file: "src/ui/TaskPanel.tsx" },
  { what: "a project's", file: "src/ui/ProjectBar.tsx" },
  { what: "an event's", file: "src/ui/EventBar.tsx" },
  { what: "a note's", file: "src/ui/NoteView.tsx" },
  { what: "what links here", file: "src/refs/Backlinks.tsx" },
  { what: "a board item's fields", file: "src/edit/Props.tsx" },
];
const detailsProblems = [];
for (const { what, file } of DETAILS_PARTS) {
  const text = fs.readFileSync(at(file), "utf8");
  if (!/<PropLine\b/.test(text)) detailsProblems.push(`${what} (${file}) is not drawn as property lines (PropLine)`);
  if (/dag-taskpanel__(?:grid|label|value)\b/.test(text))
    detailsProblems.push(`${what} (${file}) draws the old grid of labels instead of property lines`);
}
{
  const css = fs.readFileSync(at("src/styles/chrome/22-details.css"), "utf8");
  const rule = css.match(/\.dag-propline\s*\{([^}]*)\}/);
  if (!rule || !/min-height:\s*var\(--chrome-row-prop\)/.test(rule[1]))
    detailsProblems.push("a property line (.dag-propline) does not read the row size, --chrome-row-prop");
  const tabs = fs.readFileSync(at("src/settings/tabs.ts"), "utf8");
  if (/"board-layout"|board: "This board"/.test(tabs))
    detailsProblems.push("Settings has a tab for one document's properties (src/settings/tabs.ts): they are in its Details");
}

/*
 * DESIGN.md's *Settings*: one door (#678). Two groups, the app and this vault (#1220), with no caption
 * under their headings, the vault's menu opening at This vault, the keyboard shortcuts drawn in one
 * place, and a link started from the Sync pane belonging to the work outside it, so closing the
 * dialog does not stop it.
 */
const SETTINGS_GROUPS = [
  ["app", "appearance ai providers calendar calendars shortcuts privacy about"],
  ["vault", "vault-general vault-files tags export sync agent-access"],
];
const settingsProblems = [];
{
  const read = (file) => fs.readFileSync(at(file), "utf8");
  const list = read("src/settings/tabs.ts").match(/export const GROUPS[^=]*=\s*\[([\s\S]*?)\n\];/)?.[1] ?? "";
  const drawn = [...list.matchAll(/group:\s*"([^"]+)",\s*tabs:\s*\[([^\]]*)\]/g)].map((m) => [
    m[1],
    [...m[2].matchAll(/"([^"]+)"/g)].map((t) => t[1]).join(" "),
  ]);
  if (JSON.stringify(drawn) !== JSON.stringify(SETTINGS_GROUPS))
    settingsProblems.push(
      `the tabs are not in the two groups DESIGN.md lists (GROUPS in src/settings/tabs.ts): ${JSON.stringify(drawn)}`,
    );
  if (classes.has("dag-settings-modal__note"))
    settingsProblems.push("a caption is back under a group's heading (dag-settings-modal__note)");
  if (!/<VaultSwitcher onSettings=\{\(\) => ask\("settings", "vault-general"\)\}/.test(read("src/ui/Sidebar.tsx")))
    settingsProblems.push("the vault's menu does not open Settings at This vault (src/ui/Sidebar.tsx)");
  /* Settings is a row of the vault's menu, with the rest of housekeeping (#995, decision 9.1). */
  if (!/function Housekeeping\([\s\S]*?data-dag-settings-toggle=""[\s\S]*?^}/m.test(read("src/ui/Sidebar.tsx")))
    settingsProblems.push("Settings is not a row of the vault's menu (Housekeeping in src/ui/Sidebar.tsx)");
  const lists = fs
    .readdirSync(at("src"), { recursive: true })
    .map(String)
    .filter((f) => f.endsWith(".tsx") && /<ShortcutList\b/.test(read(path.join("src", f))));
  if (lists.join() !== path.join("settings", "Settings.tsx"))
    settingsProblems.push(`the keyboard shortcuts are drawn outside their one home, Settings: ${lists.join(", ") || "nowhere"}`);
  if (classes.has("dag-shortcuts__scrim"))
    settingsProblems.push("a second sheet of keyboard shortcuts is back (dag-shortcuts__scrim)");
  const pane = read("src/settings/panes/Sync.tsx");
  if (/\bsyncLink\b/.test(pane) || !/\bstartLink\(/.test(pane))
    settingsProblems.push("the Sync pane links by itself: a link is long work and goes through startLink (src/sync/work.ts)");
  if (!/<SyncWorkNotice\b/.test(read("src/ui/Shell.tsx")))
    settingsProblems.push("nothing says how a link ended once Settings is closed (SyncWorkNotice in src/ui/Shell.tsx)");
}

if (settingsProblems.length) {
  console.error(`${settingsProblems.length} Settings problem(s):\n`);
  for (const p of settingsProblems) console.error(`  ${p}`);
  console.error("\nSettings is one door, and long work lets go of it (DESIGN.md, *Settings*).");
  process.exit(1);
}
if (moveProblems.length) {
  console.error(`${moveProblems.length} problem(s) with the keys and the drags of a task:\n`);
  for (const p of moveProblems) console.error(`  ${p}`);
  console.error("\nOne table of keys, and every drag told by line and words (DESIGN.md, *The keys and the drags*).");
  process.exit(1);
}
if (headerProblems.length) {
  console.error(`${headerProblems.length} page(s) not on the one page header, or a view option not called Display:\n`);
  for (const p of headerProblems) console.error(`  ${p}`);
  console.error(
    "\nEvery page hands its controls to the page header, and its view options are Display (DESIGN.md, *Every place on the page header*).",
  );
  process.exit(1);
}
if (lineProblems.length) {
  console.error(`${lineProblems.length} property line problem(s):\n`);
  for (const p of lineProblems) console.error(`  ${p}`);
  console.error("\nA file's key properties are one line of quiet words under its title (DESIGN.md, *The property line*).");
  process.exit(1);
}
if (detailsProblems.length) {
  console.error(`${detailsProblems.length} Details problem(s):\n`);
  for (const p of detailsProblems) console.error(`  ${p}`);
  console.error("\nDetails is the one home for properties, each one property line (DESIGN.md, *Details*).");
  process.exit(1);
}
if (giveWayProblems.length) {
  console.error(`${giveWayProblems.length} problem(s) with what gives way:\n`);
  for (const p of giveWayProblems) console.error(`  ${p}`);
  console.error(
    "\nThe page keeps its floor, and the steps are one pure function the shell reads (DESIGN.md, *What gives way*; src/ui/giveWay.ts).",
  );
  process.exit(1);
}
if (calendarProblems.length) {
  console.error(`${calendarProblems.length} calendar frame problem(s):\n`);
  for (const p of calendarProblems) console.error(`  ${p}`);
  console.error(
    "\nThe Calendar is Day, Week and Month, its range in the header, and the plan at the side; Hours is fitted to the window (DESIGN.md, *The Calendar's frame* and *Hours*).",
  );
  process.exit(1);
}
if (listProblems.length) {
  console.error(`${listProblems.length} problem(s) with the calendar's lists:\n`);
  for (const p of listProblems) console.error(`  ${p}`);
  console.error("\nA day is a list and a week is seven of them (DESIGN.md, *A week and a day, as lists*).");
  process.exit(1);
}
if (cardProblems.length) {
  console.error(`${cardProblems.length} problem(s) with the card, or the clock:\n`);
  for (const p of cardProblems) console.error(`  ${p}`);
  console.error(
    "\nA press opens a card beside the thing, and one clock draws a date and a time (DESIGN.md, *The card where a thing was pressed*).",
  );
  process.exit(1);
}
if (monthProblems.length) {
  console.error(`${monthProblems.length} calendar month problem(s):\n`);
  for (const p of monthProblems) console.error(`  ${p}`);
  console.error("\nIn a month, days hold what is fixed and a week says what it holds (DESIGN.md, *The month*).");
  process.exit(1);
}
if (calendarColourProblems.length) {
  console.error(`${calendarColourProblems.length} calendar colour problem(s):\n`);
  for (const p of calendarColourProblems) console.error(`  ${p}`);
  console.error("\nOn the calendar only *Overdue* has a hue beside the accent (DESIGN.md, *The calendar's surfaces*).");
  process.exit(1);
}
if (descriptionProblems.length) {
  for (const p of descriptionProblems) console.error(p);
  console.error(
    `\nA description is one line of at most ${MOST_WORDS} words, or it is not there (DESIGN.md, *One line or nothing*). Cut it; the count in ${DESCRIPTIONS} only goes down.`,
  );
  process.exit(1);
}
if (makingProblems.length) {
  console.error(`${makingProblems.length} problem(s) with how an event is made:\n`);
  for (const p of makingProblems) console.error(`  ${p}`);
  console.error("\nAn event is made as a row to type in (DESIGN.md, *Making an event*).");
  process.exit(1);
}
console.log(
  `ok: DESIGN.md names ${named.size} variable(s) and ${spans.length} code span(s), all present in ${themeNames.length} theme(s) and the source; a list row's ${LIST_ROW_STATES.length} states are each more than a colour; the accent means act and the four surfaces' current, hover and selected states read their roles; on the task screens only *Overdue* and the seven state marks and two priorities have a hue beside the accent, and ${TASK_ROLES.length} surfaces read their roles; find and run is three groups and a last row, in list rows, and makes a task in Inbox by its own chord; Search is a page whose results are list rows; ${HEADER_PAGES.length} pages are on the one header, and no view option is called anything but Display; ${COLUMN_READERS.length} pages read the one reading column; a task's row keeps its ${TASK_SLOTS.length} slots and is heavy only where it needs you; the calendar is Day, Week and Month with the plan at the side, its Hours are fitted to the window and never scroll, and a month holds what is fixed; This week keeps its ${WEEK_BANDS.length} bands, its ${WEEK_ANSWERS.length} answers and a count told by length; what a Tasks place remembers stays on the device, and a kept view is found with the places and says in words that it changed; ${SPLIT_PAGES.length} pages open a task beside a narrowed list, under one width, and its log is never the editor's; a task's mark turns only while an agent works it, and the page hands it over through the server; the page keeps its floor and the shell reads one rule for what gives way; ${DETAILS_PARTS.length} parts of Details are property lines, and Settings holds no document's properties; the keys every page shares, F6's regions and Escape's order are DESIGN.md's; a file's key properties are one line of quiet words under its title; a task's ${taskKeys.length} keys are DESIGN.md's and a drop is told by line; the calendar's ${calKeys.length} keys are DESIGN.md's and its drags are the pointer's; no project wears a colour; Settings is ${SETTINGS_GROUPS.length} groups, the shortcuts are in it once, and a link outlives it; a week and a day are lists told apart by shape; an event is made as a row to type in, its time read by its colon; a thing's card is beside it on the popover layer and no event surface draws a browser date or time field; on the calendar only *Overdue* has a hue beside the accent, and ${CALENDAR_ROLES.length} surfaces read their roles; a board's ${CARD_STATES.length} card and column states are each more than a colour; ${longDescriptions.settings.length} description(s) in Settings and ${longDescriptions.elsewhere.length} elsewhere are over ${MOST_WORDS} words`,
);
