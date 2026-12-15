//! AnyDag's engine, in Rust (#640): one library the desktop server binds through napi-rs today, and
//! the phones, the sync server and WASM bind later. See `docs/architecture/core.md`.
//!
//! **First slice: the vault's walk and listing** — `server/listing.ts` ported rule for rule, so the
//! listing is the same whichever side made it. Pure Rust: nothing here knows Node, a JavaScript
//! value or the binding; `anydag-core-node` turns what this returns into what the server reads.
//!
//! **Second slice: a note's Markdown** (#1183) — what `/index` and `/corpus` need of each note's
//! tree, read by a patched comrak (`markdown.rs`) instead of micromark.
//!
//! What it must not know: what a frontmatter *says* (the TypeScript parsers read that, `frontOf`),
//! what a reference or an anchor is, the index, ids, the watcher, the wire.

pub mod front;
pub mod js;
pub mod listing;
pub mod markdown;
pub mod names;
pub mod stat;
pub mod walk;

pub use listing::{Found, Lister, Listing, Read, Stamp};
pub use names::Kind;
pub use walk::{Entry, Listed, Scanned, Walked, scan_dir, walk};
