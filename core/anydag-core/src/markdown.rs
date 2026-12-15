//! A note's Markdown read the way `remark-parse` + `remark-gfm` + `remarkMath` read it (#1183),
//! for the two whole-vault questions that parse every note: `/index`'s references
//! (`src/refs/extract.ts`) and `/corpus`'s blocks (`src/search/corpus.ts`).
//!
//! micromark is most of a cold index and a cold corpus — about 1.8 ms a 300-word note, half of it
//! GFM's link literals trying an email at every letter. comrak reads the same note in about a
//! hundredth of that. It is not micromark, so this answers only what the TypeScript needs from the
//! tree, and the TypeScript keeps every rule it applies to that answer:
//!
//! - **`candidates`**: the links and images a reference could be made of, and the runs of text
//!   outside a link that could hold a `[[wikilink]]` or a `#31`. `refsInMarkdown`'s walk and
//!   `wikilinkTree` run over them as they run over the mdast.
//! - **`note_blocks`**: a note's top-level blocks (a list's items one by one) with their start
//!   line, their span and their words as `corpus.ts`' `plain` reads them; and the paragraphs and
//!   headings that may carry a `^anchor` (`src/note/anchors.ts`' `carriers`).
//!
//! Offsets are UTF-16 code units and lines are 1-based, as mdast's `position` is.
//!
//! Where comrak and micromark disagree on what a text *is*, either comrak is patched
//! (`vendor/comrak/PATCHES.md`) or `server/markdown.ts` holds a guard that sends the text to remark
//! instead. Whether the two answers are equal is `test/server/core-markdown.test.ts`' and
//! `qa/props/markdown-core.test.ts`' question.
//!
//! What it must not know: what a reference *is* (a `dag:` URL, a wikilink's target, a task's
//! number), what an anchor looks like, what a block is called on the wire.

use comrak::nodes::{AstNode, NodeValue, Sourcepos};
use comrak::{Arena, Options, parse_document};

type Node<'a> = &'a AstNode<'a>;

/// The extensions AnyDag's remark stack turns on: GFM (tables, strikethrough, task lists, link
/// literals, footnotes) and `$`/`$$` math.
fn options() -> Options<'static> {
    let mut o = Options::default();
    let e = &mut o.extension;
    e.table = true;
    e.strikethrough = true;
    e.tasklist = true;
    e.autolink = true;
    e.footnotes = true;
    e.math_dollars = true;
    e.math_dollars_block = true;
    o
}

/// What a reference in a note could be made of, in document order.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Candidate {
    /// An inline link (not one by reference, which mdast calls a `linkReference`): its URL, and
    /// its words as `extract.ts`' `textOf` reads them — an image inside it says nothing.
    Link { url: String, text: String },
    /// An inline image: its URL and its alt, as mdast's `alt` is.
    Image { url: String, alt: String },
    /// A run of text outside any link, holding `[[` or `#`.
    Text(String),
}

/// Every candidate of `md`.
pub fn candidates(md: &str) -> Vec<Candidate> {
    let arena = Arena::new();
    let root = parse_document(&arena, md, &options());
    let mut out = Vec::new();
    walk(root, false, &mut out);
    out
}

/// A link's words: text, code, math and inline HTML; an image adds nothing.
fn text_of(n: Node<'_>, out: &mut String) {
    words(n, false, out);
}

/// mdast's `alt`: every word under the image, an image inside it included.
fn alt_of(n: Node<'_>, out: &mut String) {
    words(n, true, out);
}

fn words(n: Node<'_>, images: bool, out: &mut String) {
    for c in n.children() {
        match &c.data().value {
            NodeValue::Text(t) => out.push_str(t),
            NodeValue::SoftBreak => out.push('\n'),
            NodeValue::Code(k) => out.push_str(&k.literal),
            NodeValue::Math(m) => out.push_str(&m.literal),
            NodeValue::HtmlInline(h) => out.push_str(h),
            NodeValue::Image(_) if !images => {}
            _ => words(c, images, out),
        }
    }
}

fn walk(n: Node<'_>, in_link: bool, out: &mut Vec<Candidate>) {
    let mut run: Option<String> = None;
    let flush = |run: &mut Option<String>, out: &mut Vec<Candidate>| {
        if let Some(r) = run.take()
            && !in_link
            && (r.contains("[[") || r.contains('#'))
        {
            out.push(Candidate::Text(r));
        }
    };
    for c in n.children() {
        let d = c.data();
        match &d.value {
            // mdast joins adjacent text, a soft break included, into one node.
            NodeValue::Text(t) => run.get_or_insert_with(String::new).push_str(t),
            NodeValue::SoftBreak => run.get_or_insert_with(String::new).push('\n'),
            v => {
                flush(&mut run, out);
                match v {
                    // Code is code, and holds no reference.
                    NodeValue::Code(_) | NodeValue::CodeBlock(_) | NodeValue::Math(_) => {}
                    NodeValue::Link(l) if l.reference.is_none() => {
                        let mut text = String::new();
                        text_of(c, &mut text);
                        out.push(Candidate::Link { url: l.url.clone(), text });
                        walk(c, true, out);
                    }
                    NodeValue::Link(_) => walk(c, true, out),
                    NodeValue::Image(l) => {
                        if l.reference.is_none() {
                            let mut alt = String::new();
                            alt_of(c, &mut alt);
                            out.push(Candidate::Image { url: l.url.clone(), alt });
                        }
                    }
                    _ => walk(c, in_link, out),
                }
            }
        }
    }
    flush(&mut run, out);
}

/// What a top-level block is, as `corpus.ts`' `BLOCK_NAMES` names it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BlockKind {
    Heading,
    Paragraph,
    /// One item of a list.
    List,
    Quote,
    Code,
    Table,
    Equation,
}

/// One top-level block of a note.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Block {
    pub kind: BlockKind,
    /// 1-based.
    pub line: u32,
    /// `[start, end)` in UTF-16 code units.
    pub start: u32,
    pub end: u32,
    /// Its words, as `corpus.ts`' `plain` reads them; the whitespace is the TypeScript's to squash.
    pub plain: String,
}

/// A paragraph or a heading outside a code block and a table: a block an anchor can end.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Carrier {
    pub start: u32,
    pub end: u32,
    pub line: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct NoteBlocks {
    pub blocks: Vec<Block>,
    pub carriers: Vec<Carrier>,
}

/// `md`'s blocks and carriers.
pub fn note_blocks(md: &str) -> NoteBlocks {
    let arena = Arena::new();
    let root = parse_document(&arena, md, &options());
    let pos = Pos::new(md);
    let mut out = NoteBlocks::default();
    let mut push = |n: Node<'_>, kind: BlockKind| {
        let sp = n.data().sourcepos;
        let (start, end) = pos.span(&sp);
        out.blocks.push(Block { kind, line: line_of(&sp), start, end, plain: plain(n) });
    };
    for c in root.children() {
        let kind = match &c.data().value {
            NodeValue::List(_) => None,
            NodeValue::Heading(_) => Some(BlockKind::Heading),
            NodeValue::Paragraph => Some(BlockKind::Paragraph),
            NodeValue::BlockQuote => Some(BlockKind::Quote),
            NodeValue::CodeBlock(_) => Some(BlockKind::Code),
            NodeValue::Table(_) => Some(BlockKind::Table),
            NodeValue::MathBlock(_) => Some(BlockKind::Equation),
            _ => continue,
        };
        match kind {
            Some(k) => push(c, k),
            None => c.children().for_each(|item| push(item, BlockKind::List)),
        }
    }
    carriers(root, &pos, &mut out.carriers);
    out
}

fn line_of(sp: &Sourcepos) -> u32 {
    u32::try_from(sp.start.line).unwrap_or(u32::MAX)
}

fn carriers(n: Node<'_>, pos: &Pos<'_>, out: &mut Vec<Carrier>) {
    for c in n.children() {
        let d = c.data();
        match &d.value {
            NodeValue::Paragraph | NodeValue::Heading(_) => {
                let (start, end) = pos.span(&d.sourcepos);
                out.push(Carrier { start, end, line: line_of(&d.sourcepos) });
            }
            // A code block's text is code and a table's last line is a row: neither ends in an anchor.
            NodeValue::CodeBlock(_) | NodeValue::Table(_) => {}
            _ => carriers(c, pos, out),
        }
    }
}

/// Containers whose children are blocks: `plain` puts a line between them.
fn joins_blocks(v: &NodeValue) -> bool {
    matches!(
        v,
        NodeValue::Document
            | NodeValue::BlockQuote
            | NodeValue::List(_)
            | NodeValue::Item(_)
            | NodeValue::TaskItem(_)
            | NodeValue::FootnoteDefinition(_)
    )
}

/// `corpus.ts`' `plain`: a node as the words a person reads.
fn plain(n: Node<'_>) -> String {
    let d = n.data();
    let joined = |sep: &str| n.children().map(plain).collect::<Vec<_>>().join(sep);
    match &d.value {
        NodeValue::Text(t) => t.to_string(),
        NodeValue::SoftBreak => "\n".into(),
        NodeValue::Code(c) => c.literal.clone(),
        // mdast's `code` and `math` hold no final line end.
        NodeValue::CodeBlock(c) => c.literal.strip_suffix('\n').unwrap_or(&c.literal).to_string(),
        NodeValue::Math(m) => m.literal.clone(),
        NodeValue::MathBlock(m) => m.literal.strip_suffix('\n').unwrap_or(&m.literal).to_string(),
        NodeValue::Image(l) => {
            // An image by reference is mdast's `imageReference`, which `plain` reads as nothing.
            let mut s = String::new();
            if l.reference.is_none() {
                alt_of(n, &mut s);
            }
            s
        }
        NodeValue::Table(_) => joined("\n"),
        NodeValue::TableRow(_) => joined(" · "),
        // `- [ ]` with nothing after it: micromark reads no checkbox there, only its text.
        NodeValue::TaskItem(t) if n.first_child().is_none() => format!("[{}]", t.symbol.unwrap_or(' ')),
        NodeValue::LineBreak | NodeValue::ThematicBreak(_) => " ".into(),
        NodeValue::HtmlBlock(_)
        | NodeValue::HtmlInline(_)
        | NodeValue::FrontMatter(_)
        | NodeValue::LinkReferenceDefinition(_) => String::new(),
        v => joined(if joins_blocks(v) { "\n" } else { "" }),
    }
}

/// comrak's positions — a line, and a byte column whose end is inclusive — as mdast's: UTF-16
/// offsets, the end exclusive.
struct Pos<'s> {
    s: &'s str,
    line_starts: Vec<usize>,
    /// The UTF-16 offset of every byte, and of the end.
    u16_at: Vec<u32>,
    text: usize,
}

impl Pos<'_> {
    fn new(s: &str) -> Pos<'_> {
        let mut line_starts = vec![0];
        line_starts.extend(s.bytes().enumerate().filter(|&(_, b)| b == b'\n').map(|(i, _)| i + 1));
        let mut u16_at = vec![0u32; s.len() + 1];
        let mut u = 0u32;
        for (i, c) in s.char_indices() {
            u16_at[i..i + c.len_utf8()].fill(u);
            u += c.len_utf16() as u32;
        }
        u16_at[s.len()] = u;
        Pos { s, line_starts, u16_at, text: s.len() }
    }

    fn byte(&self, line: usize, column: usize) -> usize {
        let start = self.line_starts.get(line.saturating_sub(1)).copied().unwrap_or(self.text);
        (start + column.saturating_sub(1)).min(self.text)
    }

    fn span(&self, p: &Sourcepos) -> (u32, u32) {
        let a = self.byte(p.start.line, p.start.column);
        // An end at column 0 is the end of the line before.
        let b =
            if p.end.column == 0 { self.byte(p.end.line, 1).saturating_sub(1) } else { self.byte(p.end.line, p.end.column) + 1 };
        // A column inside a character past U+007F: the span ends where the character does.
        let mut b = b.min(self.text);
        while !self.s.is_char_boundary(b) {
            b += 1;
        }
        let b = b.max(a);
        (self.u16_at[a], self.u16_at[b])
    }
}
