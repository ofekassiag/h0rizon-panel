-- Admin › All servers › a server's sheet › Alerts (extension 1.6, owner 2026-11-25): an admin asks to be told when
-- one server crashes or its memory passes a share of its limit. Notifications go to the admin's bell
-- (h0_notifications), at most one memory alert per server per hour.
CREATE TABLE IF NOT EXISTS h0_server_watches (
    user_uuid uuid NOT NULL REFERENCES users (uuid) ON DELETE CASCADE,
    server_uuid uuid NOT NULL REFERENCES servers (uuid) ON DELETE CASCADE,
    crash boolean NOT NULL DEFAULT false,
    memory_pct smallint CHECK (memory_pct BETWEEN 50 AND 100),
    created timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_uuid, server_uuid)
);
CREATE INDEX IF NOT EXISTS h0_server_watches_server_idx ON h0_server_watches (server_uuid);

ALTER TABLE h0_notifications DROP CONSTRAINT IF EXISTS h0_notifications_kind_check;
ALTER TABLE h0_notifications ADD CONSTRAINT h0_notifications_kind_check
    CHECK (kind IN ('crash', 'backup', 'backup_failed', 'update', 'build', 'automation', 'schedule_failed', 'follow',
                    'health_poor', 'setup_ready', 'setup_failed', 'schedule_ran', 'maintenance', 'memory_high'));
