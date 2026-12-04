//! What a file in a vault is, read off its path — `server/names.ts`'s `classify`, `ignored` and
//! `refusal`, rule for rule. A name is vault-relative and `/`-separated; see that file for why the
//! rules are Windows' and macOS's on every system.

use std::collections::HashSet;

use crate::js;

/// What a document is: one of the four texts, or an attachment.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Kind {
    Board,
    Note,
    Quiz,
    Table,
    File,
}

impl Kind {
    /// The kind's name on the wire (`server/names.ts`' `Kind`).
    pub fn as_str(self) -> &'static str {
        match self {
            Kind::Board => "board",
            Kind::Note => "note",
            Kind::Quiz => "quiz",
            Kind::Table => "table",
            Kind::File => "file",
        }
    }

    pub fn is_text(self) -> bool {
        self != Kind::File
    }
}

/// The suffixes `classify` tries, in its order, and the kind each one is.
const SUFFIXES: [(&str, Kind); 4] =
    [(".board.md", Kind::Board), (".quiz.md", Kind::Quiz), (".table.md", Kind::Table), (".note.md", Kind::Note)];

/// What `classify` found: the kind, and how many UTF-16 code units of the path its suffix is — the
/// name is the path without them.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Class {
    pub kind: Kind,
    pub suffix: usize,
}

/// A file's extension, lower case, without its dot; `""` when it has none (`extOf`).
pub fn ext_of(name: &str) -> String {
    let leaf = name.rsplit_once('/').map_or(name, |(_, leaf)| leaf);
    match leaf.rfind('.') {
        Some(dot) if dot > 0 => js::lower(&leaf[dot + 1..]),
        _ => String::new(),
    }
}

/// What a file is by its vault-relative path, or `None` when it is none of the kinds; `types` are
/// the extensions this vault lists as attachments, lower case (`classify`).
pub fn classify(path: &str, types: &HashSet<String>) -> Option<Class> {
    let lower = js::lower(path);
    let units = js::len(path);
    for (ext, kind) in SUFFIXES {
        if lower.ends_with(ext) && units > ext.len() {
            return Some(Class { kind, suffix: ext.len() });
        }
    }
    if lower.ends_with(".md") && units > 3 {
        return Some(Class { kind: Kind::Note, suffix: 3 });
    }
    let ext = ext_of(path);
    if !ext.is_empty() && types.contains(&ext) {
        return Some(Class { kind: Kind::File, suffix: 0 });
    }
    None
}

/// A directory or file the walk never enters or lists: a dot-entry, a legacy picture folder,
/// `node_modules`, and what sync tools leave beside the files they sync (`ignored`).
pub fn ignored(segment: &str) -> bool {
    segment.starts_with('.')
        || segment.ends_with(".assets")
        || segment.contains(".sync-conflict-")
        || segment.ends_with(".icloud")
        || segment == "node_modules"
}

/// `/[:*?"<>|\\\x00-\x1f]/`: a character Windows will not store.
fn illegal(c: char) -> bool {
    matches!(c, ':' | '*' | '?' | '"' | '<' | '>' | '|' | '\\') || c <= '\u{1f}'
}

/// `/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i`: a name Windows reserves, with any extension.
/// `i` without `u` folds ASCII only, and `.` matches anything but a line terminator.
fn device(segment: &str) -> bool {
    let b = segment.as_bytes();
    let stem = if b.len() >= 4
        && (b[..3].eq_ignore_ascii_case(b"com") || b[..3].eq_ignore_ascii_case(b"lpt"))
        && b[3].is_ascii_digit()
    {
        4
    } else if b.len() >= 3 && [b"con", b"prn", b"aux", b"nul"].iter().any(|d| b[..3].eq_ignore_ascii_case(*d)) {
        3
    } else {
        return false;
    };
    let rest = &segment[stem..];
    rest.is_empty() || (rest.starts_with('.') && !rest.chars().any(|c| matches!(c, '\n' | '\r' | '\u{2028}' | '\u{2029}')))
}

/// Why `name` cannot be a name in a vault, or `None` when it can (`refusal`). The reasons are the
/// TypeScript's; the listing only asks whether there is one.
pub fn refused(name: &str) -> bool {
    if name.is_empty() || name.starts_with('/') {
        return true;
    }
    name.split('/').any(|seg| {
        seg.is_empty()
            || seg == "."
            || seg == ".."
            || seg.chars().any(illegal)
            || device(seg)
            || seg.ends_with('.')
            || seg.ends_with(' ')
            || ignored(seg)
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn types() -> HashSet<String> {
        ["pdf", "png"].iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn classifies_as_names_ts_does() {
        let t = types();
        assert_eq!(classify("work/plan.board.md", &t), Some(Class { kind: Kind::Board, suffix: 9 }));
        assert_eq!(classify("Plan.BOARD.MD", &t), Some(Class { kind: Kind::Board, suffix: 9 }));
        assert_eq!(classify("a.note.md", &t), Some(Class { kind: Kind::Note, suffix: 8 }));
        assert_eq!(classify("a.md", &t), Some(Class { kind: Kind::Note, suffix: 3 }));
        assert_eq!(classify(".md", &t), None);
        assert_eq!(classify(".board.md", &t), Some(Class { kind: Kind::Note, suffix: 3 }));
        assert_eq!(classify("x/Spec.PDF", &t), Some(Class { kind: Kind::File, suffix: 0 }));
        assert_eq!(classify("x/.pdf", &t), None);
        assert_eq!(classify("x/notes.txt", &t), None);
    }

    #[test]
    fn refuses_as_names_ts_does() {
        for bad in
            ["", "/a", "a//b", "a/./b", "../a", "a:b", "CON", "com1.md", "Lpt9.x", "a.", "a ", ".git", "x.assets", "node_modules"]
        {
            assert!(refused(bad), "{bad:?}");
        }
        for good in ["Meeting notes", "Écoles", "con1", "conx", "com.md", "a/b c", "con\u{2028}"] {
            assert!(!refused(good), "{good:?}");
        }
        // `.` stops at a line terminator, so the device pattern does not match across one.
        assert!(!device("con.\u{2028}"));
        assert!(device("con.anything"));
    }
}
