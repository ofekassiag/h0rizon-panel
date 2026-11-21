//! The disk manifest `<root>/.h0/content.json` (MARKETPLACE_PLAN.md §7 "Source of truth for installed", §13 #7).
//! Written only by the runner; the DB index (`h0_market_installs`) is rebuilt from it on reconcile, so backups,
//! duplicates and restores stay consistent: a restored backup brings its manifest back.

use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

pub const SCHEMA: &str = "h0content/1";
pub const MAX_BYTES: usize = 2 * 1024 * 1024;
pub const MAX_ITEMS: usize = 2000;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, ToSchema)]
pub struct Item {
    pub category: String,
    pub provider: String,
    pub project_id: String,
    pub version_id: String,
    pub version_number: String,
    /// Relative to the target root.
    pub path: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sha512: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sha1: Option<String>,
    pub size: i64,
    /// `marketplace` | `preset` | `adopted` | `modpack`.
    pub origin: String,
    #[serde(default)]
    pub pinned: bool,
    pub installed_at: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub job_id: Option<String>,
    /// Project ids that needed this one (dependency edges).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub required_by: Vec<String>,
}

/// A modpack applied to the target (one at a time).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, ToSchema)]
pub struct Modpack {
    pub provider: String,
    pub project_id: String,
    pub version_id: String,
    pub version_number: String,
    pub installed_at: String,
    #[serde(default)]
    pub job_id: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, ToSchema)]
pub struct Manifest {
    pub schema: String,
    /// `release` | `beta`: which versions update checks offer.
    pub channel: String,
    pub items: Vec<Item>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub modpack: Option<Modpack>,
}

impl Default for Manifest {
    fn default() -> Self {
        Self { schema: SCHEMA.into(), channel: "release".into(), items: vec![], modpack: None }
    }
}

impl Manifest {
    /// Parse, tolerating a missing file (`None` → empty). An unreadable or foreign file is an error (we never
    /// overwrite something we don't understand without the user knowing).
    pub fn parse(text: Option<&str>) -> Result<Self, String> {
        let Some(t) = text else { return Ok(Self::default()) };
        if t.trim().is_empty() {
            return Ok(Self::default());
        }
        if t.len() > MAX_BYTES {
            return Err("the content manifest is too large".into());
        }
        let mut m: Manifest = serde_json::from_str(t).map_err(|e| format!("the content manifest is invalid ({e})"))?;
        if m.schema != SCHEMA {
            return Err(format!("the content manifest has an unknown schema {}", m.schema));
        }
        if m.channel != "beta" {
            m.channel = "release".into();
        }
        // drop entries whose path wouldn't pass the guard (hand-edited files)
        m.items.retain(|i| super::paths::guard(&i.path, false, None).is_ok_and(|p| p == i.path));
        m.items.truncate(MAX_ITEMS);
        Ok(m)
    }

    pub fn to_text(&self) -> String {
        let mut s = serde_json::to_string_pretty(self).unwrap_or_else(|_| "{}".into());
        s.push('\n');
        s
    }

    pub fn beta(&self) -> bool {
        self.channel == "beta"
    }

    /// Apply a job's record: drop `removed` paths, then upsert `added` by path (an update replaces its old entry).
    pub fn apply(&mut self, added: &[Item], removed: &[String]) {
        self.items.retain(|i| !removed.contains(&i.path));
        for a in added {
            let pinned = self.items.iter().find(|i| i.path == a.path).is_some_and(|i| i.pinned);
            self.items.retain(|i| i.path != a.path);
            let mut a = a.clone();
            a.pinned = a.pinned || pinned;
            self.items.push(a);
        }
        self.items.sort_by(|a, b| a.path.cmp(&b.path));
    }

    pub fn set_pin(&mut self, path: &str, pinned: bool) -> bool {
        match self.items.iter_mut().find(|i| i.path == path) {
            Some(i) => {
                i.pinned = pinned;
                true
            }
            None => false,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn item(path: &str) -> Item {
        Item {
            category: "plugin".into(),
            provider: "modrinth".into(),
            project_id: "p".into(),
            version_id: "v".into(),
            version_number: "1".into(),
            path: path.into(),
            sha512: None,
            sha1: Some("a".repeat(40)),
            size: 1,
            origin: "marketplace".into(),
            pinned: false,
            installed_at: "2026-11-13T00:00:00Z".into(),
            job_id: None,
            required_by: vec![],
        }
    }

    #[test]
    fn parse_apply_and_pins() {
        assert_eq!(Manifest::parse(None).unwrap(), Manifest::default());
        assert!(Manifest::parse(Some("{\"schema\":\"other\",\"channel\":\"release\",\"items\":[]}")).is_err());
        let mut m = Manifest::default();
        m.apply(&[item("plugins/a-1.jar")], &[]);
        assert!(m.set_pin("plugins/a-1.jar", true));
        m.apply(&[item("plugins/a-2.jar")], &["plugins/a-1.jar".into()]);
        assert_eq!(m.items.len(), 1);
        m.apply(&[item("plugins/a-2.jar")], &[]);
        assert_eq!(m.items.len(), 1);
        let text = m.to_text();
        let back = Manifest::parse(Some(&text)).unwrap();
        assert_eq!(back, m);
        // hand-edited bad paths are dropped
        let bad = text.replace("plugins/a-2.jar", "../x.jar");
        assert!(Manifest::parse(Some(&bad)).unwrap().items.is_empty());
    }
}
