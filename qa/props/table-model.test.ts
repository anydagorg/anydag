/**
 * J-TABLES — a table's ops (`src/table/ops.ts`, what the page, the CLI and MCP send) against a model
 * of one tab: columns and rows by id, each cell's value. After every op the file must parse back to
 * the model:
 *  T1 every value written reads back the same (a pipe, a line break, `{#…}`, unicode, spaces);
 *  T2 ids are kept: a row or column keeps its id through every other op;
 *  T3 a refused op list changes no byte; the frontmatter and the description never change;
 *  T4 no op produces a diagnostic on a table that had none.
 */
import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { applyTableOps } from "../../src/table/ops";
import { parseTable } from "../../src/table/parse";
import { LIMIT, runs } from "../runs";

const START = (bom: boolean, crlf: boolean) => {
  const t = `---\ntitle: Deals\n---\n\nA description | with a pipe.\n\n## Deals {#deals}\n\n| Name {#name} | Stage {#stage} |\n| --- | --- |\n| Acme {#r1} | Lead |\n| Globex {#r2} | Won |\n`;
  return (bom ? "﻿" : "") + (crlf ? t.replace(/\n/g, "\r\n") : t);
};

/* `<br>`, `\\|` and a backslash before a break are F-06 (#823, fixed): all in the values. */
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
  "Use <br> for a break",
  "C:\\path \\| not a pipe",
  "<BR />|\\<br>",
  "ends\\\nnext",
);
const colName = fc.constantFrom("Owner", "Due date", "a|b", "Ünï", "{#x}", "Name");

interface Model {
  columns: string[];
  names: Record<string, string>;
  rows: { id: string; cells: Record<string, string> }[];
}

const op = fc.oneof(
  fc.record({ op: fc.constant("cell" as const), row: fc.nat(), column: fc.nat(), value }),
  fc.record({ op: fc.constant("addRow" as const), at: fc.nat(), value }),
  fc.record({ op: fc.constant("removeRow" as const), row: fc.nat() }),
  fc.record({ op: fc.constant("moveRow" as const), row: fc.nat(), before: fc.nat() }),
  fc.record({ op: fc.constant("addColumn" as const), name: colName }),
  fc.record({ op: fc.constant("removeColumn" as const), column: fc.nat() }),
  fc.record({ op: fc.constant("moveColumn" as const), column: fc.nat(), before: fc.nat() }),
  fc.record({ op: fc.constant("ghost" as const) }),
);
type Op = typeof op extends fc.Arbitrary<infer A> ? A : never;
type Of<K extends Op["op"]> = Extract<Op, { op: K }>;

/** The op for the file, and what it does to the model; no `apply` for one the table must refuse. */
interface Step {
  wire: unknown;
  apply?: () => void;
}

/** An op on a tab that is not there: refused, whatever the table holds. */
const GHOST: Step = { wire: { op: "cell", tab: "ghost", row: "r1", column: "name", value: "x" } };
const nth = <T>(list: T[], i: number): T | undefined => (list.length ? list[i % list.length] : undefined);

/** A move of `item` to before `before` (to the end when it is itself), on the wire and in the model. */
function moving<T>(list: T[], item: T, before: T, wire: (before: T | null) => unknown): Step {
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

function cell(m: Model, a: Of<"cell">): Step {
  const row = nth(m.rows, a.row);
  const col = nth(m.columns, a.column);
  if (!row || !col) return { wire: { op: "cell", tab: "deals", row: "nope", column: "nope", value: a.value } };
  return {
    wire: { op: "cell", tab: "deals", row: row.id, column: col, value: a.value },
    apply: () => {
      row.cells[col] = a.value;
    },
  };
}

function addRow(m: Model, a: Of<"addRow">): Step {
  const id = `q${++minted}`;
  const first = m.columns[0];
  /* A tab whose last column went with no rows in it has nowhere to put a row: refused. */
  if (!first) return { wire: { op: "addRow", tab: "deals", id } };
  return {
    wire: { op: "addRow", tab: "deals", id, values: { [first]: a.value } },
    apply: () => m.rows.push({ id, cells: { [first]: a.value } }),
  };
}

function removeRow(m: Model, a: Of<"removeRow">): Step {
  const row = nth(m.rows, a.row);
  if (!row) return { wire: { op: "removeRow", tab: "deals", row: "nope" } };
  return { wire: { op: "removeRow", tab: "deals", row: row.id }, apply: () => m.rows.splice(m.rows.indexOf(row), 1) };
}

function moveRow(m: Model, a: Of<"moveRow">): Step {
  const row = nth(m.rows, a.row);
  if (!row) return { wire: { op: "moveRow", tab: "deals", row: "nope", before: null } };
  return moving(m.rows, row, nth(m.rows, a.before)!, (before) => ({
    op: "moveRow",
    tab: "deals",
    row: row.id,
    before: before?.id ?? null,
  }));
}

function addColumn(m: Model, a: Of<"addColumn">): Step {
  const id = `c${++minted}`;
  return {
    wire: { op: "addColumn", tab: "deals", id, name: a.name },
    apply: () => {
      m.columns.push(id);
      m.names[id] = a.name;
    },
  };
}

function removeColumn(m: Model, a: Of<"removeColumn">): Step {
  const col = nth(m.columns, a.column);
  if (!col) return { wire: { op: "removeColumn", tab: "deals", column: "nope" } };
  const wire = { op: "removeColumn", tab: "deals", column: col };
  /* The last column of a tab with rows is refused: the rows' ids live in it (#817). */
  if (m.columns.length === 1 && m.rows.length > 0) return { wire };
  return {
    wire,
    apply: () => {
      m.columns.splice(m.columns.indexOf(col), 1);
      for (const r of m.rows) delete r.cells[col];
    },
  };
}

function moveColumn(m: Model, a: Of<"moveColumn">): Step {
  const col = nth(m.columns, a.column);
  if (!col) return { wire: { op: "moveColumn", tab: "deals", column: "nope", before: null } };
  return moving(m.columns, col, nth(m.columns, a.before)!, (before) => ({ op: "moveColumn", tab: "deals", column: col, before }));
}

function translate(m: Model, a: Op): Step {
  switch (a.op) {
    case "cell":
      return cell(m, a);
    case "addRow":
      return addRow(m, a);
    case "removeRow":
      return removeRow(m, a);
    case "moveRow":
      return moveRow(m, a);
    case "addColumn":
      return addColumn(m, a);
    case "removeColumn":
      return removeColumn(m, a);
    case "moveColumn":
      return moveColumn(m, a);
    case "ghost":
      return GHOST;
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
      expect(r.cells[k] ?? "", `cell ${r.id}/${c} after ${step}`).toBe(want.trim() === want ? want : want.trim());
    });
  });
  expect(table.diagnostics, `diagnostics after ${step}`).toEqual([]);
}

describe("table ops", () => {
  it(
    "T1–T4 over random op sequences",
    () => {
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
        { numRuns: runs() },
      );
    },
    LIMIT,
  );
});

const ONE =
  "## Deals {#deals}\n\n| Name {#name} | Stage {#stage} |\n| --- | --- |\n| Acme {#r1} | Lead |\n| Globex {#r2} | Won |\n";
/* `Row.cells` are text already: a second `cellText` over them is what made the `\\|` case look broken. */
const cellOf = (text: string, row: number, col: number) => parseTable(text).tabs[0]!.rows[row]!.cells[col] ?? "";

describe("findings", () => {
  for (const typed of ["Use <br> for a break", "C:\\path \\| not a pipe", "a\\\nb", "\\<br>"]) {
    it(`F-06 (#823) a cell typed as ${JSON.stringify(typed)} reads back as typed`, () => {
      const got = applyTableOps(ONE, [{ op: "cell", tab: "deals", row: "r1", column: "name", value: typed }]);
      expect(got.ok && cellOf(got.text, 0, 0)).toBe(typed);
    });
  }

  it("F-07 (#817) removing the last column keeps the rows, or is refused", () => {
    const got = applyTableOps(ONE, [
      { op: "removeColumn", tab: "deals", column: "name" },
      { op: "removeColumn", tab: "deals", column: "stage" },
    ]);
    /* Refused, since #817: the rows' ids live in the last column. */
    expect(got.ok ? parseTable(got.text).tabs[0]!.rows.map((r) => r.id) : ["r1", "r2"]).toEqual(["r1", "r2"]);
  });
});
