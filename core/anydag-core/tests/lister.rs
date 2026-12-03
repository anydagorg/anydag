//! The lister over a real folder: the walk's order, a stale text read in batches, and kept by the
//! next listing until its stamp moves. That it equals the TypeScript's is
//! `test/server/core-listing.test.ts`'s question; this holds the crate to its own contract.

use std::collections::HashSet;
use std::fs;
use std::path::PathBuf;

use anydag_core::{Found, Kind, Lister, Read};

struct Temp(PathBuf);

impl Temp {
    fn new(name: &str) -> Temp {
        let p = std::env::temp_dir().join(format!("anydag-core-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&p);
        fs::create_dir_all(&p).unwrap();
        Temp(p)
    }

    fn write(&self, rel: &str, text: &str) {
        let at = self.0.join(rel);
        fs::create_dir_all(at.parent().unwrap()).unwrap();
        fs::write(at, text).unwrap();
    }

    fn root(&self) -> &str {
        self.0.to_str().unwrap()
    }
}

impl Drop for Temp {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn types() -> HashSet<String> {
    HashSet::from(["pdf".to_string()])
}

#[test]
fn lists_reads_and_keeps() {
    let t = Temp::new("lister");
    t.write("b.md", "---\ntitle: B\n---\nbody\n");
    t.write("a/plan.board.md", "---\ntitle: Plan\n---\n");
    t.write("a/plain.md", "no frontmatter\n");
    t.write("a/drill.quiz.md", "## One? {#q1}\n- [x] y\n");
    t.write("spec.pdf", "%PDF");
    t.write(".hidden/x.md", "hidden\n");

    let mut l = Lister::new(t.root());
    let first = l.list(&types());
    let files: Vec<&str> = first.walked.docs.iter().map(|d| d.file.as_str()).collect();
    assert_eq!(files, ["a/drill.quiz.md", "a/plain.md", "a/plan.board.md", "b.md", "spec.pdf"]);
    assert_eq!(first.walked.folders, ["a"]);
    assert_eq!(first.walked.docs[0].kind, Kind::Quiz);
    assert_eq!(first.walked.docs[0].name(), "a/drill");
    assert!(matches!(first.found[4], Found::File { size, .. } if size == 4.0));
    assert!(first.found[..4].iter().all(|f| matches!(f, Found::Stale { .. })));

    // In the order asked; a quiz crosses whole even without a frontmatter, a plain note does not.
    let reads = l.read(&[("a/drill.quiz.md", Kind::Quiz), ("a/plain.md", Kind::Note), ("a/plan.board.md", Kind::Board)]);
    assert_eq!(reads[..2], [Read::Text("## One? {#q1}\n- [x] y\n".into()), Read::Bare]);
    assert!(matches!(&reads[2], Read::Text(s) if s.starts_with("---\ntitle: Plan")));
    assert_eq!(l.read(&[("gone.md", Kind::Note)]), [Read::Unread]);

    // Nothing moved: every text is kept. One rewritten: that one is stale again.
    let second = l.list(&types());
    assert!(second.found[..4].iter().all(|f| matches!(f, Found::Kept { .. })));
    t.write("b.md", "---\ntitle: B, longer\n---\nbody\n");
    let third = l.list(&types());
    assert!(matches!(third.found[3], Found::Stale { .. }));
    assert!(third.found[..3].iter().all(|f| matches!(f, Found::Kept { .. })));
    assert!(matches!(&l.read(&[("b.md", Kind::Note)])[..], [Read::Text(s)] if s.contains("longer")));
}

#[test]
fn a_text_that_could_not_be_read_is_stale_again_next_time() {
    let t = Temp::new("unread");
    t.write("a.md", "---\ntitle: A\n---\n");
    let mut l = Lister::new(t.root());
    l.list(&types());
    fs::remove_file(t.0.join("a.md")).unwrap();
    assert_eq!(l.read(&[("a.md", Kind::Note)]), [Read::Unread]);
    t.write("a.md", "---\ntitle: A\n---\n");
    let again = l.list(&types());
    assert!(matches!(again.found[0], Found::Stale { .. }));
}

#[cfg(unix)]
#[test]
fn a_link_is_never_listed_or_read() {
    let t = Temp::new("links");
    t.write("real.md", "---\ntitle: Real\n---\n");
    std::os::unix::fs::symlink(t.0.join("real.md"), t.0.join("link.md")).unwrap();
    std::os::unix::fs::symlink(&t.0, t.0.join("loop")).unwrap();
    let mut l = Lister::new(t.root());
    let listing = l.list(&types());
    let files: Vec<&str> = listing.walked.docs.iter().map(|d| d.file.as_str()).collect();
    assert_eq!(files, ["real.md"]);
    assert!(listing.walked.folders.is_empty());
}
