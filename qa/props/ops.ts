/**
 * One op on a document of each kind that has a writer of ops, chosen from numbers: the same three
 * integers always make the same op on the same text, so a counterexample shrinks to a text and three
 * small numbers. What the page, the CLI and an agent send — `/__board/patch`, `/table`, `/quiz`.
 */
import { locateItems } from "../../src/board/locate";
import type { PatchOp } from "../../src/board/patch";
import { isItemType } from "../../src/board/types";
import { parseQuiz } from "../../src/quiz/parse";
import { parseTable } from "../../src/table/parse";

export type Seed = readonly [number, number, number];

const BODIES = ["a changed body", "two\nlines", "", "日本語 🎉", "with a ```fence\nline\n```\ninside"];

/** A board op on one of its items, or an append when it has none. */
export function boardOp(text: string, [a, b, c]: Seed): PatchOp {
  const { items } = locateItems(text, isItemType);
  const it = items[a % Math.max(1, items.length)];
  if (!it) return { insert: { type: "md", attrs: { id: `u${c}`, x: c % 900, y: 0 }, body: "new" } };
  const other = items[(a + 1 + (c % Math.max(1, items.length - 1))) % items.length]!;
  switch (b % 6) {
    case 0:
      return { id: it.id, attrs: { x: c % 900, y: (c * 7) % 900 } };
    case 1:
      return { id: it.id, body: BODIES[c % BODIES.length]! };
    case 2:
      return { id: it.id, remove: true };
    case 3:
      return { insert: { type: "md", attrs: { id: `u${c}`, x: c % 900, y: 5 }, body: `new ${c}` }, after: it.id };
    case 4:
      return other.id === it.id
        ? { id: it.id, move: "front" }
        : { id: it.id, move: c % 2 ? { before: other.id } : { after: other.id } };
    default:
      return { meta: { title: `Title ${c}` } };
  }
}

/** Table ops on the first tab: a cell set, a row added or taken out, a column added. `null` when it has no tab to act on. */
export function tableOps(text: string, [a, b, c]: Seed): object[] | null {
  const tab = parseTable(text).tabs[0];
  if (!tab?.id) return null;
  const rows = tab.rows.filter((r) => r.id);
  const cols = tab.columns.filter((x) => x.id);
  const row = rows[a % Math.max(1, rows.length)];
  const col = cols[b % Math.max(1, cols.length)];
  switch ((a + b + c) % 4) {
    case 0:
      return row && col ? [{ op: "cell", tab: tab.id, row: row.id, column: col.id, value: `v${c}` }] : null;
    case 1:
      return col ? [{ op: "addRow", tab: tab.id, id: `n${c}`, values: { [col.id!]: `row ${c}` } }] : null;
    case 2:
      return row ? [{ op: "removeRow", tab: tab.id, row: row.id }] : null;
    default:
      return [{ op: "addColumn", tab: tab.id, id: `k${c}`, name: `Col ${c}` }];
  }
}

/** Quiz ops: a question moved to the end, taken out, or added. `null` when there is nothing to act on. */
export function quizOps(text: string, [a, b, c]: Seed): object[] | null {
  const ids = parseQuiz(text).questions.flatMap((q) => (q.id ? [q.id] : []));
  const id = ids[a % Math.max(1, ids.length)];
  switch (b % 3) {
    case 0:
      return id ? [{ op: "move", id }] : null;
    case 1:
      return id ? [{ op: "remove", id }] : null;
    default:
      return [{ op: "set", markdown: `## Added ${c}? {#add${c}}\n- [x] y\n- [ ] n\n` }];
  }
}
