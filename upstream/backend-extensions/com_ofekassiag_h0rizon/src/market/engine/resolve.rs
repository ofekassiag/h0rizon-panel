//! Dependency resolver (MARKETPLACE_PLAN.md §7 step 3). Required dependencies are added recursively with the newest
//! compatible version; optional ones are offered (off unless asked for); `incompatible` relations and two versions
//! of one project become conflicts naming both sides; cycles are detected; already-installed projects are kept.
//! Bounded: 64 nodes, depth 8, 3 s. The only I/O is the [`Source`] the caller passes (cached provider calls in the
//! panel, an in-memory map in tests).

use std::{collections::HashMap, time::Duration};

use crate::market::{Category, Provider, Version};

use super::compat::{self, Fix, Profile};

pub const MAX_NODES: usize = 64;
pub const MAX_DEPTH: usize = 8;
pub const DEADLINE: Duration = Duration::from_secs(3);

#[async_trait::async_trait]
pub trait Source: Send + Sync {
    /// Versions of a project usable for the category (already vetted: only safe files), newest first or any order.
    async fn versions(&self, provider: Provider, project: &str, category: Category) -> anyhow::Result<Option<Vec<Version>>>;
}

#[derive(Clone, Debug, PartialEq)]
pub struct Request {
    pub category: Category,
    pub provider: Provider,
    pub project_id: String,
    pub version_id: Option<String>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Node {
    pub category: Category,
    pub provider: Provider,
    pub project_id: String,
    pub version: Version,
    /// Project ids that pulled this one in (empty for requested items).
    pub required_by: Vec<String>,
    pub root: bool,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Incompatible {
    pub project_id: String,
    pub reasons: Vec<String>,
    pub fixes: Vec<Fix>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Conflict {
    pub text: String,
    pub items: Vec<String>,
}

#[derive(Clone, Debug, PartialEq, Default)]
pub struct Resolution {
    pub nodes: Vec<Node>,
    /// Requested items that can't go on this target.
    pub incompatible: Vec<Incompatible>,
    pub conflicts: Vec<Conflict>,
    /// `(code, text)`.
    pub warnings: Vec<(String, String)>,
    /// Optional dependencies not included: `(project_id, required_by)`.
    pub optional: Vec<(String, String)>,
    /// Dependencies already installed on the target and kept as they are.
    pub kept: Vec<String>,
}

#[derive(Clone, Debug, PartialEq)]
pub enum ResolveError {
    TooMany,
    TooDeep,
    Timeout,
    Provider(String),
}

impl std::fmt::Display for ResolveError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::TooMany => write!(f, "more than {MAX_NODES} projects would be installed; install fewer at once"),
            Self::TooDeep => write!(f, "the dependency chain is deeper than {MAX_DEPTH} levels"),
            Self::Timeout => write!(f, "resolving dependencies took too long; try again"),
            Self::Provider(e) => write!(f, "a provider could not be reached: {e}"),
        }
    }
}

struct Pending {
    project: String,
    version_id: Option<String>,
    depth: usize,
    ancestors: Vec<String>,
    required_by: Option<String>,
    root: bool,
    category: Category,
    provider: Provider,
}

/// Resolve `requests` for `target`. `installed` = project ids already on the target (from the manifest index), with
/// their provider. `include_optional` = optional dependencies the user ticked.
#[allow(clippy::too_many_arguments)]
pub async fn resolve(
    source: &dyn Source,
    requests: &[Request],
    target: &Profile,
    where_: &str,
    installed: &[(Provider, String)],
    include_optional: &[String],
    channel_beta: bool,
    deadline: Duration,
) -> Result<Resolution, ResolveError> {
    let started = tokio::time::Instant::now();
    let mut out = Resolution::default();
    let mut index: HashMap<(Provider, String), usize> = HashMap::new();
    let mut incompatible_edges: Vec<(String, Provider, String)> = vec![];
    let mut queue: std::collections::VecDeque<Pending> = requests
        .iter()
        .map(|r| Pending {
            project: r.project_id.clone(),
            version_id: r.version_id.clone(),
            depth: 0,
            ancestors: vec![],
            required_by: None,
            root: true,
            category: r.category,
            provider: r.provider,
        })
        .collect();

    while let Some(p) = queue.pop_front() {
        if started.elapsed() > deadline {
            return Err(ResolveError::Timeout);
        }
        if p.depth > MAX_DEPTH {
            return Err(ResolveError::TooDeep);
        }
        if p.ancestors.contains(&p.project) {
            out.warnings.push((
                "dependency_cycle".into(),
                format!("{} and {} depend on each other; both are installed once.", p.project, p.ancestors.last().cloned().unwrap_or_default()),
            ));
            continue;
        }
        let key = (p.provider, p.project.clone());
        if let Some(&i) = index.get(&key) {
            let node = &mut out.nodes[i];
            if let Some(rb) = &p.required_by
                && !node.required_by.contains(rb)
            {
                node.required_by.push(rb.clone());
            }
            if let Some(v) = &p.version_id
                && *v != node.version.id
            {
                out.conflicts.push(Conflict {
                    text: format!("Two versions of {} are needed ({} and {}).", p.project, node.version.version_number, v),
                    items: vec![p.project.clone()],
                });
            }
            continue;
        }
        if !p.root && installed.contains(&key) {
            if !out.kept.contains(&p.project) {
                out.kept.push(p.project.clone());
            }
            continue;
        }
        if out.nodes.len() >= MAX_NODES {
            return Err(ResolveError::TooMany);
        }
        let remaining = deadline.saturating_sub(started.elapsed());
        let versions = match tokio::time::timeout(remaining, source.versions(p.provider, &p.project, p.category)).await {
            Err(_) => return Err(ResolveError::Timeout),
            Ok(Err(e)) => return Err(ResolveError::Provider(e.to_string())),
            Ok(Ok(v)) => v,
        };
        let Some(versions) = versions else {
            if p.root {
                out.incompatible.push(Incompatible {
                    project_id: p.project.clone(),
                    reasons: vec!["The project was not found.".into()],
                    fixes: vec![],
                });
            } else {
                out.conflicts.push(Conflict {
                    text: format!("{} needs {}, which was not found on {}.", p.required_by.clone().unwrap_or_default(), p.project, p.provider.name()),
                    items: vec![p.project.clone()],
                });
            }
            continue;
        };
        let chosen = match &p.version_id {
            Some(id) => match versions.iter().find(|v| &v.id == id) {
                None => Err(vec![format!("Version {id} was not found.")]),
                Some(v) => compat::version_fits(p.category, v, target).map(|_| v.clone()).map_err(|e| vec![e]),
            },
            None => {
                let c = compat::check(p.category, &versions, target, where_, None, channel_beta);
                match c.best {
                    Some(b) => Ok(b),
                    None => {
                        if p.root {
                            out.incompatible.push(Incompatible { project_id: p.project.clone(), reasons: c.reasons, fixes: c.fixes });
                            continue;
                        }
                        Err(c.reasons)
                    }
                }
            }
        };
        let version = match chosen {
            Ok(v) => v,
            Err(reasons) => {
                if p.root {
                    out.incompatible.push(Incompatible { project_id: p.project.clone(), reasons, fixes: vec![] });
                } else {
                    out.conflicts.push(Conflict {
                        text: format!(
                            "{} needs {}, which has no version for this target ({}).",
                            p.required_by.clone().unwrap_or_default(),
                            p.project,
                            reasons.join(" ")
                        ),
                        items: vec![p.required_by.clone().unwrap_or_default(), p.project.clone()],
                    });
                }
                continue;
            }
        };
        let mut ancestors = p.ancestors.clone();
        ancestors.push(p.project.clone());
        for d in &version.dependencies {
            match (d.dependency_type.as_str(), d.project_id.as_deref()) {
                ("required", Some(dep)) => queue.push_back(Pending {
                    project: dep.to_string(),
                    version_id: d.version_id.clone(),
                    depth: p.depth + 1,
                    ancestors: ancestors.clone(),
                    required_by: Some(p.project.clone()),
                    root: false,
                    category: p.category,
                    provider: p.provider,
                }),
                ("required", None) => out.warnings.push((
                    "external_dependency".into(),
                    format!(
                        "{} also needs {}{}, which isn't listed on {}; install it yourself.{}",
                        version.name,
                        d.name.clone().or_else(|| d.version_id.clone()).unwrap_or_else(|| "another project".into()),
                        d.note.as_deref().map(|n| format!(" ({})", n.trim_end_matches('.'))).unwrap_or_default(),
                        p.provider.name(),
                        d.url.as_deref().map(|u| format!(" Get it at {u}")).unwrap_or_default(),
                    ),
                )),
                // an optional one from our own list has no project to offer in the dialog: say it as a note
                ("optional", None) if d.source.as_deref() == Some("known") => out.warnings.push((
                    "known_dependency".into(),
                    format!(
                        "{} works better with {}{}.{}",
                        version.name,
                        d.name.clone().unwrap_or_else(|| "another project".into()),
                        d.note.as_deref().map(|n| format!(" ({})", n.trim_end_matches('.'))).unwrap_or_default(),
                        d.url.as_deref().map(|u| format!(" Get it at {u}")).unwrap_or_default(),
                    ),
                )),
                ("optional", Some(dep)) => {
                    if include_optional.iter().any(|o| o == dep) {
                        queue.push_back(Pending {
                            project: dep.to_string(),
                            version_id: d.version_id.clone(),
                            depth: p.depth + 1,
                            ancestors: ancestors.clone(),
                            required_by: Some(p.project.clone()),
                            root: false,
                            category: p.category,
                            provider: p.provider,
                        });
                    } else if !out.optional.iter().any(|(o, _)| o == dep) {
                        out.optional.push((dep.to_string(), p.project.clone()));
                    }
                }
                ("incompatible", Some(dep)) => incompatible_edges.push((p.project.clone(), p.provider, dep.to_string())),
                _ => {}
            }
        }
        index.insert(key, out.nodes.len());
        out.nodes.push(Node {
            category: p.category,
            provider: p.provider,
            project_id: p.project.clone(),
            version,
            required_by: p.required_by.into_iter().collect(),
            root: p.root,
        });
    }

    for (a, provider, b) in incompatible_edges {
        let present = index.contains_key(&(provider, b.clone())) || installed.contains(&(provider, b.clone()));
        if present {
            out.conflicts.push(Conflict { text: format!("{a} doesn't work together with {b}."), items: vec![a, b] });
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::market::engine::compat::tests::{dep, profile, ver};

    struct Map(HashMap<String, Vec<Version>>, Duration);

    #[async_trait::async_trait]
    impl Source for Map {
        async fn versions(&self, _p: Provider, project: &str, _c: Category) -> anyhow::Result<Option<Vec<Version>>> {
            if !self.1.is_zero() {
                tokio::time::sleep(self.1).await;
            }
            Ok(self.0.get(project).cloned())
        }
    }

    fn plugin(id: &str, deps: &[(&str, &str)]) -> Vec<Version> {
        let mut v = ver(&format!("{id}-v1"), &["paper"], &["1.21.4"], "release", "2026-01");
        v.dependencies = deps.iter().map(|(p, t)| dep(p, t)).collect();
        vec![v]
    }

    fn req(id: &str) -> Request {
        Request { category: Category::Plugin, provider: Provider::Modrinth, project_id: id.into(), version_id: None }
    }

    async fn run(map: Vec<(&str, Vec<Version>)>, reqs: &[Request], installed: &[&str], optional: &[&str]) -> Result<Resolution, ResolveError> {
        let src = Map(map.into_iter().map(|(k, v)| (k.to_string(), v)).collect(), Duration::ZERO);
        let installed: Vec<(Provider, String)> = installed.iter().map(|i| (Provider::Modrinth, i.to_string())).collect();
        let optional: Vec<String> = optional.iter().map(|s| s.to_string()).collect();
        resolve(&src, reqs, &profile("paper", "1.21.4"), "s", &installed, &optional, false, DEADLINE).await
    }

    #[tokio::test]
    async fn known_dependencies_without_a_project_only_warn() {
        use crate::market::Dependency;
        let mut v = plugin("a", &[]);
        v[0].dependencies.push(Dependency {
            name: Some("Vault".into()),
            dependency_type: "required".into(),
            note: Some("Needed for prefix and suffix support.".into()),
            source: Some("known".into()),
            url: Some("https://www.spigotmc.org/resources/vault.34315/".into()),
            ..Default::default()
        });
        v[0].dependencies.push(Dependency {
            name: Some("Extra".into()),
            dependency_type: "optional".into(),
            source: Some("known".into()),
            ..Default::default()
        });
        let r = run(vec![("a", v)], &[req("a")], &[], &[]).await.unwrap();
        // nothing is queued or blocked: only the plugin itself is installed
        assert_eq!(r.nodes.len(), 1);
        assert!(r.conflicts.is_empty() && r.incompatible.is_empty());
        let w = |code: &str| r.warnings.iter().find(|(c, _)| c == code).map(|(_, t)| t.clone()).unwrap_or_default();
        let ext = w("external_dependency");
        assert!(ext.contains("Vault") && ext.contains("prefix and suffix support") && ext.contains("spigotmc.org"), "{ext}");
        assert!(w("known_dependency").contains("Extra"));
    }

    #[tokio::test]
    async fn chain_and_optional() {
        let map = vec![
            ("a", plugin("a", &[("b", "required"), ("o", "optional")])),
            ("b", plugin("b", &[("c", "required")])),
            ("c", plugin("c", &[])),
            ("o", plugin("o", &[])),
        ];
        let r = run(map.clone(), &[req("a")], &[], &[]).await.unwrap();
        let ids: Vec<_> = r.nodes.iter().map(|n| n.project_id.as_str()).collect();
        assert_eq!(ids, vec!["a", "b", "c"]);
        assert_eq!(r.nodes[2].required_by, vec!["b".to_string()]);
        assert_eq!(r.optional, vec![("o".to_string(), "a".to_string())]);
        let r = run(map, &[req("a")], &[], &["o"]).await.unwrap();
        assert_eq!(r.nodes.len(), 4);
    }

    #[tokio::test]
    async fn already_installed_is_kept() {
        let map = vec![("a", plugin("a", &[("b", "required")])), ("b", plugin("b", &[]))];
        let r = run(map, &[req("a")], &["b"], &[]).await.unwrap();
        assert_eq!(r.nodes.len(), 1);
        assert_eq!(r.kept, vec!["b".to_string()]);
    }

    #[tokio::test]
    async fn conflicts_and_cycles() {
        let map = vec![
            ("a", plugin("a", &[("b", "required"), ("x", "incompatible")])),
            ("b", plugin("b", &[("a", "required")])),
            ("x", plugin("x", &[])),
        ];
        let r = run(map, &[req("a"), req("x")], &[], &[]).await.unwrap();
        assert!(r.warnings.iter().any(|(c, _)| c == "dependency_cycle"));
        assert_eq!(r.conflicts.len(), 1);
        assert_eq!(r.conflicts[0].items, vec!["a".to_string(), "x".to_string()]);
        // incompatible with something installed
        let map = vec![("a", plugin("a", &[("x", "incompatible")]))];
        let r = run(map, &[req("a")], &["x"], &[]).await.unwrap();
        assert_eq!(r.conflicts.len(), 1);
        // a dependency with no compatible version is a conflict, a missing root is incompatible
        let mut fabric_only = plugin("d", &[]);
        fabric_only[0].loaders = vec!["fabric".into()];
        let map = vec![("a", plugin("a", &[("d", "required")])), ("d", fabric_only)];
        let r = run(map, &[req("a"), req("nope")], &[], &[]).await.unwrap();
        assert_eq!(r.conflicts.len(), 1);
        assert_eq!(r.incompatible[0].project_id, "nope");
    }

    #[tokio::test]
    async fn bounds() {
        // a chain of 12 exceeds depth 8
        let mut map = vec![];
        let names: Vec<String> = (0..12).map(|i| format!("p{i}")).collect();
        for i in 0..12 {
            let deps: Vec<(&str, &str)> = if i + 1 < 12 { vec![(names[i + 1].as_str(), "required")] } else { vec![] };
            map.push((names[i].as_str(), plugin(&names[i], &deps)));
        }
        assert_eq!(run(map, &[req("p0")], &[], &[]).await, Err(ResolveError::TooDeep));
        // a fan-out of 70 exceeds 64 nodes
        let names: Vec<String> = (0..70).map(|i| format!("q{i}")).collect();
        let deps: Vec<(&str, &str)> = names.iter().map(|n| (n.as_str(), "required")).collect();
        let mut map = vec![("root", plugin("root", &deps))];
        for n in &names {
            map.push((n.as_str(), plugin(n, &[])));
        }
        assert_eq!(run(map, &[req("root")], &[], &[]).await, Err(ResolveError::TooMany));
        // a slow provider hits the deadline
        let src = Map([("a".to_string(), plugin("a", &[]))].into_iter().collect(), Duration::from_millis(50));
        let r = resolve(&src, &[req("a")], &profile("paper", "1.21.4"), "s", &[], &[], false, Duration::from_millis(10)).await;
        assert_eq!(r, Err(ResolveError::Timeout));
    }
}
