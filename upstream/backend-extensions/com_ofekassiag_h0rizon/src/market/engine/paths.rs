//! Path guard (MARKETPLACE_PLAN.md §9 "Writing outside the target"). Every path an op touches is relative to the
//! target root, normalized here, and checked again by the runner right before the Wings call.
//!
//! Rules: relative only; no `..`; no backslash, NUL, control, bidi or zero-width characters; no Unicode look-alikes
//! of `/` or `.`; no drive prefixes; at most 32 segments, 255 bytes per segment, 1024 bytes in all. Inside the root,
//! `.h0/` is refused except our own `.h0/content.json`, `.h0/preset.json` (v0.8), `.h0/restore/…` and `.h0/staging/…`,
//! and on a classic server
//! (root `/`) the `instances/` folder is refused (it belongs to the instance system).

use std::fmt;

pub const MAX_SEGMENTS: usize = 32;
pub const MAX_SEGMENT: usize = 255;
pub const MAX_PATH: usize = 1024;
pub const MANIFEST: &str = ".h0/content.json";
/// Which preset version the target carries (extension v0.8, written by the runner's `preset_record` op).
pub const APPLIED: &str = ".h0/preset.json";
pub const RESTORE_DIR: &str = ".h0/restore";
pub const STAGING_DIR: &str = ".h0/staging";
/// Placeholder for the job id in plan paths (the plan is built before the job exists).
pub const JOB: &str = "{job}";

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PathError {
    Empty,
    Absolute,
    Traversal,
    BadChar,
    TooLong,
    Reserved,
    OtherInstance,
    OutsideRoot,
}

impl fmt::Display for PathError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Self::Empty => "the path is empty",
            Self::Absolute => "the path must be relative",
            Self::Traversal => "the path may not contain ..",
            Self::BadChar => "the path contains a character that is not allowed",
            Self::TooLong => "the path is too long",
            Self::Reserved => "the path is inside the reserved .h0 folder",
            Self::OtherInstance => "the path is inside the instances folder",
            Self::OutsideRoot => "the path leaves the target folder",
        })
    }
}

impl std::error::Error for PathError {}

/// Characters that are refused anywhere in a path: controls, bidi overrides, zero-width marks and look-alikes of
/// `/`, `\` and `.` that some tools fold into the real thing.
fn bad_char(c: char) -> bool {
    c.is_control()
        || c == '\\'
        || matches!(
            c,
            '\u{200B}'..='\u{200F}'
                | '\u{202A}'..='\u{202E}'
                | '\u{2066}'..='\u{2069}'
                | '\u{FEFF}'
                | '\u{2215}' // division slash
                | '\u{2044}' // fraction slash
                | '\u{29F8}' // big solidus
                | '\u{FF0F}' // fullwidth solidus
                | '\u{FF3C}' // fullwidth reverse solidus
                | '\u{2024}' // one dot leader
                | '\u{FF0E}' // fullwidth full stop
                | '\u{FE52}' // small full stop
        )
}

/// Normalize a relative path: `a//b/./c` → `a/b/c`. Refuses absolute paths, `..`, drive prefixes and bad characters.
pub fn normalize(p: &str) -> Result<String, PathError> {
    if p.is_empty() {
        return Err(PathError::Empty);
    }
    if p.len() > MAX_PATH {
        return Err(PathError::TooLong);
    }
    if p.chars().any(bad_char) {
        return Err(PathError::BadChar);
    }
    if p.starts_with('/') {
        return Err(PathError::Absolute);
    }
    let bytes = p.as_bytes();
    if bytes.len() >= 2 && bytes[1] == b':' && bytes[0].is_ascii_alphabetic() {
        return Err(PathError::Absolute); // C:...
    }
    let mut out: Vec<&str> = Vec::new();
    for seg in p.split('/') {
        match seg {
            "" | "." => continue,
            ".." => return Err(PathError::Traversal),
            s => {
                if s.len() > MAX_SEGMENT {
                    return Err(PathError::TooLong);
                }
                // trailing dots/spaces are folded away by some filesystems ("x." == "x" on Windows shares)
                if s.trim_end_matches(['.', ' ']).is_empty() {
                    return Err(PathError::Traversal);
                }
                out.push(s);
            }
        }
    }
    if out.is_empty() {
        return Err(PathError::Empty);
    }
    if out.len() > MAX_SEGMENTS {
        return Err(PathError::TooLong);
    }
    Ok(out.join("/"))
}

/// Normalize and apply the target rules. `classic` = the target root is the server root `/`.
/// `job` (a uuid string) replaces the `{job}` placeholder first; without it the placeholder is refused.
pub fn guard(p: &str, classic: bool, job: Option<&str>) -> Result<String, PathError> {
    let raw = match job {
        Some(j) => p.replace(JOB, j),
        None => p.to_string(),
    };
    let n = normalize(&raw)?;
    let first = n.split('/').next().unwrap_or("");
    if first == ".h0" {
        let ok = n == MANIFEST
            || n == APPLIED
            || n.starts_with(&format!("{RESTORE_DIR}/"))
            || n.starts_with(&format!("{STAGING_DIR}/"));
        if !ok {
            return Err(PathError::Reserved);
        }
        // `{job}` survived (no job given): only valid inside a plan, never at run time
        if job.is_none() && n.contains(JOB) && !n.starts_with(&format!("{RESTORE_DIR}/{JOB}")) && !n.starts_with(&format!("{STAGING_DIR}/{JOB}")) {
            return Err(PathError::BadChar);
        }
    } else if n.contains(JOB) && job.is_none() {
        return Err(PathError::BadChar);
    }
    // any other `.h0` segment deeper down is fine for the game (it isn't our marker), but nothing we install
    // should create one: refuse to keep the rule simple
    if n.split('/').skip(1).any(|s| s == ".h0") && first != ".h0" {
        return Err(PathError::Reserved);
    }
    if classic && first == "instances" {
        return Err(PathError::OtherInstance);
    }
    Ok(n)
}

/// Absolute server path for a guarded relative path under `root` (`/` or `/instances/<slug>`).
pub fn join(root: &str, rel: &str) -> String {
    let root = root.trim_end_matches('/');
    if root.is_empty() { format!("/{rel}") } else { format!("{root}/{rel}") }
}

/// The runner's last assertion: `abs` is `root` itself or strictly inside it, with no `..` anywhere.
pub fn under_root(abs: &str, root: &str) -> bool {
    if abs.split('/').any(|s| s == "..") || abs.chars().any(bad_char) {
        return false;
    }
    let root = root.trim_end_matches('/');
    if root.is_empty() {
        return abs.starts_with('/');
    }
    abs == root || abs.starts_with(&format!("{root}/"))
}

/// Target root for an instance slug (validated like the SPA's `SLUG_RE`), or `/` for a classic server.
pub fn target_root(instance: Option<&str>) -> Option<String> {
    match instance {
        None => Some("/".into()),
        Some(s) if valid_slug(s) => Some(format!("/instances/{s}")),
        Some(_) => None,
    }
}

/// `^[a-z0-9][a-z0-9-]{1,30}$` (frontend/src/features/instances/model.ts SLUG_RE).
pub fn valid_slug(s: &str) -> bool {
    let b = s.as_bytes();
    (2..=31).contains(&b.len())
        && (b[0].is_ascii_lowercase() || b[0].is_ascii_digit())
        && b.iter().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || *c == b'-')
}

/// A world folder name chosen by the user (`world_name`): one segment, letters, digits, `_ - . space`, ≤ 64.
pub fn valid_world_name(s: &str) -> bool {
    let t = s.trim();
    !t.is_empty()
        && t == s
        && t.len() <= 64
        && t != "."
        && t != ".."
        && !t.starts_with('.')
        && t.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '.' | ' '))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_and_refuses_traversal() {
        assert_eq!(normalize("plugins//./x.jar").unwrap(), "plugins/x.jar");
        assert_eq!(normalize("a/b/").unwrap(), "a/b");
        assert_eq!(normalize("../x"), Err(PathError::Traversal));
        assert_eq!(normalize("a/../../x"), Err(PathError::Traversal));
        assert_eq!(normalize("a/.../x"), Err(PathError::Traversal));
        assert_eq!(normalize("/etc/passwd"), Err(PathError::Absolute));
        assert_eq!(normalize("C:/x"), Err(PathError::Absolute));
        assert_eq!(normalize("a\\..\\x"), Err(PathError::BadChar));
        assert_eq!(normalize(""), Err(PathError::Empty));
        assert_eq!(normalize("./."), Err(PathError::Empty));
        assert_eq!(normalize(&"a/".repeat(40)), Err(PathError::TooLong));
    }

    #[test]
    fn refuses_unicode_tricks_and_nul() {
        assert_eq!(normalize("a\0b"), Err(PathError::BadChar));
        assert_eq!(normalize("a\nb"), Err(PathError::BadChar));
        assert_eq!(normalize("plugins\u{2215}..\u{2215}x"), Err(PathError::BadChar));
        assert_eq!(normalize("x\u{202E}raj.exe"), Err(PathError::BadChar));
        assert_eq!(normalize("\u{FF0E}\u{FF0E}/x"), Err(PathError::BadChar));
        assert_eq!(normalize("a\u{200B}/b"), Err(PathError::BadChar));
        // ordinary non-ASCII names are fine
        assert_eq!(normalize("mods/Café-1.0.jar").unwrap(), "mods/Café-1.0.jar");
    }

    #[test]
    fn reserved_h0_and_other_instances() {
        assert_eq!(guard(".h0/instance.json", false, None), Err(PathError::Reserved));
        assert_eq!(guard(".h0/active", true, None), Err(PathError::Reserved));
        assert_eq!(guard(".h0/content.json", false, None).unwrap(), ".h0/content.json");
        assert_eq!(guard(".h0/preset.json", false, None).unwrap(), ".h0/preset.json");
        assert_eq!(guard(".h0/install", true, None), Err(PathError::Reserved));
        assert_eq!(guard(".h0/restore/{job}/plugins/a.jar", false, None).unwrap(), ".h0/restore/{job}/plugins/a.jar");
        assert_eq!(
            guard(".h0/staging/{job}/x.zip", false, Some("abc")).unwrap(),
            ".h0/staging/abc/x.zip"
        );
        assert_eq!(guard("plugins/{job}.jar", false, None), Err(PathError::BadChar));
        assert_eq!(guard("config/.h0/x", false, None), Err(PathError::Reserved));
        assert_eq!(guard("instances/other/plugins/x.jar", true, None), Err(PathError::OtherInstance));
        // inside an instance, a folder called "instances" is just a folder
        assert_eq!(guard("instances/x", false, None).unwrap(), "instances/x");
    }

    #[test]
    fn join_and_root_assertion() {
        assert_eq!(join("/", "plugins/a.jar"), "/plugins/a.jar");
        assert_eq!(join("/instances/s", "plugins/a.jar"), "/instances/s/plugins/a.jar");
        assert!(under_root("/instances/s/plugins/a.jar", "/instances/s"));
        assert!(!under_root("/instances/s2/plugins/a.jar", "/instances/s"));
        assert!(!under_root("/instances/s/../t/a", "/instances/s"));
        assert!(under_root("/plugins/a.jar", "/"));
        assert_eq!(target_root(Some("survival")).unwrap(), "/instances/survival");
        assert_eq!(target_root(Some("../x")), None);
        assert_eq!(target_root(None).unwrap(), "/");
        assert!(valid_world_name("My World 2"));
        assert!(!valid_world_name("../w"));
        assert!(!valid_world_name(".hidden"));
    }
}
