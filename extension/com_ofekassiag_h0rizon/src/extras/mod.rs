//! Extension v1.0 extras (REBUILD_PLAN §4.6, milestone M7; migration `20261119000000_h0_extras`):
//! health score with history, the notification store, creator follows, stop-when-empty automation, schedule run
//! history and software build checks. One background task (`h0_extras`, [`task::run`]) drives the pollers; the
//! routes are in `routes::extras`.

pub mod automation;
pub mod builds;
pub mod follow;
pub mod health;
pub mod notify;
pub mod schedruns;
pub mod task;
