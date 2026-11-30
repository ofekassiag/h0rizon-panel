-- Marketplace social data for any catalog add-on (Marketplace prototype, D-046, 2026-11-30): votes, watches and the
-- newest version seen of each watched project. Additive only: three new h0_* tables and one more notification kind
-- ('watch'); no existing row and no core table is touched. Add-on keys are the ones reviews and collections use:
-- provider (modrinth | hangar | curseforge | ftb | atlauncher | spigot | local) + project id.
CREATE TABLE IF NOT EXISTS h0_market_votes (
    user_uuid uuid NOT NULL,
    provider text NOT NULL CHECK (provider IN ('modrinth', 'hangar', 'curseforge', 'ftb', 'atlauncher', 'spigot', 'local')),
    project_id text NOT NULL CHECK (length(project_id) BETWEEN 1 AND 64),
    value smallint NOT NULL CHECK (value IN (-1, 1)),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_uuid, provider, project_id)
);
CREATE INDEX IF NOT EXISTS h0_market_votes_project_idx ON h0_market_votes (provider, project_id);

CREATE TABLE IF NOT EXISTS h0_market_watches (
    user_uuid uuid NOT NULL,
    provider text NOT NULL CHECK (provider IN ('modrinth', 'hangar', 'curseforge', 'ftb', 'atlauncher', 'spigot', 'local')),
    project_id text NOT NULL CHECK (length(project_id) BETWEEN 1 AND 64),
    category text NOT NULL,
    title text CHECK (length(title) <= 128),
    icon_url text CHECK (length(icon_url) <= 512),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_uuid, provider, project_id)
);
CREATE INDEX IF NOT EXISTS h0_market_watches_project_idx ON h0_market_watches (provider, project_id);

-- Newest version the watch checker saw for a watched provider project (one row per project, not per user).
-- checked_at = last successful check; next_check_at = when it is due again (6 hours, or a growing backoff after
-- `failures` failed lookups). Rows without watchers are deleted by the checker.
CREATE TABLE IF NOT EXISTS h0_market_watch_latest (
    provider text NOT NULL,
    project_id text NOT NULL,
    version_id text,
    version_number text,
    checked_at timestamptz,
    next_check_at timestamptz NOT NULL DEFAULT now(),
    failures integer NOT NULL DEFAULT 0,
    PRIMARY KEY (provider, project_id)
);
CREATE INDEX IF NOT EXISTS h0_market_watch_latest_due_idx ON h0_market_watch_latest (next_check_at);

ALTER TABLE h0_notifications DROP CONSTRAINT IF EXISTS h0_notifications_kind_check;
ALTER TABLE h0_notifications ADD CONSTRAINT h0_notifications_kind_check
    CHECK (kind IN ('crash', 'backup', 'backup_failed', 'update', 'build', 'automation', 'schedule_failed', 'follow',
                    'health_poor', 'setup_ready', 'setup_failed', 'schedule_ran', 'maintenance', 'memory_high', 'watch'));
