//! `anydag-core` for Node, through napi-rs: what the local server's listing calls when the binding
//! is there (`server/core.ts`). Every answer is columns — a byte per document for its kind, a
//! double per number, one array of strings per kind of string — rather than an object per
//! document: on 50,000 documents an object each was most of what crossing cost.
//!
//! Synchronous on purpose: the listing runs on its own worker thread already (`server/listing.ts`),
//! and `Vault.walk` asks on the server's thread for an answer it needs now.

use std::collections::HashSet;

use anydag_core::{Entry, Found, Kind, Listed, Walked};
use napi::bindgen_prelude::{Float64Array, Uint8Array};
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

/// What a document's `found` is, as one byte (`server/core.ts`' `FOUND`).
fn found_code(f: &Found) -> u8 {
    match f {
        Found::Gone => 0,
        Found::File { .. } => 1,
        Found::Kept { .. } => 2,
        Found::Text { .. } => 3,
        Found::Bare { .. } => 4,
        Found::Unread { .. } => 5,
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

/// A listing: the walk, and per document what was found.
#[napi(object)]
pub struct RawListing {
    pub walk: RawWalk,
    /// One byte per document, `found_code`.
    pub found: Uint8Array,
    /// Four doubles per document: mtime, size, inode and birth time (else mtime), in ms — zero
    /// where its `found` says nothing was read.
    pub numbers: Float64Array,
    /// The text of every document found `Text`, in their order.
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

    #[napi]
    pub fn list(&mut self, types: Vec<String>) -> RawListing {
        let l = self.inner.list(&types_of(types));
        let found = l.found.iter().map(found_code).collect::<Vec<_>>();
        let mut numbers = Vec::with_capacity(l.found.len() * 4);
        let mut texts = Vec::new();
        for f in l.found {
            let (stamp, born) = match f {
                Found::Gone => (None, 0.0),
                Found::File { size, born } => {
                    numbers.extend([0.0, size, 0.0, born]);
                    continue;
                }
                Found::Kept { stamp, born } | Found::Bare { stamp, born } => (Some(stamp), born),
                Found::Text { stamp, born, text } => {
                    texts.push(text);
                    (Some(stamp), born)
                }
                Found::Unread { born } => (None, born),
            };
            match stamp {
                Some(s) => numbers.extend([s.mtime_ms, s.size, s.ino, born]),
                None => numbers.extend([0.0, 0.0, 0.0, born]),
            }
        }
        RawListing { walk: raw_walk(l.walked), found: found.into(), numbers: numbers.into(), texts }
    }
}

/// The crate's version, which the server logs once when it loads the binding.
#[napi]
pub fn version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}
