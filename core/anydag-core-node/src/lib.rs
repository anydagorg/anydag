//! `anydag-core` for Node, through napi-rs: what the local server's listing calls when the binding
//! is there (`server/core.ts`). Every answer is columns — a byte per document for its kind, a
//! double per number, one array of strings per kind of string — rather than an object per
//! document; the TypeScript builds the objects it always built.
//!
//! Synchronous on purpose: the listing runs on its own worker thread already (`server/listing.ts`),
//! and `Vault.walk` asks on the server's thread for an answer it needs now; the Markdown is read on
//! the grammar's worker and its helpers (`server/markdown.ts`), which are the parallelism.

use std::collections::HashSet;
use std::panic::{AssertUnwindSafe, catch_unwind};

use anydag_core::markdown::{self, BlockKind, Candidate, CodeKind};
use anydag_core::{Entry, Found, Kind, Listed, Read, Walked};
use napi::bindgen_prelude::{Float64Array, Uint8Array, Uint32Array};
use napi_derive::napi;

/// A document's kind as one byte; a folder is `FOLDER`. `server/core.ts` reads them back.
fn kind_code(k: Kind) -> u8 {
    match k {
        Kind::Board => 0,
        Kind::Note => 1,
        Kind::Quiz => 2,
        Kind::Table => 3,
        Kind::File => 4,
    }
}

const FOLDER: u8 = 255;

/// `kind_code` read back; only whether a text is a quiz matters to a read.
fn kind_of(code: u8) -> Kind {
    match code {
        0 => Kind::Board,
        2 => Kind::Quiz,
        3 => Kind::Table,
        4 => Kind::File,
        _ => Kind::Note,
    }
}

/// What a document's `found` is, and what reading a stale text found, as one byte each
/// (`server/core.ts`' `FOUND`).
fn found_code(f: &Found) -> u8 {
    match f {
        Found::Gone => 0,
        Found::File { .. } => 1,
        Found::Kept { .. } => 2,
        Found::Stale { .. } => 3,
    }
}

fn read_code(r: &Read) -> u8 {
    match r {
        Read::Text(_) => 4,
        Read::Bare => 5,
        Read::Unread => 6,
    }
}

fn types_of(types: Vec<String>) -> HashSet<String> {
    types.into_iter().collect()
}

/// One folder's entries in its order: a document's `kind` and `suffix`, or `FOLDER`.
#[napi(object)]
pub struct RawScan {
    /// The folder's mtime in ms, read before its entries; `null` when it is gone.
    pub mark: Option<f64>,
    pub kinds: Uint8Array,
    /// UTF-16 code units of a document's path that are its kind's suffix; 0 for a folder.
    pub suffixes: Uint8Array,
    pub paths: Vec<String>,
}

/// A walk: its documents, its folders, and each folder's mtime in the order it was read.
#[napi(object)]
pub struct RawWalk {
    pub kinds: Uint8Array,
    pub suffixes: Uint8Array,
    pub files: Vec<String>,
    pub folders: Vec<String>,
    pub mark_dirs: Vec<String>,
    pub mark_times: Float64Array,
}

/// A listing: the walk, and per document what its stat says.
#[napi(object)]
pub struct RawListing {
    pub walk: RawWalk,
    /// One byte per document, `found_code`.
    pub found: Uint8Array,
    /// Four doubles per document: mtime, size, inode and birth time (else mtime), in ms — zero
    /// where its `found` says there was no stat.
    pub numbers: Float64Array,
}

/// The next stale texts, read: one `read_code` each, and the text of each one read `Text`.
#[napi(object)]
pub struct RawRead {
    pub found: Uint8Array,
    pub texts: Vec<String>,
}

fn suffix_byte(d: &Listed) -> u8 {
    // A suffix is one of `.board.md`, `.quiz.md`, `.table.md`, `.note.md`, `.md`, or none.
    u8::try_from(d.suffix).unwrap_or(0)
}

fn raw_walk(w: Walked) -> RawWalk {
    let kinds = w.docs.iter().map(|d| kind_code(d.kind)).collect::<Vec<_>>();
    let suffixes = w.docs.iter().map(suffix_byte).collect::<Vec<_>>();
    let (mark_dirs, mark_times): (Vec<String>, Vec<f64>) = w.marks.into_iter().unzip();
    RawWalk {
        kinds: kinds.into(),
        suffixes: suffixes.into(),
        files: w.docs.into_iter().map(|d| d.file).collect(),
        folders: w.folders,
        mark_dirs,
        mark_times: mark_times.into(),
    }
}

/// What one folder holds directly (`scanDir`).
#[napi]
pub fn scan(root: String, rel: String, types: Vec<String>) -> RawScan {
    let s = anydag_core::scan_dir(&root, &rel, &types_of(types));
    let mut kinds = Vec::with_capacity(s.order.len());
    let mut suffixes = Vec::with_capacity(s.order.len());
    let mut paths = Vec::with_capacity(s.order.len());
    for e in s.order {
        match e {
            Entry::Doc(d) => {
                kinds.push(kind_code(d.kind));
                suffixes.push(suffix_byte(&d));
                paths.push(d.file);
            }
            Entry::Folder(f) => {
                kinds.push(FOLDER);
                suffixes.push(0);
                paths.push(f);
            }
        }
    }
    RawScan { mark: s.mark, kinds: kinds.into(), suffixes: suffixes.into(), paths }
}

/// Every document and folder under `from` (`walk`).
#[napi]
pub fn walk(root: String, types: Vec<String>, from: String) -> RawWalk {
    raw_walk(anydag_core::walk(&root, &types_of(types), &from))
}

/// The listing of one vault folder, keeping each text's stamp so a second listing reads only what
/// changed (`Lister`).
#[napi(js_name = "Lister")]
pub struct JsLister {
    inner: anydag_core::Lister,
}

#[napi]
impl JsLister {
    #[napi(constructor)]
    pub fn new(root: String) -> Self {
        JsLister { inner: anydag_core::Lister::new(root) }
    }

    /// Every document and folder, and each one's stat; the stale texts are `read` next, in order.
    #[napi]
    pub fn list(&mut self, types: Vec<String>) -> RawListing {
        let l = self.inner.list(&types_of(types));
        let found = l.found.iter().map(found_code).collect::<Vec<_>>();
        let mut numbers = Vec::with_capacity(l.found.len() * 4);
        for f in &l.found {
            numbers.extend(match *f {
                Found::Gone => [0.0; 4],
                Found::File { size, born } => [0.0, size, 0.0, born],
                Found::Kept { stamp, born } | Found::Stale { stamp, born } => [stamp.mtime_ms, stamp.size, stamp.ino, born],
            });
        }
        RawListing { walk: raw_walk(l.walked), found: found.into(), numbers: numbers.into() }
    }

    /// Stale texts of the last listing, read in the order named: each one's file and kind code.
    #[napi]
    pub fn read(&mut self, files: Vec<String>, kinds: Uint8Array) -> RawRead {
        let texts: Vec<(&str, Kind)> = files.iter().zip(kinds.iter()).map(|(f, k)| (f.as_str(), kind_of(*k))).collect();
        let reads = self.inner.read(&texts);
        let found = reads.iter().map(read_code).collect::<Vec<_>>();
        let texts = reads
            .into_iter()
            .filter_map(|r| match r {
                Read::Text(t) => Some(t),
                Read::Bare | Read::Unread => None,
            })
            .collect();
        RawRead { found: found.into(), texts }
    }
}

/// A text's count when the core declined it or reading it panicked: the TypeScript reads that one
/// with remark.
const FAILED: u32 = u32::MAX;

fn count(n: usize) -> u32 {
    u32::try_from(n).unwrap_or(FAILED - 1)
}

/// Each text's reference candidates (`markdown::candidates`), one text after another.
#[napi(object)]
pub struct RawCandidates {
    /// Per text, how many candidates it has; `FAILED` for one the core declined or could not read.
    pub counts: Uint32Array,
    /// Per candidate: 0 a link, 1 an image, 2 a run of text.
    pub kinds: Uint8Array,
    /// A link's or an image's URL, or the run.
    pub a: Vec<String>,
    /// A link's words or an image's alt; empty for a run.
    pub b: Vec<String>,
    /// Per text, how many ranges of code or math; three per range: its UTF-16 start and end, and
    /// its `code_kind`.
    pub code_counts: Uint32Array,
    pub code: Uint32Array,
}

/// The candidates of each Markdown text (#1183).
#[napi]
pub fn markdown_refs(texts: Vec<String>) -> RawCandidates {
    let mut counts = Vec::with_capacity(texts.len());
    let mut code_counts = Vec::with_capacity(texts.len());
    let (mut kinds, mut a, mut b, mut code) = (Vec::new(), Vec::new(), Vec::new(), Vec::new());
    for t in &texts {
        let Ok(Some(read)) = catch_unwind(AssertUnwindSafe(|| markdown::candidates(t))) else {
            counts.push(FAILED);
            code_counts.push(0);
            continue;
        };
        counts.push(count(read.candidates.len()));
        code_counts.push(count(read.code.len()));
        code.extend(read.code.into_iter().flat_map(|c| [c.start, c.end, code_kind(c.kind)]));
        for c in read.candidates {
            let (k, x, y) = match c {
                Candidate::Link { url, text } => (0, url, text),
                Candidate::Image { url, alt } => (1, url, alt),
                Candidate::Text(run) => (2, run, String::new()),
            };
            kinds.push(k);
            a.push(x);
            b.push(y);
        }
    }
    RawCandidates { counts: counts.into(), kinds: kinds.into(), a, b, code_counts: code_counts.into(), code: code.into() }
}

/// Each text's blocks and carriers (`markdown::note_blocks`), one text after another.
#[napi(object)]
pub struct RawBlocks {
    /// Per text, how many blocks; `FAILED` for one the core declined or could not read.
    pub block_counts: Uint32Array,
    /// Per text, how many carriers.
    pub carrier_counts: Uint32Array,
    /// Per block: its kind (`block_code`), 1-based line, and UTF-16 start and end.
    pub kinds: Uint8Array,
    pub lines: Uint32Array,
    pub starts: Uint32Array,
    pub ends: Uint32Array,
    pub plains: Vec<String>,
    /// Three per carrier: UTF-16 start and end, and 1-based line.
    pub carriers: Uint32Array,
    /// Per text, how many ranges of code or math; three per range: its UTF-16 start and end, and
    /// its `code_kind`.
    pub code_counts: Uint32Array,
    pub code: Uint32Array,
}

/// A range's kind, in `server/markdown.ts`' `SPAN`, `BLOCK`, `MATH`, `MATH_BLOCK` order.
fn code_kind(k: CodeKind) -> u32 {
    match k {
        CodeKind::Span => 0,
        CodeKind::Block => 1,
        CodeKind::Math => 2,
        CodeKind::MathBlock => 3,
    }
}

/// A block's kind as one byte, in `server/markdown.ts`' `BLOCK_KINDS` order.
fn block_code(k: BlockKind) -> u8 {
    match k {
        BlockKind::Heading => 0,
        BlockKind::Paragraph => 1,
        BlockKind::List => 2,
        BlockKind::Quote => 3,
        BlockKind::Code => 4,
        BlockKind::Table => 5,
        BlockKind::Equation => 6,
    }
}

/// The blocks of each note's body (#1183).
#[napi]
pub fn markdown_blocks(texts: Vec<String>) -> RawBlocks {
    let (mut block_counts, mut carrier_counts) = (Vec::with_capacity(texts.len()), Vec::with_capacity(texts.len()));
    let (mut code_counts, mut code) = (Vec::with_capacity(texts.len()), Vec::new());
    let (mut kinds, mut lines, mut starts, mut ends, mut plains, mut carriers) =
        (Vec::new(), Vec::new(), Vec::new(), Vec::new(), Vec::new(), Vec::new());
    for t in &texts {
        let Ok(Some(read)) = catch_unwind(AssertUnwindSafe(|| markdown::note_blocks(t))) else {
            block_counts.push(FAILED);
            carrier_counts.push(0);
            code_counts.push(0);
            continue;
        };
        block_counts.push(count(read.blocks.len()));
        carrier_counts.push(count(read.carriers.len()));
        code_counts.push(count(read.code.len()));
        code.extend(read.code.into_iter().flat_map(|c| [c.start, c.end, code_kind(c.kind)]));
        for b in read.blocks {
            kinds.push(block_code(b.kind));
            lines.push(b.line);
            starts.push(b.start);
            ends.push(b.end);
            plains.push(b.plain);
        }
        for c in read.carriers {
            carriers.extend([c.start, c.end, c.line]);
        }
    }
    RawBlocks {
        block_counts: block_counts.into(),
        carrier_counts: carrier_counts.into(),
        kinds: kinds.into(),
        lines: lines.into(),
        starts: starts.into(),
        ends: ends.into(),
        plains,
        carriers: carriers.into(),
        code_counts: code_counts.into(),
        code: code.into(),
    }
}

/// The crate's version, which the server logs once when it loads the binding.
#[napi]
pub fn version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}
