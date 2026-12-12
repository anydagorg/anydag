/**
 * The spec's result model (`spec/conformance/README.md`), as the TypeScript implementation projects
 * it: what a reader reports for a file, and the bytes a writer leaves for an edit. The conformance
 * runner (`spec-conformance.test.ts`) holds it to the fixed cases, and the QA suite
 * (`qa/props/files.test.ts`) to generated files. The projection is the only part a runner in another
 * language writes again; the parsers are the code under test.
 */
import { handedBack, handedTo } from "../src/note/handoff";

import type { Nodes, Root } from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { applyPatch, type PatchOp } from "../src/board/patch";
import { locateItems } from "../src/board/locate";
import { parseBoard } from "../src/board/parseBoard";
import { stampItems } from "../src/board/stamp";
import { isItemType, type BoardItem, type BoardLink } from "../src/board/types";
import type { Attrs } from "../src/board/attrs";
import { splitNote } from "../src/note/format";
import { frontBlock, readFront } from "../src/note/front";
import { isDisplay, remarkMath } from "../src/note/math";
import { type EventChange, eventOf, withEvent } from "../src/note/event";
import { convertNote } from "../src/note/convert";
import { type JoinChange, joinOf, nameKey, type ProjectChange, projectOf, withJoin, withProject } from "../src/note/project";
import { type SeriesChange, withSeries } from "../src/note/repeat";
import { withRemind } from "../src/note/remind";
import { type Kept, withKept } from "../src/note/kept";
import { tagsOf, withTags, type TagChange } from "../src/note/tags";
import { kindOfFront } from "../src/note/kind";
import { adoptedBy, kindNow, turnInto, type TurnKind } from "../src/note/turn";
import { type RelationChange, withRelations } from "../src/note/relations";
import { type TaskChange, taskChangeFor, taskOf, withKeys, withTask } from "../src/note/task";
import { logOf, withLogEntry } from "../src/note/log";
import { applyQuizOps } from "../src/quiz/ops";
import { parseQuiz, pinned } from "../src/quiz/parse";
import { refsInBoard, refsInMarkdown, type Ref } from "../src/refs/extract";
import { applyTableOps } from "../src/table/ops";
import { parseTable, type Tab } from "../src/table/parse";
import { readCell, tableDiagnostics } from "../src/table/values";
import { withTitle } from "../server/frontmatter";
import { frontId } from "../server/ids";

export type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
export type Obj = { [k: string]: Json };

/* -- the result model -------------------------------------------------------------------------- */

/** An object with every `undefined` left out, which JSON has no word for. */
export function defined(o: Record<string, unknown>): Obj {
  return JSON.parse(JSON.stringify(o)) as Obj;
}

/** An attribute list as ordered pairs: order is part of it, and a JS object would lose it. */
export const pairs = (a: Attrs): Json => a.order.map((k) => [k, a.map[k] as Json]);

/** A diagnostic as the model has it: no message, which is for a person and is not part of the format. */
interface Said {
  line: number;
  col?: number;
  code: string;
  severity: string;
  question?: string;
  tab?: string;
}

/** Severity in the model's one spelling; order by position, then code — the order is not the format's. */
export function diagnostics(list: readonly Said[]): Json {
  return list
    .map((d) =>
      defined({
        line: d.line,
        col: d.col,
        code: d.code,
        severity: d.severity === "warn" ? "warning" : d.severity,
        question: d.question,
        tab: d.tab,
      }),
    )
    .sort(
      (a, b) =>
        (a.line as number) - (b.line as number) ||
        ((a.col as number) ?? 0) - ((b.col as number) ?? 0) ||
        String(a.code).localeCompare(String(b.code)),
    );
}

/* -- board ------------------------------------------------------------------------------------- */

const ITEM_FIELDS = [
  "x",
  "y",
  "w",
  "h",
  "title",
  "subtitle",
  "hue",
  "group",
  "dir",
  "frame",
  "aspect",
  "layout",
  "as",
  "src",
] as const;

function boardItem(it: BoardItem, prose: boolean): Obj {
  const typed: Record<string, unknown> = {};
  for (const k of ITEM_FIELDS) typed[k] = it[k];
  return defined({
    id: it.id,
    type: it.type,
    prose,
    line: it.line,
    attrs: pairs(it.attrs),
    body: it.body,
    page: it.page,
    note: it.note,
    hidden: it.hidden,
    ...typed,
  });
}

const boardLink = (l: BoardLink): Obj =>
  defined({
    id: l.id,
    fence: l.fence,
    from: l.from,
    to: l.to,
    dash: l.dash,
    head: l.head,
    tail: l.tail,
    label: l.label,
    label2: l.label2,
    hue: l.hue,
    quiet: l.quiet,
    via: l.via,
    text: l.text,
    loose: l.loose,
    line: l.line,
  });

export function readBoard(text: string): Obj {
  const board = parseBoard("case", text);
  const prose = new Set(
    locateItems(text, isItemType)
      .items.filter((l) => l.prose)
      .map((l) => l.id),
  );
  return defined({
    title: board.title ?? null,
    pages: board.pages,
    flow: board.flow,
    items: board.items.map((it) => boardItem(it, prose.has(it.id))),
    links: board.links.map(boardLink),
    diagnostics: diagnostics(board.errors),
  });
}

export interface BoardEdit {
  ops?: PatchOp[];
  title?: string;
}

/** A board write as the local server makes one: the ops, then every item's id stamped (`/patch`). */
export function writeBoard(text: string, edit: BoardEdit): string | null {
  if (edit.title !== undefined) return withTitle(text, edit.title, "board");
  const done = applyPatch(text, edit.ops ?? []);
  return done.ok ? stampItems(done.text) : null;
}

/* -- note -------------------------------------------------------------------------------------- */

const mathParser = unified().use(remarkParse).use(remarkGfm).use(remarkMath);

/** Every equation in a body, in document order: its TeX, whether it is drawn as display, and whether it is a block. */
function equations(md: string): Json {
  const out: Obj[] = [];
  const walk = (n: Nodes) => {
    if (n.type === "inlineMath") out.push({ tex: n.value, display: isDisplay(n), block: false });
    else if (n.type === "math") out.push({ tex: n.value, display: true, block: true });
    if ("children" in n) for (const c of n.children as Nodes[]) walk(c);
  };
  walk(mathParser.parse(md) as Root);
  return out;
}

export const refList = (refs: readonly Ref[]): Json => refs.map((r) => defined({ ...r }));

export function readNote(text: string): Obj {
  const split = splitNote(text);
  const front = frontBlock(text);
  return defined({
    bom: text.startsWith("﻿"),
    frontmatter: front ? front[1]! : null,
    body: split.body,
    title: split.title ?? null,
    id: frontId(text),
    kind: kindOfFront(readFront(text)) ?? null,
    task: taskOf(text) ?? null,
    /* A task's log (#717): left out when the note is no task or has no section. */
    log: taskOf(text) ? logOf(text) : undefined,
    project: projectOf(text) ?? null,
    /* The project a note is in (#719): only when it names one, so the cases before it stand. */
    joins: joinOf(text),
    event: eventOf(text) ?? null,
    tags: tagsOf(text),
    refs: refList(refsInMarkdown(text.slice(front?.[0].length ?? 0))),
    math: equations(split.body),
  });
}

export interface NoteEdit {
  frontmatter?: Record<string, string | null>;
  task?: TaskChange;
  relations?: RelationChange;
  event?: EventChange;
  series?: SeriesChange;
  remind?: string | null;
  kept?: Kept | null;
  tags?: TagChange;
  title?: string;
  project?: ProjectChange;
  join?: JoinChange;
  log?: { at: string; text: string };
  hand?: { to: string | null; at: string; text?: string };
  turn?: TurnEdit | TurnEdit[];
  adopt?: { project: string };
  upgrade?: { number?: number; project?: string; projects?: string[] };
}

/** *Turning into another kind* (#721): the kind, and what the writer reads beside the text. */
interface TurnEdit {
  to: TurnKind;
  number?: number;
  now: string;
  zone?: string;
  weekStart?: number;
}

/**
 * Each turn of a list in order: a list is how a round trip is one case. Refused when one would not
 * read as the kind it asked for — a frontmatter YAML cannot read (#815) — which is the check
 * `server/routes/turn.ts` makes before it writes.
 */
const turned = (text: string, edits: TurnEdit | TurnEdit[]): string | null =>
  (Array.isArray(edits) ? edits : [edits]).reduce<string | null>((t, e) => {
    if (t === null) return null;
    const out = turnInto(t, e.to, { number: e.number, now: Date.parse(e.now), zone: e.zone, weekStart: e.weekStart ?? 1 });
    return kindNow(out) === e.to ? out : null;
  }, text);

/** A task handed to an agent, or back to the person (#733): refused when it cannot be. */
function handed(text: string, { to, at, text: line }: NonNullable<NoteEdit["hand"]>): string | null {
  return (to === null ? handedBack(text, { at, text: line }) : handedTo(text, to, { at, text: line })) ?? null;
}

export function writeNote(text: string, edit: NoteEdit): string | null {
  if (edit.frontmatter) return withKeys(text, edit.frontmatter, Object.keys(edit.frontmatter));
  /* The task writer: the page's, the server's and every agent's, with making a task's Inbox (#716). */
  if (edit.task) return withTask(text, taskChangeFor(text, edit.task));
  /* A task's `parent:` and `blocked-by:` (#718). */
  if (edit.relations) return withRelations(text, edit.relations);
  /* The event writer: the page's, the server's and every agent's, with making an event's kind (#735). */
  if (edit.event) return withEvent(text, edit.event);
  /* A series' three lines (#736). */
  if (edit.series) return withSeries(text, edit.series);
  /* The reminder's writer, its own line after the event's (#737). */
  if (edit.remind !== undefined) return withRemind(text, edit.remind);
  /* The two lines an event kept from another calendar names it by (#739). */
  if (edit.kept !== undefined) return withKept(text, edit.kept);
  if (edit.tags) return withTags(text, edit.tags);
  if (edit.project) return withProject(text, edit.project);
  if (edit.join) return withJoin(text, edit.join);
  if (edit.title !== undefined) return withTitle(text, edit.title, "note");
  /* One line at the end of a task's log (#717): only a task keeps one, and an empty line is none. */
  if (edit.log) return taskOf(text) ? (withLogEntry(text, edit.log) ?? null) : null;
  if (edit.hand) return handed(text, edit.hand);
  if (edit.turn) return turned(text, edit.turn);
  if (edit.adopt) return adoptedBy(text, edit.adopt.project);
  /* The lines written before v0.2, made the new ones (#722): refused when there is nothing to write. */
  if (edit.upgrade) return convertNote(text, { ...edit.upgrade, projects: new Set((edit.upgrade.projects ?? []).map(nameKey)) });
  return null;
}

/* -- quiz -------------------------------------------------------------------------------------- */

export function readQuiz(text: string): Obj {
  const quiz = parseQuiz(text);
  return defined({
    frontmatter: quiz.front || null,
    description: quiz.description,
    shuffle: quiz.shuffle,
    questions: quiz.questions.map((q) =>
      defined({
        id: q.id,
        prompt: q.prompt,
        body: q.body,
        options: q.options.map((o) => ({ text: o.text, correct: o.correct, pin: o.pin, pinned: pinned(o), line: o.line })),
        why: q.why,
        open: q.open,
        card: q.card,
        multiFlag: q.multiFlag,
        multi: q.multi,
        stray: q.stray,
        line: q.line,
      }),
    ),
    diagnostics: diagnostics(quiz.diagnostics),
  });
}

export const writeQuiz = (text: string, edit: { ops: unknown[] }): string | null => {
  const done = applyQuizOps(text, edit.ops);
  return done.ok ? done.text : null;
};

/* -- table ------------------------------------------------------------------------------------- */

function readTab(tab: Tab): Obj {
  return defined({
    id: tab.id,
    name: tab.name,
    sortText: tab.sortText,
    sort: tab.sort,
    filterText: tab.filterText,
    filter: tab.filter,
    extra: pairs(tab.extra),
    line: tab.line,
    columns: tab.columns.map((c) =>
      defined({ id: c.id, name: c.name, type: c.type, options: c.options, w: c.w, extra: pairs(c.extra) }),
    ),
    rows: tab.rows.map((r) =>
      defined({
        id: r.id,
        h: r.h,
        cells: r.cells,
        values: tab.columns.map(
          (c, i) => readCell(c.type, r.cells[i] ?? "", c.type === "select" ? c.options : undefined) as Json,
        ),
        extra: pairs(r.extra),
        line: r.line,
      }),
    ),
  });
}

export function readTable(text: string): Obj {
  const table = parseTable(text);
  return defined({
    frontmatter: table.front || null,
    description: table.description,
    tabs: table.tabs.map(readTab),
    diagnostics: diagnostics(tableDiagnostics(table)),
  });
}

export const writeTable = (text: string, edit: { ops: unknown[] }): string | null => {
  const done = applyTableOps(text, edit.ops);
  return done.ok ? done.text : null;
};

/* -- references -------------------------------------------------------------------------------- */

export function readRefs(text: string, file: string): Obj {
  if (file.endsWith(".board.md")) return { refs: refList(refsInBoard(text)) };
  return { refs: refList(refsInMarkdown(text.slice(frontBlock(text)?.[0].length ?? 0))) };
}
