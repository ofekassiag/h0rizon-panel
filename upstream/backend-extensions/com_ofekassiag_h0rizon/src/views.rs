//! Saved views for Admin › All servers (extension 1.4, migration `20261123000000_h0_server_views`): an admin's named
//! query (search, filters, group, sort), shared read-only with other admins when `shared`. `routes::admin` serves it.

pub const MAX_QUERY_BYTES: usize = 4096;
pub const MAX_VIEWS_PER_USER: i64 = 50;
pub const ALLOWED_KEYS: [&str; 7] = ["search", "bucket", "states", "nodes", "eggs", "group", "sort"];

/// A saved query: a JSON object of at most `MAX_QUERY_BYTES` with only the keys the page knows. The page checks
/// each value's type again when it reads a view, so a view can't break the list.
pub fn validate_query(v: &serde_json::Value) -> Result<(), &'static str> {
    let obj = v.as_object().ok_or("query must be an object")?;
    if obj.keys().any(|k| !ALLOWED_KEYS.contains(&k.as_str())) {
        return Err("query has an unknown key");
    }
    if serde_json::to_vec(v).map_or(true, |b| b.len() > MAX_QUERY_BYTES) {
        return Err("query is too big");
    }
    Ok(())
}

/// 1 to 60 characters once trimmed.
pub fn name_ok(name: &str) -> bool {
    let n = name.trim().chars().count();
    (1..=60).contains(&n)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validate_query_ok() {
        let q = serde_json::json!({ "search": "x", "bucket": "running", "states": ["offline"], "nodes": ["node2"],
            "eggs": [], "group": "node", "sort": "name" });
        assert_eq!(validate_query(&q), Ok(()));
        assert_eq!(validate_query(&serde_json::json!({})), Ok(()));
    }

    #[test]
    fn validate_query_unknown_key() {
        assert!(validate_query(&serde_json::json!({ "search": "x", "evil": 1 })).is_err());
    }

    #[test]
    fn validate_query_too_big() {
        let big = "x".repeat(MAX_QUERY_BYTES);
        assert!(validate_query(&serde_json::json!({ "search": big })).is_err());
    }

    #[test]
    fn validate_query_not_object() {
        assert!(validate_query(&serde_json::json!(["search"])).is_err());
        assert!(validate_query(&serde_json::json!("x")).is_err());
    }

    #[test]
    fn validate_name() {
        assert!(name_ok("Big ones"));
        assert!(!name_ok("   "));
        assert!(!name_ok(&"x".repeat(61)));
        assert!(name_ok(&"é".repeat(60)));
    }
}
