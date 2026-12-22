//! `markdown.rs` held to what remark reads, on the cases each comrak patch exists for
//! (`vendor/comrak/PATCHES.md`): every test here fails on comrak as published. The expected words
//! are mdast's, from `src/search/corpus.ts` and `src/refs/extract.ts` over the same text; that the
//! two agree on whole vaults is `test/server/core-markdown.test.ts`' question.

use anydag_core::markdown::{BlockKind, Candidate, CodeKind, candidates, note_blocks};

/// `corpus.ts`' `squash`, short of the anchor: the whitespace collapsed.
fn squash(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn words(md: &str) -> Vec<String> {
    note_blocks(md).unwrap().blocks.iter().map(|b| squash(&b.plain)).collect()
}

fn link(url: &str, text: &str) -> Candidate {
    Candidate::Link { url: url.into(), text: text.into() }
}

#[test]
fn a_cell_past_the_header_s_count_is_kept() {
    // Patch 1: GFM drops it, mdast keeps it — and a reference in it is one.
    let md = "| a |\n|---|\n| b | [x](dag:k3f9x2m1qa) |";
    assert_eq!(candidates(md).unwrap().candidates, vec![link("dag:k3f9x2m1qa", "x")]);
    assert_eq!(words(md), vec!["a b · x"]);
}

#[test]
fn a_short_row_is_not_padded() {
    // Patch 2: no empty cell after `c`, so no ` · ` either.
    assert_eq!(note_blocks("| a | b |\n|---|---|\n| c |").unwrap().blocks[0].plain, "a · b\nc");
}

#[test]
fn a_backtick_run_closes_at_the_next_run_of_its_length() {
    // Patch 3: the opening `` closes nowhere; comrak's cache of where each run length was last
    // seen then went backwards, and `q` was left as text.
    assert_eq!(words("x `` y `z` w `q`"), vec!["x `` y z w q"]);
}

#[test]
fn a_numeric_reference_micromark_refuses_is_a_replacement_character() {
    // Patch 4: controls, surrogates, nonchars and zero all decode to U+FFFD.
    assert_eq!(words("a&#31;b &#0; &#xD800; &#65535;"), vec!["a\u{FFFD}b \u{FFFD} \u{FFFD} \u{FFFD}"]);
}

#[test]
fn a_code_span_keeps_its_line_endings() {
    // Patch 6: mdast's `inlineCode` keeps them, so an anchor on the line inside it is still one.
    assert_eq!(note_blocks("a `x\ny ^b1\nz` c").unwrap().blocks[0].plain, "a x\ny ^b1\nz c");
}

#[test]
fn a_code_span_or_an_equation_across_an_indented_line_is_declined() {
    // mdast keeps the line's leading space inside the code, comrak drops it with the indent.
    assert_eq!(note_blocks("`> \n ^a1\nmore` text"), None);
    assert_eq!(candidates("$x\n\ty$ [l](dag:k3f9x2m1qa)"), None);
    // On one line, or with no indent, it is read.
    assert!(note_blocks("`x\ny` and `a b`").is_some());
    assert!(candidates("- item `x`\n  more").is_some());
    // A container's own indent is not the line's: mdast takes it off too.
    for md in ["- a `x\n  y`", "1. a `x\n   y`", "-   a `x\n    y`", "> a `x\n> y`", "> - a `x\n>   y`", "- a `x\ny`"] {
        assert!(note_blocks(md).is_some(), "declined {md:?}");
    }
    // Past it, it is the line's.
    // So is a span that opens at a line's end, whose line ending comrak strips with the space.
    for md in ["- a `x\n   y`", "1. a `x\n    y`", "> a `x\n>  y`", "a `x\n\ty`", "- [ ] a `x\n  y`", "x y`\n  z `w"] {
        assert_eq!(note_blocks(md), None, "read {md:?}");
    }
}

#[test]
fn a_character_past_u_ffff_is_not_punctuation() {
    // Patch 5: micromark classifies UTF-16 code units, and half a surrogate pair is neither space
    // nor punctuation, so the `*` before `🎉` cannot close.
    assert_eq!(words("*(x)*🎉 and *(x)*!"), vec!["*(x)*🎉 and (x)!"]);
}

#[test]
fn the_rule_of_three_counts_what_is_left_of_a_run() {
    // Patch 7: `**` closes against `****`, leaving `**`; the last `*` can open and close, and
    // 2 + 1 is a multiple of 3 where micromark counts it, so it stays text (4 + 1 is not).
    assert_eq!(words("****&5**&*!x"), vec!["**&5&*!x"]);
    // A run of a closer that cannot open is not held to it.
    assert_eq!(words("****a**b*!x"), vec!["***a**b!x"]);
    assert_eq!(words("***a*b**c*!x"), vec!["abc*!x"]);
}

#[test]
fn candidates_are_links_images_and_text_that_could_hold_a_wikilink() {
    let md = "See [the *plan* ![i](a.png)](dag:k3f9x2m1qa), ![alt *x*](dag:abcdefghij) and [[Plan]] #31.\n\n\
              `[[code]]` and [ref][r] and plain words.\n\n[r]: dag:zzzzzzzzzz";
    // `See ` holds neither `[[` nor `#`, and `[ref][r]` is a link by reference: neither is one.
    assert_eq!(
        candidates(md).unwrap().candidates,
        vec![
            link("dag:k3f9x2m1qa", "the plan "),
            // An image inside a link is one of its own; the link's words leave it out.
            Candidate::Image { url: "a.png".into(), alt: "i".into() },
            Candidate::Image { url: "dag:abcdefghij".into(), alt: "alt x".into() },
            Candidate::Text(" and [[Plan]] #31.".into()),
        ]
    );
}

#[test]
fn blocks_have_mdast_s_lines_and_utf16_spans() {
    let md = "# Tête 😀\n\n- one\n- [x] two ^done\n\n```\ncode\n```\n\n> quoted\n\n$$\nx^2\n$$\n";
    let read = note_blocks(md).unwrap();
    let kinds: Vec<_> = read.blocks.iter().map(|b| (b.kind, b.line)).collect();
    assert_eq!(
        kinds,
        vec![
            (BlockKind::Heading, 1),
            (BlockKind::List, 3),
            (BlockKind::List, 4),
            (BlockKind::Code, 6),
            (BlockKind::Quote, 10),
            (BlockKind::Equation, 12),
        ]
    );
    let utf16: Vec<u16> = md.encode_utf16().collect();
    let slice = |a: u32, b: u32| String::from_utf16(&utf16[a as usize..b as usize]).unwrap();
    let h = &read.blocks[0];
    assert_eq!(slice(h.start, h.end), "# Tête 😀");
    assert_eq!(read.blocks[3].plain, "code");
    assert_eq!(read.blocks[5].plain, "x^2");
    // The carriers: the heading, each item's paragraph and the quote's — not the code.
    let carried: Vec<_> = read.carriers.iter().map(|c| slice(c.start, c.end)).collect();
    assert_eq!(carried, vec!["# Tête 😀", "one", "two ^done", "quoted"]);
    // The code: the fenced block, fences included, and the equation.
    let code: Vec<_> = read.code.iter().map(|c| (slice(c.start, c.end), c.kind)).collect();
    assert_eq!(code, vec![("```\ncode\n```".into(), CodeKind::Block), ("$$\nx^2\n$$".into(), CodeKind::MathBlock)]);
}

#[test]
fn code_spans_are_where_the_text_has_them() {
    let md = "Tête 😀 `ES_*` and $x_*$ in [a `[^x]`](dag:k3f9x2m1qa)";
    let utf16: Vec<u16> = md.encode_utf16().collect();
    let code: Vec<_> = candidates(md)
        .unwrap()
        .code
        .iter()
        .map(|c| (String::from_utf16(&utf16[c.start as usize..c.end as usize]).unwrap(), c.kind))
        .collect();
    assert_eq!(
        code,
        vec![("`ES_*`".into(), CodeKind::Span), ("$x_*$".into(), CodeKind::Math), ("`[^x]`".into(), CodeKind::Span)]
    );
}
