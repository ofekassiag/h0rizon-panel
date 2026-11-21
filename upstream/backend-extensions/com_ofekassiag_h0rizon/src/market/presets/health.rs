//! Preset health score (MARKETPLACE_PLAN.md §13 #11) and resource estimate (§13 #14). Pure.
//!
//! Score 0–100 from up to four parts, each 0–1, weighted 40 / 25 / 15 / 20: install success rate (preset jobs that
//! succeeded vs failed or rolled back), crash-after-install rate (targets where the crash detective found problems
//! after the preset was applied, inverted), freshness (100 % up to 30 days since the last version, falling to 0 at
//! a year) and rating ((avg − 1) / 4). Missing parts are left out and the weights re-normalized. Shown only once
//! at least 3 installs exist (`None` before).

use serde::Serialize;
use utoipa::ToSchema;

pub const MIN_INSTALLS: i64 = 3;
pub const MIN_SAMPLES: usize = 3;

#[derive(Clone, Debug, PartialEq, Serialize, ToSchema)]
pub struct Parts {
    pub success_rate: Option<f64>,
    pub crash_rate: Option<f64>,
    pub days_since_update: i64,
    pub rating: Option<f64>,
}

#[derive(Clone, Debug, PartialEq, Serialize, ToSchema)]
pub struct Health {
    pub score: i64,
    pub parts: Parts,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Stats {
    pub installs: i64,
    pub succeeded: i64,
    /// failed + rolled back
    pub failed: i64,
    /// applications with a crash finding after the install
    pub crashed: i64,
    pub days_since_update: i64,
    /// average rating 1–5 and count
    pub rating: Option<(f64, i64)>,
}

fn round2(x: f64) -> f64 {
    (x * 100.0).round() / 100.0
}

pub fn score(s: &Stats) -> Option<Health> {
    if s.installs < MIN_INSTALLS {
        return None;
    }
    let jobs = s.succeeded + s.failed;
    let success = (jobs > 0).then(|| s.succeeded as f64 / jobs as f64);
    let crash = (s.installs > 0).then(|| (s.crashed as f64 / s.installs as f64).min(1.0));
    let days = s.days_since_update.max(0);
    let fresh = if days <= 30 { 1.0 } else { (1.0 - (days - 30) as f64 / 335.0).max(0.0) };
    let rating = s.rating.filter(|(_, n)| *n > 0).map(|(avg, _)| avg.clamp(1.0, 5.0));
    let mut sum = 0.0;
    let mut weight = 0.0;
    if let Some(x) = success {
        sum += 40.0 * x;
        weight += 40.0;
    }
    if let Some(x) = crash {
        sum += 25.0 * (1.0 - x);
        weight += 25.0;
    }
    sum += 15.0 * fresh;
    weight += 15.0;
    if let Some(r) = rating {
        sum += 20.0 * (r - 1.0) / 4.0;
        weight += 20.0;
    }
    let score = (sum / weight * 100.0).round() as i64;
    Some(Health {
        score: score.clamp(0, 100),
        parts: Parts { success_rate: success.map(round2), crash_rate: crash.map(round2), days_since_update: days, rating: rating.map(round2) },
    })
}

#[derive(Clone, Debug, PartialEq, Serialize, ToSchema)]
pub struct Estimate {
    pub memory_mb_p50: i64,
    pub players_peak_p90: i64,
    pub samples: usize,
}

/// Nearest-rank percentile of a sorted copy.
pub fn percentile(values: &[i64], p: f64) -> Option<i64> {
    if values.is_empty() {
        return None;
    }
    let mut v = values.to_vec();
    v.sort_unstable();
    let rank = ((p / 100.0) * v.len() as f64).ceil() as usize;
    Some(v[rank.clamp(1, v.len()) - 1])
}

/// From the servers that carry the preset: `(memory limit MiB, 30-day player peak)` each. None below 3 samples.
pub fn estimate(samples: &[(i64, i64)]) -> Option<Estimate> {
    if samples.len() < MIN_SAMPLES {
        return None;
    }
    let mem: Vec<i64> = samples.iter().map(|s| s.0).filter(|m| *m > 0).collect();
    let peaks: Vec<i64> = samples.iter().map(|s| s.1).collect();
    Some(Estimate { memory_mb_p50: percentile(&mem, 50.0).unwrap_or(0), players_peak_p90: percentile(&peaks, 90.0).unwrap_or(0), samples: samples.len() })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn health_score() {
        assert!(score(&Stats { installs: 2, ..Default::default() }).is_none());
        let perfect = Stats { installs: 10, succeeded: 10, failed: 0, crashed: 0, days_since_update: 3, rating: Some((5.0, 4)) };
        assert_eq!(score(&perfect).unwrap().score, 100);
        let bad = Stats { installs: 10, succeeded: 0, failed: 10, crashed: 10, days_since_update: 400, rating: Some((1.0, 4)) };
        assert_eq!(score(&bad).unwrap().score, 0);
        // missing parts are left out: only freshness (fresh) + success (half)
        let s = Stats { installs: 4, succeeded: 2, failed: 2, crashed: 0, days_since_update: 0, rating: None };
        let h = score(&s).unwrap();
        // 40*0.5 + 25*1 + 15*1 = 60 of 80
        assert_eq!(h.score, 75);
        assert_eq!(h.parts.success_rate, Some(0.5));
        assert_eq!(h.parts.crash_rate, Some(0.0));
        assert_eq!(h.parts.rating, None);
        // freshness falls off after 30 days
        let old = Stats { days_since_update: 197, ..perfect.clone() };
        assert!(score(&old).unwrap().score < 100);
    }

    #[test]
    fn estimates() {
        assert!(estimate(&[(4096, 10), (2048, 3)]).is_none());
        let e = estimate(&[(4096, 10), (2048, 3), (8192, 40), (0, 1)]).unwrap();
        assert_eq!(e.samples, 4);
        assert_eq!(e.memory_mb_p50, 4096);
        assert_eq!(e.players_peak_p90, 40);
        assert_eq!(percentile(&[5, 1, 3], 50.0), Some(3));
        assert_eq!(percentile(&[], 50.0), None);
    }
}
