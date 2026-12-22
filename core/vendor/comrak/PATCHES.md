# comrak 1.4.0, as AnyDag changes it

[comrak](https://github.com/kivikakk/comrak) 1.4.0, BSD-2-Clause (`COPYING`), vendored for the
Rust core's Markdown slice (#1183, `docs/architecture/core.md`). AnyDag reads a note's tree with it,
in place of remark's, to find its references and its search units. Those answers must be the ones
remark gives. Seven rules below are where comrak and micromark read the same text differently, and
they matter to what AnyDag reads off a note. Each one is changed here, marked `// anydag:` in the
source, and tested in `anydag-core/tests/markdown.rs`, where every test fails without its change.

**What was left out of upstream's crate:** its tests (`src/tests/`, `src/tests.rs`), its binary and
CLI (`src/main.rs`, `src/cli.rs`), benches, examples, docs and the optional dependencies of features
AnyDag never turns on (`Cargo.toml` says which). `src/lib.rs` is upstream's, so its `mod tests;`
names a file that is not here. Nothing builds the crate's tests.

## The changes

1. **A body row keeps every cell** (`parser/table.rs`). GFM renders only as many cells as the header
   has, and comrak dropped the rest from the tree. mdast keeps them, so a `[[link]]` or a word in a
   seventh cell of a six-column table is a reference and a search hit in AnyDag. The HTML renderer
   reads a missing alignment as none (`html.rs`). The CommonMark formatter only iterates the
   alignments, and the XML one only looks up header cells, which always match.
2. **A short row keeps only the cells it has** (`parser/table.rs`). comrak filled it out with empty
   cells, and mdast does not, so a row's words joined with ` · ` gained a separator for nothing. The
   cells it lacks still count toward `max_autocompleted_cells`, the limit that keeps a hostile table
   linear.
3. **The backtick cache only moves forward** (`parser/inlines.rs`, `scan_to_closing_backtick`). This
   is a bug upstream too. The cache keeps, per run length, the last place a run of backticks was
   seen. A scan that found its closer wrote that closer's place over a later one, so the next opener
   of that length was refused unscanned: in ``` x `` y `z` w `q` ```, whose `` `` `` closes nowhere,
   `` `q` `` stayed text. Two of the repository's own documents hit it; a wikilink in such a span
   would count as a reference.
4. **A numeric character reference follows micromark's U+FFFD rule** (`entity.rs`,
   `decodeNumericCharacterReference` in `micromark-util-decode-numeric-character-reference`). C0 and
   C1 controls, surrogates and noncharacters decode to U+FFFD. comrak did that only for NUL and
   surrogates, so `&#31;` was a control character where remark gives U+FFFD.
5. **A character past U+FFFF is not punctuation when a delimiter run flanks it**
   (`parser/inlines/cjk.rs`, `is_cmark_punctuation`). micromark classifies UTF-16 code units, so 🎉
   reaches it as a surrogate, which is neither punctuation nor whitespace, and the `*` before it
   cannot close: `*(x)*🎉` is no emphasis in remark, and was in comrak.
6. **A code span keeps its line endings** (`strings.rs`, `normalize_code`). CommonMark's HTML turns
   them into spaces, and comrak did so in the tree; mdast's `inlineCode` keeps them. A note's anchor
   is ` ^name` at the end of a *line*, so a code span across lines read with spaces made an anchor
   inside it a word, and changed a link's words. The HTML renderer, which AnyDag does not use, now
   shows them as written.
7. **The rule of 3 counts what is left of each run** (`parser/inlines.rs`, `process_emphasis`). A
   `*` or `_` that can both open and close does not match a run when the two lengths sum to a
   multiple of 3. comrak, like cmark, sums the runs' original lengths; micromark sums what is left of
   them after earlier matches. In `****5**&*!` the `**` closes against the `****`, leaving `**`, and
   micromark leaves the last `*` as text (2 + 1) where comrak made it emphasis (4 + 1). For `*` and
   `_` the opener search also no longer uses `openers_bottom`, the cache of where a search failed:
   it is keyed by the closer's original length, and with lengths that shrink a run below the mark
   can come to match. micromark keeps no such cache either.

## Not changed

The rest of the differences are guarded instead: `server/markdown.ts` sends a note whose text could
hold one to remark, and `qa/props/markdown-core.test.ts` looks for new ones. They are math against
code, emphasis or a tilde, dollar runs of more than one length, a `$$` fence with more on its line,
tildes of two lengths, a link literal running into code, math or a reference, a table whose start
is odd, a wikilink holding `|` in a text with a table, indented code then a numbered item, a line of
only list markers, a link reference definition, a footnote, `_*`, an email starting with `_`, an escape before emphasis, and
HTML. One more is declined by `anydag-core/src/markdown.rs` itself: a code span or an equation
across a line indented past its containers, whose whitespace mdast keeps and comrak drops with the
indent. *The Markdown slice* in `docs/architecture/core.md` says why these are guarded rather than
ported.

## Updating comrak

Copy the new release's `src/` over this one, less what is listed as left out above. Then carry each
`// anydag:` change across, and run `cargo test` in `core/` and `test/server/core-markdown.test.ts`
with `ANYDAG_CORE=on`. A change that upstream has made is dropped from this list.
