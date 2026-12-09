# The AnyDag file formats, v0.2 (draft)

An AnyDag vault is a folder of plain files. This spec says what those files mean, so a tool,
an agent or a second implementation can read and write a vault without reading AnyDag's code. It
comes with a conformance suite that any implementation can run.

**The spec describes what AnyDag's parsers accept and write.** v0.1 described the code as it was,
oddities included. v0.2, still a draft, fixes those oddities one at a time. Where the code still
does something inconsistent or surprising, the spec records what it does, marks it **Oddity**, and
links the issue that will change it. A change to any rule here is a change to the format, and it
gets a new version of this spec.

## The documents

| File | What it covers |
|---|---|
| [`vault.md`](vault.md) | the folder: which files are documents and of which kind, names, document ids, the `.anydag/` folder, what opening a vault may write |
| [`board.md`](board.md) | `<name>.board.md`: frontmatter, fences, attribute lists, item ids, pages, `edges` links, line endings and byte-order marks, and the patch a writer applies |
| [`note.md`](note.md) | `<name>.md` (and `.note.md`): frontmatter, title, tasks, projects, events, tags, equations, and the frontmatter writers |
| [`quiz.md`](quiz.md) | `<name>.quiz.md`: questions, options, explanations, flashcards, and the three question ops |
| [`table.md`](table.md) | `<name>.table.md`: tabs, typed columns, rows, sort and filter, and the table ops |
| [`references.md`](references.md) | `dag:` references and embeds, `[[wikilinks]]`, and what a wikilink resolves to |
| [`open-questions.md`](open-questions.md) | every oddity in one list, and the questions v0.2 should settle |
| [`grammars.md`](grammars.md) | the fourteen diagram grammars inside a board's fences: what a reader of each must agree on, as a model |
| [`conformance/`](conformance/README.md) | the suite: fixtures, expected JSON, and the result model they are written in |

The fourteen diagram grammars that go inside a board's fences (`arch`, `flow`, `erd`, … `chart`) are
written in [`docs/dsl/`](../docs/dsl/common.md), one sheet per type, and not copied here.
[`grammars.md`](grammars.md) defines what a reader of them must agree on, and the suite checks it
(#685). The wire protocol, the sync format and the app's own index are out of scope.

## Conventions

- **Text.** Every document is UTF-8. Line numbers are 1-based. A **column** is 1-based and counts
  **UTF-16 code units** from the start of the line, because that is what the reference implementation
  counts. Character offsets inside the spec count UTF-16 code units too. (See
  [`open-questions.md`](open-questions.md) on whether v0.2 should count something else.)
- **Line breaks.** A line ends at LF (`\n`). A CR (`\r`) directly before an LF belongs to the line
  break, not to the line. A CR on its own is an ordinary character. A file a reader is given may use
  LF, CRLF, or a mix.
- **Byte-order mark.** A file a reader is given may start with U+FEFF. Every kind ignores it when
  reading (#460).
- **The canonical form.** Every writer leaves the **whole file** with LF line breaks and no
  byte-order mark, whatever it read (#649). A CRLF, mixed or marked file becomes LF and unmarked on
  its first write, the lines the edit was not about included. A CR on its own is not a line break,
  and stays. This is the form most tools write, and a file copied in from anywhere converges on it.
- **Frontmatter** is YAML read with the **YAML 1.2 core schema**: `yes`, `on` and `2026-10-03` are
  strings. Every kind finds its frontmatter block by one rule, the note's ([`note.md`](note.md),
  *Frontmatter*): a leading `---` pair, behind a mark if there is one, whose inner text is a
  mapping, blank, or broken YAML that opens with a `key:` line (#643).
- **Reader and writer.** A *reader* turns a file into the result model. A *writer* takes a file and an
  edit and returns the new file. Each document has a **Reading** part and a **Writing** part. The
  writer rules exist so that two writers, such as a person in the app and an agent writing the file,
  can share a file. Every writer changes only the lines its edit is about, then writes the file in
  the canonical form.
- **Diagnostics.** A reader never refuses a file. It reports problems as diagnostics, each with a
  stable `code`, a `severity` (`error` or `warning`), a `line`, and for most a `col`. The code is the
  contract. The message is for a person, and the suite does not check it.
- **Must, may.** *Must* is a rule an implementation has to follow to pass the suite. *May* is a choice
  it is free to make.

## Conformance

[`conformance/`](conformance/README.md) holds input files, the JSON a reader must produce from them,
and for writers the input, the edit and the output bytes. It contains no code. Every kind is covered,
along with the edge cases: CRLF, mixed endings, byte-order marks, unknown frontmatter keys, duplicate
and missing ids, and malformed fences. AnyDag's own TypeScript parsers pass it in the gate
(`test/spec-conformance.test.ts`, part of `npm run checks`), so this spec cannot drift from the code
without a test failing.

## Versioning

This is **v0.2, a draft**: v0.1 with its oddities being fixed. Every change since v0.1 is listed
in [`open-questions.md`](open-questions.md), *Changed in v0.2*, and the draft becomes v0.2 when the
last one lands. A file does not say which version it was written for (see
[`open-questions.md`](open-questions.md)). Within a major version, a change that makes a file read
or write differently is a new minor version, and its fixtures change in the same commit.

## Licence

The spec text (every `.md` file under `spec/` except those in `conformance/`) is licensed
**[CC BY 4.0](LICENSE.md)**. The conformance suite, meaning everything under `spec/conformance/`, is
dedicated to the public domain under **[CC0 1.0](conformance/LICENSE.md)**. Anyone may implement
the format, and copy the fixtures into any test suite under any licence, with nothing to carry along.
