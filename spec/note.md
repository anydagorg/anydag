# Notes (`.md`, `.note.md`), v0.2 (draft)

A note is a Markdown file. It may start with a YAML frontmatter, and everything after that is the
**body**: GitHub-flavoured Markdown (CommonMark plus GFM tables, task lists, strikethrough and
autolinks), with `$…$` equations and `[[wikilinks]]`. A few frontmatter keys make a note a **task**, a
**project** or an **event**. Every other key is the author's, and every writer keeps it.

```markdown
---
title: Ship the sync server
status: in-progress
due: 2026-10-03
priority: high
tags: [sync, release]
reviewer: dana
---

Notes on the release. Depends on [[Plan#Budget]] and on [the board](dag:k3f9x2m1qa).
The cost is $O(n \log n)$.
```

## Reading

### The byte-order mark and line endings

A U+FEFF at offset 0 is not part of the frontmatter or the body. A reader reports it (`bom`) and
reads what follows. Line breaks may be LF, CRLF or a mix, and the body is reported byte for byte.
Cases: `bom`, `crlf`.

### Frontmatter

A note has a frontmatter when, after any mark, the text matches
`^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)`, the shortest such pair, **and** the lines between
the two `---` (the *inner text*) are one of these:

1. text the YAML 1.2 core schema reads as a **mapping**;
2. blank (only white space): an empty frontmatter;
3. text YAML **cannot read**, whose first line that is neither blank nor a `#` comment is a key line,
   `^[\p{L}\p{N}_][\p{L}\p{N}_.-]*[ \t]*:([ \t]|$)`. This is a frontmatter somebody broke. It is
   still carried byte for byte, and it means nothing (no key in it is read).

Anything else, such as a sentence, a heading or a YAML list, is not a frontmatter. Then the two `---`
lines are two Markdown rules in the body. Cases: `rule-pair-is-body`, `empty-frontmatter`,
`broken-frontmatter`.

The frontmatter is everything from the first `---` to the line break after the second, and the body
is the rest. A reader must never change, reorder or drop a key it does not know. Case:
`unknown-keys`.

YAML is read with the **1.2 core schema**: `yes`, `on`, `2026-10-03` and `09:00` are strings, so a
date is the text the author wrote. Duplicate keys are an error, and a block with one reads as YAML
that cannot be read (rule 3). Case: `yaml-1-2`.

### The keys a note reads

Each reader below reads its keys from a frontmatter that YAML reads as a mapping. A broken one has
none of them.

| Key | Read as |
|---|---|
| `title` | the note's title, when it is a string that is not blank, trimmed. Otherwise there is none, and an app may show the file's name. |
| `id` | the document id ([`vault.md`](vault.md), *Document ids*) |
| `status` `due` `start` `priority` | a **task** (below) |
| `project` `hue` | a **project** (below) |
| `start` `end` | an **event** (below), unless the note is a task |
| `tags` | the **tags** (below) |

#### Task

A note is a task when `status` is a string that names a status. Before comparing, the value is
trimmed, lower-cased, and each run of white space or `_` becomes one `-`, and `to-do` means `todo`:

| Field | Values | When missing or wrong |
|---|---|---|
| `status` | `todo` `in-progress` `done` | not a task |
| `due`, `start` | a calendar date `YYYY-MM-DD` (year ≥ 1, a real day of the proleptic Gregorian calendar), trimmed | absent |
| `priority` | `urgent` `high` `medium` `low` (trimmed, any case) | absent |

Cases: `task`, `task-invalid-values`, `not-a-task`.

#### Project

A note is a project when `project` is one of `active` `paused` `done` (trimmed, any case). Its `hue` is
one of the ten hues (`indigo teal coral spruce ochre violet magenta moss crimson bronze`, trimmed,
any case), or absent. A project's folder holds its tasks, which is the app's business. Case: `project`.

#### Event

A note is an event when it is **not a task** and `start` is a *moment*. A moment is one of:

- a date, `YYYY-MM-DD`, as for a task: an all-day event;
- a time, `YYYY-MM-DD` then `T`, `t` or a space, `HH:MM`, optional `:SS`, and an optional zone, which
  is `Z`, `z`, or `±HH`, `±HHMM` or `±HH:MM`. Hours must be 0–23, minutes and seconds 0–59, and an
  offset at most `±14:00`. It is reported **normalised**: `T`, seconds only if written, and the zone
  as `Z` or `±HH:MM`. A time with no zone is a wall-clock time in the vault's time zone.

`end` is read the same way, and it is kept only when it is the same kind (date or time) as `start`. An
end before the start is the app's to flag and does not change the reading. Cases: `event-all-day`,
`event-timed`, `event-mismatched-end`, `task-wins-over-event`.

#### Tags

Tags are read **from the lines of the frontmatter, not from YAML**, so a block YAML cannot read can
still have tags. The `tags:` line at column 0 and the lines that continue it (indented lines, and
lines starting `- ` after a bare `tags:`) give the entries. Each is one of:

- a block list, `tags:` then `- a` lines;
- a flow list, `tags: [a, "b c", d]`, split at commas outside quotes;
- a scalar, `tags: a b, c`, split at white space and commas (a quoted scalar is unquoted first).

A `#` comment after the value is dropped. Each entry is unquoted (a double-quoted one as JSON, a
single-quoted one with `''` as `'`), trimmed, and loses any leading `#`. It is a tag when it is
made only of letters, marks, digits, `_`, `/` and `-`, and is not only digits. Tags compare
without case, and the first spelling of each is kept. Cases: `tags`, `tags-flow`.

### The body

The body is CommonMark with GFM. Two extensions are part of this format:

- **Equations.** Inline maths follows Pandoc's `tex_math_dollars` rule. `$` opens maths only when
  followed by a character that is not white space, and closes it only when preceded by one that is
  not white space and not followed by a digit, so `$5 and $10` is a price. Inside single-dollar maths,
  `\$` is a dollar. `$$…$$` within a line is display maths. A `$$` line opens a display block that
  runs to the next `$$` line. `\$` outside maths is a literal dollar. Nothing in code is maths.
  Case: `math`.
- **References**: `dag:` links and embeds and `[[wikilinks]]` ([`references.md`](references.md)).
  Case: `references`.

## Writing

A note's body belongs to the person, and an editor writes only the blocks the person changed. This
spec does not fix how Markdown is re-serialised. It fixes the **frontmatter writers**, which change
only the lines they are about:

- The mark stays at offset 0, and the writer works behind it.
- The block's own line ending is used: CRLF if the frontmatter block holds one, else LF. A new block
  is LF.
- A note with no frontmatter grows one at the start, **with no blank line after it** (the body starts
  at once). If nothing would go in it, nothing is written.

Cases: `bom`, `bom-grow`, `crlf`, `grow-frontmatter`.

### Setting keys

An edit is `{"frontmatter": {key: value | null}}`, a string per key, applied in the order given:

- A key is found by its line, `^<key>\s*:` at column 0. The key's lines are that line and the
  lines after it that are indented, plus, when the line has no value (or only a comment), the `- `
  lines of a block list.
- **Setting** an existing key replaces all its lines with the one line `<key>: <value>`. A new key goes
  after the block's last line that is not blank. **The value is written as given**, so a caller that
  needs quoting must quote it.
- **Removing** (`null`) drops the key's lines. When that leaves the block blank, the whole block goes,
  both `---` lines and the line break after them.
- Every other line, comments included, is left as it was.

Cases: `replace-keep-unknown`, `multi-line-key`, `remove-last-key`, `id`.

### Tags

An edit is `{"tags": {"add"?: [...], "remove"?: [...], "rename"?: {"from", "to"}}}`. Removing and
renaming match without case. Rename keeps the entry's place and drops it if `to` is already there.
Add appends a tag that is not there, and skips one that is not a valid tag. The list keeps the style
it was written in: a block list stays a block list (with its own `- ` indent), and anything else is
written as a flow list `tags: [a, b]`. An entry is written bare when YAML would read it back as the
same string, and otherwise as a JSON string (`yes`, `123`). An empty list removes the `tags:` line.
If no entry changes, no byte changes. Cases: `tags-add-block`, `tags-add-none`, `tags-remove-rename`.

### The title

An edit is `{"title": "…"}` and follows the board's title rule ([`board.md`](board.md), *The title*).
The `title:` line is replaced, with its continuation lines, or added as the block's **first** line.
The only difference from a board is that a new block has no blank line after it. Cases: `title`,
`title-grow`.

### A whole-text write

A writer that replaces the whole text keeps the document's id ([`vault.md`](vault.md), *Writing*).
