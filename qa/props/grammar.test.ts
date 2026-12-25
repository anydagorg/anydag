/**
 * J-DIAGRAM — the grammars (`src/dsl/parse.ts`) on generated sources: the lines an agent or a person
 * half-types, for all fourteen types (PR8). A parser must answer every source, and say what it could
 * not read where it is:
 *  G1 parsing never throws, for every type;
 *  G2 every diagnostic names a line of the source (1…lines), and a column inside it when it has one;
 *  G3 what is drawn names what is drawn — anything else is diagnosed, not invented: an edge names a
 *     card or group (the twelve graph types), a message, note or bar names a participant
 *     (`sequence`), and a chart's number is one a scale can hold (`chart`).
 *
 * `sequence` and `chart` do not go through `parseDiagram`: each has a model of its own
 * (`OWN_MODEL_TYPES`), so each has its own lines to half-type and its own G3.
 */
import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { DIAGRAM_TYPES } from "../../src/board/types";
import { parsing } from "../isolated";

import { parseChart } from "../../src/dsl/chart";
import { parseDiagram } from "../../src/dsl/parse";
import { parseSequence, seqParts } from "../../src/dsl/sequence";
import { LIMIT, runs } from "../runs";

/** The twelve types whose model is a `Graph`. */
const GRAPH_TYPES = [
  "flow",
  "erd",
  "state",
  "arch",
  "activity",
  "class",
  "usecase",
  "c4",
  "sketch",
  "mindmap",
  "timeline",
  "gitgraph",
];
const TYPES = [...GRAPH_TYPES, "sequence", "chart"];
const id = fc.constantFrom("a", "b", "c", "a1", "x_y", "ü", "日本", "", "1", "a-b");
const quoted = fc.constantFrom('"Title"', '"with \\"quote\\""', '"unterminated', '""', '"日本語 🎉"', "bare");
const word = fc.constantFrom(
  "step",
  "decision",
  "entity",
  "service",
  "state",
  "action",
  "class",
  "actor",
  "person",
  "system",
  "box",
  "lane",
  "group",
  "note",
  "commit",
  "branch",
  "merge",
  "section",
  "*",
);
const arrow = fc.constantFrom("-->", "->", "<--", "..>", "--", "-->>", "||--o{", "=>");
const line = fc.oneof(
  fc.tuple(word, id, quoted).map((p) => p.join(" ")),
  fc.tuple(id, arrow, id).map((p) => p.join(" ")),
  fc.tuple(id, arrow, id, quoted).map((p) => p.join(" ")),
  fc.tuple(word, id, quoted, fc.constant("{")).map((p) => p.join(" ")),
  fc.tuple(word, id, quoted, fc.constantFrom("align=right", "align=middle", "align=", 'align="')).map((p) => p.join(" ")),
  fc.constant("}"),
  fc.constantFrom("", "  ", "% comment", "x=10 y=20", "hue=teal", "  indented child", "dir LR", "2026-01 : launch"),
  fc.string({ maxLength: 12 }),
);

/** What a person half-types in a `sequence`: participants, the four arrows, fragments, activation, notes. */
const seqArrow = fc.constantFrom("->>", "-->>", "->", "-)", "->>+", "-->>-", "-->", "=>");
const who = fc.constantFrom("a", "b", "web", "api", "ü", "日本", "+a", "-b", "a,b", "");
const seqLine = fc.oneof(
  fc.tuple(fc.constantFrom("participant", "actor"), who, quoted).map((p) => p.join(" ")),
  fc
    .tuple(
      fc.constantFrom("participant", "actor"),
      who,
      quoted,
      quoted,
      fc.constantFrom(
        "kind=db",
        "kind=person",
        "kind=nope",
        "hue=teal",
        "hue=nope",
        "icon=server",
        "icon=aws:sqs",
        "icon=",
        "x=1",
      ),
    )
    .map((p) => p.join(" ")),
  fc.tuple(who, seqArrow, who, fc.constantFrom(":", ""), quoted).map(([a, b, c, d, e]) => `${a} ${b} ${c} ${d} ${e}`),
  fc.tuple(fc.constantFrom("alt", "opt", "loop", "par"), quoted).map((p) => p.join(" ")),
  fc.tuple(fc.constantFrom("else", "and"), quoted).map((p) => p.join(" ")),
  fc.constantFrom("end", "end end", "else", "and"),
  fc.tuple(fc.constantFrom("activate", "deactivate"), who).map((p) => p.join(" ")),
  fc.tuple(fc.constantFrom("note over", "note left of", "note"), who, fc.constantFrom(":", ""), quoted).map((p) => p.join(" ")),
  fc.constantFrom("sequenceDiagram", "autonumber", "participant", "a ->>", "->> b", "a ->> b : "),
);

/** What a person half-types in a `chart`: a form, the data, the options — numbers good and bad. */
const num = fc.constantFrom(
  "0",
  "1",
  "-4",
  "3.5",
  "120",
  "-",
  "abc",
  "1e15",
  "1e16",
  "-1e16",
  "NaN",
  "Infinity",
  "0x10",
  "1_000",
  ".5",
  "5.",
  "",
);
const chartLine = fc.oneof(
  fc.constantFrom(
    "bar",
    "line",
    "pie",
    "donut",
    "bar stacked",
    "bar horizontal",
    "bar stacked horizontal",
    "bar sideways",
    'donut "1.2M" "users"',
    'donut "x"',
  ),
  fc.array(fc.constantFrom("Q1", "Q2", '"Q 3"', "日本", "-", "1"), { maxLength: 5 }).map((w) => `x ${w.join(" ")}`),
  fc
    .tuple(
      fc.constantFrom("series", "slice"),
      id,
      quoted,
      fc.array(num, { maxLength: 5 }),
      fc.constantFrom("", "hue=teal", "hue=nope", "icon=server", "icon=nope", "x=1"),
    )
    .map(([k, i, q, ns, m]) => `${k} ${i} ${q} ${ns.join(" ")} ${m}`),
  fc.constantFrom(
    "legend none",
    "legend right",
    "legend bottom",
    "legend top",
    "legend",
    'legend solid "in sync"',
    "values",
    "unit",
    'unit "k€"',
    'unit "k" "m"',
  ),
  fc.tuple(fc.constantFrom("min", "max"), num).map((p) => p.join(" ")),
  fc.constantFrom("series", "slice", "x", "bar stacked horizontal pie"),
);

type Parsed = NonNullable<ReturnType<typeof parseDiagram>>;

/** G2: each diagnostic on a line of the source, its column inside that line. */
function placed(g: { diagnostics: Parsed["diagnostics"] }, type: string, lines: string[], src: string) {
  const n = Math.max(1, lines.length);
  for (const d of g.diagnostics) {
    const where = `${type} ${d.code} at ${d.line}:${d.col} of ${n} lines:\n${src}`;
    expect(d.line >= 1 && d.line <= n, where).toBe(true);
    if (d.col !== undefined) expect(d.col, where).toBeLessThanOrEqual((lines[d.line - 1] ?? "").length + 1);
  }
}

/** G3: an edge to nothing drawn comes with an error. */
function anchored(g: Parsed, type: string, src: string) {
  if (type === "mindmap" || type === "timeline" || type === "gitgraph") return;
  const drawn = new Set([...g.nodes.map((x) => x.id), ...g.groups.map((x) => x.id), ...g.lanes.map((x) => x.id)]);
  const said = g.diagnostics.some((d) => d.severity === "error");
  for (const e of g.edges)
    if (!drawn.has(e.from.node) || !drawn.has(e.to.node))
      expect(said, `${type} edge ${e.from.node}→${e.to.node} names nothing drawn, undiagnosed:\n${src}`).toBe(true);
}

const odd = (l: string, c: string) => l.split(c).length % 2 === 0;

/** G3 for `sequence`: a message, a note or a busy bar is on a participant that has a column. */
function onParticipants(m: ReturnType<typeof parseSequence>, src: string) {
  const drawn = new Set(m.participants.map((p) => p.id));
  const named = (who: string, what: string) =>
    expect(drawn.has(who), `sequence ${what} names ${JSON.stringify(who)}, which has no column:\n${src}`).toBe(true);
  const { messages, notes } = seqParts(m.events);
  for (const e of messages) {
    named(e.from, "message from");
    named(e.to, "message to");
  }
  for (const n of notes) for (const o of n.over) named(o, "note over");
  const walk = (list: typeof m.events) => {
    for (const e of list) {
      if (e.t === "activate" || e.t === "deactivate") named(e.who, e.t);
      if (e.t === "fragment") for (const b of e.branches) walk(b.events);
    }
  };
  walk(m.events);
  expect(new Set(m.participants.map((p) => p.id)).size, `sequence repeats a participant:\n${src}`).toBe(m.participants.length);
}

/** G3 for `chart`: one id names one series or slice, and every number it holds is one a scale can draw. */
function drawable(m: ReturnType<typeof parseChart>, src: string) {
  const ids = [...m.series, ...m.slices].map((x) => x.id);
  expect(new Set(ids).size, `chart repeats an id, undiagnosed:\n${src}`).toBe(ids.length);
  const numbers = [...m.series.flatMap((x) => x.values), ...m.slices.map((x) => x.value), m.min, m.max];
  for (const n of numbers)
    if (n !== null && n !== undefined) expect(Number.isFinite(n) && Math.abs(n) <= 1e15, `chart holds ${n}:\n${src}`).toBe(true);
}

/** The lines a type is half-typed from: the shared ones, and its own for the two with a model of their own. */
const linesOf = (type: string) =>
  fc.array(
    type === "sequence" ? fc.oneof(line, seqLine, seqLine) : type === "chart" ? fc.oneof(line, chartLine, chartLine) : line,
    { maxLength: 14 },
  );

describe("grammars", () => {
  it(
    "G1–G3 on generated sources, all fourteen types",
    () => {
      fc.assert(
        fc.property(
          fc.constantFrom(...TYPES).chain((type) => fc.tuple(fc.constant(type), linesOf(type))),
          ([type, lines]) => {
            /* An unclosed `"` string runs to the end of the source on purpose (a string may span lines), and
               a diagnostic then lands past the end of the last line it read: skipped here, not a finding.
               (An unclosed backtick was F-11, fixed by #821: it ends at its line.) */
            fc.pre(!lines.some((l) => odd(l, '"')));
            const src = lines.join("\n");
            if (type === "sequence") {
              const m = parseSequence(src);
              placed(m, type, lines, src);
              onParticipants(m, src);
              return;
            }
            if (type === "chart") {
              const m = parseChart(src);
              placed(m, type, lines, src);
              drawable(m, src);
              return;
            }
            const g = parseDiagram(type, src);
            if (!g) return;
            placed(g, type, lines, src);
            anchored(g, type, src);
          },
        ),
        { numRuns: runs() },
      );
    },
    LIMIT,
  );

  it("every type answers, and the fourteen are the app's own list", () => {
    expect([...TYPES].sort()).toEqual([...DIAGRAM_TYPES].sort());
    for (const type of GRAPH_TYPES) expect(parseDiagram(type, ""), type).not.toBeNull();
  });
});

describe("findings", () => {
  it("F-11 (#821) a stray backtick does not swallow the next line's declaration", () => {
    const g = parseDiagram("flow", 'step a "A"\n`\nstep b "B"\na --> b')!;
    /* Fixed: the run ends at its line (E_UNTERMINATED_STRING on line 2), `step b` is declared and the edge drawn. */
    expect(g.nodes.map((n) => n.id)).toEqual(["a", "b"]);
    expect(g.diagnostics.map((d) => [d.line, d.code])).toEqual([[2, "E_UNTERMINATED_STRING"]]);
  });

  it("F-23 (#893) a stray } in a chart or a sequence is diagnosed, not looped on", async () => {
    /* Fixed: the brace is skipped with its statement (`E_UNEXPECTED` on its line) and the lines after it are read. */
    expect(await parsing("chart", "}")).toBe("done");
    expect(await parsing("sequence", 'participant a "A"\n}')).toBe("done");

    const chart = parseChart('bar\n}\nx a b\nseries s "S" 1 2');
    expect(chart.diagnostics.map((d) => [d.line, d.code])).toEqual([[2, "E_UNEXPECTED"]]);
    expect(chart.series.map((x) => x.id)).toEqual(["s"]);
    expect(
      parseChart("x }")
        .diagnostics.filter((d) => d.code === "E_UNEXPECTED")
        .map((d) => d.line),
    ).toEqual([1]);

    const seq = parseSequence('participant a "A"\n}\nparticipant b "B"\na ->> b "hi"');
    expect(seq.diagnostics.map((d) => [d.line, d.code])).toEqual([[2, "E_UNEXPECTED"]]);
    expect(seq.participants.map((p) => p.id)).toEqual(["a", "b"]);
    for (const src of ["x }", "a ->> b }"]) expect(await parsing("sequence", src), src).toBe("done");
  });
});
