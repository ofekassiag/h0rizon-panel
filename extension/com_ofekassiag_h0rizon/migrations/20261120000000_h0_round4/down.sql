DROP TABLE IF EXISTS h0_market_layout;
DROP TABLE IF EXISTS h0_market_badge_items;
DROP TABLE IF EXISTS h0_market_badges;
ALTER TABLE h0_market_presets DROP COLUMN IF EXISTS official;
DELETE FROM h0_notifications WHERE kind = 'health_poor';
ALTER TABLE h0_notifications DROP CONSTRAINT IF EXISTS h0_notifications_kind_check;
ALTER TABLE h0_notifications ADD CONSTRAINT h0_notifications_kind_check
    CHECK (kind IN ('crash', 'backup', 'backup_failed', 'update', 'build', 'automation', 'schedule_failed', 'follow'));
