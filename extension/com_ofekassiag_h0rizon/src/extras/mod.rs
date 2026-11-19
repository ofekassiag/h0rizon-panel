//! Extension v1.0 extras (REBUILD_PLAN §4.6, milestone M7; migration `20261119000000_h0_extras`):
//! health score with history, the notification store, creator follows, stop-when-empty automation, schedule run
//! history and software build checks. One background task (`h0_extras`, [`task::run`]) drives the pollers; the
//! routes are in `routes::extras` (and `routes::v12` for the v1.2 additions).
//!
//! v1.2 (plan.md §3/§4 [ext] items; migration `20261121000000_h0_v12`): `attention` (Home "Needs attention"),
//! `setupwatch` ("Notify me when it's ready"), `schedx` (run once, player conditions; with `schedruns`: Tell me,
//! players at the run, step errors), `bans` (timed bans), `filechanges` (lines changed per save), `backups`
//! (storage quota, failure reason), `firewall` (rule notes), `maintenance` (notices), `people` (owner names,
//! subuser last active), `nodes` (public online count).

pub mod attention;
pub mod automation;
pub mod backups;
pub mod bans;
pub mod builds;
pub mod filechanges;
pub mod firewall;
pub mod follow;
pub mod health;
pub mod maintenance;
pub mod nodes;
pub mod notify;
pub mod people;
pub mod schedruns;
pub mod schedx;
pub mod setupwatch;
pub mod task;
