/**
 * Each text's frontmatter read once (#655): `frontOf` and `indexTexts` find the block and parse its
 * YAML once and hand it to every reader, where each reader used to find and parse it again. The
 * answers must not move by a byte, so they are held here to **the readers as they were before** —
 * copied below, each finding its own block and parsing it itself — over texts that reach every
 * reader and every way a frontmatter can be odd: CRLF, a byte-order mark, none, blank, broken YAML,
 * duplicate keys, a block that is two rules, a template's `{{…}}`.
 */
import "./sqlite-shim";
import fs from "node:fs";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";

import { eventOf, isDay, type NoteEvent, whenOf } from "../../src/note/event";
import { frontBlock, readFront } from "../../src/note/front";
import {
  DEFAULT_PROJECT_STATE,
  type Joined,
  joinOf,
  milestonesOf,
  type Project,
  projectOf,
  projectStateOf,
} from "../../src/note/project";
import { QUIET } from "../../src/note/quiet";
import { tagsOf } from "../../src/note/tags";
import { kindOf } from "../../src/note/kind";
import {
  DEFAULT_STATE,
  dueOf,
  indexedTask,
  numberOf,
  priorityOf,
  stateOf,
  type Task,
  taskFactsOf,
  taskOf,
  whoOf,
} from "../../src/note/task";
import { parseQuiz } from "../../src/quiz/parse";
import { indexTexts, refsInBoard, refsInMarkdown, titleOf } from "../../src/refs/extract";
import { createApp } from "../../server/app";
import { Session } from "../../server/context";
import { frontId } from "../../server/ids";
import { frontOf } from "../../server/listing";
import { classify, leafOf, type TextKind } from "../../server/names";
import { makeEnv, sweepTemps, write, type Env } from "./helpers";

/* -- the readers before #655, each finding and parsing the block itself ---------------------- */

const BLOCK = /^﻿?---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;
const KEY_LINE = /^[\p{L}\p{N}_][\p{L}\p{N}_.-]*[ \t]*:(?:[ \t]|$)/u;

function oldIsFront(inner: string): boolean {
  if (inner.trim() === "") return true;
  let data: unknown;
  try {
    data = parseYaml(inner, QUIET);
  } catch {
    const first = inner.split(/\r?\n/).find((l) => l.trim() !== "" && !/^\s*#/.test(l));
    return first !== undefined && KEY_LINE.test(first);
  }
  return data !== null && typeof data === "object" && !Array.isArray(data);
}

function oldFrontBlock(text: string): RegExpExecArray | null {
  const m = BLOCK.exec(text);
  return m && oldIsFront(m[1]!) ? m : null;
}

/** The block's YAML as each reader read it: its own parse, `"threw"` when it threw. */
function oldData(text: string): unknown {
  const m = oldFrontBlock(text);
  if (!m) return "none";
  try {
    return parseYaml(m[1]!, QUIET);
  } catch {
    return "threw";
  }
}

function oldTitleOf(text: string): string | undefined {
  const m = oldFrontBlock(text);
  if (!m) return undefined;
  try {
    const data = parseYaml(m[1]!, QUIET) as { title?: unknown } | null;
    return typeof data?.title === "string" && data.title.trim() ? data.title.trim() : undefined;
  } catch {
    return undefined;
  }
}

function oldTaskOf(text: string): Task | undefined {
  const data = oldData(text);
  if (data === "none" || data === "threw") return undefined;
  if (!data || typeof data !== "object" || Array.isArray(data)) return undefined;
  const fields = data as Record<string, unknown>;
  if (kindOf(fields.kind) !== "task") return undefined;
  const state = stateOf(fields.state) ?? DEFAULT_STATE;
  const number = numberOf(fields.number);
  const due = dueOf(fields.due);
  const start = dueOf(fields.start);
  const priority = priorityOf(fields.priority);
  const who = whoOf(fields.who);
  return {
    state,
    ...(number ? { number } : {}),
    ...(priority ? { priority } : {}),
    ...(due ? { due } : {}),
    ...(start ? { start } : {}),
    ...(who ? { who } : {}),
  };
}

/* `taskFactsOf`, `tagsOf` and `frontId` read the block's lines and never its YAML: given the same
   block, which `sameBlock` holds every text to, they are what they were. */
function oldIndexedTask(text: string, changed?: number | null): Task | undefined {
  const task = oldTaskOf(text);
  if (!task) return undefined;
  return { ...task, ...taskFactsOf(text), ...(changed ? { changed: Math.round(changed) } : {}) };
}

function oldProjectOf(text: string): Project | undefined {
  const data = oldData(text);
  if (data === "none" || data === "threw") return undefined;
  if (!data || typeof data !== "object" || Array.isArray(data)) return undefined;
  const fields = data as Record<string, unknown>;
  if (kindOf(fields.kind) !== "project") return undefined;
  const state = projectStateOf(fields.state) ?? DEFAULT_PROJECT_STATE;
  const target = dueOf(fields.target);
  const milestones = milestonesOf(fields.milestones);
  return { state, ...(target ? { target } : {}), ...(milestones.length ? { milestones } : {}) };
}

function oldJoinOf(text: string): Joined | undefined {
  const data = oldData(text);
  if (data === "none" || data === "threw") return undefined;
  if (!data || typeof data !== "object" || Array.isArray(data)) return undefined;
  const fields = data as Record<string, unknown>;
  if (kindOf(fields.kind) === "project") return undefined;
  const name = (raw: unknown) => (typeof raw === "string" && raw.trim() ? raw.trim() : undefined);
  const project = name(fields.project);
  if (!project) return undefined;
  const milestone = name(fields.milestone);
  return milestone ? { project, milestone } : { project };
}

function oldEventOf(text: string): NoteEvent | undefined {
  const data = oldData(text);
  if (data === "none" || data === "threw") return undefined;
  if (!data || typeof data !== "object" || Array.isArray(data)) return undefined;
  const fields = data as { kind?: unknown; start?: unknown; end?: unknown };
  if (kindOf(fields.kind) === "task" || kindOf(fields.kind) === "project") return undefined;
  const start = whenOf(fields.start);
  if (!start) return undefined;
  const end = whenOf(fields.end);
  return end && isDay(end) === isDay(start) ? { start, end } : { start };
}

function oldFrontOf(kind: TextKind, text: string, stamp: string, changed: number | null = null) {
  let asks: (string | null)[] | undefined;
  if (kind === "quiz") {
    try {
      asks = parseQuiz(text).questions.map((q) => q.id ?? null);
    } catch {
      asks = [];
    }
  }
  const tags = tagsOf(text);
  return {
    stamp,
    id: frontId(text),
    title: oldTitleOf(text),
    task: kind === "note" ? oldIndexedTask(text, changed) : undefined,
    project: kind === "note" ? oldProjectOf(text) : undefined,
    joins: kind === "note" ? oldJoinOf(text) : undefined,
    event: kind === "note" ? oldEventOf(text) : undefined,
    tags: tags.length ? tags : undefined,
    asks,
  };
}

function oldIndexed(key: string, text: string) {
  const note = key.endsWith(".note.md");
  const quiz = key.endsWith(".quiz.md");
  const markdown = note || quiz || key.endsWith(".table.md");
  const task = note ? oldTaskOf(text) : undefined;
  const project = note ? oldProjectOf(text) : undefined;
  const joins = note ? oldJoinOf(text) : undefined;
  const event = note ? oldEventOf(text) : undefined;
  const tags = tagsOf(text);
  const refs = markdown ? refsInMarkdown(text.slice(oldFrontBlock(text)?.[0].length ?? 0)) : refsInBoard(text);
  return {
    title: oldTitleOf(text),
    ...(task ? { task } : {}),
    ...(project ? { project } : {}),
    ...(joins ? { joins } : {}),
    ...(event ? { event } : {}),
    ...(tags.length ? { tags } : {}),
    ...(quiz ? { questions: parseQuiz(text).questions.length } : {}),
    refs,
  };
}

const oldIndexTexts = (texts: Record<string, string>) =>
  Object.fromEntries(Object.entries(texts).map(([key, text]) => [key, oldIndexed(key, text)]));

/* -- the texts ------------------------------------------------------------------------------- */

const BODY = "# Heading\n\n- [x] one\n- [ ] two\n\n```\n- [ ] in a fence\n```\n\nSee [it](dag:k3f9x2m1qa) and [[Plan]].\n";

/** Every reader, and every odd frontmatter, as a note's text; each is also read as every other kind. */
const TEXTS: Record<string, string> = {
  "id-and-title": "---\ntitle: Ship it\nid: k3f9x2m1qa\n---\n" + BODY,
  "id-quoted": "---\nid: 'k3f9x2m1qa'\ntitle: \"  Spaced  \"\n---\n" + BODY,
  "id-foreign": "---\nid: 202301011200\ntitle: Zettel\n---\nbody\n",
  "title-blank": "---\ntitle: '   '\n---\nbody\n",
  "title-number": "---\ntitle: 42\n---\nbody\n",
  "title-folded": "---\ntitle: >\n  A folded\n  title\n---\nbody\n",
  "task-dated":
    "---\ntitle: Ship\nkind: task\nnumber: 12\nstate: todo\nwho: codex\ndue: 2026-01-02\nstart: 2025-12-30\npriority: High\n---\n" +
    BODY,
  "task-undated": "---\nkind: Task\nstate: In progress\n---\n",
  "task-no-state": "---\nkind: task\nnumber: '#4'\n---\n",
  "status-alone": "---\nstatus: todo\ndue: 2026-01-02\n---\n",
  "task-bad-dates": "---\nkind: task\nstate: to_do\ndue: 2026-02-30\nstart: 2026-01-01T09:00\npriority: P1\n---\nbody only\n",
  "task-done-items": "---\nkind: task\nstate: done\n---\n- [X] a\n1. [x] b\n2) [ ] c\n",
  "task-not": "---\nkind: chore\nstate: todo\ndue: 2026-01-02\n---\n",
  "task-blocked": "---\nkind: task\nstate: blocked\ndue: 2026-01-02\n---\n",
  "project-kind": "---\ntitle: Pricing\nkind: Project\nstate: Active\ntarget: 2026-12-01\nproject: Other\n---\nThe goal.\n",
  "project-milestones":
    "---\nkind: project\nstate: canceled\nmilestones:\n  - Beta, 2026-10-01\n  - 'Launch, day one'\n  - beta\n  - Last, 2026-02-30\n---\n",
  "project-no-state": "---\nkind: project\nstate: someday\ntarget: soon\nmilestones: Beta\n---\n",
  "project-old-line": "---\nproject: paused\nhue: '#ff0000'\n---\n",
  "project-with-start": "---\nkind: project\nstart: 2026-10-12\n---\n",
  "join-milestone": "---\nkind: task\nproject: '  Pricing '\nmilestone: Beta\n---\n",
  "join-not": "---\nproject: 42\nmilestone: Beta\n---\n",
  "event-day": "---\nstart: 2026-10-12\nend: 2026-10-14\n---\n# Launch\n",
  "event-timed": "---\nstart: 2026-10-12 09:00+0200\nend: 2026-10-12T10:30:00Z\n---\n",
  "event-mixed": "---\nstart: 2026-10-12T09:00\nend: 2026-10-14\n---\n",
  "event-with-status": "---\nstatus: todo\nstart: 2026-10-12\n---\n",
  "task-with-start": "---\nkind: task\nstart: 2026-10-12\n---\n",
  "tags-flow": "---\ntags: [Pricing, '#launch', \"q3\", 2026, pricing]\n---\n",
  "tags-block": "---\ntags:\n- a\n  - b\n- #c\n---\n",
  "tags-string": "---\ntags: one, two three #comment\ntitle: Tagged\n---\n",
  everything:
    "---\ntitle: All\nid: abcdefghjk\nkind: task\nstate: todo\ndue: 2026-03-01\nproject: active\nstart: 2026-03-01\ntags: [x, y]\n---\n" +
    BODY,
  crlf: "---\r\ntitle: Windows\r\nkind: task\r\nstate: todo\r\ndue: 2026-01-02\r\ntags: [a, b]\r\nid: k3f9x2m1qa\r\n---\r\n- [x] done\r\n- [ ] not\r\n",
  bom: "﻿---\ntitle: Notepad\nproject: done\nid: k3f9x2m1qa\n---\nbody\n",
  "bom-crlf": "﻿---\r\ntitle: Both\r\nstart: 2026-10-12\r\n---\r\n",
  "no-frontmatter": "Just a body.\n\n- [ ] a check item\n",
  empty: "",
  "blank-block": "---\n\n---\nbody\n",
  "spaces-block": "---\n   \n  \n---\nbody\n",
  "comment-block": "---\n# only a comment\n---\nbody\n",
  "two-rules": "---\nA sentence between two rules.\n---\nMore text.\n",
  "list-block": "---\n- a\n- b\n---\nbody\n",
  "scalar-block": "---\njust words\n---\nbody\n",
  "broken-key": "---\ntitle: [unclosed\nkind: task\n---\nbody\n",
  "broken-not-key": "---\n: no key\n  bad: [\n---\nbody\n",
  "duplicate-keys":
    "---\ntitle: One\ntitle: Two\nkind: task\nproject: active\nstart: 2026-10-12\ntags: [a]\nid: k3f9x2m1qa\n---\nbody\n",
  "tab-indent": "---\ntitle: Tab\n\tkind: task\n---\nbody\n",
  template: "---\ntitle: '{{title}}'\ndue: {{date}}\nkind: task\nstart: {{date}}\n---\n",
  anchors: "---\nbase: &b task\nkind: *b\ntitle: Anchored\n---\n",
  "dash-trailing": "---\ntitle: Trailing\n---   \nbody\n",
  "no-close": "---\ntitle: Never closed\nbody\n",
  quiz: "---\ntitle: Drill\nshuffle: true\n---\n\n## One? {#q1}\n- [x] y\n- [ ] n\n\n## Two?\n- [ ] y\n- [x] n\n",
  table: "---\ntitle: Deals\n---\n\n## Deals {#deals}\n\n| Name {#name} |\n| --- |\n| [Acme](dag:k3f9x2m1qa) {#racme} |\n",
  board: "---\ntitle: t\ntags: [board]\n---\n\n```md {#one}\nhi [[Plan]] [x](dag:k3f9x2m1qa)\n```\n",
};

const KINDS: readonly TextKind[] = ["board", "note", "quiz", "table"];

/** The same block found before and after, so the readers of its lines read the same lines. */
function sameBlock(text: string): void {
  const was = oldFrontBlock(text);
  const now = frontBlock(text);
  expect(now?.[0]).toBe(was?.[0]);
  expect(now?.index).toBe(was?.index);
  expect(readFront(text).block?.[0]).toBe(was?.[0]);
}

describe("a frontmatter read once", () => {
  it("finds the block it found before, for every text", () => {
    for (const text of Object.values(TEXTS)) sameBlock(text);
  });

  it("answers `frontOf` byte for byte as the readers did, every text as every kind", () => {
    for (const [name, text] of Object.entries(TEXTS))
      for (const kind of KINDS)
        for (const changed of [null, 1767225600123.4]) {
          const was = JSON.stringify(oldFrontOf(kind, text, "s", changed));
          expect(JSON.stringify(frontOf(kind, text, "s", changed)), `${name} as a ${kind}`).toBe(was);
        }
  });

  it("answers the same when one block follows another, or itself", () => {
    /* The last block's answer is kept between readers: a text after one with the same block, and
       after one with another, must each answer as alone. */
    const names = Object.keys(TEXTS);
    for (const a of names)
      for (const b of [a, ...names.slice(0, 6)]) {
        frontOf("note", TEXTS[a]!, "s");
        expect(JSON.stringify(frontOf("note", TEXTS[b]!, "s", 5))).toBe(JSON.stringify(oldFrontOf("note", TEXTS[b]!, "s", 5)));
      }
  });

  it("answers `indexTexts` byte for byte as the readers did, under every suffix", () => {
    const keyed: Record<string, string> = {};
    for (const [name, text] of Object.entries(TEXTS))
      for (const suffix of [".note.md", ".quiz.md", ".table.md", ".md"]) keyed[`${name}${suffix}`] = text;
    expect(JSON.stringify(indexTexts(keyed))).toBe(JSON.stringify(oldIndexTexts(keyed)));
  });

  it("keeps the readers' own answers to a text the same", () => {
    for (const text of Object.values(TEXTS)) {
      expect(titleOf(text)).toEqual(oldTitleOf(text));
      expect(taskOf(text)).toEqual(oldTaskOf(text));
      expect(indexedTask(text, 7)).toEqual(oldIndexedTask(text, 7));
      expect(projectOf(text)).toEqual(oldProjectOf(text));
      expect(joinOf(text)).toEqual(oldJoinOf(text));
      expect(eventOf(text)).toEqual(oldEventOf(text));
    }
  });
});

/* -- through the routes ------------------------------------------------------------------------ */

let env: Env;
beforeEach(() => {
  env = makeEnv();
});
afterEach(async () => {
  await env.cleanup();
  sweepTemps();
});

const appOf = () => createApp({ session: new Session(env.home, env.vault, "test"), token: "t", page: null });

async function ask(route: string): Promise<Record<string, unknown>> {
  const res = await appOf().request(`http://127.0.0.1${route}`, { headers: { "x-anydag-token": "t", host: "127.0.0.1" } });
  expect(res.status).toBe(200);
  return (await res.json()) as Record<string, unknown>;
}

/** Every text written as a note, and the board, quiz and table as their own kinds, ids kept unique. */
function fill(): { file: string; kind: TextKind; name: string; text: string }[] {
  const out: { file: string; kind: TextKind; name: string; text: string }[] = [];
  let n = 0;
  for (const [name, text] of Object.entries(TEXTS)) {
    /* One id per vault: a second `k3f9x2m1qa` would be given a derived one, which is the store's
       business and not the reader's. */
    const own = text.replace(/k3f9x2m1qa/g, `k3f9x2m${String(n++).padStart(3, "0")}`.slice(0, 10));
    const file =
      name === "quiz"
        ? "drill.quiz.md"
        : name === "table"
          ? "deals.table.md"
          : name === "board"
            ? "plan.board.md"
            : `notes/${name}.md`;
    write(env.root, file, own);
    const found = classify(file, new Set())!;
    out.push({ file, kind: found.kind as TextKind, name: found.name, text: own });
  }
  return out;
}

type Doc = ReturnType<typeof fill>[number];
type Listed = Record<string, Record<string, unknown>>;

const keyOf = (d: Doc): string => d.name + (d.kind === "board" ? ".md" : `.${d.kind}.md`);

/** `/__board/list`'s maps hold, for each text, what `frontOf` said of it before. */
function checkList(docs: readonly Doc[], list: Listed): void {
  for (const d of docs) {
    const mtime = fs.statSync(path.join(env.root, d.file)).mtimeMs;
    const was = oldFrontOf(d.kind, d.text, "", mtime);
    const at = `${d.name} (${d.kind})`;
    expect(list.titles![d.name], at).toBe(was.title || leafOf(d.name));
    expect(JSON.stringify(list.tasks![d.name]), at).toBe(JSON.stringify(was.task));
    expect(JSON.stringify(list.projects![d.name]), at).toBe(JSON.stringify(was.project));
    expect(JSON.stringify(list.joins![d.name]), at).toBe(JSON.stringify(was.joins));
    expect(JSON.stringify(list.events![d.name]), at).toBe(JSON.stringify(was.event));
    expect(JSON.stringify(list.tags![d.name]), at).toBe(JSON.stringify(was.tags));
    if (d.kind === "quiz") expect(list.questions![d.name]).toBe(was.asks!.length);
    if (typeof was.id === "string") expect(list.ids![d.name], at).toBe(was.id);
  }
}

/** `/__board/index` holds, for each text it lists, what `indexTexts` said of it before; how many it checked. */
function checkIndex(docs: readonly Doc[], index: Record<string, unknown>[], titles: Record<string, unknown>): number {
  const answered = new Map(index.map((x) => [`${x.kind}:${x.name}`, x]));
  const was = oldIndexTexts(Object.fromEntries(docs.map((d) => [keyOf(d), d.text])));
  let seen = 0;
  for (const d of docs) {
    const x = answered.get(`${d.kind}:${d.name}`);
    if (!x) continue; // a text with no id is not in the index until something links it
    seen++;
    const w = was[keyOf(d)]! as Record<string, unknown>;
    const at = `${d.name} (${d.kind})`;
    expect(x.title, at).toBe(w.title ?? titles[d.name] ?? leafOf(d.name));
    for (const field of ["task", "project", "joins", "event", "tags", "questions"])
      expect(JSON.stringify(x[field]), `${at}: ${field}`).toBe(JSON.stringify(w[field] ?? null));
  }
  return seen;
}

describe("`/__board/list` and `/__board/index`", () => {
  it("answer what the readers before #655 said of every text", async () => {
    const docs = fill();
    const list = (await ask("/__board/list")) as Listed;
    checkList(docs, list);
    const index = (await ask("/__board/index")).docs as Record<string, unknown>[];
    expect(checkIndex(docs, index, list.titles!)).toBe(docs.length);
  });
});
