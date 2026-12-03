//! The vault's listing: the walk, and for each document its stat and — for a text whose stat moved —
//! its bytes (`Lister` in `server/listing.ts`). What a text's frontmatter *says* is not read here:
//! the TypeScript parsers read it (`frontOf`), so that a field is the same field whichever side
//! listed it. This hands them the text, and says when there is nothing for them to read.
//!
//! **The texts come in batches, asked for one after another** (`Lister::read`): a listing of 50,000
//! texts handed over whole is 100 MB held at once, on both sides of the binding, where the
//! TypeScript held one text at a time — and a V8 heap keeps the size it grew to (`limits.md`).

use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicUsize, Ordering};

use crate::names::Kind;
use crate::stat::{self, Stat};
use crate::walk::{Listed, Walked, abs, walk};

/// What says a text has not changed since it was read: its mtime, size and inode, as Node gives
/// them. The server writes it `${mtimeMs}:${size}:${ino}`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Stamp {
    pub mtime_ms: f64,
    pub size: f64,
    pub ino: f64,
}

impl Stamp {
    fn of(s: &Stat) -> Stamp {
        Stamp { mtime_ms: s.mtime_ms, size: s.size, ino: s.ino }
    }
}

/// What the listing found of one document by its stat (`readFound` up to the read).
#[derive(Clone, Debug, PartialEq)]
pub enum Found {
    /// Not there, not a regular file (a link), or leading out of the vault: nothing read.
    Gone,
    /// An attachment: its size and its birth time (else its mtime), in ms.
    File { size: f64, born: f64 },
    /// A text whose stamp has not moved since this lister last read it: what was read of it then stands.
    Kept { stamp: Stamp, born: f64 },
    /// A text whose stamp moved, or that this lister never read: `Lister::read` reads it, in order.
    Stale { stamp: Stamp, born: f64 },
}

/// What reading a `Stale` text found.
#[derive(Clone, Debug, PartialEq)]
pub enum Read {
    /// The text, whole, as Node reads one as UTF-8: a byte it cannot read is U+FFFD, a byte-order mark kept.
    Text(String),
    /// A text that opens with no frontmatter block, and is not a quiz: every reader of a frontmatter
    /// answers for it what it answers for `""`, so its text need not cross.
    Bare,
    /// A text that could not be read.
    Unread,
}

/// A listing: the walk, and one `Found` per document in its order.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Listing {
    pub walked: Walked,
    pub found: Vec<Found>,
}

/// The listing of one folder, keeping each text's stamp as of the last time it was read, so a
/// second listing reads only what changed. One per vault.
#[derive(Debug)]
pub struct Lister {
    root: String,
    stamps: HashMap<String, Stamp>,
    /// The last listing's `Stale` texts, in its order, and how many `read` has handed over.
    pending: Vec<(String, Kind, Stamp)>,
    next: usize,
}

impl Lister {
    pub fn new(root: impl Into<String>) -> Lister {
        Lister { root: root.into(), stamps: HashMap::new(), pending: Vec::new(), next: 0 }
    }

    pub fn root(&self) -> &str {
        &self.root
    }

    /// Every document and folder, and what each one's stat says. The `Stale` texts are read by
    /// `read`, in the same order, before the next listing.
    pub fn list(&mut self, types: &HashSet<String>) -> Listing {
        let walked = walk(&self.root, types, "");
        let inside = Inside::new(&self.root);
        let stamps = &self.stamps;
        let root = self.root.as_str();
        let found = parallel(&walked.docs, |d| stat_found(root, d, stamps.get(&d.file).copied(), &inside));
        let mut kept = HashMap::new();
        let mut pending = Vec::new();
        for (d, f) in walked.docs.iter().zip(&found) {
            match f {
                Found::Kept { stamp, .. } => {
                    kept.insert(d.file.clone(), *stamp);
                }
                Found::Stale { stamp, .. } => pending.push((d.file.clone(), d.kind, *stamp)),
                Found::Gone | Found::File { .. } => {}
            }
        }
        self.stamps = kept;
        self.pending = pending;
        self.next = 0;
        Listing { walked, found }
    }

    /// The next `max` of the last listing's `Stale` texts, read side by side, in order; none once
    /// every one has been handed over. A text read is kept against its stamp, so the next listing
    /// says it is `Kept` while the stamp holds.
    pub fn read(&mut self, max: usize) -> Vec<Read> {
        let end = (self.next + max).min(self.pending.len());
        let batch = &self.pending[self.next..end];
        let root = self.root.as_str();
        let reads = parallel(batch, |(file, kind, _)| read_text(&abs(root, file), *kind));
        for ((file, _, stamp), r) in batch.iter().zip(&reads) {
            if !matches!(r, Read::Unread) {
                self.stamps.insert(file.clone(), *stamp);
            }
        }
        self.next = end;
        if self.next == self.pending.len() {
            self.pending = Vec::new();
            self.next = 0;
        }
        reads
    }
}

/// One document's stat (`readFound` up to its read). A path that is a link, or that leads out of
/// the vault, is not read: the walk never follows one, and neither does this.
pub fn stat_found(root: &str, d: &Listed, had: Option<Stamp>, inside: &Inside) -> Found {
    let at = abs(root, &d.file);
    let Ok(st) = stat::lstat(&at) else { return Found::Gone };
    if !st.is_file || !inside.holds(&at) {
        return Found::Gone;
    }
    let born = if st.birthtime_ms != 0.0 { st.birthtime_ms } else { st.mtime_ms };
    if !d.kind.is_text() {
        return Found::File { size: st.size, born };
    }
    let stamp = Stamp::of(&st);
    if had == Some(stamp) { Found::Kept { stamp, born } } else { Found::Stale { stamp, born } }
}

/// One text's bytes, as `fs.readFileSync(abs, "utf8")` gives them.
pub fn read_text(at: &Path, kind: Kind) -> Read {
    let Ok(bytes) = fs::read(at) else { return Read::Unread };
    let text = match String::from_utf8(bytes) {
        Ok(t) => t,
        Err(e) => String::from_utf8_lossy(e.as_bytes()).into_owned(),
    };
    if kind != Kind::Quiz && !crate::front::opens_with_block(&text) {
        return Read::Bare;
    }
    Read::Text(text)
}

/// Whether a regular file is inside the root: its folder's real path is the root's or under it.
/// A file that is not a link leads nowhere its folder does not, so each folder is resolved once
/// (`insideOf`). The root is resolved on the first question, as the TypeScript does.
pub struct Inside {
    root: PathBuf,
    real: Mutex<Option<Option<String>>>,
    dirs: Mutex<HashMap<PathBuf, bool>>,
}

impl Inside {
    pub fn new(root: &str) -> Inside {
        Inside { root: PathBuf::from(root), real: Mutex::new(None), dirs: Mutex::new(HashMap::new()) }
    }

    pub fn holds(&self, at: &Path) -> bool {
        let real = {
            let mut r = self.real.lock().unwrap_or_else(|e| e.into_inner());
            match &*r {
                Some(v) => v.clone(),
                None => {
                    let v = realpath(&self.root);
                    // A root that cannot be resolved is asked again next time, as `real ??=` is.
                    if v.is_some() {
                        *r = Some(v.clone());
                    }
                    v
                }
            }
        };
        let Some(real) = real else { return false };
        let Some(dir) = at.parent() else { return false };
        if let Some(ok) = self.dirs.lock().unwrap_or_else(|e| e.into_inner()).get(dir) {
            return *ok;
        }
        // A folder that cannot be resolved fails the question, and `readFound` says the file is
        // gone; it is asked again for the next file, as a throw is never kept.
        let Some(resolved) = realpath(dir) else { return false };
        let ok = resolved == real || resolved.starts_with(&format!("{real}{}", std::path::MAIN_SEPARATOR));
        self.dirs.lock().unwrap_or_else(|e| e.into_inner()).insert(dir.to_path_buf(), ok);
        ok
    }
}

fn realpath(p: &Path) -> Option<String> {
    fs::canonicalize(p).ok().map(|r| r.to_string_lossy().into_owned())
}

/// `f` over `items` on every core the machine has (at most eight), the answers in `items`' order.
/// A stat and a read are each a wait on the system; side by side they overlap.
fn parallel<T: Sync, R: Send>(items: &[T], f: impl Fn(&T) -> R + Sync) -> Vec<R> {
    const CHUNK: usize = 64;
    let threads = std::thread::available_parallelism().map_or(1, |n| n.get()).min(8);
    if threads < 2 || items.len() <= CHUNK {
        return items.iter().map(f).collect();
    }
    let next = AtomicUsize::new(0);
    let mut parts: Vec<(usize, Vec<R>)> = std::thread::scope(|s| {
        let handles: Vec<_> = (0..threads)
            .map(|_| {
                s.spawn(|| {
                    let mut mine = Vec::new();
                    loop {
                        let at = next.fetch_add(CHUNK, Ordering::Relaxed);
                        if at >= items.len() {
                            break mine;
                        }
                        let end = (at + CHUNK).min(items.len());
                        mine.push((at, items[at..end].iter().map(&f).collect::<Vec<R>>()));
                    }
                })
            })
            .collect();
        handles.into_iter().flat_map(|h| h.join().unwrap_or_else(|e| std::panic::resume_unwind(e))).collect()
    });
    parts.sort_by_key(|p| p.0);
    parts.into_iter().flat_map(|p| p.1).collect()
}
