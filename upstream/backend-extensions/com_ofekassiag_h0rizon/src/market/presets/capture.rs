//! "Save as preset" (MARKETPLACE_PLAN.md §8.6): build a manifest from an instance. Records the software and
//! version, the components the content manifest knows (marketplace installs and files matched by hash), the
//! allowlisted `server.properties` keys (never ports, RCON, passwords) and the text configs the user ticked, with
//! every secret-looking value blanked server-side. Pure; the route reads the files.

use std::collections::{BTreeMap, BTreeSet};

use serde::Serialize;
use utoipa::ToSchema;

use crate::market::{
    Category, Provider,
    engine::{manifest::Manifest, plan},
};

use super::manifest::{self as pm, Component, PresetFile, PresetManifest, Software};

pub const MAX_INCLUDE: usize = 20;

#[derive(Clone, Debug, PartialEq, Serialize, ToSchema)]
pub struct SecretHit {
    pub path: String,
    pub line: usize,
    pub hint: String,
}

pub struct Input<'a> {
    pub name: &'a str,
    pub software: &'a str,
    pub version: &'a str,
    pub java: Option<i64>,
    pub content: &'a Manifest,
    /// `(provider, project)` → (title, icon url) from the content index.
    pub titles: &'a BTreeMap<(String, String), (Option<String>, Option<String>)>,
    pub props_text: Option<&'a str>,
    pub include_properties: bool,
    /// `(path, text)` of the files the user ticked (already checked with [`check_include`] and read).
    pub files: &'a [(String, String)],
}

pub struct Captured {
    pub manifest: PresetManifest,
    pub secrets: Vec<SecretHit>,
    /// Content items left out (wrong software, unknown provider), as human lines.
    pub skipped: Vec<String>,
}

/// The paths a capture may read: preset file rules plus at most 20.
pub fn check_include(paths: &[String]) -> Result<Vec<String>, String> {
    if paths.len() > MAX_INCLUDE {
        return Err(format!("pick at most {MAX_INCLUDE} files"));
    }
    let mut out = vec![];
    let mut seen = BTreeSet::new();
    for p in paths {
        let n = pm::check_file_path(p.trim())?;
        if seen.insert(n.clone()) {
            out.push(n);
        }
    }
    Ok(out)
}

fn component_id(project: &str, used: &mut BTreeSet<String>) -> String {
    let base: String = project.to_ascii_lowercase().chars().filter(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.')).take(48).collect();
    let base = if base.is_empty() { "c".to_string() } else { base };
    let mut id = base.clone();
    let mut n = 2;
    while !used.insert(id.clone()) {
        id = format!("{base}-{n}");
        n += 1;
    }
    id
}

pub fn capture(i: &Input) -> Result<Captured, Vec<String>> {
    let mut skipped = vec![];
    let mut used = BTreeSet::new();
    let mut components = vec![];
    let mut seen = BTreeSet::new();
    for item in &i.content.items {
        let Some(cat) = Category::parse(&item.category).filter(|c| pm::COMPONENT_CATEGORIES.contains(c)) else { continue };
        let Some(p) = Provider::parse(&item.provider) else {
            skipped.push(format!("{} (not from a marketplace provider)", item.path));
            continue;
        };
        if item.origin == "modpack" || item.project_id.is_empty() || !cat.supported_by(p) {
            skipped.push(format!("{} (part of a modpack or not a marketplace item)", item.path));
            continue;
        }
        let fits = match cat {
            Category::Plugin => matches!(i.software, "paper" | "purpur"),
            Category::Mod => i.software == "fabric",
            _ => true,
        };
        if !fits || !seen.insert((item.provider.clone(), item.project_id.clone())) {
            skipped.push(format!("{} (doesn't fit {})", item.path, i.software));
            continue;
        }
        let (title, icon) = i.titles.get(&(item.provider.clone(), item.project_id.clone())).cloned().unwrap_or_default();
        components.push(Component {
            id: component_id(&item.project_id, &mut used),
            category: cat.id().into(),
            provider: p.id().into(),
            project: item.project_id.clone(),
            version: item.version_id.clone(),
            required: true,
            title: title.map(|t| t.chars().take(128).collect()),
            icon_url: crate::market::safe_https(icon.as_deref()).filter(|u| u.len() <= 512),
        });
    }
    let mut properties = BTreeMap::new();
    if i.include_properties
        && let Some(text) = i.props_text
    {
        for key in pm::PROPERTY_KEYS {
            if let Some(v) = plan::properties_get(text, key)
                && pm::check_property(key, &v).is_ok()
            {
                properties.insert(key.to_string(), v);
            }
        }
    }
    let mut secrets = vec![];
    let mut files = vec![];
    for (path, text) in i.files {
        if text.contains('\0') {
            return Err(vec![format!("{path} is not a text file")]);
        }
        if text.len() > pm::MAX_FILE {
            return Err(vec![format!("{path} is larger than {} KiB", pm::MAX_FILE / 1024)]);
        }
        let (clean, hits) = pm::redact(path, text);
        for (line, hint) in hits {
            secrets.push(SecretHit { path: path.clone(), line, hint: hint.into() });
        }
        files.push(PresetFile { path: path.clone(), mode: "replace".into(), content: Some(clean), sha256: None });
    }
    let name: String = i.name.trim().chars().filter(|c| !c.is_control()).take(64).collect();
    let manifest = PresetManifest {
        schema: pm::SCHEMA.into(),
        name: if name.is_empty() { "My preset".into() } else { name },
        version: "1.0.0".into(),
        game: pm::GAME.into(),
        software: Software { id: i.software.into(), version: i.version.into(), required: true, versions: None },
        java: i.java.filter(|j| (8..=30).contains(j)).map(|j| pm::Java { min: Some(j) }),
        resources: None,
        startup: None,
        properties,
        components,
        files,
        world: None,
        env: None,
    };
    pm::validate(&manifest)?;
    Ok(Captured { manifest, secrets, skipped })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::market::engine::manifest::Item;

    fn item(category: &str, provider: &str, project: &str, origin: &str) -> Item {
        Item {
            category: category.into(),
            provider: provider.into(),
            project_id: project.into(),
            version_id: "v1".into(),
            version_number: "1".into(),
            path: format!("plugins/{project}.jar"),
            sha512: None,
            sha1: Some("a".repeat(40)),
            size: 1,
            origin: origin.into(),
            pinned: false,
            installed_at: String::new(),
            job_id: None,
            required_by: vec![],
        }
    }

    #[test]
    fn capture_redacts_and_filters() {
        let mut content = Manifest::default();
        content.items = vec![
            item("plugin", "modrinth", "luckperms", "marketplace"),
            item("plugin", "hangar", "ViaVersion", "adopted"),
            item("mod", "modrinth", "sodium", "marketplace"),
            item("mod", "external", "", "modpack"),
            item("world", "curseforge", "123", "marketplace"),
        ];
        let props = "server-port=25570\nrcon.password=hunter22\nenable-rcon=true\ndifficulty=hard\nmotd=Hi\nonline-mode=false\n";
        let files = vec![("plugins/LuckPerms/config.yml".to_string(), "storage-method: mysql\ndata:\n  password: 'supersecret'\n  table-prefix: lp_\n".to_string())];
        let titles = BTreeMap::from([(("modrinth".to_string(), "luckperms".to_string()), (Some("LuckPerms".to_string()), Some("https://cdn.modrinth.com/i.png".to_string())))]);
        let c = capture(&Input {
            name: "My server",
            software: "paper",
            version: "1.21.4",
            java: Some(21),
            content: &content,
            titles: &titles,
            props_text: Some(props),
            include_properties: true,
            files: &files,
        })
        .unwrap();
        let m = &c.manifest;
        assert_eq!(m.components.iter().map(|c| c.project.as_str()).collect::<Vec<_>>(), vec!["luckperms", "ViaVersion"]);
        assert_eq!(m.components[0].title.as_deref(), Some("LuckPerms"));
        assert_eq!(m.properties.keys().map(String::as_str).collect::<Vec<_>>(), vec!["difficulty", "motd"], "never ports, rcon or online-mode");
        let text = m.files[0].content.as_deref().unwrap();
        assert!(!text.contains("supersecret") && text.contains("table-prefix: lp_"));
        assert_eq!(c.secrets.len(), 1);
        assert_eq!(c.secrets[0].line, 3);
        assert!(c.skipped.iter().any(|s| s.contains("sodium")));
        // the result passes the strict validator (no secrets left)
        assert!(pm::validate(m).is_ok());
        assert!(check_include(&["server.properties".into()]).is_err());
        assert!(check_include(&["../x.yml".into()]).is_err());
        assert!(check_include(&["plugins/x.jar".into()]).is_err());
        assert_eq!(check_include(&["plugins/A/config.yml".into(), "plugins/A/config.yml".into()]).unwrap().len(), 1);
        // a software the egg can't install is refused
        assert!(capture(&Input { software: "forge", ..Input { name: "x", software: "paper", version: "1.21.4", java: None, content: &content, titles: &titles, props_text: None, include_properties: false, files: &[] } }).is_err());
    }
}
