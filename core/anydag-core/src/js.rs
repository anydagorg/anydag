//! What a JavaScript string operation means, done on a Rust string.
//!
//! The listing this crate makes has to be the TypeScript one byte for byte (`server/listing.ts`), and
//! a JavaScript string is UTF-16: `<` compares code units, `length` counts them, `slice` cuts them.
//! Rust compares and counts UTF-8 bytes, which agree with UTF-16 on everything but the order of a
//! character past U+FFFF against one from U+E000 to U+FFFF — `😀` sorts before `～` in JavaScript and
//! after it in Rust. Every comparison and length the listing makes goes through here.

use std::cmp::Ordering;

/// `a < b ? -1 : a > b ? 1 : 0`, as JavaScript compares two strings: by UTF-16 code unit.
pub fn cmp(a: &str, b: &str) -> Ordering {
    if a.is_ascii() && b.is_ascii() {
        return a.cmp(b);
    }
    let (mut x, mut y) = (a.chars(), b.chars());
    loop {
        match (x.next(), y.next()) {
            (None, None) => return Ordering::Equal,
            (None, Some(_)) => return Ordering::Less,
            (Some(_), None) => return Ordering::Greater,
            (Some(p), Some(q)) if p == q => {}
            // The first code unit decides, and where it ties (two characters past U+FFFF with one
            // high surrogate) the code point does, as the low surrogate would.
            (Some(p), Some(q)) => return (first_unit(p), p).cmp(&(first_unit(q), q)),
        }
    }
}

fn first_unit(c: char) -> u16 {
    let mut buf = [0u16; 2];
    c.encode_utf16(&mut buf)[0]
}

/// `s.length`: UTF-16 code units.
pub fn len(s: &str) -> usize {
    s.chars().map(char::len_utf16).sum()
}

/// `s.slice(0, -n)` for `0 < n <= s.length`, where the last `n` code units are whole characters.
pub fn drop_end(s: &str, n: usize) -> &str {
    let mut units = 0;
    for (at, c) in s.char_indices().rev() {
        units += c.len_utf16();
        if units >= n {
            return &s[..at];
        }
    }
    ""
}

/// `s.toLowerCase()`: Unicode's full lower-case mapping, final sigma included, as both V8 and Rust's
/// `str::to_lowercase` apply it.
pub fn lower(s: &str) -> String {
    if s.is_ascii() { s.to_ascii_lowercase() } else { s.to_lowercase() }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn orders_as_utf16_does() {
        // U+1F600 is the surrogate pair D83D DE00, which is below U+FF5E as UTF-16 and above it as UTF-8.
        assert_eq!(cmp("😀", "～"), Ordering::Less);
        assert_eq!(cmp("a😀", "a～"), Ordering::Less);
        assert_eq!(cmp("abc", "abd"), Ordering::Less);
        assert_eq!(cmp("ab", "abc"), Ordering::Less);
        assert_eq!(cmp("B", "a"), Ordering::Less);
        assert_eq!(cmp("é", "é"), Ordering::Equal);
        // Two characters that share their first UTF-8 bytes: U+00E9 (C3 A9) and U+00EA (C3 AA).
        assert_eq!(cmp("xé", "xê"), Ordering::Less);
    }

    #[test]
    fn counts_and_cuts_code_units() {
        assert_eq!(len("a😀"), 3);
        assert_eq!(drop_end("plan.board.md", 9), "plan");
        assert_eq!(drop_end("😀.md", 3), "😀");
    }

    #[test]
    fn lowers_as_javascript_does() {
        assert_eq!(lower("Plan.BOARD.md"), "plan.board.md");
        // Final sigma: a capital sigma ending a word lowers to ς, as V8's does.
        assert_eq!(lower("ΟΔΟΣ"), "\u{3bf}\u{3b4}\u{3bf}\u{3c2}");
    }
}
