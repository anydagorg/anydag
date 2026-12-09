/**
 * J-DIAGRAM — layout is stable (PR23). A source that reads is laid out in Node, with the unit suite's
 * stand-in for the canvas's `measureText` (`TableMeasurer`) and ELK through `elk-api` (the worker
 * alias of `vitest.config.ts`, never `elk.bundled.js`), for all fourteen types — ELK's seven, and the
 * six layouts that are not ELK's (lanes, timeline, gitgraph, the fixed one, sequence, chart):
 *  L0 the generated sources read: no error diagnostic (the generators are the property's premise),
 *     but `E_OWN_GROUP` on exactly the edges that join a thing to a group holding it, none of them drawn;
 *  L1 the same source and fonts give the same layout, to the byte, twice, from a fresh parse;
 *  L2 no number in a layout is NaN or infinite, and no path says so;
 *  L3 no two nodes overlap (`src/quality/`'s own measure) — participants and bars for the two
 *     models that are not a graph — and no box has a side below zero.
 */
import fc from "fast-check";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { DIAGRAM_TYPES } from "../../src/board/types";
import { parseChart } from "../../src/dsl/chart";
import { parseDiagram } from "../../src/dsl/parse";
import { parseSequence } from "../../src/dsl/sequence";
import { layoutChart } from "../../src/layout/chart";
import { layoutGraph } from "../../src/layout/elk";
import { getMeasurer, setMeasurer, TableMeasurer, type TextMeasurer } from "../../src/layout/measure";
import { layoutSequence } from "../../src/layout/sequence";
import { sizeGraph, sizeLabels } from "../../src/layout/size";
import type { Layout } from "../../src/layout/types";
import { overlaps } from "../../src/quality/geometry";
import { scoreGraph } from "../../src/quality/score";
import type { Theme } from "../../src/theme/contract";
import neutral from "../../themes/neutral/theme.json";
import paperDark from "../../themes/paper-dark/theme.json";
import paper from "../../themes/paper/theme.json";
import { LIMIT, runs } from "../runs";
import { type Case, GRAPH_TYPES, LONG, source, type Type } from "./diagrams";
import { finding } from "../finding";

const THEMES = { paper, "paper-dark": paperDark, neutral } as unknown as Record<string, Theme>;
const TYPES: Type[] = [...GRAPH_TYPES, "sequence", "chart"];

let before: TextMeasurer;
beforeAll(() => {
  before = getMeasurer();
  setMeasurer(new TableMeasurer());
});
/* The unit suite shares its modules between files: put the measurer back. */
afterAll(() => setMeasurer(before));

/** Parse and lay out, the way `src/layout/client.ts` does — without its cache, so every call is a fresh one. */
async function lay(
  type: Type,
  c: Case,
  theme: Theme,
): Promise<{ layout: Layout; errors: string[]; graph?: ReturnType<typeof parseDiagram> }> {
  if (type === "sequence") {
    const m = parseSequence(c.src);
    return { layout: layoutSequence(m, theme), errors: errorsOf(m.diagnostics) };
  }
  if (type === "chart") {
    const m = parseChart(c.src);
    return { layout: layoutChart(m, c.box, theme, getMeasurer()), errors: errorsOf(m.diagnostics) };
  }
  const g = parseDiagram(type, c.src, c.dir);
  if (!g) throw new Error(`${type} has no parser`);
  const layout = await layoutGraph(g, sizeGraph(g, theme), sizeLabels(g, theme), theme.metric);
  return { layout, errors: errorsOf(g.diagnostics), graph: g };
}

const errorsOf = (ds: { severity: string; code: string; line: number }[]) =>
  ds.filter((d) => d.severity === "error").map((d) => `${d.code}@${d.line}`);

/** Every number in a layout, with where it was, and every string that is a path. */
function* walk(v: unknown, at = ""): Generator<[string, unknown]> {
  if (typeof v === "number" || typeof v === "string") yield [at, v];
  else if (Array.isArray(v)) for (let i = 0; i < v.length; i++) yield* walk(v[i], `${at}[${i}]`);
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) yield* walk(x, `${at}.${k}`);
}

function finite(layout: Layout, src: string) {
  for (const [at, v] of walk(layout)) {
    if (typeof v === "number") expect(Number.isFinite(v), `${layout.kind}${at} is ${v}:\n${src}`).toBe(true);
    else if (/(^|\.)(d|points|path)$/.test(at)) expect(v, `${layout.kind}${at}:\n${src}`).not.toMatch(/NaN|Infinity|undefined/);
  }
}

function apart(boxes: [string, { x: number; y: number; w: number; h: number }][], what: string, src: string) {
  for (const [id, b] of boxes) expect(b.w >= 0 && b.h >= 0, `${what} ${id} is ${b.w}×${b.h}:\n${src}`).toBe(true);
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++)
      expect(overlaps(boxes[i]![1], boxes[j]![1]), `${what} ${boxes[i]![0]} overlaps ${boxes[j]![0]}:\n${src}`).toBe(false);
}

/** The edges between a card or a group and a group that holds it, by their own walk up the groups. */
function ownGroup(g: NonNullable<ReturnType<typeof parseDiagram>>) {
  const up = (id: string): string[] => {
    const out: string[] = [];
    for (
      let at = g.nodes.find((n) => n.id === id)?.group ?? g.groups.find((x) => x.id === id)?.parent;
      at;
      at = g.groups.find((x) => x.id === at)?.parent
    )
      out.push(at);
    return out;
  };
  return g.edges.filter((e) => up(e.from.node).includes(e.to.node) || up(e.to.node).includes(e.from.node));
}

/**
 * What the properties hold back until its issue is fixed, so they go on looking for other bugs
 * (`qa/README.md`, *A counterexample*, step 4): the name of the finding, or `null`.
 */
function held(type: Type, c: Case): string | null {
  /* F-25: a timeline title that wraps past three lines is taller than its row. */
  if (type === "timeline" && c.src.includes(LONG)) return "F-25";
  /* F-27: a chart too narrow for its bars, which are then 1 px wide. */
  if (type === "chart") {
    const l = layoutChart(parseChart(c.src), c.box, THEMES.paper!, getMeasurer());
    return l.bars.some((b) => b.w <= 1) ? "F-27" : null;
  }
  if (type === "sequence") return null;
  const g = parseDiagram(type, c.src, c.dir);
  if (!g) return null;
  /* F-24: a fork or a join bar is drawn through any card between its branches. */
  if (g.nodes.some((n) => n.kind === "fork" || n.kind === "join")) return "F-24";
  return null;
}

describe.each(TYPES)("layout · %s", (type) => {
  it(
    "L0–L3: reads, is the same twice, is finite, and nothing overlaps",
    async () => {
      await fc.assert(
        fc.asyncProperty(source(type), fc.constantFrom(...Object.keys(THEMES)), async (c, name) => {
          const theme = THEMES[name]!;
          fc.pre(held(type, c) === null);
          const one = await lay(type, c, theme);
          const own = one.graph ? ownGroup(one.graph) : [];
          expect(one.errors.sort(), `the generator wrote a source that does not read:\n${c.src}`).toEqual(
            [...new Set(own.map((e) => `E_OWN_GROUP@${e.line}`))].sort(),
          );
          const drawn = one.layout.kind === "graph" ? one.layout.edges.map((e) => e.id) : [];
          expect(
            drawn.filter((id) => own.some((e) => e.id === id)),
            `a line to its own group is drawn:\n${c.src}`,
          ).toEqual([]);

          /* L1: from a fresh parse, a fresh measurer, the same fonts. */
          setMeasurer(new TableMeasurer());
          const two = await lay(type, c, theme);
          expect(JSON.stringify(two.layout), `laid out twice, ${name}, dir ${c.dir}:\n${c.src}`).toBe(JSON.stringify(one.layout));

          finite(one.layout, c.src);

          const l = one.layout;
          if (l.kind === "graph") {
            apart(Object.entries(l.nodes), "node", c.src);
            expect(
              scoreGraph(one.graph!, l, sizeLabels(one.graph!, theme), theme).totals.nodeOverlaps,
              `quality's nodeOverlaps:\n${c.src}`,
            ).toBe(0);
          } else if (l.kind === "sequence") apart(Object.entries(l.participants), "participant", c.src);
          else
            apart(
              l.bars.map((b, i) => [`bar ${i}`, b] as [string, typeof b]),
              "bar",
              c.src,
            );
        }),
        /* A share of 0.1: one case is a parse and a layout — about 25 ms through ELK — and there are fourteen
           types, so the gate runs 10 of each (a few seconds) and the nightly 1,000. */
        { numRuns: runs(0.1) },
      );
    },
    LIMIT,
  );
});

describe("layout · the generators", () => {
  it("there is one for each of the app's fourteen types", () => {
    expect([...TYPES].sort()).toEqual([...DIAGRAM_TYPES].sort());
  });
});

describe("findings", () => {
  const paperTheme = paper as unknown as Theme;
  const nodesOf = (l: Layout) => (l.kind === "graph" ? Object.entries(l.nodes) : []);
  const touching = (l: Layout) => {
    const b = nodesOf(l);
    return b.flatMap(([i, x], n) =>
      b
        .slice(n + 1)
        .filter(([, y]) => overlaps(x, y))
        .map(([j]) => `${i}/${j}`),
    );
  };

  finding("F-24", 895, "a fork or join bar is drawn through no card", async () => {
    const one = 'action n0 "Upload"\naction n1 "Upload"\nfork n2\naction n3 "Upload"\nn2 --> n0\nn2 --> n3';
    const two =
      'lane l0 "Lane 0" {\n  action n0 "Upload"\n  action n1 "Upload"\n  action n3 "Upload"\n  join n5\n}\nn3 --> n5\nn0 --> n1\nn0 --> n5';
    /* Actual: n2 is 6 × 256 at x 299 and runs through n1 (x 218…386); in the second, the join n5 runs through n1. */
    for (const src of [one, two])
      expect(touching((await lay("activity", { src, dir: undefined, box: { w: 480, h: 320 } }, paperTheme)).layout), src).toEqual(
        [],
      );
  });

  finding("F-25", 896, "a timeline card with a long title does not run into the row below", async () => {
    const src = `2025-01-01 "${LONG}"\n2025-01-01 "Upload"`;
    /* Actual: t0 is 169 px tall from y 0, and t1 starts at y 128. */
    expect(touching((await lay("timeline", { src, dir: undefined, box: { w: 480, h: 320 } }, paperTheme)).layout)).toEqual([]);
  });

  finding("F-27", 902, "the bars of a narrow chart do not overlap", async () => {
    const src =
      'bar\nx Q1 Q2 Q3 Q4 Q5 Q6 Q7\nseries s0 "Upload" - 0 1 - - - -\nseries s1 "pdf · docx · 20 MB Upload" - 0 0 - - - -\nseries s2 "Upload" - 1 0 - - - -';
    const { layout } = await lay("chart", { src, dir: undefined, box: { w: 244, h: 160 } }, paperTheme);
    /* Actual: a plot 64 px wide holds 1 px bars 5 px apart in a group, and the groups are 9 px apart: Q2's s2 and Q3's s0 overlap. */
    const bars = layout.kind === "chart" ? layout.bars : [];
    expect(
      bars.flatMap((a, i) =>
        bars
          .slice(i + 1)
          .filter((b) => overlaps(a, b))
          .map(() => i),
      ),
    ).toEqual([]);
  });

  it("F-26 (#897) an edge from a card to its own group is a diagnostic, and the rest is laid out", async () => {
    const src = 'group g0 "Group" {\n  service n0 "A"\n  service n1 "B"\n}\nn0 --> g0\nn0 --> n1';
    const one = await lay("arch", { src, dir: undefined, box: { w: 480, h: 320 } }, paperTheme);
    expect(one.errors).toEqual(["E_OWN_GROUP@5"]);
    expect(one.layout.kind === "graph" && one.layout.edges.map((e) => `${e.id}`)).toEqual([one.graph!.edges[1]!.id]);
    expect(Object.keys(one.layout.kind === "graph" ? one.layout.nodes : {})).toEqual(["n0", "n1"]);
  });

  it("F-90 (#980) a group nested in a group of its own id is a diagnostic, and the layout returns", async () => {
    const src = 'group a "A" {\n  group a "A2" {\n    service x\n  }\n}\nservice y\ny --> x';
    const g = parseDiagram("arch", src)!;
    expect(g.groups.filter((x) => x.parent === x.id)).toEqual([]);
    /* Actual, before: no diagnostic, the inner `a` had the parent `a`, and `layoutGraph` never returned. */
    const one = await lay("arch", { src, dir: undefined, box: { w: 480, h: 320 } }, paperTheme);
    expect(one.errors).toEqual(["E_DUPLICATE_ID@2"]);
    expect(Object.keys(one.layout.kind === "graph" ? one.layout.nodes : {}).sort()).toEqual(["x", "y"]);
    expect(one.layout.kind === "graph" && one.layout.edges.length).toBe(1);
  });

  it("F-91 (#981) a card and a group with one id are a diagnostic, and the layout does not throw", async () => {
    const src = 'group a "A" {\n  service x\n}\nservice a\nx --> a';
    /* Actual, before: ELK said UnsupportedGraphException, and nothing was reported. The card is the
       second declaration of `a`, so it is the one refused; the edge then names the group that holds
       `x`, which is `E_OWN_GROUP`. */
    const one = await lay("arch", { src, dir: undefined, box: { w: 480, h: 320 } }, paperTheme);
    expect(one.errors).toEqual(["E_DUPLICATE_ID@4", "E_OWN_GROUP@5"]);
    expect(Object.keys(one.layout.kind === "graph" ? one.layout.nodes : {})).toEqual(["x"]);
  });

  it("a card with its group's id is a diagnostic, and the group's box holds its other cards", async () => {
    const src = 'group api "API" {\n  service api "API"\n  db store "Store"\n}\napi --> store';
    const one = await lay("arch", { src, dir: undefined, box: { w: 480, h: 320 } }, paperTheme);
    expect(one.errors).toEqual(["E_DUPLICATE_ID@2", "E_OWN_GROUP@5"]);
    expect(Object.keys(one.layout.kind === "graph" ? one.layout.nodes : {})).toEqual(["store"]);
  });
});
