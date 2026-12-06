// @vitest-environment jsdom
/**
 * J-NOTES — the note editor's promise (docs/architecture/notes.md): **BlockNote never writes a byte of
 * a note; only the block a person touched is rewritten.** Held over generated bodies, through the
 * real BlockNote schema run headless (`@blocknote/server-util`), as test/note-markdown.test.ts does
 * for its fixed corpus:
 *  N1 opened and saved untouched, a body is the same bytes;
 *  N2 one paragraph retyped changes that paragraph's bytes and no other;
 *  N3 two writers who changed different lines of a note both keep their change (`merge3`).
 */
import { ServerBlockNoteEditor } from "@blocknote/server-util";
import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { load, type NoteBlock, save, settle } from "../../src/note/markdown";
import { merge3 } from "../../src/note/merge";
import { noteSchema } from "../../src/note/schema";
import { LIMIT, runs } from "../runs";

const server = ServerBlockNoteEditor.create({ schema: noteSchema });
const editor = server.editor;
const hold = (blocks: NoteBlock[]): Promise<NoteBlock[]> =>
  server._withDOM(async () => {
    editor.replaceBlocks(editor.document, (blocks.length ? blocks : [{ type: "paragraph" }]) as never);
    return JSON.parse(JSON.stringify(editor.document)) as NoteBlock[];
  });

const BLOCKS = [
  "A paragraph with **bold**, _em_ and `code`.",
  "Ünïcödé 日本語 🎉 text.",
  "# Heading one",
  "### Heading three",
  "- one\n- two\n  - nested",
  "* star list\n* second",
  "1. first\n2. second",
  "- [ ] open box\n- [x] done box",
  "> a quote\n> on two lines",
  "> [!note] A callout\n> with text",
  "```ts\nconst a = 1;\n```",
  "$$\nx^2\n$$",
  "Inline $e = mc^2$ math.",
  "| a | b |\n| --- | --- |\n| 1 | 2 |",
  "---",
  "[[Wiki link]] and [[Other|alias]] and #31.",
  "A line with a hard break  \nand the next.",
  "<div>raw html</div>",
  "![image](pic.png)",
  "Footnote[^1].\n\n[^1]: The note.",
  "Text with trailing spaces   ",
  "A paragraph ^anchor-1",
  "\ttabbed text",
];
const sep = fc.constantFrom("\n\n", "\n\n\n", "\n");
const body = fc
  .tuple(
    fc.array(fc.tuple(fc.constantFrom(...BLOCKS), sep), { minLength: 1, maxLength: 7 }),
    fc.constantFrom("", "\n", "\n\n"),
    fc.boolean(),
  )
  .map(([parts, end, bom]) => (bom ? "﻿" : "") + parts.map(([b, s], i) => (i ? s : "") + b).join("") + end);

function parted(gap: string): string {
  if (/\n[ \t]*\r?\n/.test(gap)) return gap;
  return gap.endsWith("\n") ? `${gap}\n` : `${gap}\n\n`;
}

async function opened(md: string) {
  const { blocks, loaded } = load(md);
  const doc = await hold(blocks);
  return { loaded: settle(loaded, doc), doc };
}

describe("note body", () => {
  it(
    "N1 opened and saved untouched is the same bytes",
    async () => {
      await fc.assert(
        fc.asyncProperty(body, async (md) => {
          const { loaded, doc } = await opened(md);
          expect(save(loaded, doc)).toBe(md);
        }),
        { numRuns: runs() },
      );
    },
    LIMIT,
  );

  it(
    "N2 retyping one paragraph rewrites that paragraph only",
    async () => {
      await fc.assert(
        fc.asyncProperty(body, fc.nat(), async (md, pick) => {
          const { loaded, doc } = await opened(md);
          /* A unit that is one plain paragraph: its source is exactly that paragraph's bytes. */
          const plain = loaded.units.filter(
            (u) => u.ids.length === 1 && doc.find((b) => b.id === u.ids[0])?.type === "paragraph",
          );
          fc.pre(plain.length > 0);
          const unit = plain[pick % plain.length]!;
          const edited = doc.map((b) =>
            b.id === unit.ids[0] ? { ...b, content: [{ type: "text" as const, text: "EDITED", styles: {} }] } : b,
          );
          /* The gaps either side of a rewritten block gain a blank line when they have none (`parted`, by design). */
          const at = loaded.units.indexOf(unit);
          const gapAt = (u: (typeof loaded.units)[number], k: number) =>
            k === 0 ? u.gap : k === at || k === at + 1 ? parted(k === at ? u.gap.replace(/[ \t]+$/, "") : u.gap) : u.gap;
          const expected = loaded.units.map((u, k) => gapAt(u, k) + (u === unit ? "EDITED" : u.source)).join("") + loaded.tail;
          expect(save(loaded, edited)).toBe(expected);
        }),
        { numRuns: runs() },
      );
    },
    LIMIT,
  );

  it(
    "N3 two writers on different lines both keep their change",
    () => {
      const lines = fc.array(fc.constantFrom("alpha", "beta", "gamma", "", "- item", "# H", "delta"), {
        minLength: 4,
        maxLength: 20,
      });
      fc.assert(
        fc.property(lines, fc.nat(), fc.nat(), (base, i, j) => {
          const a = i % base.length;
          const b = j % base.length;
          fc.pre(Math.abs(a - b) >= 3);
          const ours = base.map((l, k) => (k === a ? "OURS" : l));
          const theirs = base.map((l, k) => (k === b ? "THEIRS" : l));
          const both = base.map((l, k) => (k === a ? "OURS" : k === b ? "THEIRS" : l));
          expect(merge3(base.join("\n"), ours.join("\n"), theirs.join("\n"))).toBe(both.join("\n"));
        }),
        { numRuns: runs() },
      );
    },
    LIMIT,
  );
});
