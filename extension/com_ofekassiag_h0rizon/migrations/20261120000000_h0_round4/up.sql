-- Round 4 (2026-11-18): a "health_poor" notification when a server's health score is Poor (below 40), at most once a
-- day per server. Widens the kind check; nothing else changes.
ALTER TABLE h0_notifications DROP CONSTRAINT IF EXISTS h0_notifications_kind_check;
ALTER TABLE h0_notifications ADD CONSTRAINT h0_notifications_kind_check
    CHECK (kind IN ('crash', 'backup', 'backup_failed', 'update', 'build', 'automation', 'schedule_failed', 'follow', 'health_poor'));
