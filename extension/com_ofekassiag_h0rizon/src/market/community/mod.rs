//! Community features (extension v0.9, MARKETPLACE_PLAN.md §4 "v0.9 community", §13 #12, Phase 7): reviews,
//! reports, publisher profiles (verification + suspension by moderators) and collections. Tables of migration
//! `20261118000000_h0_market_community`.
//!
//! Untrusted text is plain text only (the SPA renders it as text): length-limited, control characters refused
//! (line breaks allowed in bodies), and every write is rate-limited per user. `validate` holds the pure checks.

pub mod store;
pub mod validate;
