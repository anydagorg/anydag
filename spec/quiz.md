# Quizzes (`.quiz.md`), v0.2 (draft)

A quiz is Markdown: an optional frontmatter, an optional description, then one **question** per
`##` heading. A question has a prompt, an optional body, and then one of:

- a checklist of options;
- a `>` quote holding the model answer (an *open* question, answered in words);
- a `>` quote holding the back of a card (a *flashcard*).

```markdown
---
title: Networking basics
shuffle: true
---

Ten questions on the transport layer.

## Which protocols are connection-oriented? {#q7f3k2a multi}

- [x] TCP
- [ ] UDP
- [x] SCTP
- [ ] None of the above

> UDP is connectionless; TCP and SCTP set up a connection first.

## Explain the three-way handshake. {#q9m2x4c}

> SYN, SYN-ACK, ACK: each side learns the other's initial sequence number.

## TTL {#q3b8n1d card}

> Time to live: the hop count after which a packet is dropped.
```

## Reading

### The file

- **Frontmatter.** The frontmatter is found by the rule every kind shares ([`note.md`](note.md),
  *Frontmatter*): behind a byte-order mark if there is one (#460), and only when the `---` pair holds
  a mapping, nothing, or broken YAML that opens with a `key:` line (#643). A pair that holds
  anything else is description text. The model's `frontmatter` is the whole block without the
  mark. Cases: `frontmatter-not-mapping`, `bom`.
- **Shuffle.** The quiz is `shuffle` when the frontmatter has a line `shuffle: true` (or `yes`
  or `on`, optionally quoted, in any case). The line is read as text, not as YAML. Its other keys
  (`title`, `id`, …) are those of [`note.md`](note.md).
- **Lines.** Lines end at LF, a CR before the LF belongs to the break, and every text below is
  joined with LF. Case: `crlf`.
- **Description.** Everything before the first question heading, trimmed of blank lines at both
  ends.
- **Code fences** (`` ``` `` or `~~~`, three or more, indented up to three spaces) are opaque. A
  heading, option or quote inside one is text. A backtick fence whose info string holds a backtick
  is not a fence. A fence closes at a line of at least as many of the same character. A fence still
  open at the end of the file is `WQ_OPEN_FENCE` on its opening line. Cases: `fenced-heading`,
  `open-fence`.

### Questions

A **heading** is a line of up to three spaces, `##`, then a space, a tab or the end of the line.
`###` and `#` are not question headings. The text after `##` is trimmed, and a closing run of `#`s
is dropped. If what is left ends in `{…}` (not preceded by `\`) whose words all match
`#?[A-Za-z0-9_-]+`, those words are the heading's **attributes**, and the prompt is what comes
before them:

| Word | Means |
|---|---|
| `#<id>` | the question's id (the first one counts) |
| `multi` | more than one option may be right, even if only one is marked |
| `card` | a flashcard |
| anything else | `WQ_UNKNOWN_ATTR` (warning) |

The prompt is the rest of the heading, as written. `\{` and `\#` escapes stay in it. Case:
`headings`.

Under the heading, a question reads in phases:

1. **Body.** Every line up to the first option line, as written.
2. **Options.** An option line is up to three spaces, `-`, `*` or `+`, blanks, then `[ ]` (wrong) or
   `[x]` / `[X]` (right), then the text. A trailing `{pin}` (not escaped) marks the option
   **pinned**, so it keeps its place when options are shuffled, and is not part of the text. A
   following line belongs to the option when it is indented at least as far as the option's `[`,
   or by two columns or more and is neither an option nor a quote. Blank lines between such lines
   are kept. The option's text is its lines, trimmed of blank lines at both ends, with the first
   line trimmed and the rest dedented by their common indent. An option whose text starts (after any
   `*`, `_`, `` ` `` and spaces) with *all of the above*, *none of the above*, *both* or *neither* is
   pinned too. Case: `options`.
3. **Explanation.** After the options, one `>` quote is the explanation (`why`). Its lines lose
   `> ` (or `>`), and a following line that is not blank continues it (lazy continuation).
4. **Anything else** after the options or the explanation is **stray**: the question keeps it as
   text (`stray`), and it is `EQ_STRAY` at its first line.

A question with **no options** whose body **ends** in a `>` quote (blank lines after it aside, and a
quote inside a code fence does not count) is **open**. Its body is what comes before the quote, and the quote is its model answer.
If the heading says `card`, it is a **flashcard** instead, and the quote is its back. `card` on a
question with options is `WQ_UNKNOWN_ATTR`, and `multi` on an open question or a flashcard is too.
A question is `multi` when its heading says so or when more than one option is right. Case: `kinds`.

Each question reports `line`, its heading's line. Each option reports `line`, `correct`, `pin` (the
`{pin}` mark) and `pinned` (the mark or the words). Case: `basic`.

### Diagnostics

Every diagnostic has `col` 1. The ones about a question also name it (`question`, its id) when it
has one.

| Code | Severity | Line | When |
|---|---|---|---|
| `EQ_NO_PROMPT` | error | heading | the prompt is empty |
| `EQ_NO_OPTIONS` | error | heading | no options and no closing quote, or a flashcard with no back |
| `EQ_ONE_OPTION` | error | first option | exactly one option |
| `EQ_NO_ANSWER` | error | first option | no option is right |
| `EQ_EMPTY_OPTION` | error | the option | an option with no text |
| `EQ_STRAY` | error | the stray line | text after the options that is not the explanation |
| `EQ_DUPLICATE_ID` | error | heading | an id an earlier question has |
| `WQ_NO_ID` | warning | heading | no id yet |
| `WQ_UNKNOWN_ATTR` | warning | heading | a heading word that means nothing there |
| `WQ_OPEN_FENCE` | warning | the fence | a code fence never closed |
| `WQ_EMPTY` | warning | first line after the frontmatter | no questions |

Case: `problems`, `empty`.

## Writing

A question's id is `q` and six characters of the id alphabet (`0123456789abcdefghjkmnpqrstvwxyz`),
random and unique in the quiz. An app may stamp ids on questions that lack them. A stamp rewrites
only the heading line.

An edit is a list of ops, applied **in order**, each to the text the one before it left. If any op is
refused, the whole list writes nothing.

| Op | Does |
|---|---|
| `{"op": "set", "markdown", "id"?, "before"?, "after"?}` | writes one question. `markdown` is the question from its `##` heading, with no frontmatter and nothing before the heading. If the quiz has a question with its id, that question is replaced in place. Otherwise it is added at the end, or before (after) the question named. With `before` or `after`, a replaced question is also moved. |
| `{"op": "remove", "id"}` | removes the question and the blank lines that separated it from the next |
| `{"op": "move", "id", "before"? , "after"?}` | moves a question. With neither, it goes last. The blank lines between questions stay where they are and the questions move through them. |

- **The id of a set.** The heading's `{#id}` wins. Without one, the op's `id`, and without that a
  fresh id. When the heading has no id, its line is rewritten as `## <prompt> {#<id> [multi] [card]}`.
  The heading and the op naming different ids is refused.
- **Refused**: an op of the wrong shape; `before` and `after` together; an id, `before` or `after`
  that names no question; a `markdown` that holds no question, more than one, a frontmatter or text
  before the heading; and a question that **cannot be asked**, meaning one with an error diagnostic,
  or with no prompt, or with options but fewer than two, none right or one empty, or open with no
  answer. Cases: `refused-unaskable`, `refused-unknown`.
- **Placing a question.** `markdown` is made LF, stripped of leading blank lines and trailing white
  space, and ends with one LF. An added question at the end follows the existing text trimmed of
  trailing white space and then one blank line. One added before another question is followed by
  one blank line. A replacement keeps the file's lack of a final line break if the question was last.
  Cases: `set-add-end`, `set-add-before`, `set-replace`, `no-trailing-newline`.
- **Line endings.** The quiz is written in the canonical form ([`README.md`](README.md),
  *Conventions*): every line LF and no byte-order mark, a CRLF file's untouched lines included
  (#649). Case: `crlf-add`.

Cases: `remove`, `move`.
