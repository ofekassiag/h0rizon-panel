//! Home "Needs attention" (v1.2): the latest health result of every server, written whenever a score is computed
//! (the extras task refreshes every server every 5 minutes), so Home reads one table instead of computing a score
//! per server. The plugin errors come from the same log-tail parse the health score uses (`health::plugin_errors`).

use serde_json::{Value, json};
use shared::database::Database;
use sqlx::Row;

use super::health::{Facts, Health};

pub const MAX_ERRORS: usize = 5;

/// Stores the latest result (factors and the top plugin errors).
pub async fn store(db: &Database, server: uuid::Uuid, h: &Health, f: &Facts) -> Result<(), sqlx::Error> {
    let errors: Vec<_> = f.errors.iter().take(MAX_ERRORS).collect();
    sqlx::query(
        "INSERT INTO h0_health_latest (server_uuid, score, band, factors, errors, calculated_at) VALUES ($1, $2, $3, $4, $5, now()) \
         ON CONFLICT (server_uuid) DO UPDATE SET score = EXCLUDED.score, band = EXCLUDED.band, factors = EXCLUDED.factors, \
         errors = EXCLUDED.errors, calculated_at = now()",
    )
    .bind(server)
    .bind(h.score.clamp(0, 100) as i16)
    .bind(&h.band)
    .bind(json!(h.factors))
    .bind(json!(errors))
    .execute(db.write())
    .await?;
    Ok(())
}

/// Servers the user owns, or is a subuser of with `control.read-console` (the score reads the console log).
/// Newest results only (older than a day are left out: the server is probably stopped or gone from the task).
pub async fn for_user(db: &Database, user: uuid::Uuid) -> Result<Vec<Value>, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT h.server_uuid, s.name, h.score, h.band, h.factors, h.errors, h.calculated_at FROM h0_health_latest h \
         JOIN servers s ON s.uuid = h.server_uuid \
         WHERE h.calculated_at > now() - interval '1 day' AND (s.owner_uuid = $1 OR EXISTS (SELECT 1 FROM server_subusers su \
         WHERE su.server_uuid = s.uuid AND su.user_uuid = $1 AND 'control.read-console' = ANY(su.permissions))) \
         ORDER BY h.score, s.name LIMIT 500",
    )
    .bind(user)
    .fetch_all(db.read())
    .await?;
    rows.iter()
        .map(|r| {
            let at: chrono::DateTime<chrono::Utc> = r.try_get("calculated_at")?;
            let factors: Value = r.try_get("factors")?;
            Ok(json!({
                "server_uuid": r.try_get::<uuid::Uuid, _>("server_uuid")?,
                "name": r.try_get::<String, _>("name")?,
                "score": r.try_get::<i16, _>("score")?,
                "band": r.try_get::<String, _>("band")?,
                "factors": needs_attention(&factors),
                "plugin_errors": r.try_get::<Value, _>("errors")?,
                "calculated_at": at.to_rfc3339_opts(chrono::SecondsFormat::Secs, true),
            }))
        })
        .collect()
}

/// Only the factors worth a Home line (tone `bad` or `warn`).
pub fn needs_attention(factors: &Value) -> Value {
    Value::Array(
        factors
            .as_array()
            .map(|a| a.iter().filter(|f| matches!(f.get("tone").and_then(Value::as_str), Some("bad" | "warn"))).cloned().collect())
            .unwrap_or_default(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_bad_and_warn_factors_only() {
        let f = json!([{"key": "errors", "tone": "bad"}, {"key": "tps", "tone": "info"}, {"key": "disk", "tone": "warn"}]);
        let out = needs_attention(&f);
        assert_eq!(out.as_array().unwrap().len(), 2);
        assert_eq!(needs_attention(&json!(null)), json!([]));
    }
}
