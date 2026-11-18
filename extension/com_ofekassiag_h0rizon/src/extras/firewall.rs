//! Firewall rule notes (v1.2). Core keeps a server's rules as one JSON array in `server_firewalls.rules` with no id
//! per rule [Verified: database migration 20260825074847_server_firewalls, shared/src/models/server/firewall.rs], so
//! a note is keyed by a fingerprint of the rule: sha256 of its canonical JSON (object keys sorted, lists of plain
//! values sorted). Moving a rule keeps its note; changing it drops the note (the rule is a different one now).

use serde_json::{Map, Value, json};
use sha2::{Digest, Sha256};
use shared::database::Database;
use sqlx::Row;

pub const MAX_NOTE: usize = 200;

pub fn canonical(v: &Value) -> Value {
    match v {
        Value::Object(m) => {
            let mut keys: Vec<&String> = m.keys().collect();
            keys.sort();
            let mut out = Map::new();
            for k in keys {
                out.insert(k.clone(), canonical(&m[k]));
            }
            Value::Object(out)
        }
        Value::Array(a) => {
            let mut items: Vec<Value> = a.iter().map(canonical).collect();
            if items.iter().all(|i| !i.is_object() && !i.is_array()) {
                items.sort_by_key(|i| i.to_string());
            }
            Value::Array(items)
        }
        other => other.clone(),
    }
}

/// Serializes with sorted keys whatever serde_json's map order is.
fn stable_string(v: &Value) -> String {
    match v {
        Value::Object(m) => {
            let mut keys: Vec<&String> = m.keys().collect();
            keys.sort();
            let inner: Vec<String> = keys.iter().map(|k| format!("{}:{}", Value::String((*k).clone()), stable_string(&m[*k]))).collect();
            format!("{{{}}}", inner.join(","))
        }
        Value::Array(a) => format!("[{}]", a.iter().map(stable_string).collect::<Vec<_>>().join(",")),
        other => other.to_string(),
    }
}

pub fn rule_key(rule: &Value) -> String {
    hex::encode(Sha256::digest(stable_string(&canonical(rule)).as_bytes()))
}

pub fn valid_note(n: &str) -> Result<Option<String>, String> {
    let n = n.trim();
    if n.is_empty() {
        return Ok(None);
    }
    if n.chars().any(char::is_control) || n.chars().count() > MAX_NOTE {
        return Err(format!("a note is one line of at most {MAX_NOTE} characters"));
    }
    Ok(Some(n.to_string()))
}

pub async fn rules(db: &Database, server: uuid::Uuid) -> Result<Vec<Value>, sqlx::Error> {
    let r = sqlx::query("SELECT rules FROM server_firewalls WHERE server_uuid = $1").bind(server).fetch_optional(db.read()).await?;
    Ok(match r {
        Some(r) => r.try_get::<Value, _>("rules")?.as_array().cloned().unwrap_or_default(),
        None => vec![],
    })
}

/// `[{index, key, note}]` for the current rules, in their order.
pub async fn notes(db: &Database, server: uuid::Uuid) -> Result<Value, sqlx::Error> {
    let rules = rules(db, server).await?;
    let rows = sqlx::query("SELECT rule_key, note FROM h0_firewall_notes WHERE server_uuid = $1").bind(server).fetch_all(db.read()).await?;
    let mut by: std::collections::HashMap<String, String> = Default::default();
    for r in &rows {
        by.insert(r.try_get("rule_key")?, r.try_get("note")?);
    }
    Ok(Value::Array(
        rules
            .iter()
            .enumerate()
            .map(|(i, rule)| {
                let k = rule_key(rule);
                json!({ "index": i, "key": k, "note": by.get(&k) })
            })
            .collect(),
    ))
}

pub async fn set_note(db: &Database, server: uuid::Uuid, key: &str, note: Option<&str>, by: uuid::Uuid) -> Result<(), sqlx::Error> {
    match note {
        Some(n) => sqlx::query(
            "INSERT INTO h0_firewall_notes (server_uuid, rule_key, note, updated_by) VALUES ($1, $2, $3, $4) \
             ON CONFLICT (server_uuid, rule_key) DO UPDATE SET note = EXCLUDED.note, updated_by = EXCLUDED.updated_by, updated_at = now()",
        )
        .bind(server)
        .bind(key)
        .bind(n)
        .bind(by)
        .execute(db.write())
        .await?,
        None => sqlx::query("DELETE FROM h0_firewall_notes WHERE server_uuid = $1 AND rule_key = $2").bind(server).bind(key).execute(db.write()).await?,
    };
    // notes of rules that no longer exist
    let keep: Vec<String> = rules(db, server).await?.iter().map(rule_key).collect();
    sqlx::query("DELETE FROM h0_firewall_notes WHERE server_uuid = $1 AND NOT (rule_key = ANY($2))").bind(server).bind(&keep).execute(db.write()).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_key_ignores_key_and_list_order() {
        let a = json!({"action": "allow", "protocols": ["tcp", "udp"], "sources": ["10.0.0.0/8"], "ports": [25565, 80]});
        let b = json!({"ports": [80, 25565], "sources": ["10.0.0.0/8"], "protocols": ["udp", "tcp"], "action": "allow"});
        assert_eq!(rule_key(&a), rule_key(&b));
        assert_eq!(rule_key(&a).len(), 64);
        let c = json!({"action": "deny", "protocols": ["tcp", "udp"], "sources": ["10.0.0.0/8"], "ports": [25565, 80]});
        assert_ne!(rule_key(&a), rule_key(&c));
    }

    #[test]
    fn notes_are_one_short_line() {
        assert_eq!(valid_note("  "), Ok(None));
        assert_eq!(valid_note(" Bob's house "), Ok(Some("Bob's house".into())));
        assert!(valid_note("a\nb").is_err());
        assert!(valid_note(&"x".repeat(201)).is_err());
    }
}
