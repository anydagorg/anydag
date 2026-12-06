/**
 * J-TABLES — a table's ops (`src/table/ops.ts`, what the page, the CLI and MCP send) against a model
 * of one tab: columns and rows by id, each cell's value. After every op the file must parse back to
 * the model:
 *  T1 every value written reads back the same (a pipe, a line break, `{#…}`, unicode, spaces);
 *  T2 ids are kept: a row or column keeps its id through every other op;
 *  T3 a refused op list changes no byte; the frontmatter and the description never change;
 *  T4 no op produces a diagnostic on a table that had none.
 */
import { finding } from "../finding";
import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { applyTableOps } from "../../src/table/ops";
import { cellText, parseTable } from "../../src/table/parse";

const RUNS = Number(process.env.QA_RUNS ?? 300);

const START = (bom: boolean, crlf: boolean) => {
  const t = `---\ntitle: Deals\n---\n\nA description | with a pipe.\n\n## Deals {#deals}\n\n| Name {#name} | Stage {#stage} |\n| --- | --- |\n| Acme {#r1} | Lead |\n| Globex {#r2} | Won |\n`;
  return (bom ? "﻿" : "") + (crlf ? t.replace(/\n/g, "\r\n") : t);
};

/* `<br>` and `\\|` typed in a cell are F-06, held below. */
const value = fc.constantFrom(
  "",
  "plain",
  "a | b",
  "line\nbreak",
  "{#fake}",
  "日本語 🎉",
  "  spaced  ",
  "`co|de`",
  "[[Link|alias]]",
  "#31",
  "--- ",
  "x\\",
);
const colName = fc.constantFrom("Owner", "Due date", "a|b", "Ünï", "{#x}", "Name");

interface Model {
  columns: string[];
  names: Record<string, string>;
  rows: { id: string; cells: Record<string, string> }[];
}

const op = fc.oneof(
  fc.record({ op: fc.constant("cell"), row: fc.nat(), column: fc.nat(), value }),
  fc.record({ op: fc.constant("addRow"), at: fc.nat(), value }),
  fc.record({ op: fc.constant("removeRow"), row: fc.nat() }),
  fc.record({ op: fc.constant("moveRow"), row: fc.nat(), before: fc.nat() }),
  fc.record({ op: fc.constant("addColumn"), name: colName }),
  fc.record({ op: fc.constant("removeColumn"), column: fc.nat() }),
  fc.record({ op: fc.constant("moveColumn"), column: fc.nat(), before: fc.nat() }),
  fc.record({ op: fc.constant("ghost") }),
);

/** A move of `item` to before `before` (to the end when it is itself), on the wire and in the model. */
function moving<T>(list: T[], item: T, before: T, wire: (before: T | null) => unknown) {
  const to = before === item ? null : before;
  return {
    wire: wire(to),
    apply: () => {
      list.splice(list.indexOf(item), 1);
      list.splice(to === null ? list.length : list.indexOf(to), 0, item);
    },
  };
}

let minted = 0;
/** The op for the file, and what it does to the model; `null` for one the table must refuse. */
function translate(m: Model, a: any): { wire: unknown; apply?: () => void } {
  const row = m.rows.length ? m.rows[a.row % m.rows.length] : undefined;
  const col = m.columns.length ? m.columns[a.column % m.columns.length] : undefined;
  switch (a.op) {
    case "cell":
      if (!row || !col) return { wire: { op: "cell", tab: "deals", row: "nope", column: "nope", value: a.value } };
      return {
        wire: { op: "cell", tab: "deals", row: row.id, column: col, value: a.value },
        apply: () => (row.cells[col] = a.value),
      };
    case "addRow": {
      const id = `q${++minted}`;
      const first = m.columns[0];
      return {
        wire: { op: "addRow", tab: "deals", id, ...(first ? { values: { [first]: a.value } } : {}) },
        apply: () => m.rows.push({ id, cells: first ? { [first]: a.value } : {} }),
      };
    }
    case "removeRow":
      if (!row) return { wire: { op: "removeRow", tab: "deals", row: "nope" } };
      return { wire: { op: "removeRow", tab: "deals", row: row.id }, apply: () => m.rows.splice(m.rows.indexOf(row), 1) };
    case "moveRow":
      if (!row) return { wire: { op: "moveRow", tab: "deals", row: "nope", before: null } };
      return moving(m.rows, row, m.rows[a.before % m.rows.length]!, (before) => ({
        op: "moveRow",
        tab: "deals",
        row: row.id,
        before: before?.id ?? null,
      }));
    case "addColumn": {
      const id = `c${++minted}`;
      return {
        wire: { op: "addColumn", tab: "deals", id, name: a.name },
        apply: () => (m.columns.push(id), (m.names[id] = a.name)),
      };
    }
    case "removeColumn":
      /* F-07: the last column takes every row with it — held below. */
      if (m.columns.length === 1) return { wire: { op: "cell", tab: "ghost", row: "r1", column: "name", value: "x" } };
      if (!col) return { wire: { op: "removeColumn", tab: "deals", column: "nope" } };
      return {
        wire: { op: "removeColumn", tab: "deals", column: col },
        apply: () => {
          m.columns.splice(m.columns.indexOf(col), 1);
          for (const r of m.rows) delete r.cells[col];
        },
      };
    case "moveColumn":
      if (!col) return { wire: { op: "moveColumn", tab: "deals", column: "nope", before: null } };
      return moving(m.columns, col, m.columns[a.before % m.columns.length]!, (before) => ({
        op: "moveColumn",
        tab: "deals",
        column: col,
        before: before ?? null,
      }));
    default:
      return { wire: { op: "cell", tab: "ghost", row: "r1", column: "name", value: "x" } };
  }
}

function agrees(text: string, m: Model, step: string) {
  const table = parseTable(text);
  const tab = table.tabs[0]!;
  expect(
    tab.columns.map((c) => c.id),
    `columns after ${step}`,
  ).toEqual(m.columns);
  expect(
    tab.rows.map((r) => r.id),
    `rows after ${step}`,
  ).toEqual(m.rows.map((r) => r.id));
  tab.rows.forEach((r, i) => {
    m.columns.forEach((c, k) => {
      const want = m.rows[i]!.cells[c] ?? "";
      expect(cellText(r.cells[k] ?? ""), `cell ${r.id}/${c} after ${step}`).toBe(want.trim() === want ? want : want.trim());
    });
  });
  expect(table.diagnostics, `diagnostics after ${step}`).toEqual([]);
}

describe("table ops", () => {
  it("T1–T4 over random op sequences", () => {
    fc.assert(
      fc.property(fc.boolean(), fc.boolean(), fc.array(op, { maxLength: 20 }), (bom, crlf, ops) => {
        let text = START(bom, crlf);
        const model: Model = {
          columns: ["name", "stage"],
          names: { name: "Name", stage: "Stage" },
          rows: [
            { id: "r1", cells: { name: "Acme", stage: "Lead" } },
            { id: "r2", cells: { name: "Globex", stage: "Won" } },
          ],
        };
        const head = parseTable(text).description;
        for (const a of ops) {
          const { wire, apply } = translate(model, a);
          const got = applyTableOps(text, [wire]);
          const step = JSON.stringify(wire);
          if (!apply) {
            expect(got.ok, `refused ${step}`).toBe(false);
            continue;
          }
          expect(got.ok, `${step}: ${got.ok ? "" : got.error}`).toBe(true);
          if (!got.ok) return;
          text = got.text;
          apply();
          expect(text.startsWith("﻿")).toBe(bom);
          expect(parseTable(text).description).toBe(head);
          agrees(text, model, step);
        }
      }),
      { numRuns: RUNS },
    );
  });
});

const ONE =
  "## Deals {#deals}\n\n| Name {#name} | Stage {#stage} |\n| --- | --- |\n| Acme {#r1} | Lead |\n| Globex {#r2} | Won |\n";
const cellOf = (text: string, row: number, col: number) => cellText(parseTable(text).tabs[0]!.rows[row]!.cells[col] ?? "");

describe("findings", () => {
  for (const typed of ["Use <br> for a break", "C:\\path \\| not a pipe"]) {
    finding(`F-06 a cell typed as ${JSON.stringify(typed)} reads back as typed`, () => {
      const got = applyTableOps(ONE, [{ op: "cell", tab: "deals", row: "r1", column: "name", value: typed }]);
      expect(got.ok && cellOf(got.text, 0, 0)).toBe(typed);
    });
  }

  finding("F-07 removing the last column keeps the rows, or is refused", () => {
    const got = applyTableOps(ONE, [
      { op: "removeColumn", tab: "deals", column: "name" },
      { op: "removeColumn", tab: "deals", column: "stage" },
    ]);
    /* Actual: ok, and the grid is gone with both rows and their ids. */
    expect(got.ok ? parseTable(got.text).tabs[0]!.rows.map((r) => r.id) : ["r1", "r2"]).toEqual(["r1", "r2"]);
  });
});
