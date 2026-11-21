//! `<root>/.h0/preset.json`: which preset version a target carries (MARKETPLACE_PLAN.md §8.5, §13 #15). Written
//! only by the runner's `preset_record` op, so it travels with backups and instance copies like `.h0/content.json`;
//! `h0_market_preset_applications` is an index rebuilt from it.
//!
//! `files` keeps, per path the preset wrote, the sha256 of the text as written (`written`, to tell user edits apart
//! on the next update) and of the preset's content (`content`, to tell whether the preset changed the file).

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

pub const SCHEMA: &str = "h0applied/1";
pub const MAX_BYTES: usize = 256 * 1024;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, ToSchema, Default)]
pub struct AppliedFile {
    /// sha256 of the file as the preset left it (filled in by the runner).
    #[serde(default)]
    pub written: String,
    /// sha256 of the preset's `content` for this file.
    pub content: String,
    pub mode: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct AppliedComponent {
    pub id: String,
    pub category: String,
    pub provider: String,
    pub project: String,
    pub version: String,
    /// Where it went (relative), when known.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub path: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct Applied {
    pub schema: String,
    pub preset_id: uuid::Uuid,
    pub preset_slug: String,
    pub preset_name: String,
    pub version_id: uuid::Uuid,
    pub version: String,
    #[serde(default)]
    pub applied_at: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub job_id: Option<String>,
    #[serde(default)]
    pub files: BTreeMap<String, AppliedFile>,
    #[serde(default)]
    pub components: Vec<AppliedComponent>,
    #[serde(default)]
    pub properties: BTreeMap<String, String>,
}

impl Applied {
    pub fn parse(text: &str) -> Result<Self, String> {
        if text.len() > MAX_BYTES {
            return Err("the preset record is too large".into());
        }
        let a: Applied = serde_json::from_str(text).map_err(|e| format!("the preset record is invalid ({e})"))?;
        if a.schema != SCHEMA {
            return Err(format!("the preset record has an unknown schema {}", a.schema));
        }
        // hand-edited paths that wouldn't pass the guard are dropped
        let files = a
            .files
            .into_iter()
            .filter(|(p, _)| crate::market::engine::paths::guard(p, false, None).is_ok_and(|g| g == *p && !g.starts_with(".h0")))
            .collect();
        Ok(Applied { files, ..a })
    }

    pub fn to_text(&self) -> String {
        let mut s = serde_json::to_string_pretty(self).unwrap_or_else(|_| "{}".into());
        s.push('\n');
        s
    }
}

/// Drift of one preset file since it was applied (§13 #15).
pub fn drift_state(f: &AppliedFile, current_sha: Option<&str>) -> &'static str {
    match current_sha {
        None => "missing",
        Some(s) if s == f.written => "unchanged",
        Some(_) => "edited",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_roundtrip_and_drift() {
        let mut a = Applied {
            schema: SCHEMA.into(),
            preset_id: uuid::Uuid::from_u128(1),
            preset_slug: "s".into(),
            preset_name: "S".into(),
            version_id: uuid::Uuid::from_u128(2),
            version: "1.0.0".into(),
            applied_at: String::new(),
            job_id: None,
            files: BTreeMap::new(),
            components: vec![],
            properties: BTreeMap::new(),
        };
        a.files.insert("bukkit.yml".into(), AppliedFile { written: "aa".into(), content: "bb".into(), mode: "replace".into() });
        a.files.insert("../x".into(), AppliedFile::default());
        let back = Applied::parse(&a.to_text()).unwrap();
        assert_eq!(back.files.len(), 1);
        assert!(Applied::parse(&a.to_text().replace(SCHEMA, "other/1")).is_err());
        let f = &back.files["bukkit.yml"];
        assert_eq!(drift_state(f, Some("aa")), "unchanged");
        assert_eq!(drift_state(f, Some("cc")), "edited");
        assert_eq!(drift_state(f, None), "missing");
    }
}
