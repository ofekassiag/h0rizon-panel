DELETE FROM h0_notifications WHERE kind = 'memory_high';
ALTER TABLE h0_notifications DROP CONSTRAINT IF EXISTS h0_notifications_kind_check;
ALTER TABLE h0_notifications ADD CONSTRAINT h0_notifications_kind_check
    CHECK (kind IN ('crash', 'backup', 'backup_failed', 'update', 'build', 'automation', 'schedule_failed', 'follow',
                    'health_poor', 'setup_ready', 'setup_failed', 'schedule_ran', 'maintenance'));
DROP TABLE IF EXISTS h0_server_watches;
