//! Preset file writes and the 3-way update decision (MARKETPLACE_PLAN.md §8.4 "Diff", §8.5).
//!
//! Write modes: `replace` (the preset's text), `merge-json` / `merge-yaml` (the preset's object deep-merged into the
//! file: objects merge key by key, everything else is replaced; arrays are replaced whole), `merge-properties`
//! (keys merged into a `.properties` text, every other line kept). YAML merges re-serialize the file, so comments in
//! it are lost; the restore point keeps the original.
//!
//! The 3-way decision compares what the previous preset version wrote (`base`), what is on disk now (`current`) and
//! what the new version ships: files the user didn't touch are updated, edited files are kept unless the user
//! takes the preset's version ("take theirs").

use std::collections::BTreeMap;

use serde_json::Value;
use sha2::{Digest, Sha256};

use super::applied::AppliedFile;
use crate::market::engine::plan;

pub const MODES: &[&str] = &["replace", "merge-yaml", "merge-json", "merge-properties"];
/// Nesting depth accepted in merged documents.
pub const MAX_DEPTH: usize = 32;

pub fn sha256_hex(text: &str) -> String {
    hex::encode(Sha256::digest(text.as_bytes()))
}

fn depth(v: &Value) -> usize {
    match v {
        Value::Object(m) => 1 + m.values().map(depth).max().unwrap_or(0),
        Value::Array(a) => 1 + a.iter().map(depth).max().unwrap_or(0),
        _ => 0,
    }
}

/// Merge `over` into `base`: objects key by key (recursively), anything else replaced.
pub fn deep_merge(base: &mut Value, over: &Value) {
    match (base, over) {
        (Value::Object(b), Value::Object(o)) => {
            for (k, v) in o {
                match b.get_mut(k) {
                    Some(slot) => deep_merge(slot, v),
                    None => {
                        b.insert(k.clone(), v.clone());
                    }
                }
            }
        }
        (b, o) => *b = o.clone(),
    }
}

pub fn parse_json_object(text: &str) -> Result<Value, String> {
    let v: Value = serde_json::from_str(text).map_err(|e| format!("not valid JSON ({e})"))?;
    if !v.is_object() {
        return Err("the JSON document is not an object".into());
    }
    if depth(&v) > MAX_DEPTH {
        return Err("the JSON document is nested too deeply".into());
    }
    Ok(v)
}

pub fn parse_yaml_object(text: &str) -> Result<Value, String> {
    if text.trim().is_empty() {
        return Ok(Value::Object(Default::default()));
    }
    // aliases are refused (shared::utils::yaml_deserialize_options: an alias bomb can't expand)
    let v: Value = serde_saphyr::from_str_with_options(text, shared::utils::yaml_deserialize_options()).map_err(|e| format!("not valid YAML ({e})"))?;
    match &v {
        Value::Object(_) => {}
        Value::Null => return Ok(Value::Object(Default::default())),
        _ => return Err("the YAML document is not a mapping".into()),
    }
    if depth(&v) > MAX_DEPTH {
        return Err("the YAML document is nested too deeply".into());
    }
    Ok(v)
}

/// `key=value` lines of a preset's properties content.
pub fn parse_properties(text: &str) -> BTreeMap<String, String> {
    let mut out = BTreeMap::new();
    for line in text.lines() {
        let l = line.trim();
        if l.is_empty() || l.starts_with('#') || l.starts_with('!') {
            continue;
        }
        if let Some(k) = l.split(['=', ':']).next() {
            let k = k.trim();
            if !k.is_empty()
                && let Some(v) = plan::properties_get(l, k)
            {
                out.insert(k.to_string(), v);
            }
        }
    }
    out
}

/// The text to write for `mode`, given the file's current text (None = missing).
pub fn apply(mode: &str, current: Option<&str>, content: &str) -> Result<String, String> {
    match mode {
        "replace" => Ok(content.to_string()),
        "merge-json" => {
            let over = parse_json_object(content)?;
            let mut base = match current {
                Some(t) if !t.trim().is_empty() => parse_json_object(t).map_err(|e| format!("the file on the server is {e}; nothing was changed"))?,
                _ => Value::Object(Default::default()),
            };
            deep_merge(&mut base, &over);
            let mut s = serde_json::to_string_pretty(&base).map_err(|e| e.to_string())?;
            s.push('\n');
            Ok(s)
        }
        "merge-yaml" => {
            let over = parse_yaml_object(content)?;
            let mut base = match current {
                Some(t) => parse_yaml_object(t).map_err(|e| format!("the file on the server is {e}; nothing was changed"))?,
                None => Value::Object(Default::default()),
            };
            deep_merge(&mut base, &over);
            serde_saphyr::to_string(&base).map_err(|e| e.to_string())
        }
        "merge-properties" => {
            let set = parse_properties(content);
            if set.values().any(|v| v.contains(['\n', '\r'])) {
                return Err("a property value contains a line break".into());
            }
            Ok(plan::properties_merge(current.unwrap_or(""), &set))
        }
        other => Err(format!("unknown write mode {other:?}")),
    }
}

/// What an apply does with one preset file.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Decision {
    /// The file doesn't exist: write it.
    Add,
    /// Overwrite (or merge into) the file; `edited` = it differs from what a previous preset version wrote (or it
    /// was never written by the preset).
    Write { edited: bool },
    /// Leave the file as it is (`edited`: why).
    Keep { reason: String },
    /// Nothing to do: the preset didn't change it and the file is as the preset left it (or the user's edit stays).
    Unchanged,
}

/// The 3-way decision. `base` = the previous application's record of this path (None = the preset never wrote it),
/// `current` = sha256 of the file now (None = missing), `new_content` = sha256 of the new version's content.
/// `take_theirs` = overwrite user edits (replace mode always; update mode when the user ticks it).
pub fn three_way(base: Option<&AppliedFile>, current: Option<&str>, new_content: &str, take_theirs: bool) -> Decision {
    match (base, current) {
        (None, None) => Decision::Add,
        (Some(_), None) if take_theirs => Decision::Add,
        (Some(_), None) => Decision::Keep { reason: "you deleted this file".into() },
        // never written by a preset: nothing to compare with, so it doesn't count as an edit
        (None, Some(_)) if take_theirs => Decision::Write { edited: false },
        (None, Some(_)) => Decision::Keep { reason: "this file wasn't written by the preset".into() },
        (Some(b), Some(cur)) => {
            let untouched = cur == b.written;
            let preset_changed = new_content != b.content;
            match (untouched, preset_changed) {
                (true, false) => Decision::Unchanged,
                (true, true) => Decision::Write { edited: false },
                (false, false) if !take_theirs => Decision::Unchanged,
                (false, _) if take_theirs => Decision::Write { edited: true },
                (false, _) => Decision::Keep { reason: "you edited this file; the preset changed it too".into() },
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rec(written: &str, content: &str) -> AppliedFile {
        AppliedFile { written: written.into(), content: content.into(), mode: "replace".into() }
    }

    #[test]
    fn merges() {
        let cur = r#"{"a":1,"b":{"c":2,"d":[1,2]},"keep":true}"#;
        let out = apply("merge-json", Some(cur), r#"{"b":{"c":3,"d":[9]},"e":"x"}"#).unwrap();
        let v: Value = serde_json::from_str(&out).unwrap();
        assert_eq!(v, serde_json::json!({"a":1,"b":{"c":3,"d":[9]},"keep":true,"e":"x"}));
        assert!(apply("merge-json", Some("not json"), "{}").is_err());
        assert!(apply("merge-json", None, "[1]").is_err());

        let out = apply("merge-yaml", Some("settings:\n  debug: false\n  keep: 1\nother: x\n"), "settings:\n  debug: true\n").unwrap();
        let v = parse_yaml_object(&out).unwrap();
        assert_eq!(v["settings"]["debug"], Value::Bool(true));
        assert_eq!(v["settings"]["keep"], serde_json::json!(1));
        assert_eq!(v["other"], Value::String("x".into()));
        // aliases are refused
        assert!(apply("merge-yaml", None, "a: &x {b: 1}\nc: *x\n").is_err());
        assert!(apply("merge-yaml", None, "- 1\n- 2\n").is_err());

        let out = apply("merge-properties", Some("#c\nmotd=Hi\npvp=true\n"), "pvp=false\ndifficulty=hard\n").unwrap();
        assert_eq!(out, "#c\nmotd=Hi\npvp=false\ndifficulty=hard\n");
        assert_eq!(apply("replace", Some("old"), "new").unwrap(), "new");
        assert!(apply("exec", None, "x").is_err());
    }

    #[test]
    fn three_way_matrix() {
        let b = rec("w1", "c1");
        // untouched + preset unchanged / changed
        assert_eq!(three_way(Some(&b), Some("w1"), "c1", false), Decision::Unchanged);
        assert_eq!(three_way(Some(&b), Some("w1"), "c2", false), Decision::Write { edited: false });
        // user edited: kept unless "take theirs"
        assert_eq!(three_way(Some(&b), Some("u"), "c1", false), Decision::Unchanged);
        assert!(matches!(three_way(Some(&b), Some("u"), "c2", false), Decision::Keep { .. }));
        assert_eq!(three_way(Some(&b), Some("u"), "c2", true), Decision::Write { edited: true });
        // user deleted it
        assert!(matches!(three_way(Some(&b), None, "c2", false), Decision::Keep { .. }));
        assert_eq!(three_way(Some(&b), None, "c2", true), Decision::Add);
        // never written by the preset
        assert_eq!(three_way(None, None, "c", false), Decision::Add);
        assert!(matches!(three_way(None, Some("x"), "c", false), Decision::Keep { .. }));
        assert_eq!(three_way(None, Some("x"), "c", true), Decision::Write { edited: false });
    }
}
