//! Auto "Trending this week" (owner 2026-11-29, D-046 phase 2; migration `20261130000000_h0_market_trend`). The
//! marketplace home keeps a daily snapshot of each trending candidate's downloads; auto Trending ranks candidates by
//! downloads gained since the oldest snapshot inside the window (a week or a month) and reports how many places each
//! moved since the window started. Until a panel has an older snapshot, the provider's own order stands.

use std::collections::{BTreeMap, HashMap};

use serde::{Deserialize, Serialize};
use sqlx::Row;
use utoipa::ToSchema;

/// Snapshots older than this go.
pub const KEEP_DAYS: i32 = 45;

/// How far each project moved since the window started (`places`: positive = up), and the day it is measured from.
#[derive(ToSchema, Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct Movement {
    /// The day compared with (`YYYY-MM-DD`); None while the panel has no snapshot that old.
    pub since: Option<String>,
    /// project_id → places moved (projects not in it were not ranked then: "new").
    pub places: BTreeMap<String, i32>,
}

/// Indexes of `now` (project_id, downloads) ordered by how fast each grew over `past`: downloads gained divided by
/// the square root of where it started (at least 1000), so a small project that doubled can beat a giant that added a
/// rounding error, without tiny ones winning on noise. A project the past snapshot doesn't have counts as no growth;
/// ties and an empty past keep the provider's order.
pub fn rank_by_gain(now: &[(String, i64)], past: &HashMap<String, i64>) -> Vec<usize> {
    let mut idx: Vec<usize> = (0..now.len()).collect();
    if past.is_empty() {
        return idx;
    }
    let score = |i: usize| {
        let (id, d) = &now[i];
        past.get(id).map(|p| ((d - p).max(0) as f64) / ((*p).max(1000) as f64).sqrt()).unwrap_or(0.0)
    };
    idx.sort_by(|a, b| score(*b).total_cmp(&score(*a)).then(a.cmp(b)));
    idx
}

/// Places moved: the rank then minus the rank now, for every ranked project that was ranked then.
pub fn movement(now: &[String], then: &HashMap<String, i32>, since: Option<String>) -> Movement {
    let mut places = BTreeMap::new();
    if since.is_some() {
        for (i, id) in now.iter().enumerate() {
            if let Some(r) = then.get(id) {
                places.insert(id.clone(), r - (i as i32 + 1));
            }
        }
    }
    Movement { since, places }
}

/// Downloads per project at the oldest snapshot within the last `days` days (before today).
pub async fn downloads_since(db: &shared::database::Database, category: &str, provider: &str, days: i32) -> Result<HashMap<String, i64>, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT project_id, downloads FROM h0_market_trend_days WHERE category = $1 AND provider = $2 AND day = \
         (SELECT min(day) FROM h0_market_trend_days WHERE category = $1 AND provider = $2 AND day >= current_date - $3 AND day < current_date)",
    )
    .bind(category)
    .bind(provider)
    .bind(days)
    .fetch_all(db.read())
    .await?;
    Ok(rows.into_iter().filter_map(|r| Some((r.try_get("project_id").ok()?, r.try_get("downloads").ok()?))).collect())
}

/// The ranks stored `days` days ago (or up to 3 days before that, when the home wasn't opened that day).
pub async fn ranks_at(db: &shared::database::Database, category: &str, provider: &str, days: i32, month: bool) -> Result<(Option<String>, HashMap<String, i32>), sqlx::Error> {
    let sql = if month {
        "SELECT to_char(day, 'YYYY-MM-DD') AS d, project_id, rank_month AS r FROM h0_market_trend_days WHERE category = $1 AND provider = $2 AND day = \
         (SELECT max(day) FROM h0_market_trend_days WHERE category = $1 AND provider = $2 AND day <= current_date - $3 AND day >= current_date - $3 - 3) \
         AND rank_month IS NOT NULL"
    } else {
        "SELECT to_char(day, 'YYYY-MM-DD') AS d, project_id, rank_week AS r FROM h0_market_trend_days WHERE category = $1 AND provider = $2 AND day = \
         (SELECT max(day) FROM h0_market_trend_days WHERE category = $1 AND provider = $2 AND day <= current_date - $3 AND day >= current_date - $3 - 3) \
         AND rank_week IS NOT NULL"
    };
    let rows = sqlx::query(sql)
    .bind(category)
    .bind(provider)
    .bind(days)
    .fetch_all(db.read())
    .await?;
    let since = rows.first().and_then(|r| r.try_get::<String, _>("d").ok());
    Ok((since, rows.into_iter().filter_map(|r| Some((r.try_get("project_id").ok()?, r.try_get("r").ok()?))).collect()))
}

/// Today's snapshot: downloads and both ranks per candidate (the latest write of the day wins); prunes old days.
pub async fn record(db: &shared::database::Database, category: &str, provider: &str, rows: &[(String, i64, Option<i32>, Option<i32>)]) -> Result<(), sqlx::Error> {
    let mut tx = db.write().begin().await?;
    for (id, downloads, week, month) in rows {
        sqlx::query(
            "INSERT INTO h0_market_trend_days (day, category, provider, project_id, downloads, rank_week, rank_month) \
             VALUES (current_date, $1, $2, $3, $4, $5, $6) \
             ON CONFLICT (category, provider, day, project_id) DO UPDATE SET downloads = $4, rank_week = $5, rank_month = $6",
        )
        .bind(category)
        .bind(provider)
        .bind(id)
        .bind((*downloads).max(0))
        .bind(week)
        .bind(month)
        .execute(&mut *tx)
        .await?;
    }
    sqlx::query("DELETE FROM h0_market_trend_days WHERE day < current_date - $1").bind(KEEP_DAYS).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn now() -> Vec<(String, i64)> {
        vec![("a".into(), 1000), ("b".into(), 900), ("c".into(), 800), ("d".into(), 50)]
    }

    #[test]
    fn ranks_by_gain_and_keeps_order_without_history() {
        assert_eq!(rank_by_gain(&now(), &HashMap::new()), vec![0, 1, 2, 3]);
        let past: HashMap<String, i64> = [("a".into(), 990), ("b".into(), 600), ("c".into(), 700)].into();
        // b gained 300, c 100, a 10, d is new (no gain)
        assert_eq!(rank_by_gain(&now(), &past), vec![1, 2, 0, 3]);
        // a fall in downloads (a provider recount) is no gain, not a loss
        let fell: HashMap<String, i64> = [("a".into(), 5000), ("b".into(), 899)].into();
        assert_eq!(rank_by_gain(&now(), &fell), vec![1, 0, 2, 3]);
        // a small plugin that doubled beats a giant that grew by a sliver of its size
        let big_small = vec![("giant".to_string(), 10_010_000), ("rising".to_string(), 15_000)];
        let then: HashMap<String, i64> = [("giant".into(), 10_000_000), ("rising".into(), 10_000)].into();
        assert_eq!(rank_by_gain(&big_small, &then), vec![1, 0]);
    }

    #[test]
    fn movement_counts_places() {
        let ids: Vec<String> = ["b", "c", "a"].iter().map(|s| s.to_string()).collect();
        let then: HashMap<String, i32> = [("a".into(), 1), ("b".into(), 3)].into();
        let m = movement(&ids, &then, Some("2026-11-23".into()));
        assert_eq!(m.places.get("b"), Some(&2));
        assert_eq!(m.places.get("a"), Some(&-2));
        assert_eq!(m.places.get("c"), None);
        assert!(movement(&ids, &then, None).places.is_empty());
    }
}
