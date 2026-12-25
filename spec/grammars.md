# The diagram grammars, v0.2 (draft)

A board's fences hold diagrams in fourteen grammars. What each grammar says is written in
[`docs/dsl/`](../docs/dsl/common.md), one sheet per type, and this spec does not copy it. This page
defines what a **reader** of a grammar must agree on, so that a second implementation can be checked
against [`conformance/grammar/`](conformance/grammar) the way the file formats are checked against
the rest of the suite (#685).

A reader takes a fence's **body** (the lines between the fence lines, LF) and the three fence
attributes a parse reads (`dir`, `aspect`, `layout`; see [`board.md`](board.md)), and returns one
of three models. The model is what the diagram *says*: the things in it, how they are joined and
grouped, and what is wrong with the text. **Nothing the layout or the theme decides is in it**: no
position a layout computes, no size, no colour beyond the hue a statement names or inherits, no
legend. Those depend on ELK and on the theme, and no spec can pin them byte for byte.

| Types | Model |
|---|---|
| `erd` `flow` `arch` `state` `activity` `class` `usecase` `c4` `mindmap` `timeline` `gitgraph` `sketch` | **graph** |
| `sequence` | **sequence** |
| `chart` | **chart** |

A fence whose type has no grammar (`md`, `image`, a type written ahead of its renderer) has no
model: `{"model": null}`.

## The graph model

```jsonc
{
  "model": "graph",
  "type": "arch",                 // the fence's type
  "dir": "LR" | "TB" | "radial",  // the fence's `dir=`, or the type's own direction
  "nodes": [{
    "id", "kind", "title", "line",
    // when the statement gives them:
    "meta", "desc", "stereotype", "group", "lane", "status", "hue", "icon", "col",
    "root", "async", "external", "bold", "italic",   // true, or left out
    "align": "left" | "center" | "right",  // a sketch shape's `align=`, as written
    "x", "y", "w", "h",           // the author's numbers (sketch, layout=fixed, w=), never a layout's
    "rows": [{"id", "name", "kind", "detail"?, "tags"?, "vis"?, "fk"?}],
    "compartments": [[row, …], …], // a class's attributes and methods, apart
    "loose": "ghost"              // a stub the reader made for an edge end that names nothing
  }],
  "edges": [{
    "from": {"node", "row"?}, "to": {"node", "row"?},
    "dash": bool, "quiet": bool, "head", "tail", "line",
    "label"?, "label2"?, "bus"?, "hue"?, "danger"?: true
  }],
  "groups": [{"id", "label", "level", "shape", "line", "sublabel"?, "parent"?, "dir"?, "hue"?, "x"?, "y"?, "w"?, "h"?}],
  "lanes": [{"id", "label", "line", "hue"?}],
  "diagnostics": [ … ]
}
```

- **Order is part of the answer**: nodes, edges, groups and lanes in the order the reader makes
  them, which is the order of the statements, with what a statement implies (an edge's loose end, a
  `[*]` pseudostate, a group's edge in an ERD) where the statement is.
- **Ids a reader makes** are part of it too: `__loose-<n>` for an edge end that names nothing,
  `__start-<n>` and `__end-<n>` for `[*]`, `m<n>` for a mindmap topic, `t<n>` for a timeline
  entry, `s<n>` for its section, `c<n>` for a commit. They are positions, as a board's automatic item
  ids are (open question 10 in [`open-questions.md`](open-questions.md)).
- **`align` is what the line says, never a default.** `align=` places the words of a sketch `box`,
  `text`, `sticky` or geometric shape. A node without it has no `align` in the model, and is drawn as
  it was before the key existed: a box, a text and a sticky from the left, a geometric shape centred.
  A value that is not one of the three, or the key on any other sketch statement, is
  `W_UNKNOWN_ATTR` with a `col` (the value's, or the key's) and leaves `align` out. In the other
  types it is an unknown key like any other.
- **What a reader derives** is in it: a node in a hued group wears the group's hue, an ERD's `fk=`
  row draws an edge, a timeline entry's dates are its `meta`. A second implementation has to derive
  the same.
- `groups` and `lanes` are left out when the diagram has none, and so are `rows` and
  `compartments`.

## The sequence model

```jsonc
{
  "model": "sequence",
  "participants": [{"id", "kind", "title", "line"?, "meta"?, "icon"?, "hue"?}],
  "events": [
    {"t": "msg", "from", "to", "text", "style": "call" | "return" | "plain" | "async", "mono"?: true, "line"},
    {"t": "activate" | "deactivate", "who", "line"},
    {"t": "note", "over": ["…"], "text", "line"},
    {"t": "fragment", "kind": "alt" | "opt" | "loop" | "par", "branches": [{"label", "events": [ … ], "line"}], "line", "end"?}
  ],
  "diagnostics": [ … ]
}
```

A participant used but never declared is added where it is first named, with no `line`.

## The chart model

```jsonc
{
  "model": "chart",
  "form": "bar" | "line" | "pie" | "donut", "stacked": bool, "horizontal": bool, "values": bool,
  "legendAt"?, "unit"?, "min"?, "max"?, "hero"?: {"value", "label"?},
  "categories": ["…"],
  "series"?: [{"id", "title", "values": [number | null], "hue"?, "icon"?, "line"}],
  "slices"?: [{"id", "title", "value": number | null, "hue"?, "icon"?, "line"}],
  "diagnostics": [ … ]
}
```

`null` in a value is a gap: a `-`, or a word that is not a number.

## Diagnostics

`{"line", "col"?, "code", "severity": "error" | "warning", "target"?: {"what", "id"}}`, sorted by
line, then column (absent counts as 0), then code. `line` is 1-based **in the body**, so a board
adds the fence's own line to place it in the file. The code is the contract and the message is not
part of the format, as everywhere in this spec. The codes and what each means are in
[`docs/dsl/`](../docs/dsl/common.md) and in
[`docs/architecture/diagnostics.md`](../docs/architecture/diagnostics.md).

An edge between a card or a group and a group that holds it, at any depth and either way round, is
`E_OWN_GROUP` at the end that names the holding group. The edge stays in `edges`, and a layout draws
nothing for it.

Cards and groups share one namespace. A card or a group declared with an id an earlier card or group
has is `E_DUPLICATE_ID` on that id and is left out of the model; what a refused group holds is read
as if written in the group around it. A lane declared with an earlier lane's id is `E_DUPLICATE_ID`
on that id, and what it holds is in the earlier lane.

## The cases

```
conformance/grammar/<type>/<case>/input.dsl      the body; the file's last line break ends its last line
conformance/grammar/<type>/<case>/fence.json     optional: {"dir"?, "aspect"?, "layout"?}
conformance/grammar/<type>/<case>/expected.json  the model, and an `about`
```

Every type has a `reference` case, the first fence of its type on the reference boards the app
ships, which is a real diagram that parses clean. The shared grammar's nine types each have
`edges-and-groups`, `strings-and-comments` and `errors`. The rest are the cases a type's own grammar
needs. AnyDag's runner is [`test/spec-grammars.test.ts`](../test/spec-grammars.test.ts), in
`npm run checks`.

## Oddities

As in the rest of the spec, a case records what the reference implementation does, and one that is
surprising is marked in its `about` and listed in [`open-questions.md`](open-questions.md) with its
issue: [#686](https://github.com/timscave/anydag/issues/686),
[#687](https://github.com/timscave/anydag/issues/687),
[#688](https://github.com/timscave/anydag/issues/688).
