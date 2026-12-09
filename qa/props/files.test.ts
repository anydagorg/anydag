/**
 * J-FILES / J-BOARDS — what the app writes into a person's files (P3 and P2, #836).
 *  PR12 every kind round trips: a generated file of each kind, read by the spec's runner
 *       (`test/spec-model.ts`, the one `spec/conformance/` is held to), says the same thing in its
 *       canonical form as written (LF, no mark: P3's exception, #649), reads back the same after it is
 *       written as it was read, and its writer, asked for what is already there, leaves every byte;
 *  PR13 a board edit touches only its span: one op on a generated board leaves every byte outside the
 *       item it names (and what that op is documented to reach) as it was — CRLF, mixed endings and a
 *       mark included.
 * The vault-level half of PR12 (the store's put and get) is `qa/server/files.test.ts`.
 */
import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { canonical } from "../../src/board/eol";
import { locateItems } from "../../src/board/locate";
import { applyPatch, type PatchOp } from "../../src/board/patch";
import { isItemType } from "../../src/board/types";
import { parseTable } from "../../src/table/parse";
import { stampItems } from "../../src/board/stamp";
import { type Json, readBoard, readNote, readQuiz, writeBoard, writeNote, writeQuiz, writeTable } from "../../test/spec-model";
import { LIMIT, runs } from "../runs";
import { plain, READ } from "./reading";
import { docText } from "./vault-gen";

const KINDS = ["note", "board", "quiz", "table"] as const;
type Kind = (typeof KINDS)[number];

const kind = fc.constantFrom<Kind>(...KINDS);
const file = kind.chain((k) => docText(k).map((text) => [k, text] as const));

/** A diagnostics list is ordered by line, column and code, as the spec says a runner sorts its own. */
function sorted(model: Json): void {
  const list = (model as { diagnostics?: { line: number; col?: number; code: string }[] }).diagnostics ?? [];
  const key = (d: (typeof list)[number]) => [d.line, d.col ?? 0, d.code] as const;
  for (let i = 1; i < list.length; i++) {
    const [a, b] = [key(list[i - 1]!), key(list[i]!)];
    expect(a[0] - b[0] || a[1] - b[1] || a[2].localeCompare(b[2]), "diagnostics out of order").toBeLessThanOrEqual(0);
  }
}

/** What a writer is asked for that changes nothing: the value of something, set to the value it has. */
function asRead(k: Kind, text: string): { edit: object; write: (t: string, e: never) => string | null } | null {
  switch (k) {
    case "board":
      return { edit: { ops: [] }, write: writeBoard as never };
    case "table": {
      const table = parseTable(text);
      const ops: object[] = [];
      for (const tab of table.tabs)
        for (const row of tab.rows)
          tab.columns.forEach((c, i) => {
            if (tab.id && row.id && c.id)
              ops.push({ op: "cell", tab: tab.id, row: row.id, column: c.id, value: row.cells[i] ?? "" });
          });
      return ops.length ? { edit: { ops }, write: writeTable as never } : null;
    }
    case "note": {
      const title = (readNote(text) as { title: string | null }).title;
      return title ? { edit: { title }, write: writeNote as never } : null;
    }
    case "quiz":
      return null;
  }
}

describe("every kind round trips (PR12)", () => {
  it(
    "reads the same in its canonical form, whatever the file's marks and line endings",
    () => {
      fc.assert(
        fc.property(file, ([k, text]) => {
          const read = READ[k](text);
          expect(JSON.parse(JSON.stringify(read)), "the model holds something JSON has no word for").toEqual(read);
          sorted(read);
          expect(plain(READ[k](canonical(text)))).toEqual(plain(read));
          expect(plain(READ[k](`﻿${canonical(text).replace(/\n/g, "\r\n")}`))).toEqual(plain(read));
        }),
        { numRuns: runs() },
      );
    },
    LIMIT,
  );

  it(
    "a writer asked for what is already there leaves the file as it was, and writes the canonical form",
    () => {
      fc.assert(
        fc.property(file, ([k, text]) => {
          const ask = asRead(k, text);
          fc.pre(ask !== null);
          if (k === "board") {
            /* A board is stamped on every write: an item with no id of its own is given the one it has. */
            const items = locateItems(text, isItemType).items;
            fc.pre(items.every((it) => !it.prose && it.duplicateOf === undefined && it.attrs.map.id !== undefined));
          }
          const out = ask!.write(text, ask!.edit as never);
          expect(out).not.toBeNull();
          expect(canonical(out!)).toBe(canonical(text));
          expect(READ[k](canonical(out!))).toEqual(READ[k](canonical(text)));
        }),
        { numRuns: runs() },
      );
    },
    LIMIT,
  );

  it(
    "a board stamps to itself, and no item loses its id",
    () => {
      fc.assert(
        fc.property(docText("board"), (text) => {
          const once = stampItems(text);
          expect(stampItems(once)).toBe(once);
          expect(locateItems(once, isItemType).items.map((i) => i.id)).toEqual(
            locateItems(text, isItemType).items.map((i) => i.id),
          );
          const model = (t: string) =>
            (readBoard(t).items as { id: string; type: string; body: string }[]).map((i) => [i.id, i.type, i.body]);
          expect(model(once)).toEqual(model(text));
        }),
        { numRuns: runs() },
      );
    },
    LIMIT,
  );

  /* The quiz writer has no "set it to what it is": a question moved to the end it is already at. */
  it(
    "a question moved to where it already is leaves the quiz as it was",
    () => {
      fc.assert(
        fc.property(docText("quiz"), (text) => {
          const last = (readQuiz(text).questions as { id?: string }[]).filter((q) => q.id).at(-1);
          fc.pre(last !== undefined);
          const questions = readQuiz(text).questions as { id?: string }[];
          fc.pre(questions[questions.length - 1]?.id === last!.id);
          const out = writeQuiz(text, { ops: [{ op: "move", id: last!.id }] });
          expect(out).not.toBeNull();
          expect(canonical(out!)).toBe(canonical(text));
        }),
        { numRuns: runs() },
      );
    },
    LIMIT,
  );
});

/* -- PR13 -------------------------------------------------------------------------------------- */

/** One byte range of the text an op may change: the item it names, or a point a block goes into. */
interface Span {
  start: number;
  end: number;
}

/**
 * Whether `after` is `before` with only the given spans of it rewritten. What lies between the
 * spans must come back byte for byte, in order, except for the blank lines that join two blocks —
 * one blank line between blocks is how a board is written (`join` in `src/board/patch.ts`) — so the
 * run of whitespace at each seam is the writer's.
 */
function framed(before: string, after: string, spans: Span[]): string | null {
  const merged: Span[] = [];
  for (const s of [...spans].sort((a, b) => a.start - b.start || a.end - b.end)) {
    const top = merged[merged.length - 1];
    if (top && s.start <= top.end) top.end = Math.max(top.end, s.end);
    else merged.push({ ...s });
  }
  const pieces: string[] = [];
  let at = 0;
  for (const s of merged) {
    pieces.push(before.slice(at, s.start));
    at = s.end;
  }
  pieces.push(before.slice(at));
  const last = pieces.length - 1;
  const trimmed = pieces.map((p, i) => (i === 0 ? p.trimEnd() : i === last ? p.trimStart() : p.trim()));
  let pos = 0;
  if (!after.startsWith(trimmed[0]!))
    return `the text before the span changed:\n${JSON.stringify(trimmed[0])}\nbecame\n${JSON.stringify(after.slice(0, trimmed[0]!.length))}`;
  pos = trimmed[0]!.length;
  for (let i = 1; i < last; i++) {
    if (!trimmed[i]) continue;
    const found = after.indexOf(trimmed[i]!, pos);
    if (found < 0) return `a piece between two spans changed: ${JSON.stringify(trimmed[i])}`;
    pos = found + trimmed[i]!.length;
  }
  if (last > 0 && (!after.endsWith(trimmed[last]!) || after.length - trimmed[last]!.length < pos))
    return `the text after the span changed: ${JSON.stringify(trimmed[last])}`;
  return null;
}

const spanOf = (it: { start: number; end: number }): Span => ({ start: it.start, end: it.end });
const point = (at: number): Span => ({ start: at, end: at });

const ATTRS = fc.oneof(
  fc.record({ x: fc.integer({ min: 0, max: 900 }), y: fc.integer({ min: 0, max: 900 }) }),
  fc.record({ x: fc.constant(null), y: fc.constant(null) }),
  fc.record({ w: fc.integer({ min: 120, max: 800 }), hue: fc.constantFrom("teal", "ochre", null) }),
  fc.record({ title: fc.constantFrom("A title", "日本語 🎉", null) }),
);
const BODY = fc.constantFrom(
  "a changed body",
  "two\nlines",
  "",
  "with a ```fence\nline\n```\ninside",
  "日本語\r\ncrlf from an agent",
);

type Case = { op: PatchOp; spans: (text: string) => Span[]; name: string };

/** One op on a board, chosen by position among its items, with the spans of the text it may rewrite. */
function opOn(text: string): fc.Arbitrary<Case> {
  const { items, docStart, bodyStart } = locateItems(text, isItemType);
  const pick = fc.nat({ max: Math.max(0, items.length - 1) });
  const hasItems = items.length > 0;
  const arbs: fc.Arbitrary<Case>[] = [
    fc.constant<Case>({
      name: "meta",
      op: { meta: { title: "A new title" } },
      spans: () => [{ start: docStart, end: Math.max(docStart, bodyStart) }],
    }),
    fc.constantFrom("md-fresh", "fresh-1").map<Case>((id) => ({
      name: "append",
      op: { insert: { type: "md", attrs: { id, x: 1, y: 2 }, body: "new" } },
      spans: (t) => [point(t.length)],
    })),
  ];
  if (hasItems) {
    arbs.push(
      fc.tuple(pick, ATTRS).map<Case>(([i, attrs]) => ({
        name: "attrs",
        op: { id: items[i]!.id, attrs },
        spans: () => [spanOf(items[i]!)],
      })),
      fc.tuple(pick, BODY).map<Case>(([i, body]) => ({
        name: "body",
        op: { id: items[i]!.id, body },
        spans: () => [spanOf(items[i]!)],
      })),
      fc.tuple(pick, BODY, ATTRS).map<Case>(([i, body, attrs]) => ({
        name: "attrs and body",
        op: { id: items[i]!.id, body, attrs },
        spans: () => [spanOf(items[i]!)],
      })),
      pick.map<Case>((i) => ({
        name: "retype",
        op: { id: items[i]!.id, type: items[i]!.type === "md" ? "note" : "md" },
        spans: () => [spanOf(items[i]!)],
      })),
      /* A delete takes its links with it: every `edges` fence is within its reach (`dropLinks`). */
      pick.map<Case>((i) => ({
        name: "remove",
        op: { id: items[i]!.id, remove: true },
        spans: () => [spanOf(items[i]!), ...items.filter((it) => it.type === "edges").map(spanOf)],
      })),
      pick.map<Case>((i) => ({
        name: "insert after",
        op: { insert: { type: "md", attrs: { id: "fresh-2", x: 3, y: 4 }, body: "new" }, after: items[i]!.id },
        spans: () => [point(items[i]!.end)],
      })),
    );
    if (items.length > 1) {
      arbs.push(
        fc.tuple(pick, fc.nat({ max: items.length - 2 }), fc.boolean()).map<Case>(([i, n, before]) => {
          const to = items.filter((_, k) => k !== i)[n % (items.length - 1)]!;
          return {
            name: "move",
            op: { id: items[i]!.id, move: before ? { before: to.id } : { after: to.id } },
            spans: () => [spanOf(items[i]!), point(before ? to.start : to.end)],
          };
        }),
      );
    }
  }
  return fc.oneof(...arbs);
}

describe("the PR13 oracle", () => {
  const before = "head\r\nmore\r\n\r\n```md {#a}\r\nA\r\n```\r\n\r\ntail\n";
  const span = { start: before.indexOf("```md"), end: before.indexOf("```\r\n\r\ntail") + 3 };
  it("accepts a rewrite inside the span, and what lies outside byte for byte", () => {
    expect(framed(before, before.replace("A", "changed body"), [span])).toBeNull();
  });
  it("sees a change before, after or between spans", () => {
    expect(framed(before, before.replace("head", "HEAD"), [span])).not.toBeNull();
    expect(framed(before, before.replace("tail", "tail!"), [span])).not.toBeNull();
    expect(framed(before, before.replace("head\r\nmore", "head\nmore"), [span]), "a line ending outside the span").not.toBeNull();
  });
});

describe("a board edit touches only its span (PR13)", () => {
  it(
    "leaves every byte outside the item an op names, CRLF, mixed endings and a mark included",
    () => {
      fc.assert(
        fc.property(
          docText("board").chain((text) => opOn(text).map((c) => [text, c] as const)),
          ([text, c]) => {
            const done = applyPatch(text, [c.op]);
            fc.pre(done.ok);
            if (!done.ok) return;
            expect(framed(text, done.text, c.spans(text)), `${c.name}: ${JSON.stringify(c.op)}`).toBeNull();
          },
        ),
        { numRuns: runs() },
      );
    },
    LIMIT,
  );
});

/* -- where a move lands ------------------------------------------------------------------------- */

/**
 * A board of cards with distinct bodies, some named and some by their place, some on a second page,
 * and a patch of moves and removes over it. Every id is the one the *original* text gave the card, so
 * the model is a list of bodies: removes out first, then each move on what the last one left.
 */
const movedBoard = fc
  .array(fc.record({ named: fc.boolean(), second: fc.boolean() }), { minLength: 2, maxLength: 6 })
  .chain((cards) => {
    const card = fc.nat({ max: cards.length - 1 });
    const where = fc.oneof(fc.constantFrom<"front" | "back">("front", "back"), fc.record({ before: fc.boolean(), to: card }));
    return fc.record({
      cards: fc.constant(cards),
      moves: fc.array(fc.record({ from: card, where }), { minLength: 1, maxLength: 4 }),
      removes: fc.uniqueArray(card, { maxLength: 2 }),
    });
  });

/** One move on the model: the list as it was, when there is nothing to move or nothing to move against. */
function reorder(
  model: number[],
  cards: { second: boolean }[],
  from: number,
  where: "front" | "back" | { before: boolean; to: number },
): number[] {
  const rest = model.filter((i) => i !== from);
  if (rest.length === model.length) return model;
  const onPage = rest.filter((i) => cards[i]!.second === cards[from]!.second);
  const to = typeof where === "string" ? (where === "front" ? onPage.at(-1) : onPage[0]) : where.to;
  const at = to === undefined ? -1 : rest.indexOf(to);
  if (at < 0) return model;
  const cut = at + Number(typeof where === "string" ? where === "front" : !where.before);
  return [...rest.slice(0, cut), from, ...rest.slice(cut)];
}

describe("a move lands where its ids said (PR13)", () => {
  it(
    "cards with and without an `#id`, several moves and removes in one patch",
    () => {
      fc.assert(
        fc.property(movedBoard, ({ cards, moves, removes }) => {
          const text = cards
            .map((c, i) => `\`\`\`md {${c.named ? `#c${i} ` : ""}${c.second ? "page=two " : ""}x=${i}}\ncard ${i}\n\`\`\``)
            .join("\n\n");
          const ids = locateItems(text, isItemType).items.map((it) => it.id);
          const gone = new Set(removes);
          let model = cards.map((_, i) => i).filter((i) => !gone.has(i));
          const ops: PatchOp[] = removes.map((i) => ({ id: ids[i]!, remove: true }));
          for (const { from, where } of moves) {
            const move =
              typeof where === "string" ? where : where.before ? { before: ids[where.to]! } : { after: ids[where.to]! };
            ops.push({ id: ids[from]!, move });
            model = reorder(model, cards, from, where);
          }
          const done = applyPatch(text, ops);
          expect(done.ok, JSON.stringify(ops)).toBe(true);
          if (!done.ok) return;
          const order = [...done.text.matchAll(/^card (\d)$/gm)].map((m) => Number(m[1]));
          expect(order, `${JSON.stringify(ops)}\n${text}`).toEqual(model);
        }),
        { numRuns: runs() },
      );
    },
    LIMIT,
  );
});

/* -- findings ---------------------------------------------------------------------------------- */

it("F-32 (#901) a move puts the item after the one it names, an item with no `#id` included", () => {
  const board = (ids: [string, string, string]): string =>
    `---\ntitle: T\n---\n\n${["A", "B", "C"].map((b, i) => `\`\`\`md {${ids[i]}x=${i + 1} y=${i + 1}}\n${b}\n\`\`\``).join("\n\n")}\n`;
  /* Three cards with no `#id`: the file names them by their place, `md-1`, `md-2`, `md-3`. */
  const done = applyPatch(board(["", "", ""]), [{ id: "md-1", move: { after: "md-2" } }]);
  expect(done.ok).toBe(true);
  if (!done.ok) return;
  const order = [...done.text.matchAll(/^([ABC])$/gm)].map((m) => m[1]);
  expect(order, "A moved after B").toEqual(["B", "A", "C"]);
});
