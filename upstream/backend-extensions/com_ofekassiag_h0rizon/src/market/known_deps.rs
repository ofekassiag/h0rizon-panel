//! Requirements a provider can't express. A provider's dependency list only holds projects on that provider, so a
//! plugin that needs something hosted elsewhere (EssentialsX needs Vault, which lives on SpigotMC, not Modrinth)
//! lists nothing for it. This is H0rizon's own short list of such cases; every entry was read from the project's
//! own description page. `apply` adds them to a project's versions as `source = "known"` dependencies, so the item
//! page shows them and the install plan warns about them (the resolver treats a required one without a project id as
//! "install it yourself"). A provider's own entry always wins: nothing is added when the name is already listed.

use super::{Dependency, Provider, Version};

struct KnownDep {
    name: &'static str,
    /// `required` | `optional`.
    kind: &'static str,
    note: &'static str,
    url: &'static str,
}

struct Known {
    provider: Provider,
    /// Provider project id and slug (compared case-insensitively).
    ids: &'static [&'static str],
    deps: &'static [KnownDep],
}

const VAULT: KnownDep = KnownDep {
    name: "Vault",
    kind: "required",
    note: "Needed for prefix and suffix support. It is on SpigotMC, not on Modrinth.",
    url: "https://www.spigotmc.org/resources/vault.34315/",
};

/// [Verified: modrinth.com/plugin/essentialsx and /plugin/essentialsx-chat-module, project descriptions, 2026-12-01]
static KNOWN: &[Known] = &[
    Known { provider: Provider::Modrinth, ids: &["hXiIvTyT", "essentialsx"], deps: &[VAULT] },
    Known { provider: Provider::Modrinth, ids: &["2qgyQbO1", "essentialsx-chat-module"], deps: &[VAULT] },
];

fn listed(v: &Version, name: &str) -> bool {
    v.dependencies.iter().any(|d| d.name.as_deref().is_some_and(|n| n.eq_ignore_ascii_case(name)))
}

/// Adds the known requirements of `project` to each version (once, and only when the provider didn't list them).
pub fn apply(provider: Provider, project: &str, versions: &mut [Version]) {
    let Some(k) = KNOWN.iter().find(|k| k.provider == provider && k.ids.iter().any(|i| i.eq_ignore_ascii_case(project))) else {
        return;
    };
    for v in versions {
        for d in k.deps {
            if listed(v, d.name) {
                continue;
            }
            v.dependencies.push(Dependency {
                project_id: None,
                version_id: None,
                dependency_type: d.kind.into(),
                name: Some(d.name.into()),
                note: Some(d.note.into()),
                source: Some("known".into()),
                url: Some(d.url.into()),
            });
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::market::engine::compat::tests::ver;

    fn version(id: &str) -> Version {
        ver(id, &["paper"], &["1.21.4"], "release", "2026-01-01")
    }

    #[test]
    fn adds_vault_to_essentialsx_by_id_or_slug_once() {
        for key in ["hXiIvTyT", "essentialsx", "EssentialsX"] {
            let mut vs = vec![version("a"), version("b")];
            apply(Provider::Modrinth, key, &mut vs);
            apply(Provider::Modrinth, key, &mut vs);
            for v in &vs {
                let vault: Vec<_> = v.dependencies.iter().filter(|d| d.name.as_deref() == Some("Vault")).collect();
                assert_eq!(vault.len(), 1, "{key}");
                assert_eq!(vault[0].dependency_type, "required");
                assert_eq!(vault[0].source.as_deref(), Some("known"));
                assert!(vault[0].url.as_deref().unwrap().starts_with("https://"));
            }
        }
    }

    #[test]
    fn leaves_other_projects_and_providers_alone() {
        let mut vs = vec![version("a")];
        apply(Provider::Modrinth, "luckperms", &mut vs);
        apply(Provider::Hangar, "essentialsx", &mut vs);
        assert!(vs[0].dependencies.is_empty());
    }

    #[test]
    fn the_providers_own_entry_wins() {
        let mut vs = vec![version("a")];
        vs[0].dependencies.push(Dependency { name: Some("vault".into()), dependency_type: "optional".into(), ..Default::default() });
        apply(Provider::Modrinth, "essentialsx", &mut vs);
        assert_eq!(vs[0].dependencies.len(), 1);
        assert_eq!(vs[0].dependencies[0].dependency_type, "optional");
    }
}
