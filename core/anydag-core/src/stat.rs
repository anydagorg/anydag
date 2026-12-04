//! A stat as Node's `fs` gives one: the same call to the system, the same numbers, as doubles.
//!
//! The listing keeps a text's frontmatter against a *stamp*, `${mtimeMs}:${size}:${ino}` (`server/
//! listing.ts`), and the server compares a stamp this crate's listing made with one its own
//! `fs.lstatSync` made (`Vault.reread`), so the two must be the same numbers to the last bit. Node
//! reads a stat through libuv, stores every field as a double, and makes a time in milliseconds as
//! `sec * 1e3 + nsec / 1e6` (`msFromTimeSpec` in `lib/internal/fs/utils.js`); this does the same.
//!
//! **Linux**: libuv asks `statx(2)` for the basic fields and the birth time, and when the system
//! refuses `statx` (an old kernel, a seccomp filter) falls back to `stat`/`lstat` and calls the
//! *change* time the birth time. Rust's `Metadata::created()` does neither, so this calls `statx`
//! itself, as libuv does. **macOS**: libuv reads `stat`/`lstat`, whose `st_birthtimespec` is the
//! birth time; Rust's `MetadataExt` reads the same struct. Windows is not built yet (`core.md`).

use std::io;
use std::path::Path;

/// The fields of a stat the listing reads, as Node's `fs.Stats` holds them.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Stat {
    pub is_file: bool,
    pub is_dir: bool,
    pub size: f64,
    pub ino: f64,
    pub mtime_ms: f64,
    /// `0` when the system keeps no birth time, as Node says it.
    pub birthtime_ms: f64,
}

/// `sec * 1e3 + nsec / 1e6`, in doubles, in that order: Node's `msFromTimeSpec`.
pub fn ms(sec: i64, nsec: i64) -> f64 {
    sec as f64 * 1e3 + nsec as f64 / 1e6
}

/// `fs.statSync`: links followed.
pub fn stat(path: &Path) -> io::Result<Stat> {
    sys::stat(path, true)
}

/// `fs.lstatSync`: a link is a link.
pub fn lstat(path: &Path) -> io::Result<Stat> {
    sys::stat(path, false)
}

#[cfg(target_os = "linux")]
mod sys {
    use std::ffi::CString;
    use std::io;
    use std::mem::MaybeUninit;
    use std::os::unix::ffi::OsStrExt;
    use std::path::Path;
    use std::sync::atomic::{AtomicBool, Ordering};

    use super::{Stat, ms};

    /// libuv's `no_statx`: once the system has refused `statx`, it is not asked again.
    static NO_STATX: AtomicBool = AtomicBool::new(false);

    pub fn stat(path: &Path, follow: bool) -> io::Result<Stat> {
        let c = CString::new(path.as_os_str().as_bytes()).map_err(|_| io::Error::from(io::ErrorKind::InvalidInput))?;
        if !NO_STATX.load(Ordering::Relaxed) {
            match statx(&c, follow) {
                Err(e) if matches!(e.raw_os_error(), Some(libc::ENOSYS | libc::EPERM | libc::EINVAL | libc::EOPNOTSUPP)) => {
                    NO_STATX.store(true, Ordering::Relaxed);
                }
                other => return other,
            }
        }
        plain(&c, follow)
    }

    /// `uv__fs_statx`: `AT_STATX_SYNC_AS_STAT`, the mask `0xFFF` (the basic fields and the birth
    /// time), and the birth time copied whether or not the mask came back with it — a file system
    /// that keeps none leaves it zero, and Node reports `birthtimeMs` 0.
    fn statx(c: &CString, follow: bool) -> io::Result<Stat> {
        let mut buf = MaybeUninit::<libc::statx>::zeroed();
        let flags = libc::AT_STATX_SYNC_AS_STAT | if follow { 0 } else { libc::AT_SYMLINK_NOFOLLOW };
        // SAFETY: `c` is a NUL-terminated path and `buf` a writable `statx` the call fills.
        let rc = unsafe { libc::statx(libc::AT_FDCWD, c.as_ptr(), flags, 0xFFF, buf.as_mut_ptr()) };
        if rc != 0 {
            return Err(io::Error::last_os_error());
        }
        // SAFETY: `statx` returned 0, so it wrote the struct (and it was zeroed before).
        let s = unsafe { buf.assume_init() };
        let mode = u32::from(s.stx_mode) & libc::S_IFMT;
        Ok(Stat {
            is_file: mode == libc::S_IFREG,
            is_dir: mode == libc::S_IFDIR,
            size: s.stx_size as f64,
            ino: s.stx_ino as f64,
            mtime_ms: ms(s.stx_mtime.tv_sec, i64::from(s.stx_mtime.tv_nsec)),
            birthtime_ms: ms(s.stx_btime.tv_sec, i64::from(s.stx_btime.tv_nsec)),
        })
    }

    /// `uv__to_stat` on Linux without `statx`: the birth time is the change time.
    fn plain(c: &CString, follow: bool) -> io::Result<Stat> {
        let mut buf = MaybeUninit::<libc::stat>::zeroed();
        // SAFETY: as above.
        let rc =
            unsafe { if follow { libc::stat(c.as_ptr(), buf.as_mut_ptr()) } else { libc::lstat(c.as_ptr(), buf.as_mut_ptr()) } };
        if rc != 0 {
            return Err(io::Error::last_os_error());
        }
        // SAFETY: as above.
        let s = unsafe { buf.assume_init() };
        let mode = s.st_mode & libc::S_IFMT;
        #[allow(clippy::unnecessary_cast)] // the field types differ between architectures
        Ok(Stat {
            is_file: mode == libc::S_IFREG,
            is_dir: mode == libc::S_IFDIR,
            size: s.st_size as f64,
            ino: s.st_ino as f64,
            mtime_ms: ms(s.st_mtime as i64, s.st_mtime_nsec as i64),
            birthtime_ms: ms(s.st_ctime as i64, s.st_ctime_nsec as i64),
        })
    }
}

#[cfg(all(unix, not(target_os = "linux")))]
mod sys {
    use std::io;
    use std::os::unix::fs::MetadataExt;
    use std::path::Path;

    use super::{Stat, ms};

    pub fn stat(path: &Path, follow: bool) -> io::Result<Stat> {
        let m = if follow { std::fs::metadata(path)? } else { std::fs::symlink_metadata(path)? };
        let t = m.file_type();
        Ok(Stat {
            is_file: t.is_file(),
            is_dir: t.is_dir(),
            size: m.size() as f64,
            ino: m.ino() as f64,
            mtime_ms: ms(m.mtime(), m.mtime_nsec()),
            birthtime_ms: birth(&m),
        })
    }

    #[cfg(any(target_os = "macos", target_os = "ios"))]
    fn birth(m: &std::fs::Metadata) -> f64 {
        use std::os::darwin::fs::MetadataExt as _;
        ms(m.st_birthtime(), m.st_birthtime_nsec())
    }

    #[cfg(not(any(target_os = "macos", target_os = "ios")))]
    fn birth(m: &std::fs::Metadata) -> f64 {
        m.created()
            .ok()
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map_or(0.0, |d| ms(d.as_secs() as i64, i64::from(d.subsec_nanos())))
    }
}

/// Not built for Windows yet: its stamps have not been held to Node's (`core.md`). It compiles, so
/// the workspace does, and the loader in `server/core.ts` never loads it there.
#[cfg(not(unix))]
mod sys {
    use std::io;
    use std::path::Path;

    use super::Stat;

    pub fn stat(_path: &Path, _follow: bool) -> io::Result<Stat> {
        Err(io::Error::from(io::ErrorKind::Unsupported))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn milliseconds_as_node_makes_them() {
        assert_eq!(ms(1_700_000_000, 123_456_789), 1_700_000_000_123.456_7);
        assert_eq!(ms(0, 0), 0.0);
    }

    #[test]
    fn a_link_is_a_link_to_lstat_and_its_target_to_stat() {
        let dir = std::env::temp_dir().join(format!("anydag-core-stat-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("f");
        std::fs::write(&file, b"abc").unwrap();
        let link = dir.join("l");
        let _ = std::fs::remove_file(&link);
        #[cfg(unix)]
        std::os::unix::fs::symlink(&file, &link).unwrap();
        #[cfg(unix)]
        {
            let l = lstat(&link).unwrap();
            assert!(!l.is_file && !l.is_dir);
            let s = stat(&link).unwrap();
            assert!(s.is_file);
            assert_eq!(s.size, 3.0);
            assert_eq!(s, stat(&file).unwrap());
        }
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
