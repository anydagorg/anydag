/**
 * The grammar half of the conformance suite (`spec/conformance/grammar/`, #685), held to the
 * fourteen parsers in `src/dsl/`.
 *
 * A case is a fence's body (`input.dsl`), the fence's attributes when the parse reads any
 * (`fence.json`: `dir`, `aspect`, `layout`), and what a reader of that grammar must agree on
 * (`expected.json`). The projection below is the result model `spec/grammars.md` defines: the
 * things a diagram says (its nodes, rows, edges, groups and lanes; a sequence's participants and
 * events; a chart's data) and its diagnostics, and none of what the layout or the theme decides.
 * It is the only part a second runner writes again.
 *
 * `SPEC_UPDATE=1 npx vitest run test/spec-grammars.test.ts` writes what the parsers answer over each
 * expected file, `about` kept. A changed expected file is a change to a grammar: read it as one.
 */
import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import type { ChartModel } from "../src/dsl/chart";
import { parseItem, type Parseable } from "../src/dsl/diagnose";
import type { Diagnostic, Edge, Graph, Group, Lane, Node, Row } from "../src/dsl/ir";
import type { Participant, SeqEvent, SequenceModel } from "../src/dsl/sequence";

const ROOT = path.resolve(__dirname, "../spec/conformance/grammar");
const UPDATE = process.env.SPEC_UPDATE === "1";

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
type Obj = { [k: string]: Json };

/** An object with every `undefined` left out, which JSON has no word for. */
const defined = (o: Record<string, unknown>): Obj => JSON.parse(JSON.stringify(o)) as Obj;

/** A list left out when it is empty, so a case says only what its diagram has. */
const some = <T>(list: readonly T[] | undefined, each: (x: T) => Json): Json[] | undefined =>
  list && list.length ? list.map(each) : undefined;

/** Diagnostics without their message, `warn` spelled `warning`, in line, column, code order. */
function diagnostics(list: readonly Diagnostic[]): Json {
  return list
    .map((d) =>
      defined({
        line: d.line,
        col: d.col,
        code: d.code,
        severity: d.severity === "warn" ? "warning" : d.severity,
        target: d.target,
      }),
    )
    .sort(
      (a, b) =>
        (a.line as number) - (b.line as number) ||
        ((a.col as number) ?? 0) - ((b.col as number) ?? 0) ||
        String(a.code).localeCompare(String(b.code)),
    );
}

const row = (r: Row): Json =>
  defined({ id: r.id, name: r.name, kind: r.kind, detail: r.detail, tags: some(r.tags, (t) => t), vis: r.vis, fk: r.fkHue });

const node = (n: Node): Json =>
  defined({
    id: n.id,
    kind: n.kind,
    title: n.title,
    meta: n.meta,
    desc: n.desc,
    stereotype: n.stereotype,
    group: n.group,
    lane: n.lane,
    status: n.status,
    hue: n.hue,
    icon: n.icon,
    root: n.root || undefined,
    async: n.async || undefined,
    external: n.external || undefined,
    bold: n.bold || undefined,
    italic: n.italic || undefined,
    align: n.align,
    col: n.col,
    x: n.x,
    y: n.y,
    w: n.w,
    h: n.h,
    rows: some(n.rows, row),
    compartments: some(n.compartments, (c) => c.map(row)),
    loose: n.loose?.ref,
    line: n.line,
  });

const edge = (e: Edge): Json =>
  defined({
    from: defined({ node: e.from.node, row: e.from.row }),
    to: defined({ node: e.to.node, row: e.to.row }),
    dash: e.dash,
    quiet: e.quiet,
    head: e.head,
    tail: e.tail,
    label: e.label,
    label2: e.label2,
    bus: e.bus,
    hue: e.hue,
    danger: e.danger || undefined,
    line: e.line,
  });

const group = (g: Group): Json =>
  defined({
    id: g.id,
    label: g.label,
    sublabel: g.sublabel,
    parent: g.parent,
    level: g.level,
    shape: g.shape,
    dir: g.dir,
    hue: g.hue,
    x: g.x,
    y: g.y,
    w: g.w,
    h: g.h,
    line: g.line,
  });

const lane = (l: Lane): Json => defined({ id: l.id, label: l.label, hue: l.hue, line: l.line });

function graph(g: Graph): Obj {
  return defined({
    model: "graph",
    type: g.type,
    dir: g.dir,
    nodes: g.nodes.map(node),
    edges: g.edges.map(edge),
    groups: some(g.groups, group),
    lanes: some(g.lanes, lane),
    diagnostics: diagnostics(g.diagnostics),
  });
}

const participant = (p: Participant): Json =>
  defined({ id: p.id, kind: p.kind, title: p.title, meta: p.meta, icon: p.icon, hue: p.hue, line: p.line });

function event(e: SeqEvent): Json {
  switch (e.t) {
    case "msg":
      return defined({ t: e.t, from: e.from, to: e.to, text: e.text, style: e.style, mono: e.mono || undefined, line: e.line });
    case "activate":
    case "deactivate":
      return defined({ t: e.t, who: e.who, line: e.line });
    case "note":
      return defined({ t: e.t, over: e.over, text: e.text, line: e.line });
    case "fragment":
      return defined({
        t: e.t,
        kind: e.kind,
        branches: e.branches.map((b) => defined({ label: b.label, events: b.events.map(event), line: b.line })),
        line: e.line,
        end: e.end,
      });
  }
}

const sequence = (s: SequenceModel): Obj =>
  defined({
    model: "sequence",
    participants: s.participants.map(participant),
    events: s.events.map(event),
    diagnostics: diagnostics(s.diagnostics),
  });

const chart = (c: ChartModel): Obj =>
  defined({
    model: "chart",
    form: c.form,
    stacked: c.stacked,
    horizontal: c.horizontal,
    values: c.values,
    legendAt: c.legendAt,
    unit: c.unit,
    min: c.min,
    max: c.max,
    hero: c.hero,
    categories: c.categories,
    series: some(c.series, (s) =>
      defined({ id: s.id, title: s.title, values: s.values, hue: s.hue, icon: s.icon, line: s.line }),
    ),
    slices: some(c.slices, (s) => defined({ id: s.id, title: s.title, value: s.value, hue: s.hue, icon: s.icon, line: s.line })),
    diagnostics: diagnostics(c.diagnostics),
  });

/** A case's answer: the parse, projected; `{"model": null}` for a type with no grammar. */
function answer(type: string, body: string, fence: Partial<Parseable>): Obj {
  const m = parseItem({ ...fence, type, body });
  if (m === null) return { model: null };
  switch (m.kind) {
    case "graph":
      return graph(m);
    case "sequence":
      return sequence(m);
    case "chart":
      return chart(m);
  }
}

const dirs = (at: string): string[] =>
  fs.existsSync(at)
    ? fs
        .readdirSync(at, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
        .sort()
    : [];

const readJson = <T>(file: string): T => JSON.parse(fs.readFileSync(file, "utf8")) as T;

for (const type of dirs(ROOT)) {
  describe(`spec conformance: grammar ${type}`, () => {
    for (const name of dirs(path.join(ROOT, type)))
      it(`parses ${name}`, () => {
        const dir = path.join(ROOT, type, name);
        /* The file's last line break ends its last line, as a fence's closing line ends a body. */
        const body = fs.readFileSync(path.join(dir, "input.dsl"), "utf8").replace(/\n$/, "");
        const fenceFile = path.join(dir, "fence.json");
        const fence = fs.existsSync(fenceFile) ? readJson<Partial<Parseable>>(fenceFile) : {};
        const file = path.join(dir, "expected.json");
        const had = fs.existsSync(file) ? readJson<Obj>(file) : {};
        const actual = { about: had.about ?? "", ...answer(type, body, fence) };
        if (UPDATE) fs.writeFileSync(file, `${JSON.stringify(actual, null, 2)}\n`);
        else expect(actual).toEqual(had);
      });
  });
}
