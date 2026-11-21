//! Server presets (extension v0.8, MARKETPLACE_PLAN.md §4, §8, §13 #1 #4 #9 #10 #11 #13 #14 #15): the `h0preset/1`
//! manifest and its validator, the 3-way file decision and merges, capture ("save as preset"), the preset plan
//! builder (create / replace / update on top of the v0.7 engine), access rules, health score and estimates, and the
//! tables of migration `20261117000000_h0_market_presets`.
//!
//! Pure parts (unit-tested): `manifest`, `merge`, `applied`, `capture`, `build`, `access`, `health`.
//! Panel parts: `store` (tables), `service` (route-level work).

pub mod access;
pub mod applied;
pub mod build;
pub mod capture;
pub mod health;
pub mod manifest;
pub mod merge;
pub mod service;
pub mod store;
