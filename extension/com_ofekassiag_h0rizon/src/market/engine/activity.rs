//! Marketplace install activity (v1.2, for Home's "Alex installed Warp Master 2.4.1"). When a job succeeds the
//! engine writes one server activity per installed, updated or removed item, next to the per-job
//! `h0rizon:market.job` entry. Contract agreed with the Home brief:
//! events `h0rizon:market.install` | `h0rizon:market.update` | `h0rizon:market.remove`, data
//! `{title, version, kind, action}` plus `provider`, `project_id`, `job`, `count` (items in the job).
//! `kind` is the item category (`plugin`, `mod`, `datapack`, …) or `modpack` / `world` / `preset` for those jobs,
//! which log one entry for the whole pack. At most 20 entries per job.

use serde_json::{Value, json};

use super::plan::Plan;

pub const MAX_PER_JOB: usize = 20;

pub fn entries(plan: &Plan, job: uuid::Uuid) -> Vec<(String, Value)> {
    let count = plan.items.len();
    if let Some(p) = &plan.preset {
        let action = if p.mode == "update" { "update" } else { "install" };
        return vec![(
            format!("h0rizon:market.{action}"),
            json!({"title": p.name, "version": p.version, "kind": "preset", "action": action, "preset_id": p.id, "slug": p.slug, "job": job, "count": count}),
        )];
    }
    match plan.kind.as_str() {
        "modpack" | "world" => {
            let head = plan.items.iter().find(|i| i.category == plan.kind).or(plan.items.first());
            let Some(i) = head else { return vec![] };
            vec![(
                "h0rizon:market.install".into(),
                json!({"title": i.title.clone().unwrap_or_else(|| i.project_id.clone()), "version": i.version_number, "kind": plan.kind, "action": "install",
                       "provider": i.provider, "project_id": i.project_id, "job": job, "count": count}),
            )]
        }
        action @ ("install" | "update" | "remove") => plan
            .items
            .iter()
            .take(MAX_PER_JOB)
            .map(|i| {
                (
                    format!("h0rizon:market.{action}"),
                    json!({"title": i.title.clone().unwrap_or_else(|| i.project_id.clone()), "version": i.version_number, "kind": i.category, "action": action,
                           "provider": i.provider, "project_id": i.project_id, "job": job, "count": count}),
                )
            })
            .collect(),
        _ => vec![],
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn plan(kind: &str, n: usize) -> Plan {
        let item = |k: usize| {
            json!({"category": "plugin", "provider": "modrinth", "project_id": format!("p{k}"), "version_id": "v", "version_number": "2.4.1",
                   "title": if k == 0 { json!("Warp Master") } else { json!(null) }, "required_by": []})
        };
        serde_json::from_value(json!({
            "sha256": "x", "kind": kind, "server": uuid::Uuid::nil(), "user": uuid::Uuid::nil(), "created_at": "",
            "target": {"instance": null, "root": "/", "name": "smp", "profile": {"game": "minecraft", "software": "paper", "version": "1.21.1", "java": null, "level_name": "world"}},
            "summary": {"download_bytes": 0, "adds": 1, "replaces": 0, "removes": 0, "needs_restart": false},
            "restore_point": {"kind": "none", "paths": [], "reason": null},
            "ops": [], "items": (0..n).map(item).collect::<Vec<_>>(), "warnings": [], "conflicts": [], "blocked": null
        }))
        .expect("plan json")
    }

    #[test]
    fn one_entry_per_item_with_the_agreed_fields() {
        let e = entries(&plan("install", 2), uuid::Uuid::nil());
        assert_eq!(e.len(), 2);
        assert_eq!(e[0].0, "h0rizon:market.install");
        assert_eq!(e[0].1["title"], "Warp Master");
        assert_eq!(e[0].1["version"], "2.4.1");
        assert_eq!(e[0].1["kind"], "plugin");
        assert_eq!(e[0].1["action"], "install");
        assert_eq!(e[1].1["title"], "p1");
        assert_eq!(entries(&plan("remove", 1), uuid::Uuid::nil())[0].0, "h0rizon:market.remove");
        assert_eq!(entries(&plan("update", 30), uuid::Uuid::nil()).len(), MAX_PER_JOB);
    }

    #[test]
    fn a_modpack_is_one_entry() {
        let e = entries(&plan("modpack", 5), uuid::Uuid::nil());
        assert_eq!(e.len(), 1);
        assert_eq!(e[0].1["kind"], "modpack");
        assert_eq!(e[0].1["count"], 5);
    }
}
