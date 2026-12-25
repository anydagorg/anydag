# Tables (`.table.md`), v0.2 (draft)

A table is Markdown: an optional frontmatter, an optional description, then one **tab** per `##`
heading, each with one GFM table under it (its **grid**). The header cells declare typed columns,
and each row's first cell may carry the row's id.

```markdown
---
title: Hiring
---

Open roles for the quarter.

## Roles {#roles sort="opened:desc" filter="status!=closed"}

| Role {#role} | Team {#team select options="Core,Infra,Design"} | Opened {#opened date} | Budget {#budget number w=120} | Status {#status select options="open,closed"} |
|---|---|---|---:|---|
| Backend engineer {#r7k2m9} | Core | 2026-09-14 | 140,000 | open |
| SRE {#r3x8q1 h=48} | Infra | 2026-08-02 | 150 000 | closed |
```

## Reading

### The file

- **Frontmatter.** The frontmatter is found by the rule every kind shares ([`note.md`](note.md),
  *Frontmatter*): behind a byte-order mark if there is one (#460), and only when the `---` pair holds
  a mapping, nothing, or broken YAML that opens with a `key:` line (#643). A pair that holds
  anything else is description text. The model's `frontmatter` is the whole block without the
  mark. Case: `bom`.
- **Lines.** Lines end at LF, a CR before the LF belongs to the break, and every text below is
  joined with LF. Case: `crlf`.
- **Description.** Everything before the first tab's heading, trimmed of blank lines at both ends.
- **Code fences** (`` ``` `` or `~~~`, three or more, indented up to three spaces) are opaque. A
  heading or a grid inside one is text. A backtick fence whose info string holds a backtick is not a
  fence. A fence closes at a line of at least as many of the same character. Case: `open-fence`.
- **Tabs.** A tab starts at a `##` heading: a line of up to three spaces, `##`, then a space, a tab or
  the end of the line. `###` and `#` start none. The heading's text is trimmed and loses a
  closing `#` run. If it ends in `{…}` preceded by white space (or at the start), and the text inside
  reads as a **board attribute list** ([`board.md`](board.md), *The attribute list*) with no errors and
  at least one key, those are the tab's attributes and the name is what comes before. When
  several `{` could start the list, the first one that works is used. Keys: `#id`, `sort="…"`,
  `filter="…"`. Any other is `WT_UNKNOWN_ATTR` (warning) and is kept as `extra`, in order.
- **A tab's grid** is the first GFM table directly under its heading, before any other text. A GFM
  table is a header line that is not blank, then a **delimiter** line made only of `|`, `:`, `-` and
  blanks, holding a `-`, whose cells each match `:?-+:?`, with as many cells as the header. One of
  the two lines must hold an unescaped `|`. The grid's rows are the lines after the delimiter up
  to a blank line, any heading (`#` to `######`), a code fence or a `>` quote.
- **Stray text.** Anything else under a tab, whether before its grid or after it (a second table
  included), is kept as the tab's and reported once per tab as `WT_STRAY` at its first line. A grid
  above the first tab belongs to the description and is `WT_LOOSE_TABLE`. Cases: `no-table`,
  `stray-and-loose`.

### Cells

A row line is split into cells: up to three leading spaces and trailing blanks are dropped, then one
leading `|` and one trailing `|` (unless escaped). The rest is split at each `|` not preceded by `\`.
Each cell is trimmed, and its **text** is the cell with `<br>` (any case, `<br/>`, `<br />`) read as a
line break and `\|` read as `|`. Case: `cells`.

**Escapes (#823).** A run of `k` backslashes directly before a `|` or a `<br>` is an escape; any
other backslash is itself.

- Before a `|`, one backslash is dropped: `\|` is `|`, `\\|` is a backslash and a `|`. (A `|`
  preceded by a backslash never ends a cell, whatever the run.)
- Before a `<br>` (the three forms above), the run is halved, rounding down. With `k` even the tag
  is a line break; with `k` odd it is the text of the tag as written, `<br>` or `<BR />`: `\<br>`
  is the text `<br>`, `\\<br>` a backslash and a line break, `\\\<br>` a backslash and the text `<br>`.

A writer writes a cell's text so it reads back as itself: a line break is `<br>`, and in the text a
`|` takes one more backslash than it has, a literal `<br>` takes one more than twice those before
it, and a backslash that ends a line before a break is doubled. Lines are trimmed of white space at
either end, which the cell does not keep. Cases: `cell-escapes`, `cell-literal-br`, `cells-escapes`.

### Columns

Each header cell is a column. If the cell ends in an attribute list (the tab-heading rule, above),
the list is the column's attributes:

| Attribute | Means |
|---|---|
| `#id` | the column's id. A number is read as its text. |
| a bare flag naming a type: `text` `number` `date` `checkbox` `select` `link` | the column's type (the first such flag). Default `text`. |
| `options="a,b"` | a `select` column's choices: split at commas, trimmed, empties dropped, repeats dropped |
| `w=N` | the column's width in pixels. A positive number, rounded. Anything else is ignored. |
| anything else | `WT_UNKNOWN_ATTR` (warning), at the header cell's column, kept as `extra` |

The name is the cell's text without the list. Cases: `attrs`, `types`.

### Rows

A row's cells are matched to the columns by position. A missing cell is empty. Cells past the last
column are `WT_ROW_WIDTH` (warning, at the first extra cell's column) and are not read. The first
cell may end in an attribute list holding **only** `#id` and `h=N` (the row's height, positive and
rounded). A list with any other key is not attributes, so it stays part of the cell's text. Case:
`ids`, `numeric-ids`.

### Values

A cell's text is read by its column's type. An empty cell (after trimming) is `null` for every type
except `checkbox`, where it is `false`. A cell its type cannot read keeps its text and is `WT_CELL`
(warning, at the cell). `text` columns are never checked.

| Type | Reads |
|---|---|
| `text` | the text, as written |
| `number` | an optional sign, then digits, either plain or grouped in threes by `,`, a space or `_`, then an optional `.` fraction (or a sign and `.digits`). The value is the number with the group marks removed. |
| `date` | `YYYY-MM-DD`, a real day of the proleptic Gregorian calendar |
| `checkbox` | true for `[x] x true yes ✓ ✔ 1`, false for `[ ] [] false no 0` (any case) |
| `select` | the trimmed text, which must be one of `options` when the column has any |
| `link` | `[words](url)` or a bare URL, where the URL starts with `http://`, `https://`, `mailto:` or `dag:`. The value is `{text, url, ref?}`, `ref` being the `dag:` reference ([`references.md`](references.md)). |

Case: `types`.

### Sort and filter

`sort` is a comma-separated list of `column` or `column:asc` / `column:desc` (any case), where
`column` is a column id matching `[A-Za-z0-9_.\-/]+`. `filter` is a `;`-separated list of rules
`column op value`, with `op` one of `!= !~ >= <= = ~ > <` (longest first) and the value trimmed. A
part of the wrong shape, or one that names no column of the tab, is `WT_BAD_SORT` / `WT_BAD_FILTER`
on the heading and is left out. The text is kept as written (`sortText`, `filterText`). How the app
applies a sort or a filter is outside the format. Case: `sort-filter-bad`.

### Diagnostics

| Code | Severity | Line | Column |
|---|---|---|---|
| `ET_DUPLICATE_ID` | error | a tab's heading, a grid's header line (two columns), or the row | 1 |
| `WT_NO_ID` | warning | a tab with no id; once per grid for columns with none; once per tab, at the first row with none | 1 |
| `WT_UNKNOWN_ATTR` | warning | heading (col 1) or header line (the cell's column) | |
| `WT_ROW_WIDTH` | warning | the row | the first extra cell |
| `WT_CELL` | warning | the row | the cell |
| `WT_STRAY` `WT_LOOSE_TABLE` | warning | the first such line | 1 |
| `WT_BAD_SORT` `WT_BAD_FILTER` | warning | the heading | 1 |
| `WT_OPEN_FENCE` | warning | the fence | 1 |
| `WT_EMPTY` | warning | first line after the frontmatter | 1 |

Ids are compared per kind and per tab: two tabs, two columns of one tab, or two rows of one tab.
Case: `empty`, `basic`.

## Writing

**A write touches the smallest span that means it**: a cell's segment, a row's line, a header cell, a
tab's heading line. Rows nobody touched keep their bytes, alignment padding included, so two people
editing two rows merge.

- **Line endings.** The table is written in the canonical form ([`README.md`](README.md),
  *Conventions*): every line LF and no byte-order mark, a CRLF file's untouched lines included
  (#649). Case: `crlf-add-row`.
- **House form.** A row the writer writes whole is `| a | b |`: cells separated by ` | `, each cell
  being its text with line breaks as `<br>`, `|` as `\|`, a literal `<br>` and a backslash before a
  break escaped (*Cells*), and each line trimmed. The first cell
  carries `{#id h=N}` and any extra attributes. A header cell is the name, then
  `{#id <type> options="a,b" w=N}` (the type only when not `text`, commas in an option made spaces),
  then extras, with `|` escaped inside the braces. A delimiter cell is `---:` for a `number`
  column and `---` otherwise. A heading is `## <name> {#id sort="…" filter="…"}` with extras.
  Attribute lists are written as on a board ([`board.md`](board.md), *Writing an attribute list*).
- **The stamp.** Before any op list, every tab, column and row without an id is given one, and
  nothing else changes: a tab or a column takes the **slug** of its name (NFKD, marks dropped,
  lower case, every run of characters other than `a-z0-9` becomes `-`, trimmed of `-`, at most 32
  characters; `col` when nothing is left), with `-2`, `-3`, … when it is taken. A row takes `r` and
  five characters of the id alphabet (`0123456789abcdefghjkmnpqrstvwxyz`), random and unique in
  the tab. Case: `stamp-names`.

An edit is a list of ops, applied **in order** after the stamp. If any op is refused, nothing is
written. Ids name tabs, columns and rows. `before: null` means *to the end*.

| Op | Writes |
|---|---|
| `{"op": "cell", tab, row, column, value}` | that cell's segment only, in house form. A row short of cells is written whole. |
| `{"op": "addRow", tab, id?, values?: {column: text}, after?, before?}` | one new line in house form, after/before the row named, or at the grid's end. `id` is used when free. |
| `{"op": "removeRow", tab, row}` | removes that line |
| `{"op": "moveRow", tab, row, before}` | moves that line as it is |
| `{"op": "rowHeight", tab, row, h}` | the first cell's `{…}`. `null` takes it off. |
| `{"op": "addColumn", tab, id?, name, type?, options?, w?, after?, before?}` | **the whole grid**, in house form. Every row gains an empty cell. A tab with no grid gets one. |
| `{"op": "setColumn", tab, column, name?, type?, options?, w?}` | the header cell, and the delimiter cell when the type changes. `null` takes options or a width off. Cells are not rewritten. |
| `{"op": "removeColumn", tab, column}` / `{"op": "moveColumn", tab, column, before}` | **the whole grid**, in house form. A tab's last column is removed only when the tab has no rows. |
| `{"op": "addTab", id?, name, after?}` | a heading (and a blank line), after the tab named or at the end |
| `{"op": "setTab", tab, name?, sort?, filter?}` | the heading line. `null` or `""` takes a sort or a filter off. |
| `{"op": "removeTab", tab}` | the tab's whole span and the blank lines after it |
| `{"op": "moveTab", tab, before}` | moves the tab's span as it is |
| `{"op": "importCsv", id?, name, csv, after?}` | a new tab holding the CSV as its grid |

**Refused**: an op of the wrong shape (a missing or mistyped field, an unknown type, an `h` that is
not above zero); a tab, row or column id that names nothing; and removing a tab's last column while
it has rows, since a row is a line of the grid and its id is in its first cell, so a grid with no
columns would take every row and its id with it. Cases: `refused-shape`, `refused-unknown`,
`refused-last-column`.

A write that would change nothing returns the text unchanged. Rewriting a whole grid for a column
op re-pads every row of that tab. This is the one place the minimal-span rule gives way, and it is
listed in [`open-questions.md`](open-questions.md). Cases: one per op under
[`conformance/table/write/`](conformance/table/write).
