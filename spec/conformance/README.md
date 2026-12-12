# The conformance suite, v0.2 (draft)

Input files and the answers a reader or a writer must give for them. There is no code here, so any
implementation in any language can run the suite. AnyDag's own runner is
[`test/spec-conformance.test.ts`](../../test/spec-conformance.test.ts), and it runs in `npm run checks`.
AnyDag's Rust core runs the cases for what it decides itself (the vault's paths and names, and
whether a text opens with a frontmatter block) in
[`core/anydag-core/tests/spec.rs`](../../core/anydag-core/tests/spec.rs), under `cargo test`.

The suite is dedicated to the public domain ([CC0 1.0](LICENSE.md)). Copy it into any test suite.

## Layout

```
conformance/
  <kind>/read/<case>/input.<ext>       a file
  <kind>/read/<case>/expected.json     what a reader reports for it
  <kind>/write/<case>/input.<ext>      a file
  <kind>/write/<case>/edit.json        an edit
  <kind>/write/<case>/output.<ext>     the bytes the writer leaves, exactly
  <kind>/write/<case>/expected.json    instead of output: {"refused": true}, nothing written
  vault/paths.json  vault/names.json  vault/ids.json  references/resolve.json
  note/weeks.json  note/occurrences.json
  grammar/<type>/<case>/input.dsl      a fence's body
  grammar/<type>/<case>/fence.json     optional: the fence's dir, aspect, layout
  grammar/<type>/<case>/expected.json  the model a reader of that grammar reports
```

The grammar cases and their model are defined in [`../grammars.md`](../grammars.md). AnyDag runs them
with [`test/spec-grammars.test.ts`](../../test/spec-grammars.test.ts).

`<kind>` is `board` (`.board.md`), `note` (`.md`), `quiz` (`.quiz.md`), `table` (`.table.md`)
or `references` (read only, `.md` or `.board.md`). Every `expected.json` and `edit.json` has an
`about`: one sentence saying what the case holds. It is not part of the answer, and a runner copies
it across before comparing.

**Read the files as bytes.** Line endings, byte-order marks and the presence of a final line break
are what many cases are about. The repository's `.gitattributes` marks this folder `-text` so that
git never converts them. A copy of the suite must keep that.

## How a case passes

- **Reading.** Decode `input.<ext>` as UTF-8, keeping any byte-order mark. Read it, project the
  result into the model below, and compare it with `expected.json` without `about`, as JSON values.
  Object key order does not matter. Array order does.
- **Writing.** Apply `edit.json` to `input.<ext>`. If an `output.<ext>` is there, the result must
  equal it byte for byte. If an `expected.json` is there, the writer must refuse and write nothing.
- **JSON-only files.** Each holds a list of cases, and each case has its input and `expected`. A
  runner computes its answer and compares.

Fields a reader has no value for are **left out**, never `null`, except where the model below says
`null`. The suite never checks a diagnostic's `message`, only its `code`, `severity`, `line`,
`col` and the id fields. The order diagnostics are reported in is not part of the format, so the
expected lists are sorted by `line`, then `col` (absent counts as 0), then `code`, and a runner
sorts its own the same way.

A **diagnostic** is `{"line", "col"?, "code", "severity": "error" | "warning", "question"?, "tab"?}`.

## The result model

### Board ([`board.md`](../board.md))

```jsonc
{
  "title": "…" | null,
  "pages": [{"id", "name"}],
  "flow": {"width", "gap"},
  "items": [{
    "id", "type", "prose": bool, "line",
    "attrs": [["key", value], …],          // in order; value is a string, number or true
    "body",                                // LF, no fence lines
    "page", "note": bool, "hidden": bool,
    // when present and valid:
    "x", "y", "w", "h", "title", "subtitle", "hue", "group", "dir", "frame", "aspect", "layout", "as", "src"
  }],
  "links": [{
    "id", "fence",
    "from": {"item", "node"?, "group"?: true}, "to": {…},
    "dash": bool, "head", "tail", "label"?, "label2"?, "hue"?, "quiet"?: true,
    "via"?: {"x", "y"}, "text"?, "loose"?: "from" | "to", "line"
  }],
  "diagnostics": [ … ]                     // the board's; `warn` is written `warning`
}
```

Edit: `{"ops": [patch ops]}`, after which the server's stamp runs, or `{"title": "…"}`.

### Note ([`note.md`](../note.md))

```jsonc
{
  "bom": bool,
  "frontmatter": "inner text" | null,       // the lines between the two `---`
  "body",                                   // everything after the block, as written
  "title": "…" | null,
  "id": "k3f9x2m1qa" | null | false,        // false: a foreign `id:`
  "kind": "task" | "event" | "project" | "note" | null,
  "task": {"state", "number"?, "priority"?, "due"?, "start"?, "who"?, "week"?, "day"?, "parent"?, "blockedBy"?} | null,
  "log"?: [{"at"?, "text"}],                // a task's log, when it has the section
  "project": {"state", "target"?, "milestones"?: [{"name", "date"?}]} | null,
  "joins"?: {"project", "milestone"?},      // only when the note is in a project
  "event": {"start", "end"?, "where"?, "repeat"?, "until"?, "skip"?, "remind"?, "from"?, "uid"?} | null,
  "tags": ["…"],
  "refs": [reference],
  "math": [{"tex", "display": bool, "block": bool}]
}
```

Edit: `{"frontmatter": {key: "value" | null}}`, `{"task": {"kind"?, "number"?, "state"?, "priority"?,
"due"?, "start"?, "who"?, "week"?, "day"?}}`, `{"relations": {"parent"?, "blockedBy"?}}`,
`{"event": {"kind"?, "start"?, "end"?, "where"?}}`, `{"project": {"kind"?, "state"?, "target"?, "milestones"?: [{"name", "date"?}]}}`,
`{"join": {"project"?, "milestone"?}}` (each a value or `null`), `{"series": {"repeat"?, "until"?,
"skip"?}}` (`skip` a list of dates, or `null`), `{"remind": "…" | null}`, `{"kept": {"from", "uid"} | null}`, `{"tags": {"add"?, "remove"?, "rename"?}}`, `{"title":
"…"}`, `{"log": {"at", "text"}}` (one entry added to a task's log), `{"hand": {"to", "at", "text"?}}`
(a task handed to the agent `to`, or back to the person with `null`: *Handing a task over*), `{"turn": {"to", "number"?, "now",
"zone"?, "weekStart"?}}` or a list of them applied in order (*Turning into another kind*), or `{"adopt":
{"project"}}` (a sub-task taken by the task made that project), or `{"upgrade": {"number"?, "project"?,
"projects"?}}` (*Converting the lines written before v0.2*: refused when there is nothing to write).

### Quiz ([`quiz.md`](../quiz.md))

```jsonc
{
  "frontmatter": "the whole block, both `---` lines and the break after" | null,
  "description", "shuffle": bool,
  "questions": [{
    "id"?, "prompt", "body",
    "options": [{"text", "correct", "pin", "pinned", "line"}],
    "why", "open", "card", "multiFlag", "multi", "stray"?, "line"
  }],
  "diagnostics": [ … ]
}
```

Edit: `{"ops": [quiz ops]}`. A case never relies on a random id, so every `set` names one.

### Table ([`table.md`](../table.md))

```jsonc
{
  "frontmatter": "the whole block" | null,
  "description",
  "tabs": [{
    "id"?, "name", "sortText"?, "sort": [{"column", "desc"}], "filterText"?, "filter": [{"column", "op", "value"}],
    "extra": [["key", value]], "line",
    "columns": [{"id"?, "name", "type", "options"?, "w"?, "extra": […]}],
    "rows": [{"id"?, "h"?, "cells": ["text"], "values": [{"ok": bool, "value"}], "extra": […], "line"}]
  }],
  "diagnostics": [ … ]                      // `WT_CELL` included
}
```

A row's `values` hold one entry per column: the cell read by its column's type (`ok: false` keeps
the text). Edit: `{"ops": [table ops]}`, after the stamp. Every row in a write case has an id
already, so no case relies on a random id.

### References ([`references.md`](../references.md))

`{"refs": [{"id", "wiki"?, "task"?, "type": "link" | "embed", "part"?, "text"}]}`.

### The JSON-only files

| File | Each case | `expected` |
|---|---|---|
| `vault/paths.json` | `path`, vault-relative, classified with the file's `types` as the attachment extensions | `{"kind", "name"}`, or `null` when it is no document |
| `vault/names.json` | `name` a writer would create | `true` when the name is refused |
| `vault/ids.json`, `front` | `text`, a whole document | its id, `null` for none, `false` for a foreign one |
| `vault/ids.json`, `valid` | `value`, any JSON | whether it has the id shape |
| `vault/views.json`, `read` | `text`, a whole `.anydag/views.json` | the views it holds, by name: `[{"id", "name", "view"}]`, `view` with the keys of [`../vault.md`](../vault.md), *Kept views*, and no key it does not narrow by |
| `vault/views.json`, `write` | `before`, the file's object, and one `change`: `{"keep": {"id", "name", "view"}}`, `{"rename": {"id", "name"}}`, `{"project": {"from", "to"}}` or `{"tag": {"from", "to"}}` | the file's object after |
| `references/resolve.json` | `target` of a wikilink, against `docs` | the `name` of the document it resolves to, or `null` |
| `note/weeks.json`, `labels` | `value`, a `week:` value | the week it reads as, `YYYY-Www`, or `null` for none |
| `note/weeks.json`, `days` | `week`, a label, and `weekStart`, `0` Sunday to `6` Saturday | `{"first", "last"}`, the days the week holds |
| `note/weeks.json`, `holding` | `day`, a date, and `weekStart` | the label of the week that holds it |
| `note/occurrences.json` | `event`, a series as a reader reports it, the days `first` to `last` and the vault's `zone` (an IANA name) | the occurrences that touch those days, earliest first: `[{"date", "start", "end"?}]` |

## Changing the suite

A case is a claim about the format. Generate its answer from the reference implementation, then
**read it**: a fixture nobody read is not a spec. With AnyDag's runner,

```sh
SPEC_UPDATE=1 npx vitest run test/spec-conformance.test.ts test/spec-grammars.test.ts
```

writes every `expected.json`, `output.*` and JSON `expected` from the current code. Review the
diff before committing it. A change to an answer is a change to the format and needs a new spec
version (see [`../README.md`](../README.md), *Versioning*).
