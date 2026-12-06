/**
 * The file-format spec's conformance suite (`spec/conformance/`), held to the parsers it describes.
 *
 * The suite is files and JSON and nothing else, so that a second implementation — the Rust core
 * (#640), another tool — can run it without a line of TypeScript. This file is the TypeScript
 * implementation's runner: it reads every case, runs the parser or writer the spec names, turns the
 * answer into the result model `spec/conformance/README.md` defines, and compares. The projection
 * is the only thing here a second runner has to write again; the parsers are the code under test.
 *
 * `SPEC_UPDATE=1 npx vitest run test/spec-conformance.test.ts` writes what the parsers answer over
 * each case's expected file instead of comparing. It is how a case is made, never how a failure is
 * fixed: a changed expected file is a change to the format, and is read and reviewed as one.
 */
import { handedBack, handedTo } from "../src/note/handoff";
import fs from "node:fs";
import path from "node:path";

import type { Nodes, Root } from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { describe, expect, it } from "vitest";

import { canonical } from "../src/board/eol";
import { applyPatch, type PatchOp } from "../src/board/patch";
import { locateItems } from "../src/board/locate";
import { parseBoard } from "../src/board/parseBoard";
import { stampItems } from "../src/board/stamp";
import { isItemType, type BoardItem, type BoardLink } from "../src/board/types";
import type { Attrs } from "../src/board/attrs";
import { splitNote } from "../src/note/format";
import { frontBlock, readFront } from "../src/note/front";
import { isDisplay, remarkMath } from "../src/note/math";
import { type EventChange, eventOf, type NoteEvent, withEvent } from "../src/note/event";
import { convertNote } from "../src/note/convert";
import { type JoinChange, joinOf, nameKey, type ProjectChange, projectOf, withJoin, withProject } from "../src/note/project";
import { type SeriesChange, withSeries } from "../src/note/repeat";
import { occurrences } from "../src/note/series";
import { withRemind } from "../src/note/remind";
import {
  keptViewsOf,
  putView,
  renameViewIn,
  retagViews,
  retitleViewProjects,
  viewFields,
  viewSpecOf,
} from "../src/note/keptview";
import { type Kept, withKept } from "../src/note/kept";
import { tagsOf, withTags, type TagChange } from "../src/note/tags";
import { kindOfFront } from "../src/note/kind";
import { adoptedBy, kindNow, turnInto, type TurnKind } from "../src/note/turn";
import { type RelationChange, withRelations } from "../src/note/relations";
import { type TaskChange, taskChangeFor, taskOf, withKeys, withTask } from "../src/note/task";
import { weekDays, weekHolding, weekOf } from "../src/note/week";
import { logOf, withLogEntry } from "../src/note/log";
import { applyQuizOps } from "../src/quiz/ops";
import { parseQuiz, pinned } from "../src/quiz/parse";
import { refsInBoard, refsInMarkdown, type Ref } from "../src/refs/extract";
import { resolveWiki, type WikiCandidate } from "../src/refs/wikilinks";
import { applyTableOps } from "../src/table/ops";
import { parseTable, type Tab } from "../src/table/parse";
import { readCell, tableDiagnostics } from "../src/table/values";
import { withTitle } from "../server/frontmatter";
import { frontId, validId } from "../server/ids";
import { classify, refusal } from "../server/names";
import { DEFAULT_TYPES } from "../server/uploads";

const ROOT = path.resolve(__dirname, "../spec/conformance");
const UPDATE = process.env.SPEC_UPDATE === "1";

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
type Obj = { [k: string]: Json };

/* -- the result model -------------------------------------------------------------------------- */

/** An object with every `undefined` left out, which JSON has no word for. */
function defined(o: Record<string, unknown>): Obj {
  return JSON.parse(JSON.stringify(o)) as Obj;
}

/** An attribute list as ordered pairs: order is part of it, and a JS object would lose it. */
const pairs = (a: Attrs): Json => a.order.map((k) => [k, a.map[k] as Json]);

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
function diagnostics(list: readonly Said[]): Json {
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
    loose: l.loose,
    line: l.line,
  });

function readBoard(text: string): Obj {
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

interface BoardEdit {
  ops?: PatchOp[];
  title?: string;
}

/** A board write as the local server makes one: the ops, then every item's id stamped (`/patch`). */
function writeBoard(text: string, edit: BoardEdit): string | null {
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

const refList = (refs: readonly Ref[]): Json => refs.map((r) => defined({ ...r }));

function readNote(text: string): Obj {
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

interface NoteEdit {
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

function writeNote(text: string, edit: NoteEdit): string | null {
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

function readQuiz(text: string): Obj {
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

const writeQuiz = (text: string, edit: { ops: unknown[] }): string | null => {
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

function readTable(text: string): Obj {
  const table = parseTable(text);
  return defined({
    frontmatter: table.front || null,
    description: table.description,
    tabs: table.tabs.map(readTab),
    diagnostics: diagnostics(tableDiagnostics(table)),
  });
}

const writeTable = (text: string, edit: { ops: unknown[] }): string | null => {
  const done = applyTableOps(text, edit.ops);
  return done.ok ? done.text : null;
};

/* -- references -------------------------------------------------------------------------------- */

function readRefs(text: string, file: string): Obj {
  if (file.endsWith(".board.md")) return { refs: refList(refsInBoard(text)) };
  return { refs: refList(refsInMarkdown(text.slice(frontBlock(text)?.[0].length ?? 0))) };
}

/* -- the cases --------------------------------------------------------------------------------- */

const dirs = (at: string): string[] =>
  fs.existsSync(at)
    ? fs
        .readdirSync(at, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
        .sort()
    : [];

const fileIn = (dir: string, stem: string): string | undefined => fs.readdirSync(dir).find((f) => f.startsWith(`${stem}.`));
const readJson = <T>(file: string): T => JSON.parse(fs.readFileSync(file, "utf8")) as T;
const writeJson = (file: string, value: unknown): void => fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);

/** One reading case: `input.<ext>` and `expected.json`, whose `about` is the case's and kept. */
function readCase(dir: string, read: (text: string, file: string) => Obj): void {
  const input = fileIn(dir, "input")!;
  const text = fs.readFileSync(path.join(dir, input), "utf8");
  const file = path.join(dir, "expected.json");
  const had = fs.existsSync(file) ? readJson<Obj>(file) : {};
  const actual = { about: had.about ?? "", ...read(text, input) };
  if (UPDATE) writeJson(file, actual);
  else expect(actual).toEqual(had);
}

/**
 * One writing case: `input.<ext>`, `edit.json`, and either `output.<ext>` — the bytes a writer
 * leaves — or `expected.json` saying `{"refused": true}`: nothing is written.
 */
function writeCase(dir: string, write: (text: string, edit: never) => string | null): void {
  const input = fileIn(dir, "input")!;
  const ext = input.slice("input".length);
  const text = fs.readFileSync(path.join(dir, input), "utf8");
  const edit = readJson<Obj>(path.join(dir, "edit.json"));
  /* The store writes every document in its canonical form, LF and no mark (`VaultStore.write`, #649):
     the last step of every write, after the edit and the stamp. */
  const written = write(text, edit as never);
  const out = written === null ? null : canonical(written);
  const outFile = path.join(dir, `output${ext}`);
  const refusedFile = path.join(dir, "expected.json");
  if (UPDATE) {
    if (out === null) writeJson(refusedFile, { refused: true });
    else fs.writeFileSync(outFile, out);
    return;
  }
  if (fs.existsSync(refusedFile)) expect(out).toBeNull();
  else expect(out).toBe(fs.readFileSync(outFile, "utf8"));
}

const KINDS = {
  board: { read: readBoard, write: writeBoard },
  note: { read: readNote, write: writeNote },
  quiz: { read: readQuiz, write: writeQuiz },
  table: { read: readTable, write: writeTable },
  references: { read: readRefs, write: undefined },
} as const;

for (const [kind, run] of Object.entries(KINDS)) {
  describe(`spec conformance: ${kind}`, () => {
    for (const name of dirs(path.join(ROOT, kind, "read")))
      it(`reads ${name}`, () => readCase(path.join(ROOT, kind, "read", name), run.read));
    if (run.write)
      for (const name of dirs(path.join(ROOT, kind, "write")))
        it(`writes ${name}`, () => writeCase(path.join(ROOT, kind, "write", name), run.write as never));
  });
}

/* -- the JSON-only cases ----------------------------------------------------------------------- */

/** A list of cases in one JSON file: `input` names what each is given, `answer` what each answers. */
function jsonCases(file: string, key: string, answer: (c: Obj) => Json): void {
  const at = path.join(ROOT, file);
  const doc = readJson<Obj>(at);
  const cases = doc[key] as Obj[];
  if (UPDATE) {
    for (const c of cases) c.expected = answer(c);
    writeJson(at, doc);
    return;
  }
  for (const c of cases) expect({ ...c, expected: answer(c) }).toEqual(c);
}

/** A kept views file's object after one change, as `vault/views.json`'s `write` cases say it. */
function viewsAfter(before: Obj, change: Obj): Json {
  const raw = structuredClone(before) as Record<string, unknown>;
  const [kind, to] = Object.entries(change)[0] as [string, Record<string, string> & { view: unknown }];
  if (kind === "keep") putView(raw, to.id!, to.name!, viewSpecOf(to.view));
  else if (kind === "rename") renameViewIn(raw, to.id!, to.name!);
  else if (kind === "project") retitleViewProjects(raw, to.from!, to.to!);
  else if (kind === "tag") retagViews(raw, to.from!, to.to!);
  else throw new Error(`no change called ${kind}`);
  return raw as Json;
}

describe("spec conformance: vault", () => {
  /* The attachment extensions are the file's own, so a runner in another language needs no list but
     the cases'; that they are the app's default set is this side's check. */
  const types = readJson<Obj>(path.join(ROOT, "vault/paths.json")).types as string[];
  it("lists the default attachment extensions", () => expect([...types].sort()).toEqual([...DEFAULT_TYPES].sort()));
  it("classifies paths", () =>
    jsonCases("vault/paths.json", "cases", (c) => {
      const got = classify(c.path as string, new Set(types));
      return got ? { kind: got.kind, name: got.name } : null;
    }));
  it("refuses names", () => jsonCases("vault/names.json", "cases", (c) => refusal(c.name as string) !== null));
  it("reads document ids", () => jsonCases("vault/ids.json", "front", (c) => frontId(c.text as string)));
  it("checks id shapes", () => jsonCases("vault/ids.json", "valid", (c) => validId(c.value)));
  it("reads kept views (#731)", () =>
    jsonCases("vault/views.json", "read", (c) =>
      keptViewsOf(c.text as string).map(({ id, name, view }) => ({ id, name, view: viewFields(view) as Json })),
    ));
  it("writes kept views (#731)", () =>
    jsonCases("vault/views.json", "write", (c) => viewsAfter(c.before as Obj, c.change as Obj)));
});

describe("spec conformance: a task's week (#720)", () => {
  it("reads week labels", () => jsonCases("note/weeks.json", "labels", (c) => weekOf(c.value) ?? null));
  it("says the days a week holds", () =>
    jsonCases("note/weeks.json", "days", (c) => weekDays(c.week as string, c.weekStart as number)));
  it("finds the week that holds a day", () =>
    jsonCases("note/weeks.json", "holding", (c) => weekHolding(c.day as string, c.weekStart as number)));
});

describe("spec conformance: a series' occurrences", () => {
  it("works out every case's", () =>
    jsonCases(
      "note/occurrences.json",
      "cases",
      (c) =>
        occurrences(c.event as unknown as NoteEvent, c.first as string, c.last as string, c.zone as string) as unknown as Json,
    ));
});

describe("spec conformance: wikilink resolution", () => {
  it("resolves every target", () => {
    const at = path.join(ROOT, "references/resolve.json");
    const doc = readJson<{ docs: WikiCandidate[]; cases: Obj[] }>(at);
    const answer = (c: Obj): Json => resolveWiki(c.target as string, doc.docs)?.name ?? null;
    if (UPDATE) {
      for (const c of doc.cases) c.expected = answer(c);
      writeJson(at, doc);
      return;
    }
    for (const c of doc.cases) expect({ ...c, expected: answer(c) }).toEqual(c);
  });
});
