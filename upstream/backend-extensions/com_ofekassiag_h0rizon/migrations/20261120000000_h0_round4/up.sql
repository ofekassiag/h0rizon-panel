-- Round 4 (2026-11-18): a "health_poor" notification when a server's health score is Poor (below 40), at most once a
-- day per server. Widens the kind check; nothing else changes.
ALTER TABLE h0_notifications DROP CONSTRAINT IF EXISTS h0_notifications_kind_check;
ALTER TABLE h0_notifications ADD CONSTRAINT h0_notifications_kind_check
    CHECK (kind IN ('crash', 'backup', 'backup_failed', 'update', 'build', 'automation', 'schedule_failed', 'follow', 'health_poor'));

-- Round 4 marketplace curation (owner answers 3 and 4): admin presets marked "Official", admin-made badges (four
-- ready to use) on provider projects and presets, and the marketplace home layout (shelf order, hidden shelves, hero).
-- Additive: new h0_* tables and one column on our own h0_market_presets; nothing in core is touched.
ALTER TABLE h0_market_presets ADD COLUMN IF NOT EXISTS official boolean NOT NULL DEFAULT false;

CREATE TABLE h0_market_badges (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug text NOT NULL UNIQUE,
    name text NOT NULL,
    color text NOT NULL,
    icon text NOT NULL,
    builtin boolean NOT NULL DEFAULT false,
    position int NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO h0_market_badges (slug, name, color, icon, builtin, position) VALUES
    ('staff-pick', 'Staff pick', 'accent', 'star', true, 0),
    ('verified', 'Verified', 'ok', 'check', true, 1),
    ('new', 'New', 'teal', 'spark', true, 2),
    ('popular', 'Popular', 'warn', 'bolt', true, 3);

-- provider = modrinth | curseforge | hangar | spigot, or 'preset' with the preset's id as project_id
CREATE TABLE h0_market_badge_items (
    badge_id uuid NOT NULL REFERENCES h0_market_badges (id) ON DELETE CASCADE,
    provider text NOT NULL,
    project_id text NOT NULL,
    created_by uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (badge_id, provider, project_id)
);
CREATE INDEX h0_market_badge_items_target_idx ON h0_market_badge_items (provider, project_id);

CREATE TABLE h0_market_layout (
    id smallint PRIMARY KEY CHECK (id = 1),
    layout jsonb NOT NULL,
    updated_by uuid,
    updated_at timestamptz NOT NULL DEFAULT now()
);
