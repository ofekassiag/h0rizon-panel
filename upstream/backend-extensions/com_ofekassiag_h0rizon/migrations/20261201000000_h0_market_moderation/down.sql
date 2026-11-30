DROP INDEX IF EXISTS h0_market_events_action_idx;
ALTER TABLE h0_market_flags DROP COLUMN IF EXISTS blocked_from_note;
ALTER TABLE h0_market_flags DROP COLUMN IF EXISTS blocked_from_level;
ALTER TABLE h0_market_flags DROP COLUMN IF EXISTS title;
DROP TABLE IF EXISTS h0_market_mod_rules;
DROP TABLE IF EXISTS h0_market_review_bans;
DROP INDEX IF EXISTS h0_market_reviews_held_idx;
ALTER TABLE h0_market_reviews DROP COLUMN IF EXISTS held_reason;
ALTER TABLE h0_market_reviews DROP COLUMN IF EXISTS held_at;
