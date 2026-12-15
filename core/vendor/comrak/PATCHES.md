# comrak 1.4.0, as AnyDag changes it

[comrak](https://github.com/kivikakk/comrak) 1.4.0, BSD-2-Clause (`COPYING`), vendored for the
Rust core's Markdown slice (#1183, `docs/architecture/core.md`). AnyDag reads a note's tree with it,
in place of remark's, to find its references and its search units. Those answers must be the ones
remark gives. Five rules below are where comrak and micromark read the same text differently, and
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
   reaches it as a surrogate, which is neither punctuation nor whitespace. `*(x)*🎉` is emphasis in
   remark, and was not in comrak.

## Not changed

The rest of the differences are guarded instead: `server/markdown.ts` sends a note whose text could
hold one to remark, and `qa/props/markdown-core.test.ts` looks for new ones. They are a `$$` math
fence with more on its line, dollar runs of more than one length, a footnote definition, a GFM link
literal running into a reference, a wikilink holding `|` in a text with a table, a line that is only a
list marker, and a link reference definition. `core.md` says why each is guarded rather than ported.

## Updating comrak

Copy the new release's `src/` over this one, less what is listed as left out above. Then carry each
`// anydag:` change across, and run `cargo test` in `core/` and `test/server/core-markdown.test.ts`
with `ANYDAG_CORE=on`. A change that upstream has made is dropped from this list.
