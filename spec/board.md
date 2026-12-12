# Boards (`.board.md`), v0.2 (draft)

A board is Markdown: an optional frontmatter, then fenced blocks with loose prose between them. Each
fence and each run of prose is an **item** drawn on the canvas. The diagram inside a fence is
written in one of the fourteen grammars in [`docs/dsl/`](../docs/dsl/common.md). This document
covers everything around the grammars.

````
---
title: What runs where
---

Some prose: an `md` item of its own.

```arch {#infra x=0 y=0 title="Services" dir=LR}
service api "API"
service db "Postgres" icon=postgresql
api --> db
```

```edges
infra.api --> notes "documented in"
```
````

## Reading

### Line endings and the byte-order mark

A CR before an LF is part of the line break. An LF on its own is the whole break. A U+FEFF at offset
0 is part of no line and no item. A reader sees the file as its **LF twin without the mark**: every
body and prose text is LF, and line numbers are the same as in the file. Cases: `crlf`,
`mixed-eol`, `bom`, `bom-no-frontmatter`.

### Frontmatter

The frontmatter is found by the rule every kind shares ([`note.md`](note.md), *Frontmatter*):
after any mark, a leading `---` pair whose closing `---` ends its line, and whose inner text is a
YAML mapping, blank, or a broken block that opens with a `key:` line (#643). The text between is
read as YAML. A pair that is none of these is not a frontmatter: it is the start of the board, and
reads as loose prose like any other text. So does a pair whose closing line has text after the
`---` (`---abc`). Cases: `frontmatter-not-mapping`, `frontmatter-trailing-text`.
- YAML that cannot be read, a duplicate key included, is `EB_FRONTMATTER` on line 1. The board then
  reads every key as absent. Cases: `frontmatter-invalid`, `frontmatter-duplicate-key`.

| Key | Meaning |
|---|---|
| `title` | The board's title, when it is a string that is not blank. It is trimmed. Anything else is no title. |
| `pages` | The pages, in order (*Pages* below). |
| `flow.width`, `flow.gap` | Settings for the automatic placement of items with no `x`/`y`. Each defaults on its own: width `4000`, gap `80`. |
| `id` | The document id ([`vault.md`](vault.md)). |
| anything else | Kept by every writer. It means nothing to the board. |

### Fences

An **opening fence** is a line made of, in order: any run of spaces and tabs; three or more
backticks; optional blanks; an optional **info word** `[A-Za-z][A-Za-z0-9-]*`; optional blanks; an
optional **attribute list** `{…}` that runs to the last `}` on the line; optional blanks. Nothing
else may be on the line, so `` ```md some words `` is not an opener but prose. A line longer than
16 384 code units is never an opener.

The fence **closes** at the first later line made of optional blanks, at least as many backticks as
the opener, and optional blanks. Lines between the opener and the closer are the **body**, joined
with LF. Nothing inside a fence is scanned for fences, so a body may quote a shorter fence.
`~~~` opens nothing on a board. Cases: `longer-fence`, `fence-shapes`.

A fence that never closes runs to the end of the file. Its body is every line after the opener. The
file's final line break, if there is one, ends the last line and is not part of the body, as a
closed fence's last body line's break is not (#645). The item is still
read, and a `WB_OPEN_FENCE` warning is raised on the opener's line (#644), because any fence
written after it lands inside it. Case: `unclosed-fence`.

What a fence is depends on its info word:

| Info word | Item |
|---|---|
| none | not an item of its own kind: the whole block, fence lines included, is prose (below) |
| one of the fourteen diagram types: `erd flow arch state activity class usecase c4 mindmap sequence timeline gitgraph sketch chart` | a diagram item. Its body is that grammar's ([`docs/dsl/`](../docs/dsl/common.md)). |
| `md` | Markdown text |
| `note` | Markdown text drawn as a sticky note: an `md` item with `note` true |
| `image` | a picture. `src=` names it and the body is its caption. |
| `edges` | links between items (*Links* below) |
| `prompt` | a description waiting for a model to draw it. `as=` may name a diagram type. |
| any other word | `EB_UNKNOWN_TYPE` on the opener's line. It is no item, and its bytes belong to no item. Case: `unknown-type`. |

### Loose prose

Everything outside the frontmatter and the fences forms runs: the text before the first fence,
between two fences, and after the last. A fence's closing line break does not belong to the run
after it. Each run is trimmed of leading and trailing white space (ECMAScript `String.prototype.trim`).
A run that is not empty after trimming becomes an `md` item with `prose` true. Its line is the line
of its first character that is not white space, and its body is the trimmed text, made LF. An
unlabelled fence is a prose item of its own and splits the run around it. Case: `prose-runs`.

### Item ids

Every item has an id. A written id comes from the attribute list, as `#name` or `id=name`.

1. First, every id written on a fence of a known type is collected.
2. Then, in file order, each item takes its id: the written one; or, for an item with none (loose
   prose included), an **auto id** `<word>-<n>`, where `<word>` is the fence's info word (`md` for
   prose, `note` for a `note` fence) and `<n>` counts up from 1 per word, skipping any id that was
   collected in step 1 or already given. The count per word never goes back.
3. A written id that an earlier item already holds is **`EB_DUPLICATE_ID`** (no column). That item
   takes an auto id instead. Its attribute list still says the written id.

Cases: `anonymous-ids`, `duplicate-id`. Auto ids are positions, so a writer pins one by writing it
(*Writing*, the stamp).

### The attribute list

```
attrs  := (attr | WS)*                     -- the text between `{` and `}`
attr   := '#' IDENT                        -- id=IDENT
        | KEY '=' value
        | KEY                              -- a flag: true
value  := STRING | IDENT | NEGATIVE
KEY    := [a-zA-Z][a-zA-Z0-9-]*
IDENT  := [A-Za-z0-9_][A-Za-z0-9_.\-/]*
NEGATIVE := '-' ( [0-9]+ ('.' [0-9]*)? | '.' [0-9]+ )
STRING := '"' ( '\' any | [^"\] )* '"'
```

- **Values.** A STRING is its text with each `\x` read as `x`, except that `\n` is a line break.
  An IDENT or NEGATIVE value is a **number** when writing the number back gives the same text, as
  ECMAScript's `String(Number(raw)) === raw`. Otherwise it is a string. So `10`, `-176` and
  `320.5` are numbers, and `01`, `-0` and `1e3` are strings. A flag's value is `true`.
- **Order and repeats.** The keys keep the order they were first written in, and a repeated key
  keeps its first position and its last value. **Unknown keys are kept**, in order, by every writer.
  Case: `attrs`.
- **Errors.** `EB_EXPECTED_ID` (`#` with no id), `EB_UNTERMINATED_STRING` (the string runs to
  the end, and what was read is the value), `EB_EXPECTED_VALUE` (a key and `=` with no value; the
  key is dropped), `EB_UNEXPECTED` (a character that starts nothing; it is skipped). Reading goes
  on after each error. Each is reported on the opener's line, at the 1-based column of the
  character where it was found (#642). Case: `attr-errors`.
- **Case.** A key keeps its case, and upper-case letters may appear anywhere in it: `fooBar=1` is
  the key `fooBar` (#646). The keys below are lower case; any other key is an unknown key, kept as
  written. Case: `attr-key-case`.

### What a board reads from the attributes

These are checked on every fence of a known type. Loose prose has none.

| Key | Read as | When the value is wrong |
|---|---|---|
| `x` `y` `w` `h` | a number. Absent means the automatic flow places the item. | ignored when not a number |
| `title` `subtitle` `group` `src` `page` | a string (a number is read as its text) | — |
| `dir` | `LR` or `TB` | `EB_BAD_DIR`, dropped |
| `aspect` | a number ≥ 0 (`0` turns wrapping off) | `EB_BAD_ASPECT`, dropped (#647) |
| `frame` | `none` or `full` | `EB_BAD_FRAME`, dropped |
| `layout` | `fixed` | `EB_BAD_LAYOUT`, dropped |
| `hue` | one of `indigo teal coral spruce ochre violet magenta moss crimson bronze` | `WB_BAD_HUE` (warning), dropped |
| `as` | one of the fourteen diagram types | `WB_BAD_AS` (warning), dropped |
| `note`, `hidden` | true when written as a bare flag | — |

`note` is also true for every `note` fence. Cases: `bad-values`, `note-and-flags`. What the
values *do* when drawn (a frame, wrapping, a fixed layout) is the app's business and outside this
spec. A reader must report them as listed.

### Pages

The frontmatter's `pages:` is a list. A string at position *i* (from 1) is the page
`{id: "page-<i>", name: <string>}`. A mapping is taken as `{id, name}`. With no `pages:` (or an
empty one), the pages are the distinct `page=` values the items carry, plus `page-1` for any item
without one, sorted by code unit. `page-1` is named `Board`, and any other page is named after its
id. A board with no items has **no pages**.

An item with no `page=` is on the first page. An item whose `page=` names no page is reported
`EB_UNKNOWN_PAGE` and moved to the first page. Cases: `pages`, `pages-implicit`, `empty`.

### Links (`edges` fences)

An `edges` body draws links between items. It is tokenized like a diagram's body
([`docs/dsl/common.md`](../docs/dsl/common.md): `%%` and `//` comments, quoted strings with `\`
escapes, the arrow table) and read one statement at a time. A line break or `;` ends a statement.

```
statement := ends ( ARROW ends label? label2? modifier* )+
ends      := WORD ( '&' WORD )*
label     := STRING | ':' ( STRING | WORD+ )      -- the words stop at a modifier
label2    := STRING                               -- only after a label: C4's technology chip
modifier  := 'quiet' | WORD '=' ( WORD | STRING )
```

- **Each hop** of a chain (`a --> b --> c`) makes a link from every end on its left to every end on
  its right. Its label and modifiers are the ones written after it. A link carries `dash`,
  `head` and `tail` from its arrow, as the arrow table defines them. Its `line` is the arrow's line
  in the file.
- **Modifiers.** `hue=` must be one of the ten hues, or it is `W_UNKNOWN_HUE` (warning) and
  dropped. `via="x,y"` is one point the link bends through, in board coordinates. Anything but
  exactly one number pair is `WB_BAD_VIA` (warning) and dropped. `text=` names a text card the link
  carries (below). Any other `key=value` is ignored without a word.
- **Errors.** A statement that does not parse is one `EB_LINK_SYNTAX` at the first token that is
  wrong (1-based line column), and it makes no links. A lexer error is `EB_LINK_SYNTAX` too.
- **Link ids** are `<fence id>-<n>`, where n counts the links the fence's statements make, from 1.
  They are given before the ends are resolved, so a link dropped below leaves a gap.

**Resolving an end.** An end is a word. If it holds a `.` that is neither its first nor its last
character, it may be split at the **last** dot into an item and a node. Ends resolve only against
the items on the fence's own page:

1. If the whole word is an item id on the page, the end is that item.
2. Otherwise, if the word has no dot and is the `group=` name of an item on the page, the end is
   that group (`group: true`). The group is the union of its members' boxes.
3. Otherwise, if the word has a dot, the part before it must be an item on the page, and the part
   after it a node of that item. The item's nodes are its grammar's node and group ids, a
   `sequence`'s participants, or a `chart`'s series and slices. An item that is not a diagram has
   none. A missing node is `EB_LINK_UNKNOWN_NODE`.
4. Anything else is `EB_LINK_UNKNOWN_ITEM`.

When **one** end fails, the link is kept with `loose` naming the end that failed, and that end is
kept as written. When **both** fail, the link is dropped. A diagnostic with the same line and message
is reported once. Cases: `edges`, `edges-errors`, `edges-nodes`, `edges-pages`.

**A text on a link.** `text=<id>` names an `md` item on the fence's own page that the link carries:
the item is drawn centred on the middle of the link's line, or on its `via=` point, over the line and
in place of its labels. Its `x=` and `y=` are not read, and it takes no place in the flow. Without a
`w=` it is as wide as its content, up to a width the reader chooses. Where a bus or a chain's hop
makes several links, the first of them carries it. `text=` is `WB_BAD_TEXT` (warning) and dropped, the
link kept, when no item on the page has that id, when the item is not an `md`, when an earlier link
already carries it, and when the link ends on it, directly or through another link's carried card. A
link that is not drawn does not draw its text. Case: `edges-text`.

### Diagnostics

| Code | Severity | Line | Column |
|---|---|---|---|
| `EB_FRONTMATTER` | error | 1 | — |
| `EB_UNKNOWN_TYPE` | error | the opener | — |
| `EB_DUPLICATE_ID` | error | the opener | — |
| `EB_EXPECTED_ID` `EB_UNTERMINATED_STRING` `EB_EXPECTED_VALUE` `EB_UNEXPECTED` | error | the opener | 1-based |
| `EB_BAD_DIR` `EB_BAD_ASPECT` `EB_BAD_FRAME` `EB_BAD_LAYOUT` | error | the opener | — |
| `WB_BAD_HUE` `WB_BAD_AS` `WB_OPEN_FENCE` | warning | the opener | — |
| `EB_UNKNOWN_PAGE` | error | the opener | — |
| `EB_LINK_SYNTAX` | error | the statement's line | 1-based |
| `W_UNKNOWN_HUE` `WB_BAD_VIA` `WB_BAD_TEXT` | warning | the statement's line | 1-based |
| `EB_LINK_UNKNOWN_ITEM` `EB_LINK_UNKNOWN_NODE` | error | the arrow's line | — |

The errors inside a diagram's own body belong to its grammar ([`docs/dsl/`](../docs/dsl/common.md))
and are not board diagnostics.

## Writing

A board has two writers, a person on the canvas and an agent writing the file, and neither can take
a lock. Every edit is therefore the **smallest change to the file**: one fence line for a move, one
body for an edit, one block for a delete or an insert. Every byte the edit is not about stays as it
was: other items, prose, comments, padding and unknown attributes.

### Line endings and the mark

The written file is in the canonical form ([`README.md`](README.md), *Conventions*): every line
break LF and no byte-order mark, whatever the file held (#649). A body sent in an edit may be LF or
CRLF, and is written LF.

Cases: `crlf-set-body`, `crlf-insert`, `mixed-eol-set-attrs`, `bom-meta`.

### The patch

An edit is a list of ops, applied **all or none**. Each op names items by the id a reader gives them,
auto ids included. The ops are JSON:

| Op | Does |
|---|---|
| `{"id", "attrs": {k: v \| null}}` | sets attributes. A new key goes last and an existing key keeps its place. `null` removes a key. If the item had no written id, its id is written first. Only the opening line changes. |
| `{"id", "body"}` | replaces the body (below). May be combined with `attrs` and `type` in one op. |
| `{"id", "type"}` | changes the info word. The block is rewritten whole, keeping the id, attributes and body. |
| `{"id", "remove": true}` | removes the block and the line breaks after it, leaving exactly one blank line between the blocks around it. Also removes every link that names the item or a node in it, from every `edges` fence (below). |
| `{"insert": {"type", "attrs", "body"}, "after"?}` | adds a block, written as a fresh fence with the id first. With `after`, it goes directly after that item's block. Without, it goes at the end of the file. Exactly one blank line separates blocks, and an appended block ends with a line break. |
| `{"meta": {k: v \| null}}` | sets or removes frontmatter keys (below). |
| `{"id", "move": "front" \| "back" \| {"before": id} \| {"after": id}}` | cuts the block and puts it back. `front` goes after the last other item on its page and `back` before the first, because file order is drawing order. |

**Refused**, so nothing is written: an op naming no item; an insert with no `id`, with an id
already on the board or in another insert, or with an unknown type; a `type` that is not an item
type; an insert's `after`, or a move's `before` or `after`, that names no item. Cases: `refused-*`.

**Order.** The ops with one place in the file (set, remove, insert-after) are applied from the last
block to the first, so that each one's offsets are still valid. Appends follow, in the order given.
Then moves, each against the file as the one before it left it. Frontmatter ops come last.

**A body** is spliced between the fence lines. If the new
body has a line that is only (blank-padded) backticks, as long as or longer than the fence, the
block is rewritten with a fence one backtick longer than the longest such run, and never shorter
than three. A fence with zero body lines and one with one empty body line both read as `""`, and a
rewrite keeps whichever shape it found. An unclosed fence's body is everything after its opening
line, and the file's final line break stays after the new body. When the opener was the file's last
line, the body goes after its line break, or after a new one, and a final break the file had stays
final (#645). Loose prose has no fence: a body write replaces the trimmed text. An `attrs` write wraps the
prose in an `md` fence that carries its id. Cases: `set-body`, `set-body-longer-fence`,
`unclosed-set-body`, `unclosed-opener-last`, `unclosed-crlf`, `prose-set-attrs`.

**Writing an attribute list** is the inverse of reading one. Keys are written in their order,
separated by one space, with no braces (the fence line adds them). `id` is written `#id`, a flag as
its bare key, a number as its shortest ECMAScript form, and a string bare when it matches
`^[A-Za-z0-9_][A-Za-z0-9_.\-/]*$` and does not start with a digit. Otherwise the string is
double-quoted, with `\` and `"` escaped and a line break written `\n`, so the fence line stays one
line and the value reads back as written (#651). Case: `set-attrs-newline`.

**A fresh fence** is ``<ticks><type> {<attrs>}`` (or ``<ticks><type>`` with no attributes), the
body, and ``<ticks>``. `<ticks>` is three backticks, or one more than the longest backtick run
standing alone on a body line.

**Removing links with an item.** After the ops, every `edges` statement that names a removed item,
or a node in one, loses that end. An end means the removed item when the whole word is its id, or
when the part before the last dot is (unless the whole word is still another item's id). A bus
(`a & b --> c`) loses one source. A chain through the item is split, never joined into a link
nobody drew. A statement left with nothing is removed. Links that already named nothing are left
alone. Case: `remove`. **The card a removed link carried** (`text=`) is removed with it, and the links
that named that card in turn. A carried card that is itself removed leaves its link, without the
`text=`. Case: `remove-link-text`.

**Frontmatter ops** merge their keys into the YAML (`null` removes a key) and change **only the
lines of the keys they set** (#648). A top-level key's lines are its line at column 0 and the lines
after it up to the next line at column 0 that is not a `-` item, with blank lines at their end left
out. A key that is set has its lines replaced where they are, by `key:` and its value in YAML's
block style, two-space indents. A new key is added after the last line of the block. A removed key
loses its lines. Every other line (comments, blank lines, other keys, their quoting and style) is
left as written. If the existing YAML
cannot be read, or is not a mapping, the op changes nothing. If a top-level key is not on a line of
its own (a flow mapping, say), the block is written back whole in YAML's block style. A file with
no frontmatter grows one, followed by a blank line. When the last key goes, the block goes too, with
the line breaks after it. Cases: `meta-set`, `meta-replace`, `meta-crlf`, `meta-new`,
`meta-remove-all`.

### The stamp

After every patch, the local server **stamps** the result, and it stamps a whole board it stores.
Every item that has no written id gets the id it was read with, written as an attribute
(`applyPatch`'s own pinning: the id first). Loose prose is wrapped in an `md` fence to carry its
id. An item whose written id was a duplicate has its fresh id written in its place. Nothing else
changes, so a stamped board stamps to itself, byte for byte. An empty op list is a stamp alone. The
write cases in the suite are *patch, then stamp*, which is what the server writes. Cases: `stamp`,
`stamp-fixed-point`.

### The title

Setting a board's title changes the frontmatter's `title:` line or adds one, and changes nothing
else. If the file has the same title already, under any quoting, nothing changes. A title is
written bare when it matches `^[A-Za-z][A-Za-z0-9 _.,()'&+-]*$`, is not one of `true false null
yes no on off y n` in any case, and does not end in a space. Otherwise it is written as a JSON
string. A board with no frontmatter grows one, followed by a blank line. Case: `title`.
