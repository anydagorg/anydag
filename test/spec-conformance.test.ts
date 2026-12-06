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
import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { canonical } from "../src/board/eol";
import { type NoteEvent } from "../src/note/event";
import { occurrences } from "../src/note/series";
import {
  keptViewsOf,
  putView,
  renameViewIn,
  retagViews,
  retitleViewProjects,
  viewFields,
  viewSpecOf,
} from "../src/note/keptview";
import { weekDays, weekHolding, weekOf } from "../src/note/week";
import { resolveWiki, type WikiCandidate } from "../src/refs/wikilinks";
import { frontId, validId } from "../server/ids";
import { classify, refusal } from "../server/names";
import { DEFAULT_TYPES } from "../server/uploads";
import {
  type Json,
  type Obj,
  readBoard,
  readNote,
  readQuiz,
  readRefs,
  readTable,
  writeBoard,
  writeNote,
  writeQuiz,
  writeTable,
} from "./spec-model";

const ROOT = path.resolve(__dirname, "../spec/conformance");
const UPDATE = process.env.SPEC_UPDATE === "1";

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
