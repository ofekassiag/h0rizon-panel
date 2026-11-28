//! What a sync should do, worked out without touching the cloud or the database (so it is fully unit-tested).
//!
//! Inputs: the ledger (`h0_firewall_rules`, each row marked wanted or not by the current pools, exceptions and
//! source CIDR) and the cloud's ingress rules. Rules:
//! - a cloud rule is **ours** only when its description is exactly `h0rizon:<uuid>` and that uuid is in the ledger;
//!   everything else is **external** and is never changed or removed;
//! - wanted and present → active; wanted and missing → add (again, if it was active: drift);
//! - not wanted and present → remove that one rule, then drop the ledger row; not wanted and missing → drop the row.

use std::collections::HashMap;

use super::provider::{RemoteRule, parse_tag};

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct LedgerRow {
    pub uuid: uuid::Uuid,
    pub wanted: bool,
    pub was_active: bool,
}

#[derive(Debug, Default, PartialEq, Eq)]
pub struct Plan {
    /// Ledger rows to add to the cloud.
    pub add: Vec<uuid::Uuid>,
    /// Of `add`, the ones that were active before (someone removed them by hand).
    pub drifted: Vec<uuid::Uuid>,
    /// Ledger rows seen in the cloud, with the cloud's id.
    pub active: Vec<(uuid::Uuid, String)>,
    /// Our rules to remove from the cloud: (ledger row, cloud id).
    pub remove: Vec<(uuid::Uuid, String)>,
    /// Ledger rows to forget (not wanted and not in the cloud).
    pub forget: Vec<uuid::Uuid>,
    /// Cloud ingress rules that aren't ours.
    pub external: usize,
}

pub fn plan(ledger: &[LedgerRow], remote: &[RemoteRule]) -> Plan {
    let rows: HashMap<uuid::Uuid, &LedgerRow> = ledger.iter().map(|r| (r.uuid, r)).collect();
    // a tag can appear twice if someone copied a rule by hand: all copies are ours
    let mut ours: HashMap<uuid::Uuid, Vec<&str>> = HashMap::new();
    let mut plan = Plan::default();
    for r in remote {
        match parse_tag(r.description.as_deref()) {
            Some(t) if rows.contains_key(&t) => ours.entry(t).or_default().push(&r.id),
            _ => plan.external += 1,
        }
    }
    for row in ledger {
        match (row.wanted, ours.get(&row.uuid)) {
            (true, Some(ids)) => {
                plan.active.push((row.uuid, ids[0].to_string()));
                for extra in &ids[1..] {
                    plan.remove.push((row.uuid, extra.to_string()));
                }
            }
            (true, None) => {
                plan.add.push(row.uuid);
                if row.was_active {
                    plan.drifted.push(row.uuid);
                }
            }
            (false, Some(ids)) => plan.remove.extend(ids.iter().map(|id| (row.uuid, id.to_string()))),
            (false, None) => plan.forget.push(row.uuid),
        }
    }
    plan
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::networking::provider::{Protocol, tag};

    fn remote(id: &str, desc: Option<String>) -> RemoteRule {
        RemoteRule {
            id: id.into(),
            description: desc,
            protocol: Some(Protocol::Tcp),
            port_start: Some(1),
            port_end: Some(1),
            source: None,
        }
    }
    fn row(wanted: bool, was_active: bool) -> LedgerRow {
        LedgerRow { uuid: uuid::Uuid::new_v4(), wanted, was_active }
    }

    #[test]
    fn empty_cloud_adds_everything_wanted() {
        let (a, b, c) = (row(true, false), row(true, false), row(false, false));
        let p = plan(&[a.clone(), b.clone(), c.clone()], &[]);
        assert_eq!(p.add, vec![a.uuid, b.uuid]);
        assert_eq!(p.forget, vec![c.uuid]);
        assert!(p.remove.is_empty() && p.active.is_empty() && p.drifted.is_empty());
    }

    #[test]
    fn present_rules_become_active_and_nothing_is_added() {
        let a = row(true, false);
        let p = plan(&[a.clone()], &[remote("r1", Some(tag(a.uuid)))]);
        assert_eq!(p.active, vec![(a.uuid, "r1".to_string())]);
        assert!(p.add.is_empty());
    }

    #[test]
    fn a_missing_active_rule_is_drift_and_is_added_back() {
        let a = row(true, true);
        let p = plan(&[a.clone()], &[]);
        assert_eq!(p.add, vec![a.uuid]);
        assert_eq!(p.drifted, vec![a.uuid]);
    }

    #[test]
    fn stale_owned_rules_are_removed() {
        let a = row(false, true);
        let p = plan(&[a.clone()], &[remote("r1", Some(tag(a.uuid)))]);
        assert_eq!(p.remove, vec![(a.uuid, "r1".to_string())]);
        assert!(p.forget.is_empty());
    }

    #[test]
    fn external_rules_are_never_touched() {
        let a = row(false, true);
        let stranger = uuid::Uuid::new_v4();
        let cloud = [
            remote("ssh", Some("SSH".into())),
            remote("nodesc", None),
            // looks like ours but isn't in the ledger (another panel, or a deleted ledger)
            remote("foreign", Some(tag(stranger))),
            remote("prefix", Some(format!("{} by hand", tag(a.uuid)))),
        ];
        let p = plan(&[a.clone()], &cloud);
        assert_eq!(p.external, 4);
        assert!(p.remove.is_empty());
        assert_eq!(p.forget, vec![a.uuid]);
        for (_, id) in p.remove {
            assert!(!["ssh", "nodesc", "foreign", "prefix"].contains(&id.as_str()));
        }
    }

    #[test]
    fn duplicate_copies_of_our_rule_are_trimmed_to_one() {
        let a = row(true, true);
        let p = plan(&[a.clone()], &[remote("r1", Some(tag(a.uuid))), remote("r2", Some(tag(a.uuid)))]);
        assert_eq!(p.active, vec![(a.uuid, "r1".to_string())]);
        assert_eq!(p.remove, vec![(a.uuid, "r2".to_string())]);
    }

    #[test]
    fn a_second_run_after_applying_is_a_no_op() {
        let a = row(true, false);
        let first = plan(&[a.clone()], &[]);
        assert_eq!(first.add.len(), 1);
        let after = plan(&[LedgerRow { was_active: true, ..a.clone() }], &[remote("r1", Some(tag(a.uuid)))]);
        assert!(after.add.is_empty() && after.remove.is_empty() && after.forget.is_empty());
        assert_eq!(after.active.len(), 1);
    }
}
