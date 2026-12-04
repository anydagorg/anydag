# The vault, v0.2 (draft)

A **vault** is a folder. Its documents are the files in it, at any depth, whose path names one of
the kinds below. Nothing about a document lives outside its file except an attachment's record
(below). The app's indexes are kept outside the vault and can be rebuilt from it.

## Reading

### Which files are documents

A file's kind and its **name** come from its vault-relative, `/`-separated path. The suffixes are
compared case-insensitively, in this order, and the first that matches wins:

| Suffix | Kind | Name |
|---|---|---|
| `.board.md` | board | the path without the suffix |
| `.quiz.md` | quiz | the path without the suffix |
| `.table.md` | table | the path without the suffix |
| `.note.md` | note | the path without the suffix |
| `.md` | note | the path without the suffix |
| an attachment extension | file (attachment) | the whole path, extension included |

The path must be longer than the suffix. A file matching none of these is not a document and is not
listed. The attachment extensions are a per-vault setting. The default set is `pdf doc docx odt rtf
pages epub txt csv tsv json log xls xlsx ods numbers ppt pptx odp key png jpg jpeg gif webp avif svg
bmp heic tif tiff mp3 wav ogg m4a aac flac mp4 webm mov m4v mkv avi zip gz tgz tar rar 7z`, and `md`
is never one.

A path segment the vault **never enters or lists**: one starting with `.` (so `.anydag`, `.git`,
`.obsidian`), one ending in `.assets`, one containing `.sync-conflict-`, one ending in `.icloud`,
and `node_modules`.

**One name, one file.** A note may be stored as `<name>.md` or `<name>.note.md`. When both exist,
the reader uses `.md`, and a writer must not create the second. Two names that differ only in case
are the same name, because they are the same file on macOS and Windows.

Cases: [`conformance/vault/paths.json`](conformance/vault/paths.json).

### Document ids

Boards, notes, quizzes and tables carry a permanent **id** in the `id:` key of their frontmatter.
`dag:` references name documents by this id (see [`references.md`](references.md)).

- **Shape.** An id is ten characters matching `[0-9a-z]{10}`. A minted id uses only lower-case
  Crockford base 32, `0123456789abcdefghjkmnpqrstvwxyz` (no `i`, `l`, `o` or `u`). A reader accepts
  any ten characters from `[0-9a-z]`.
- **Where it is read.** The frontmatter block is found by the note rule ([`note.md`](note.md),
  *Frontmatter*), whatever the kind, behind a byte-order mark if there is one. The id line is
  then read **line by line, the way YAML reads that line**: a line `id:` at column 0, optional
  blanks, and a value. A value in one matching pair of `"` or `'` is what is between them, and may be
  followed by a comment. A bare value ends at a comment, a `#` after a blank (#650); a `#` with no
  blank before it is part of the value. The value is trimmed. A quote left open, text after a
  closing quote that is not a comment, or a quote inside a bare value, reads as no `id:` line at
  all. The reader gives one of three answers:
  - the id, when the trimmed value has the shape above;
  - **none**, when there is no frontmatter or no such line;
  - **foreign**, when the line is there and holds something else (`id: 202301011200`, a
    Zettelkasten key). A foreign `id:` belongs to someone else. The app never adopts it and a writer
    never overwrites it.

Cases: [`conformance/vault/ids.json`](conformance/vault/ids.json), and `ids` / `foreign-id` under
[`conformance/note/read/`](conformance/note/read).

### Attachments

An attachment is the file itself. It has no frontmatter, so its id and title live in
`<vault>/.anydag/files/<id>.json`, a JSON object `{"path": "<vault-relative path>", "title":
"<title>"}`. The record syncs with the vault. A reader must treat it as untrusted: a record whose
`path` is not a file in this vault names nothing.

### The `.anydag/` folder

`<vault>/.anydag/` is the app's folder inside the vault. Two of its entries are part of the format:

| Path | Holds |
|---|---|
| `.anydag/vault.json` | `{"id": "<id>"}`, the vault's own id, same shape as a document id. Its presence makes the folder a vault. |
| `.anydag/files/<id>.json` | one attachment record each (above) |

The rest is app state and outside the format: `trash/` (deleted documents, kept thirty days),
`components/` (saved components, which are boards), `settings.json`, `tags.json`. A reader may
ignore all of it. It is hidden from the listing by the dot rule above.

## Writing

- **Opening a vault writes nothing but `.anydag/vault.json`**, and writes that only when it does
  not exist yet. Opening, listing, reading and indexing never change a byte of a document. An id is
  not minted when a document is opened. It is minted when the app creates the document, or in the
  same write that first links to the document by id.
- **A whole-text write keeps the id.** A writer that replaces a document's whole text with one that
  has no `id:` line must put the file's own id back into the frontmatter (one line, every other byte
  as given; [`note.md`](note.md), *Writing*). A replacement that has an `id:` line of its own is
  written as given, and so is any write to a file that had no id.
- **Two files with one id** (a copy made in a file manager): the app keeps the id on the file it
  knew first and gives the copy a new id. The new id is derived, not random, so that two devices
  fixing the same duplicate write the same bytes: take the SHA-256 of `<id>\0<lower-cased path>`,
  map its first ten bytes through `byte & 31` onto the alphabet above, and if that id is taken, hash
  again with `\0<n>` appended for n = 1, 2, … *Which* file is "known first" depends on the app's
  index, so it is informative.
- **Names a writer may create.** The rules of every platform apply on all of them. A name (any
  segment of it) is refused when it is empty, absolute, holds an empty segment, `.` or `..`, holds
  one of `: * ? " < > | \` or a control character, is a Windows device name (`con`, `prn`, `aux`,
  `nul`, `com0`–`com9`, `lpt0`–`lpt9`, with or without an extension), ends in a dot or a space, or
  is hidden by the listing rule above. Cases:
  [`conformance/vault/names.json`](conformance/vault/names.json).
- **A rename does not touch ids**, so every `dag:` reference survives it. Wikilinks name documents
  by name, and the app rewrites them on a rename it makes ([`references.md`](references.md)).
