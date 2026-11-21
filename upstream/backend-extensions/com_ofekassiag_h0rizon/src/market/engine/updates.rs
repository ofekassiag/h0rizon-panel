//! Update checks (MARKETPLACE_PLAN.md §5 `updates/check`, §13 #7 channels + pins). Modrinth items are checked by
//! hash in one batch (`version_files/update`, the channel passed as `version_types`); Hangar and CurseForge items
//! per project (newest compatible version for the target). Pinned items and files a modpack manages are skipped.

use std::collections::HashMap;

use serde::Serialize;
use shared::State;
use utoipa::ToSchema;

use crate::market::{Category, Provider, Version};

use super::{
    catalog,
    compat::{self, Profile},
    manifest::{Item, Manifest},
};

#[derive(Clone, Debug, Serialize, ToSchema, PartialEq)]
pub struct Update {
    pub path: String,
    pub project_id: String,
    /// Installed version number.
    pub from: String,
    pub to_version_id: String,
    pub to_version_number: String,
}

/// Loaders Modrinth should match for an installed item on this target.
pub fn loaders_for(category: Category, profile: &Profile) -> Vec<String> {
    match category {
        Category::Datapack => vec!["datapack".into()],
        Category::Resourcepack => vec!["minecraft".into()],
        c => compat::loaders_for(c, profile.software.as_deref()).map(|l| l.iter().map(|s| s.to_string()).collect()).unwrap_or_default(),
    }
}

/// Whether an item takes part in update checks.
pub fn checkable(i: &Item) -> bool {
    !i.pinned && i.origin != "modpack" && Category::parse(&i.category).is_some_and(|c| matches!(c, Category::Plugin | Category::Mod | Category::Datapack))
}

/// Newest version per item path (None = up to date or unknown) and the list of real updates.
pub async fn check(state: &State, cf_key: Option<String>, profile: &Profile, m: &Manifest) -> anyhow::Result<(HashMap<String, Version>, Vec<Update>)> {
    let beta = m.beta();
    let games: Vec<String> = profile.version.clone().into_iter().collect();
    let mut latest: HashMap<String, Version> = HashMap::new();

    // Modrinth, by hash, grouped by category (the loaders differ) and algorithm
    let mut groups: HashMap<(String, bool), Vec<&Item>> = HashMap::new();
    for i in m.items.iter().filter(|i| checkable(i) && i.provider == "modrinth") {
        let sha512 = i.sha512.is_some();
        if i.sha512.is_none() && i.sha1.is_none() {
            continue;
        }
        groups.entry((i.category.clone(), sha512)).or_default().push(i);
    }
    for ((category, sha512), items) in groups {
        let Some(c) = Category::parse(&category) else { continue };
        let hashes: Vec<String> = items.iter().filter_map(|i| if sha512 { i.sha512.clone() } else { i.sha1.clone() }).collect();
        let found = catalog::latest_by_hashes(state, &hashes, sha512, &loaders_for(c, profile), &games, beta).await?;
        for i in items {
            let h = if sha512 { i.sha512.clone() } else { i.sha1.clone() }.unwrap_or_default().to_ascii_lowercase();
            if let Some((project, v)) = found.get(&h)
                && *project == i.project_id
                && (beta || v.version_type == "release")
            {
                latest.insert(i.path.clone(), v.clone());
            }
        }
    }

    // Hangar / CurseForge: per project
    for i in m.items.iter().filter(|i| checkable(i) && i.provider != "modrinth") {
        let (Some(p), Some(c)) = (Provider::parse(&i.provider), Category::parse(&i.category)) else { continue };
        let key = if p == Provider::CurseForge {
            match &cf_key {
                Some(k) => Some(k.clone()),
                None => continue,
            }
        } else {
            None
        };
        let Some(versions) = catalog::versions(state, p, key, &i.project_id, c, profile).await? else { continue };
        let r = compat::check(c, &versions, profile, "this target", Some(&i.version_id), beta);
        if let Some(best) = r.best {
            latest.insert(i.path.clone(), best);
        }
    }

    Ok((latest.clone(), updates_from(m, &latest)))
}

/// v1.2: whether each installed version suits the target (`compat::installed_fit`), by path:
/// `(ok | mismatch | unknown, reason)`. Modrinth items by hash (the exact installed version, one batch); Hangar and
/// CurseForge from the project's version list for the target (cached by the catalog), `unknown` when the installed
/// version isn't in it.
pub async fn installed_compat(state: &State, cf_key: Option<String>, profile: &Profile, m: &Manifest) -> anyhow::Result<HashMap<String, (&'static str, Option<String>)>> {
    let mut out = HashMap::new();
    let judged = |i: &Item| i.origin != "modpack" && Category::parse(&i.category).is_some_and(|c| matches!(c, Category::Plugin | Category::Mod | Category::Datapack));
    for sha512 in [true, false] {
        let items: Vec<&Item> = m.items.iter().filter(|i| judged(i) && i.provider == "modrinth" && i.sha512.is_some() == sha512 && (i.sha512.is_some() || i.sha1.is_some())).collect();
        if items.is_empty() {
            continue;
        }
        let hashes: Vec<String> = items.iter().filter_map(|i| if sha512 { i.sha512.clone() } else { i.sha1.clone() }).collect();
        let found = catalog::by_hashes(state, &hashes, sha512).await?;
        for i in items {
            let h = if sha512 { i.sha512.clone() } else { i.sha1.clone() }.unwrap_or_default().to_ascii_lowercase();
            let Some(c) = Category::parse(&i.category) else { continue };
            let r = match found.get(&h) {
                Some((_, v)) => compat::installed_fit(c, v, profile),
                None => ("unknown", None),
            };
            out.insert(i.path.clone(), (r.0, r.1));
        }
    }
    for i in m.items.iter().filter(|i| judged(i) && i.provider != "modrinth") {
        let (Some(p), Some(c)) = (Provider::parse(&i.provider), Category::parse(&i.category)) else { continue };
        let key = if p == Provider::CurseForge {
            match &cf_key {
                Some(k) => Some(k.clone()),
                None => continue,
            }
        } else {
            None
        };
        let r = match catalog::versions(state, p, key, &i.project_id, c, profile).await? {
            Some(vs) => match vs.iter().find(|v| v.id == i.version_id) {
                Some(v) => compat::installed_fit(c, v, profile),
                None => ("unknown", None),
            },
            None => ("unknown", None),
        };
        out.insert(i.path.clone(), r);
    }
    Ok(out)
}

/// Updates = items whose newest version differs from the installed one (pure, tested).
pub fn updates_from(m: &Manifest, latest: &HashMap<String, Version>) -> Vec<Update> {
    let mut out: Vec<Update> = m
        .items
        .iter()
        .filter(|i| checkable(i))
        .filter_map(|i| {
            let v = latest.get(&i.path)?;
            (v.id != i.version_id).then(|| Update {
                path: i.path.clone(),
                project_id: i.project_id.clone(),
                from: i.version_number.clone(),
                to_version_id: v.id.clone(),
                to_version_number: v.version_number.clone(),
            })
        })
        .collect();
    out.sort_by(|a, b| a.path.cmp(&b.path));
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::market::engine::compat::tests::ver;

    fn item(path: &str, version: &str, pinned: bool, origin: &str) -> Item {
        Item {
            category: "plugin".into(),
            provider: "modrinth".into(),
            project_id: "p".into(),
            version_id: version.into(),
            version_number: version.into(),
            path: path.into(),
            sha512: None,
            sha1: Some("a".repeat(40)),
            size: 1,
            origin: origin.into(),
            pinned,
            installed_at: String::new(),
            job_id: None,
            required_by: vec![],
        }
    }

    #[test]
    fn pins_and_modpack_files_are_skipped() {
        let m = Manifest {
            items: vec![item("plugins/a.jar", "1", false, "marketplace"), item("plugins/b.jar", "1", true, "marketplace"), item("mods/c.jar", "1", false, "modpack"), item("plugins/d.jar", "2", false, "adopted")],
            ..Default::default()
        };
        let latest: HashMap<String, Version> = ["plugins/a.jar", "plugins/b.jar", "mods/c.jar", "plugins/d.jar"]
            .iter()
            .map(|p| (p.to_string(), ver("2", &["paper"], &["1.21.4"], "release", "x")))
            .collect();
        let u = updates_from(&m, &latest);
        assert_eq!(u.len(), 1);
        assert_eq!(u[0].path, "plugins/a.jar");
        assert_eq!(u[0].to_version_id, "2");
    }
}
