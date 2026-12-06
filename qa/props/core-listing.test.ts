/**
 * J-BOARDS · J-SYNC — the Rust core lists what the TypeScript lists (PR22, #838), to the byte
 * (`docs/architecture/core.md`, *Equal to the byte*), on random file trees:
 *  C1 `walk` from the root and from a folder, and every folder's `scanDir`, are equal;
 *  C2 `Lister.list` — every document's stat and frontmatter — is equal, and equal again after the
 *     vault moved (a file rewritten, touched, deleted, one added): the core keeps stamps of its own.
 *
 * `test/server/core-listing.test.ts` holds the two to each other on fixtures somebody thought of; this
 * file draws the names and the trees nobody did — odd names, case, Unicode, CRLF and a byte-order mark,
 * a text that is not a note, sizes from nothing to 70 kB, a time to the millisecond, links, folders in
 * folders — and holds them to the same bar.
 *
 * It runs only where the binding is built (`npm run core:build`, which needs `cargo`): the unit job has
 * none, and the file is then skipped, with the reason in its name. CI's `core` job runs it with
 * `ANYDAG_CORE=on`, where a missing binding is a failure rather than a skip.
 */
import "../../test/server/sqlite-shim";

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import fc from "fast-check";
import { afterAll, afterEach, describe, expect, it } from "vitest";

import { core, coreBinary, useCore } from "../../server/core";
import { Lister, scanDir, walk } from "../../server/listing";
import { LIMIT, runs } from "../runs";

const BINARY = path.resolve(__dirname, "../../core/dist", coreBinary());
const built = fs.existsSync(BINARY);
const required = process.env.ANYDAG_CORE === "on";
const TYPES: ReadonlySet<string> = new Set(["pdf", "png"]);

/** `f` run on the TypeScript and then on the core, each with its own state. */
function both<T>(f: () => T): { ts: T; rust: T } {
  useCore(null);
  const ts = f();
  useCore(BINARY);
  expect(core(), `${BINARY} did not load`).not.toBeNull();
  return { ts, rust: f() };
}

/** Equal to the byte as JSON (which is what crosses the wire), and as values. */
function same<T>({ ts, rust }: { ts: T; rust: T }, what: string, tree: string): void {
  expect(JSON.stringify(rust), `${what} differs, on:\n${tree}`).toBe(JSON.stringify(ts));
  expect(rust).toEqual(ts);
}

/* ---------------------------------------------------------------------------------- the trees */

const STEMS = [
  "a",
  "B",
  "plan",
  "Plan",
  "PLAN",
  "ünï",
  "Écoles",
  "日本",
  "😀smile",
  "～wave",
  "ΟΔΟΣ",
  "with space",
  "dots.in.name",
  "2024",
  "10",
  "x-y_z",
  "😀",
  "A",
  "é",
];
const SUFFIXES = [
  ".md",
  ".MD",
  ".note.md",
  ".board.md",
  ".BOARD.MD",
  ".quiz.md",
  ".table.md",
  ".md.md",
  ".pdf",
  ".PNG",
  ".txt",
  "",
  ".board",
  ".mdx",
];
/** What the walk refuses or hides: never listed, never entered. */
const REFUSED = [
  ".hidden.md",
  ".dot.md",
  "con.md",
  "LPT1.board.md",
  "trail .md",
  "dots..md",
  "a:b.md",
  "a.sync-conflict-20260101.md",
  "b.icloud",
];
const FOLDERS = ["work", "deep", "Zz", "日本", "😀", "with space", "attachments", "2024", "10", "empty"];
/** Folders the walk never enters. */
const SHUT = [".hidden", "node_modules", "pics.assets", "Aux"];

const NOTE = "---\ntitle: Onboarding\ntags: [a, b]\n---\n# Onboarding\n\nA paragraph.\n";
const TEXTS = [
  "",
  "just text, no frontmatter\n",
  NOTE,
  NOTE.replace(/\n/g, "\r\n"),
  `﻿${NOTE}`,
  "---\ntitle: Mixed\r\ntags: [a, b]\n---\r\nbody\n",
  "---\ntitle: Task\nstatus: in-progress\npriority: high\ndue: 2026-01-02\n---\n- [ ] one\n- [x] two\n",
  "---\nstart: 2026-10-12T09:00\nend: 2026-10-12T10:00\n---\n# Event\n",
  "---\nproject: active\nhue: coral\n---\n# Project\n",
  "---\ntitle: [unclosed\n---\n",
  "---\nA sentence, not YAML.\n---\nbody\n",
  "---\n---\n# After an empty block\n",
  "---\ntitle: Drill\n---\n\n## One? {#q1}\n- [x] y\n- [ ] n\n\n## Two?\n- [ ] y\n- [x] n\n",
  "## One? {#q1}\n- [x] y\n- [ ] n\n",
  "---\ntitle: Deals\n---\n\n## Deals {#deals}\n\n| Name {#name} |\n| --- |\n| Acme {#racme} |\n",
  "---\ntitle: t\nid: b0ard0001\n---\n\n```md {#one}\nhi\n```\n",
  `---\ntitle: Large\n---\n${"a line of text that is long enough to matter\n".repeat(1700)}`,
  "﻿just text behind a mark\n",
  "\r\n\r\n---\ntitle: Late\n---\n",
];
const MTIMES = [undefined, 0, 1_000_000_000.123, 1_700_000_000, 1_700_000_000.999, 1_700_000_001, 2_000_000_000.5, 4_102_444_800];

interface Entry {
  dir: string[];
  name: string;
  /** A text from `TEXTS`, or `null` for a file of bytes (an attachment) or a link. */
  text: number | null;
  mtime: number | undefined;
  link: "none" | "file" | "folder";
}

const entry: fc.Arbitrary<Entry> = fc.record({
  dir: fc.array(
    fc.oneof({ weight: 12, arbitrary: fc.constantFrom(...FOLDERS) }, { weight: 1, arbitrary: fc.constantFrom(...SHUT) }),
    { maxLength: 3 },
  ),
  name: fc.oneof(
    { weight: 8, arbitrary: fc.tuple(fc.constantFrom(...STEMS), fc.constantFrom(...SUFFIXES)).map(([a, b]) => a + b) },
    { weight: 1, arbitrary: fc.constantFrom(...REFUSED) },
  ),
  text: fc.option(fc.integer({ min: 0, max: TEXTS.length - 1 }), { nil: null }),
  mtime: fc.constantFrom(...MTIMES),
  link: fc.constantFrom("none", "none", "none", "none", "file", "folder"),
});

/** Up to forty files: enough for folders in folders, names that differ only by case, and a few that are listed. */
const trees = fc.array(entry, { minLength: 4, maxLength: 40, size: "max" });

/** A move of the vault between two listings. */
type Move = { what: "rewrite" | "touch" | "delete"; at: number; text: number } | { what: "add"; at: number; text: number };
const move: fc.Arbitrary<Move> = fc.record({
  what: fc.constantFrom("rewrite", "touch", "delete", "add"),
  at: fc.nat(1000),
  text: fc.integer({ min: 0, max: TEXTS.length - 1 }),
});

const made: string[] = [];
afterEach(() => {
  for (const p of made.splice(0)) fs.rmSync(p, { recursive: true, force: true });
});
afterAll(() => useCore(undefined));

/** One entry written to `abs`: its file's path when it is one, or `null` for a link or a name that is taken. */
function put(outside: string, e: Entry, abs: string): { file: string | null } | null {
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  if (e.link !== "none") {
    if (fs.lstatSync(abs, { throwIfNoEntry: false })) return null;
    fs.symlinkSync(e.link === "file" ? path.join(outside, "secret.md") : outside, abs);
    return { file: null };
  }
  if (fs.existsSync(abs)) return null;
  fs.writeFileSync(abs, e.text === null ? Buffer.from("%PDF-1.4\n% an attachment\n") : TEXTS[e.text]!);
  if (e.mtime !== undefined) fs.utimesSync(abs, e.mtime, e.mtime);
  return { file: abs };
}

/** What an entry was written as, for the message of a failure. */
const saidOf = (e: Entry): string =>
  [
    e.link === "none" ? "" : `${e.link} link `,
    [...e.dir, e.name].join("/"),
    e.text === null ? " (bytes)" : e.text === 0 ? " (empty)" : "",
    e.mtime === undefined ? "" : ` @${e.mtime}`,
  ].join("");

/** The tree on disk, and what it was written as (for the message of a failure). */
function grow(entries: Entry[]): { root: string; files: string[]; tree: string } {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "anydag-core-prop-"));
  made.push(base);
  const root = path.join(base, "vault");
  const outside = path.join(base, "outside");
  fs.mkdirSync(root);
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(outside, "secret.md"), "---\ntitle: Secret\n---\n");
  const files: string[] = [];
  const said: string[] = [];
  for (const e of entries) {
    try {
      const done = put(outside, e, path.join(root, ...e.dir, e.name));
      if (!done) continue;
      if (done.file) files.push(done.file);
      said.push(saidOf(e));
    } catch {
      /* A name the file system refuses, or one that is a folder already: both sides see the same disk. */
    }
  }
  return { root, files, tree: said.join("\n") };
}

/** Move the vault between two listings: the same moves, whatever side lists next. */
function shake(root: string, files: string[], moves: Move[]): void {
  for (const m of moves) {
    const target = files.length ? files[m.at % files.length]! : undefined;
    if (m.what === "add") {
      fs.mkdirSync(path.join(root, "added"), { recursive: true });
      fs.writeFileSync(path.join(root, "added", `n${m.at}.md`), TEXTS[m.text]!);
    } else if (target && fs.existsSync(target)) {
      if (m.what === "rewrite") fs.writeFileSync(target, TEXTS[m.text]!);
      else if (m.what === "touch")
        fs.utimesSync(target, new Date(Date.now() + 5_000 + m.at), new Date(Date.now() + 5_000 + m.at));
      else fs.rmSync(target);
    }
  }
}

/* ------------------------------------------------------------------------------ the properties */

/* Skipped with its reason in the name where the binding is not built; a failure where `ANYDAG_CORE=on` says it must be. */
const where = built || required ? "" : " — skipped: no core/dist binding here (`npm run core:build` needs cargo)";

describe.skipIf(!built && !required)(`the core's listing is the TypeScript's on random trees${where}`, () => {
  it("has the binding it was asked to", () => {
    expect(built, `${BINARY} — run \`npm run core:build\``).toBe(true);
  });

  it(
    "C1 walks the same documents, folders and marks, and scans every folder the same",
    () => {
      fc.assert(
        fc.property(trees, fc.constantFrom("", "work", "deep", "日本", "no-such-folder"), (entries, from) => {
          const { root, tree } = grow(entries);
          same(
            both(() => walk(root, TYPES)),
            "walk from the root",
            tree,
          );
          same(
            both(() => walk(root, TYPES, from)),
            `walk from ${JSON.stringify(from)}`,
            tree,
          );
          useCore(null);
          const { folders } = walk(root, TYPES);
          for (const rel of ["", ...folders])
            same(
              both(() => scanDir(root, rel, TYPES)),
              `scan of ${JSON.stringify(rel)}`,
              tree,
            );
        }),
        /* A share of 0.2: a case writes up to forty files and walks them four ways — a few
           milliseconds — so the gate runs 20 and the nightly 2,000. */
        { numRuns: runs(0.2) },
      );
    },
    LIMIT,
  );

  it(
    "C2 lists the same stats and frontmatter, and again after the vault moved",
    () => {
      fc.assert(
        fc.property(trees, fc.array(move, { maxLength: 6 }), (entries, moves) => {
          const { root, files, tree } = grow(entries);
          const ts = new Lister(root);
          const rust = new Lister(root);
          const round = (n: string) => {
            useCore(null);
            const a = ts.list(TYPES);
            useCore(BINARY);
            expect(core(), `${BINARY} did not load`).not.toBeNull();
            const b = rust.list(TYPES);
            same({ ts: a, rust: b }, `listing ${n}`, tree);
          };
          round("the first time");
          shake(root, files, moves);
          round("after the vault moved");
          round("again, nothing having moved");
        }),
        { numRuns: runs(0.2) },
      );
    },
    LIMIT,
  );
});
