//! Marketplace install engine (extension v0.7, MARKETPLACE_PLAN.md §3, §5, §7, §8.4, §9, §13 #2 #7 #8 #17).
//!
//! Pure parts (unit-tested): `paths` (path guard), `compat` (port of the SPA's compat.ts), `resolve` (dependency
//! resolver), `archive` (zip central-directory inspection, mrpack index), `plan` (plans + strategies + sha),
//! `manifest` (`.h0/content.json`), `runner` (job execution + rollback, generic over `Ops`), `updates`, `diagnose`.
//! Panel parts: `wings` (Ops on Wings + core backups), `store` (tables), `catalog` (provider calls), `target`
//! (instances), `service` (route-level work), `task` (the background runner).

pub mod activity;
pub mod archive;
pub mod catalog;
pub mod compat;
pub mod diagnose;
pub mod manifest;
pub mod pack;
pub mod paths;
pub mod plan;
pub mod resolve;
pub mod runner;
pub mod service;
pub mod store;
pub mod target;
pub mod task;
pub mod updates;
pub mod wings;
