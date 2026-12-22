/**
 * J-NOTES · J-SEARCH — the Rust core reads a note's Markdown as remark does (PR25, #1183), where
 * `server/markdown.ts` lets it read at all (`docs/architecture/core.md`, *The Markdown slice*):
 *  M1 `/index`'s references of any Markdown text are the same, read by the core or by remark;
 *  M2 `/corpus`'s units of any note are the same, read by the core or by remark.
 *
 * `test/server/core-markdown.test.ts` holds the two to each other on real vaults and the texts each
 * patch and guard exists for; this file draws the texts nobody wrote on purpose — Markdown's
 * delimiters, half-closed, run together and nested, with references, wikilinks, tasks and anchors
 * among them — which is how every guard was found. A counterexample is a new guard or a new patch
 * (`core/vendor/comrak/PATCHES.md`), never a looser comparison.
 *
 * It runs only where the binding is built (`npm run core:build`, which needs `cargo`); CI's `core`
 * job runs it with `ANYDAG_CORE=on`, where a missing binding is a failure rather than a skip.
 */
import fs from "node:fs";
import path from "node:path";

import fc from "fast-check";
import { afterAll, describe, expect, it } from "vitest";

import { core, coreBinary, useCore } from "../../server/core";
import { candidatesOf, guarded, notesOf } from "../../server/markdown";
import { indexTexts } from "../../src/refs/extract";
import { corpusTexts } from "../../src/search/corpus";
import { LIMIT, runs } from "../runs";

const BINARY = path.resolve(__dirname, "../../core/dist", coreBinary());
const built = fs.existsSync(BINARY);
const required = process.env.ANYDAG_CORE === "on";

/** Pieces of inline Markdown, the delimiters on their own as often as the constructs they make. */
const PIECES = [
  ..."$$$$*_`[]()!<>|~#^\\&",
  "$x$",
  "$ x$",
  "$x $",
  "$5",
  "\\$",
  "\\\\",
  "$a\\$b$",
  "$`x`$",
  "`$`",
  "**",
  "~~",
  "``",
  "$[x](dag:k3f9x2m1qa)$",
  "$[[w]]$",
  "[[w]]",
  "[[Plan|the plan]]",
  "[[Plan#Goals]]",
  "![[pic.png]]",
  "#4",
  "#31",
  "[x](dag:k3f9x2m1qa)",
  "[x *y*](dag:k3f9x2m1qa#^a1)",
  "![i](dag:abcdefghij)",
  "![a *b*](dag:abcdefghij)",
  "[![i](dag:abcdefghij)](dag:k3f9x2m1qa)",
  "<dag:k3f9x2m1qa>",
  "<b>",
  "</b>",
  "&#36;",
  "&amp;",
  "&#31;",
  "a",
  "word",
  "x y",
  " ",
  "  ",
  "\t",
  "\n",
  "\n\n",
  "> ",
  "- ",
  "1. ",
  "    ",
  "http://a.b/",
  "https://x.y/z",
  "www.a.b",
  "a@b.co",
  "| a |",
  "\\|",
  "😀",
  "日本",
  "Ünï",
  " ^a1",
];

/** Whole lines a note is made of. */
const LINES = [
  "# A heading",
  "## Plan ^goals",
  "A paragraph with **bold**, _em_, `code` and [[Plan]].",
  "Done in #12, see [the board](dag:k3f9x2m1qa).",
  "- one",
  "- [ ] open #7",
  "- [x] done [[Ship]]",
  "  - nested ^n1",
  "  continued `x",
  "   past the indent` ^p2",
  "\tafter a tab $y",
  "> > quoted `z ^q3",
  "1. first",
  "2) second",
  "> a quote [[Q]]",
  "> > deeper",
  "```",
  "```ts",
  "const a = `[[no]]`;",
  "~~~",
  "$$",
  "x^2 + [[y]]",
  "| a | b |",
  "|---|:-:|",
  "| [[c]] | ![d](dag:abcdefghij) |",
  "| only |",
  "***",
  "Setext",
  "===",
  "---",
  "    indented code [[x]]",
  "<div>",
  "</div>",
  "Ünïcödé 日本語 🎉 [x](dag:k3f9x2m1qa) ^u1",
  "",
];

const inline = fc.array(fc.constantFrom(...PIECES), { minLength: 1, maxLength: 24 }).map((p) => p.join(""));
const lines = fc.array(fc.oneof(fc.constantFrom(...LINES), inline), { minLength: 1, maxLength: 16 }).map((l) => l.join("\n"));
const texts = fc.array(fc.oneof(inline, lines), { minLength: 1, maxLength: 8 });

/** The texts as a vault's notes, keyed the way `Store.texts` keys them. */
const vault = (mds: string[]) => Object.fromEntries(mds.map((md, i) => [`n${i}.note.md`, md]));

function expectSame(fast: Record<string, unknown>, slow: Record<string, unknown>, mds: string[]): void {
  mds.forEach((md, i) => {
    const key = `n${i}.note.md`;
    expect(JSON.stringify(fast[key]), `differs on ${JSON.stringify(md)}`).toBe(JSON.stringify(slow[key]));
  });
}

const where = built || required ? "" : " — skipped: no core/dist binding here (`npm run core:build` needs cargo)";

describe.skipIf(!built && !required)(`the core reads Markdown as remark does${where}`, () => {
  afterAll(() => useCore(undefined));

  it("has the binding it was asked to, with the Markdown slice", () => {
    useCore(BINARY);
    expect(core()?.markdownRefs, `${BINARY} has no markdownRefs`).toBeTypeOf("function");
    expect(core()?.markdownBlocks, `${BINARY} has no markdownBlocks`).toBeTypeOf("function");
  });

  it(
    "M1: the same references",
    () => {
      useCore(BINARY);
      const read = candidatesOf();
      fc.assert(
        fc.property(texts, (mds) => {
          expectSame(indexTexts(vault(mds), read), indexTexts(vault(mds)), mds);
        }),
        { numRuns: runs() },
      );
    },
    LIMIT,
  );

  it(
    "M2: the same search units",
    () => {
      useCore(BINARY);
      const read = notesOf();
      fc.assert(
        fc.property(texts, (mds) => {
          expectSame(corpusTexts(vault(mds), read), corpusTexts(vault(mds)), mds);
        }),
        { numRuns: runs() },
      );
    },
    LIMIT,
  );

  it("sends to the core most of what it draws, or the property says little", () => {
    const sample = fc.sample(texts, { numRuns: 200, seed: 1 }).flat();
    expect(sample.filter((md) => !guarded(md)).length / sample.length).toBeGreaterThan(0.3);
  });
});
