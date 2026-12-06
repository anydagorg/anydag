/**
 * J-FILES — undo and the trash give back what was there (P2, #836, PR17).
 *  PR17a N ops, then N undos as the page makes them (`src/edit/history.ts` and a put of the version it
 *        names) give the original bytes — in their canonical form, which is what the store writes —
 *        and each undo gives the file the op before it left;
 *  PR17b a document trashed and restored is at its path again, with its bytes, its id and, for a task,
 *        its number; so is a folder with everything in it.
 */
import fs from "node:fs";
import path from "node:path";

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { canonical } from "../../src/board/eol";
import { History } from "../../src/edit/history";
import { sha1 } from "../../server/vault";
import { boardOp, quizOps, type Seed, tableOps } from "../props/ops";
import { docText, vault } from "../props/vault-gen";
import { finding } from "../finding";
import { LIMIT, runs } from "../runs";
import { type Raw, type Server, serving } from "./harness";

const open = serving();

interface Held {
  text: string;
  base: string;
}

const seed = fc.tuple(fc.nat({ max: 50 }), fc.nat({ max: 50 }), fc.nat({ max: 999 }));
const kind = fc.constantFrom("board", "table", "quiz") as fc.Arbitrary<"board" | "table" | "quiz">;

/** One op of the seed on the document, as the page makes it: the route's answer, or `null` when the document has no such op. */
async function apply(s: Server, k: "board" | "table" | "quiz", held: Held, sd: Seed): Promise<Raw | null> {
  if (k === "board")
    return s.raw(`/__board/patch?name=Doc`, { method: "POST", body: { ops: [boardOp(held.text, sd)], base: held.base } });
  const ops = k === "table" ? tableOps(held.text, sd) : quizOps(held.text, sd);
  return ops ? s.raw(`/__board/${k}`, { method: "POST", body: { name: "Doc", ops, base: held.base } }) : null;
}

/** Redone the way the page redoes: each entry's text put over what is there, `times` times. */
async function redoAll(s: Server, history: History, at: string, times: number, read: () => Promise<Held>): Promise<void> {
  for (let i = 0; i < times; i++) {
    const now = await read();
    const forth = history.redo(now.base);
    expect(forth, `redo ${i + 1} of ${times} was refused`).not.toBeNull();
    const put = await s.raw(`/__board/put?${at}`, { method: "POST", body: { text: forth, base: now.base } });
    expect(put.status, put.text).toBe(200);
  }
}

interface Ran {
  /** The text each op that changed the file started from, in order. */
  versions: string[];
  /** The file after the last op that changed it. */
  last: Held;
}

/** The seeds as ops on the document, each pushed on the history the way the page pushes an edit. */
async function runOps(
  s: Server,
  k: "board" | "table" | "quiz",
  history: History,
  seeds: Seed[],
  read: () => Promise<Held>,
): Promise<Ran> {
  const versions: string[] = [];
  let held = await read();
  let last = held;
  for (const sd of seeds) {
    const before = held;
    const answer = await apply(s, k, held, sd);
    if (!answer || answer.status !== 200) continue;
    held = answer.json as Held;
    /* An op that changed nothing is no entry: `History.push` ignores it, and so does the page. */
    if (held.base === before.base) continue;
    history.push(before, held);
    versions.push(before.text);
    last = held;
  }
  return { versions, last };
}

/** Undone the way the page undoes: the version the entry names is put over what is there, each undo giving the file before its op. */
async function undoAll(s: Server, history: History, at: string, versions: string[], read: () => Promise<Held>): Promise<void> {
  for (let i = versions.length - 1; i >= 0; i--) {
    const now = await read();
    const back = history.undo(now.base);
    expect(back, `undo ${i + 1} of ${versions.length} was refused`).not.toBeNull();
    const put = await s.raw(`/__board/put?${at}`, { method: "POST", body: { text: back, base: now.base } });
    expect(put.status, put.text).toBe(200);
    expect((put.json as Held).text, `undo ${i + 1} gives the file as it was before op ${i + 1}`).toBe(canonical(versions[i]!));
  }
}

describe("N ops then N undos (PR17a)", () => {
  it(
    "give the original bytes, one version at a time",
    async () => {
      await fc.assert(
        fc.asyncProperty(
          kind.chain((k) => docText(k).map((text) => [k, text] as const)),
          fc.array(seed, { minLength: 1, maxLength: 6 }),
          async ([k, text0], seeds) => {
            const file = `Doc${k === "board" ? ".board" : `.${k}`}.md`;
            const s = await open([{ path: file, bytes: Buffer.from(text0, "utf8") }]);
            const at = `name=Doc&kind=${k}`;
            const read = async (): Promise<Held> => (await s.raw(`/__board/get?${at}`)).json as Held;
            const history = new History();
            const original = (await read()).text;
            const { versions, last } = await runOps(s, k, history, seeds as Seed[], read);
            await undoAll(s, history, at, versions, read);
            /* Nothing written is nothing changed: a file no op touched is still the bytes it was opened as. */
            const expected = versions.length ? canonical(original) : original;
            expect((await read()).text).toBe(expected);
            expect(fs.readFileSync(path.join(s.env.root, file), "utf8")).toBe(expected);
            /* And redone, the same way, to where it ended. F-30: an original that was not canonical (a mark, CRLF)
               is put back as its canonical form, which is not the version its redo entry expects — held below. */
            if (original === canonical(original)) await redoAll(s, history, at, versions.length, read);
            if (original === canonical(original)) expect((await read()).text, "redone to where the ops left it").toBe(last.text);
          },
        ),
        { numRuns: runs(0.3) },
      );
    },
    LIMIT,
  );
});

describe("trash then restore (PR17b)", () => {
  it(
    "puts a document back at its path with its bytes, its id and its number",
    async () => {
      await fc.assert(
        fc.asyncProperty(vault(5), fc.nat({ max: 20 }), async (v, pick) => {
          const s = await open(v.files);
          const d = v.docs[pick % v.docs.length]!;
          const abs = path.join(s.env.root, ...d.path.split("/"));
          const bytes = fs.readFileSync(abs);
          const listing = async () =>
            (await s.raw("/__board/list")).json as { ids: Record<string, string>; tasks: Record<string, { number: number }> };
          const before = await listing();
          const gone = await s.raw("/__board/delete", { method: "POST", body: { name: d.name, kind: d.kind } });
          expect(gone.status, gone.text).toBe(200);
          expect(fs.existsSync(abs), `${d.path} is still where it was`).toBe(false);
          const entry = (gone.json as { trash: { id: string } }).trash;
          const back = await s.raw("/__board/trash/restore", { method: "POST", body: { id: entry.id } });
          expect(back.status, back.text).toBe(200);
          expect((back.json as { name: string }).name, "restored under the name it had").toBe(d.name);
          expect(fs.readFileSync(abs).equals(bytes), `${d.path} has the bytes it had`).toBe(true);
          const after = await listing();
          /* An id that was in the file is the file's; one it never had was never written, and is not promised. */
          if (d.id) expect(after.ids[d.name], `${d.name} has the id it had`).toBe(before.ids[d.name]);
          expect(after.tasks[d.name]?.number, `${d.name} has the number it had`).toBe(before.tasks[d.name]?.number);
        }),
        { numRuns: runs(0.2) },
      );
    },
    LIMIT,
  );

  it(
    "puts a folder back with everything in it",
    async () => {
      await fc.assert(
        fc.asyncProperty(vault(6), async (v) => {
          const s = await open(v.files);
          const inside = v.files.filter((f) => f.path.startsWith("Notes/") && !f.path.includes(".DS_Store"));
          fc.pre(inside.length > 0);
          const hash = (rel: string) => sha1(fs.readFileSync(path.join(s.env.root, ...rel.split("/"))));
          const before = new Map(inside.map((f) => [f.path, hash(f.path)]));
          const ids = ((await s.raw("/__board/list")).json as { ids: Record<string, string> }).ids;
          const gone = await s.raw("/__board/rmdir", { method: "POST", body: { name: "Notes", recursive: true } });
          expect(gone.status, gone.text).toBe(200);
          const entry = (gone.json as { trash: { id: string } }).trash;
          const back = await s.raw("/__board/trash/restore", { method: "POST", body: { id: entry.id } });
          expect(back.status, back.text).toBe(200);
          for (const [rel, h] of before) expect(hash(rel), `${rel} has the bytes it had`).toBe(h);
          const after = ((await s.raw("/__board/list")).json as { ids: Record<string, string> }).ids;
          for (const d of v.docs)
            if (d.id && d.path.startsWith("Notes/")) expect(after[d.name], `${d.name} has the id it had`).toBe(ids[d.name]);
        }),
        { numRuns: runs(0.15) },
      );
    },
    LIMIT,
  );
});

/* -- findings ---------------------------------------------------------------------------------- */

finding("F-30", 899, "a redo follows an undo on a file Windows or Obsidian wrote (CRLF, a mark)", async () => {
  const text = "\uFEFF---\r\ntitle: Kept\r\n---\r\n\r\n```md {#a x=1 y=1}\r\nA\r\n```\r\n";
  const s = await open([{ path: "Doc.board.md", bytes: Buffer.from(text, "utf8") }]);
  const read = async (): Promise<Held> => (await s.raw("/__board/get?name=Doc&kind=board")).json as Held;
  const history = new History();
  const before = await read();
  const edited = await s.raw("/__board/patch?name=Doc", {
    method: "POST",
    body: { ops: [{ id: "a", body: "changed" }], base: before.base },
  });
  expect(edited.status, edited.text).toBe(200);
  const after = edited.json as Held;
  history.push(before, after);
  /* Undo as the page does: the version it kept is put back over the file. */
  const back = history.undo(after.base);
  const put = await s.raw("/__board/put?name=Doc&kind=board", { method: "POST", body: { text: back, base: after.base } });
  expect(put.status, put.text).toBe(200);
  const now = await read();
  /* The store wrote the canonical form of what it was given, so the file is at a version the entry never saw. */
  expect(history.redo(now.base), "the redo of the edit just undone").not.toBeNull();
});
