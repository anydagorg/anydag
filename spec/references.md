# References, v0.2 (draft)

A document points at another in one of two ways:

- **By id**, with a Markdown link to `dag:<id>`. This survives a rename or a move, because the id is in
  the target's frontmatter ([`vault.md`](vault.md), *Document ids*).
- **By name**, with a `[[wikilink]]`, which an app resolves against the vault's names and titles.

Either way, a link is a **link** and an image is an **embed**: `[words](dag:k3f9x2m1qa)` and
`[[Plan]]` point at a document, while `![caption](dag:k3f9x2m1qa)` and `![[diagram.png]]` draw it
in place.

## Reading

### Where references are read

| In | From |
|---|---|
| a note, a quiz, a table | the text after the frontmatter (the note rule, [`note.md`](note.md), *Frontmatter*), read as CommonMark with GFM and the note's equations |
| a board | the body of each `md` and `note` item, loose prose included, read the same way; and an `image` item whose `src=` is a `dag:` URL, which is an **embed** whose text is the item's trimmed body |

**Nothing inside code is a reference**: not in a code block, an inline code span or an equation. A
wikilink inside a link's own text is not one either. Cases:
[`conformance/references/read/`](conformance/references/read), [`code-and-link-text`](conformance/references/read/code-and-link-text).

Each reference the reader finds is reported in document order as
`{"id", "wiki"?, "type": "link" | "embed", "part"?, "text"}`.

### `dag:` references

A link or image destination is a reference when, trimmed, it matches
`^dag:([0-9a-z]{10})(?:#(.+))?$`. `id` is the ten characters, and `part`, when present, is
everything after the first `#`. `text` is the link's text content (its plain text, marks
removed) or the image's alt text. The words in the brackets are a fallback for an app that
cannot find the target. An app draws the target's current title. Case: `dag`.

A `part` names a place inside the target: an item id on a board, a heading or a `^name` block anchor
in a note. The format carries it as text and does not say how it resolves.

### Wikilinks

In text, a wikilink matches `(!?)\[\[([^[\]\n]+?)\]\]`, so it holds no `[`, `]` or line break. The
inner text is split:

1. at the first `|` (or `\|`, which a GFM table cell needs): what follows, trimmed, is the **alias**;
2. what precedes, at the first `#`: before it, trimmed, is the **target**, and after it, trimmed, is
   the **part**.

A leading `!` makes it an embed. A wikilink with an empty target (`[[#Heading]]`, a link into the
same note) is not a reference to another document and is not reported. The reported `text` is the
alias, else `target › part` when there is a part, else the target. An embed's text is the alias,
else the target. A wikilink reference has `id: ""` and `wiki` set to the target. Case: `wikilinks`.

### Resolving a wikilink

Resolution needs the vault's list of documents, each with a `name` ([`vault.md`](vault.md): the
path without its suffix, or an attachment's whole path), and an optional `title`. To compare, a string
is **folded**: NFC-normalised, lower-cased, `\` read as `/`, and a leading `./` or `/` dropped.

The target is trimmed and folded. An empty target resolves to nothing. The reader looks for the
folded target and for the same with a trailing `.md` removed and then a trailing `.note`, `.board`,
`.quiz` or `.table` removed, in three tiers:

1. a document whose folded **name** is one of those;
2. otherwise a document with a **tail** of its folded name, the part after any `/`, that is one of
   them;
3. otherwise a document whose folded **title** is one of them.

Within a tier, when several documents match, the one with the **shortest name** wins, then the
lesser name by UTF-16 code unit, then the one listed first. Cases:
[`conformance/references/resolve.json`](conformance/references/resolve.json).

## Writing

- **A reference names an id, never a path.** A writer that links to a document by id writes
  `[<title>](dag:<id>)`, or `![<title>](dag:<id>)` for an embed. If the target has no id yet, it
  mints one and writes it into the target's frontmatter in the same write ([`vault.md`](vault.md),
  *Writing*).
- **A rename changes no `dag:` reference.** An app that renames a document may rewrite the wikilinks
  that named it by its old name. Which wikilinks it rewrites is the app's choice and outside the format.
- An embed alone on its line draws the target. Anywhere else, an app may draw it as a one-line card.
  How a target is drawn is outside this spec.
