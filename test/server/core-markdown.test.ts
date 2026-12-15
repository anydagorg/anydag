/**
 * The Rust core reads a note's Markdown as remark does (#1183): `/index`'s references and `/corpus`'s
 * units of every text, read by the core where `server/markdown.ts` lets it and by remark everywhere,
 * held equal to the byte — on the repository's own Markdown (technical notes: code, tables, math,
 * HTML, links of every kind), on generated notes, and on the texts each comrak patch
 * (`core/vendor/comrak/PATCHES.md`) and each guard exists for. `qa/props/markdown-core.test.ts`
 * draws the texts nobody wrote.
 *
 * Needs the binding built (`npm run core:build`); without it this file is skipped, except under
 * `ANYDAG_CORE=on`, which is how CI's `core` job runs it, where a missing binding is a failure — and
 * where alone the repository's Markdown is compared, which takes half a minute.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import fc from "fast-check";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { core, coreBinary, useCore } from "../../server/core";
import { candidatesOf, guarded, notesOf } from "../../server/markdown";
import { indexTexts } from "../../src/refs/extract";
import { corpusTexts } from "../../src/search/corpus";
import { noteText } from "../../qa/props/gen";

const ROOT = path.resolve(__dirname, "../..");
const BINARY = path.resolve(ROOT, "core/dist", coreBinary());
const built = fs.existsSync(BINARY);
const required = process.env.ANYDAG_CORE === "on";

/** Every text both ways, compared per key, so a failure names the text. */
function same(texts: Record<string, string>): void {
  const index = [indexTexts(texts), indexTexts(texts, candidatesOf())];
  const corpus = [corpusTexts(texts), corpusTexts(texts, notesOf())];
  for (const key of Object.keys(texts)) {
    expect(JSON.stringify(index[1]![key]), `/index differs on ${key}`).toBe(JSON.stringify(index[0]![key]));
    expect(JSON.stringify(corpus[1]![key]), `/corpus differs on ${key}`).toBe(JSON.stringify(corpus[0]![key]));
  }
}

/** Whether the core's answer for a note is the one used, for both questions. */
function readByCore(md: string): { refs: boolean; blocks: boolean } {
  return { refs: candidatesOf()!([md])[0] !== null, blocks: notesOf()!([md])[0] !== null };
}

/** The repository's own Markdown, keyed as `Store.texts` keys it: what a technical vault holds. */
function repository(): Record<string, string> {
  const files = execFileSync("git", ["ls-files", "*.md"], { cwd: ROOT, encoding: "utf8" }).split("\n").filter(Boolean);
  const texts: Record<string, string> = {};
  for (const f of files) {
    const text = fs.readFileSync(path.join(ROOT, f), "utf8");
    /* The generated references are the size of a vault each, and say nothing the rest do not. */
    if (text.length > 120_000) continue;
    texts[/\.(board|quiz|table)\.md$/.test(f) ? f : f.replace(/\.md$/, ".note.md")] = text;
  }
  return texts;
}

/** Texts a comrak patch exists for: read by the core, and the same as remark's. */
const PATCHED = {
  "an excess cell": "| a |\n|---|\n| b | [x](dag:k3f9x2m1qa) |",
  "a short row": "| a | b |\n|---|---|\n| c |",
  "an unclosed backtick run": "x `` y `z` w `q` [[w]]",
  "a refused numeric reference": "a&#31;b &#0; &#xD800; &#65535; [[w]]",
  "an emoji after emphasis": "*(x)*🎉 and *(x)*! [[w]]",
  "a code span across lines": "a `x\ny ^b1\nz` c ^c1",
};

/** Texts a guard, or the core's decline, exists for: sent to remark. */
const GUARDED = {
  "a $$ fence with more on its line": "$$ x\ny\n$$",
  "dollars of two lengths": "$x$ and $$y$$",
  "a dollar against a backtick": "$`$`$ ^a1",
  "emphasis against a dollar": "*$x$*",
  "a lone tilde and a double": "~a ~~b~~",
  "a link literal into a backtick": "https://x.y/`z`",
  "a delimiter row under one": "Text\n|---|:-:|\n|---|:-:|",
  "a wikilink with a bar in a table": "| [[a|b]] |\n|---|\n| c |",
  "indented code then a numbered item": "\tx\n\n2) second",
  "two lines of indented code then a numbered item": "    $\n    code [[x]]\n2) second",
  "a bare list marker": "- one\n-\n- three",
  "a link reference definition": "[r]: dag:k3f9x2m1qa\n[x][r]",
  "a footnote": "Text[^1]\n\n[^1]: note",
  "an email starting with an underscore": "_a@b.co x_",
  "a link literal into a reference": "https://x.y/z[[Plan]]",
  "an email into a task": "a@b.co#31",
  "an escape before emphasis": "*\\**x y",
  "an underscore against an asterisk": "_*x y**",
  "an HTML block": "- [ ] open #7\n</b>\n[[y]]",
  "an HTML comment": "a <!-- b --> [[c]]",
  "code across an indented line": "`> \n ^a1\nmore` text",
};

/** Texts that look like a guard's but whose trigger is inside code: read by the core. */
const INSIDE_CODE = {
  "a dollar in a code span": "Match `^\\d+$` and `$HOME` [[w]]",
  "an underscore-star in a code span": "The `ES_*` codes and `anydag_*` [[w]]",
  "a footnote-like class in code": "A regular expression `[^\\d]` [[w]]",
  "dollars in a fence": "```sh\necho $$ $1 ~~ ~\n- \n```\n\n[[w]]",
  "HTML in a fence": "```html\n<div>\n<!-- x -->\n```\n\n[[w]]",
};

const where = built || required ? "" : " — skipped: no core/dist binding here (`npm run core:build` needs cargo)";

describe.skipIf(!built && !required)(`the core reads Markdown as remark does${where}`, () => {
  beforeAll(() => useCore(BINARY));
  afterAll(() => useCore(undefined));

  it("has the binding it was asked to, with the Markdown slice", () => {
    expect(core()?.markdownRefs, `${BINARY} has no markdownRefs`).toBeTypeOf("function");
    expect(core()?.markdownBlocks, `${BINARY} has no markdownBlocks`).toBeTypeOf("function");
  });

  /* Half a minute of remark: CI's `core` job runs it, a commit's hook does not. */
  it.runIf(required)(
    "answers the same on the repository's Markdown, and reads most of it",
    () => {
      const texts = repository();
      expect(Object.keys(texts).length).toBeGreaterThan(300);
      same(texts);
      const notes = Object.entries(texts).filter(([k]) => k.endsWith(".note.md"));
      const read = notesOf()!(notes.map(([, t]) => t)).filter(Boolean).length;
      expect(read / notes.length, "the share of notes the core reads").toBeGreaterThan(0.9);
    },
    120_000,
  );

  it("answers the same on generated notes", () => {
    const notes = fc.sample(noteText, { numRuns: 400, seed: 1183 });
    same(Object.fromEntries(notes.map(([t], i) => [`gen/${i}.note.md`, t])));
  }, 60_000);

  it("reads each text a patch exists for, as remark does", () => {
    same(Object.fromEntries(Object.entries(PATCHED).map(([k, t]) => [`${k}.note.md`, t])));
    for (const [what, md] of Object.entries(PATCHED)) expect(readByCore(md), what).toEqual({ refs: true, blocks: true });
  });

  it("sends each text a guard exists for to remark", () => {
    same(Object.fromEntries(Object.entries(GUARDED).map(([k, t]) => [`${k}.note.md`, t])));
    for (const [what, md] of Object.entries(GUARDED)) expect(readByCore(md), what).toEqual({ refs: false, blocks: false });
  });

  it("reads a text whose guard's trigger is inside code", () => {
    same(Object.fromEntries(Object.entries(INSIDE_CODE).map(([k, t]) => [`${k}.note.md`, t])));
    for (const [what, md] of Object.entries(INSIDE_CODE)) {
      expect(guarded(md), `${what} would be guarded without the core's code`).toBe(true);
      expect(readByCore(md), what).toEqual({ refs: true, blocks: true });
    }
  });

  it("reads quizzes and tables, frontmatter and CRLF the same", () => {
    same({
      "q.quiz.md": "---\ntitle: Drill\n---\n\n## One? [x](dag:k3f9x2m1qa) {#q1}\n- [x] y [[a]]\n- [ ] n\n",
      "t.table.md":
        "---\ntitle: Deals\n---\n\n## Deals {#deals}\n\n| Name {#name} |\n| --- |\n| [Acme](dag:k3f9x2m1qa) {#racme} |\n",
      "crlf.note.md": "---\r\ntitle: Windows\r\n---\r\n# H ^h1\r\n\r\n- a [[b]]\r\n- c `d`\r\n",
      "bom.note.md": "﻿# Marked ^m1\n\n#12 and [[x]]\n",
    });
  });
});
