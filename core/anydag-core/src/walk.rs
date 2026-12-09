//! The vault's walk: what each folder holds, by the listing's rules — `scanDir` and `walk` in
//! `server/listing.ts`, rule for rule, in the same order.

use std::collections::HashSet;
use std::fs;
use std::path::PathBuf;

use crate::js;
use crate::names::{Kind, classify, ignored, refused};
use crate::stat;

/// One document the walk found.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Listed {
    pub kind: Kind,
    /// The stored file, vault-relative and `/`-separated.
    pub file: String,
    /// How many UTF-16 code units of `file` are its kind's suffix: the name is `file` without them.
    pub suffix: usize,
}

impl Listed {
    /// The document's name: its file without the kind's suffix.
    pub fn name(&self) -> &str {
        if self.suffix == 0 { &self.file } else { js::drop_end(&self.file, self.suffix) }
    }
}

/// One entry of a folder, in its sorted order: a document or a folder.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Entry {
    Doc(Listed),
    Folder(String),
}

/// One folder's own documents and folders, in sorted order, and its mtime read before them — `None`
/// when it is gone (`Scanned`).
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Scanned {
    pub order: Vec<Entry>,
    pub mark: Option<f64>,
}

/// What a walk found: every document and folder, and each folder's mtime in the order it was read
/// (`""` is the root's).
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Walked {
    pub docs: Vec<Listed>,
    pub folders: Vec<String>,
    pub marks: Vec<(String, f64)>,
}

/// `path.join(root, ...rel.split("/"))` for a vault-relative path the walk made.
pub fn abs(root: &str, rel: &str) -> PathBuf {
    let mut p = PathBuf::from(root);
    if !rel.is_empty() {
        p.extend(rel.split('/'));
    }
    p
}

/// What one folder holds directly: sorted, nothing ignored or refused, no link followed, and
/// `plan.md` beside `plan.note.md` listed once. Its mtime is read **before** its entries, so a
/// change landing between the two moves it again (`scanDir`).
pub fn scan_dir(root: &str, rel: &str, types: &HashSet<String>) -> Scanned {
    let dir = abs(root, rel);
    let Ok(mark) = stat::stat(&dir).map(|s| s.mtime_ms) else {
        return Scanned::default();
    };
    let Ok(read) = fs::read_dir(&dir) else {
        return Scanned::default();
    };
    // Node reads a name as UTF-8, a byte it cannot read as U+FFFD; so does this, and then — as the
    // TypeScript does — joins that name back into a path, which names no file when it was changed.
    let mut entries: Vec<(String, Vec<u8>, fs::FileType)> = Vec::new();
    for e in read {
        // Node's `readdirSync` fails whole when an entry cannot be read, or its type cannot be
        // `lstat`ed (a file that went meanwhile), and `scanDir` then says the folder is gone.
        let Ok(e) = e else {
            return Scanned::default();
        };
        let Ok(t) = e.file_type() else {
            return Scanned::default();
        };
        let raw = e.file_name();
        entries.push((raw.to_string_lossy().into_owned(), raw.as_encoded_bytes().to_vec(), t));
    }
    // libuv hands Node the names sorted by `strcmp`, and JavaScript's sort is stable: two names that
    // read alike (two different bytes Node could not read, each U+FFFD) keep their byte order.
    entries.sort_by(|a, b| js::cmp(&a.0, &b.0).then_with(|| a.1.cmp(&b.1)));
    let prefix = if rel.is_empty() { String::new() } else { format!("{rel}/") };
    let mut order = Vec::new();
    let mut seen = HashSet::new();
    for (name, _, t) in entries {
        if ignored(&name) {
            continue;
        }
        let at = format!("{prefix}{name}");
        if t.is_dir() {
            if !refused(&at) {
                order.push(Entry::Folder(at));
            }
            continue;
        }
        if !t.is_file() {
            continue;
        }
        let Some(class) = classify(&at, types) else { continue };
        let listed = Listed { kind: class.kind, file: at, suffix: class.suffix };
        if refused(listed.name()) {
            continue;
        }
        // `plan.md` beside `plan.note.md` is one name twice; the first in order is the one.
        let key = (listed.kind.is_text(), js::lower(listed.name()));
        if !seen.insert(key) {
            continue;
        }
        order.push(Entry::Doc(listed));
    }
    Scanned { order, mark: Some(mark) }
}

/// Every document of every kind under `from` (the root when empty), and every folder, in the walk's
/// order: a folder's documents and folders in its sorted order, each folder followed at once by
/// what is inside it. Never follows a link (`walk`).
pub fn walk(root: &str, types: &HashSet<String>, from: &str) -> Walked {
    let mut out = Walked::default();
    into(root, types, from, &mut out);
    out
}

fn into(root: &str, types: &HashSet<String>, rel: &str, out: &mut Walked) {
    let s = scan_dir(root, rel, types);
    let Some(mark) = s.mark else { return };
    out.marks.push((rel.to_string(), mark));
    for e in s.order {
        match e {
            Entry::Doc(d) => out.docs.push(d),
            Entry::Folder(f) => {
                out.folders.push(f.clone());
                into(root, types, &f, out);
            }
        }
    }
}
