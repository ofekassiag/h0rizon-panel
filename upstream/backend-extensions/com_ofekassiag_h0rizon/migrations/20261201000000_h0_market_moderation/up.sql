-- Marketplace moderation, phase 3 of the "Console + Storefront" Marketplace (owner 2026-11-30, D-046).
-- Additive only, on the extension's own tables: no core table is touched.
--   h0_market_reviews.held_at/held_reason   a review the rules held (a link, a filtered word) waits for a moderator
--   h0_market_review_bans                   people a moderator stopped from posting reviews
--   h0_market_mod_rules                     one row: the review rules (hold links, word filter, installed only, imports)
--   h0_market_flags.title                   the name shown in Moderation › Blocked
--   h0_market_flags.blocked_from_level/_note  a whole-project flag a block replaced, put back on unblock
ALTER TABLE h0_market_reviews ADD COLUMN IF NOT EXISTS held_at timestamptz;
ALTER TABLE h0_market_reviews ADD COLUMN IF NOT EXISTS held_reason text;
CREATE INDEX IF NOT EXISTS h0_market_reviews_held_idx ON h0_market_reviews (held_at) WHERE held_at IS NOT NULL AND hidden_at IS NULL;

CREATE TABLE IF NOT EXISTS h0_market_review_bans (
    user_uuid uuid PRIMARY KEY,
    reason text NOT NULL CHECK (length(reason) <= 1000),
    created_by uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS h0_market_mod_rules (
    id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    rules jsonb NOT NULL,
    updated_by uuid,
    updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE h0_market_flags ADD COLUMN IF NOT EXISTS title text;
ALTER TABLE h0_market_flags ADD COLUMN IF NOT EXISTS blocked_from_level text CHECK (blocked_from_level IN ('vulnerable', 'deprecated'));
ALTER TABLE h0_market_flags ADD COLUMN IF NOT EXISTS blocked_from_note text;

CREATE INDEX IF NOT EXISTS h0_market_events_action_idx ON h0_market_events (action, at DESC);
