-- H0rizon server presets (extension v0.8, MARKETPLACE_PLAN.md §4 "v0.8 presets", §8, §13 #3 #9 #11 #14).
-- Additive only: three new h0_* tables. No core table is altered and there are no foreign keys into core tables
-- (rows of deleted servers/users are dropped by the engine's hourly cleanup); versions reference their preset.
--
-- Columns beyond the plan's §4 block (documented in docs/runbooks/extension-v0.9-presets-community.md):
--   h0_market_presets.kind            preset | bundle (§13 #4: a bundle carries only components)
--   h0_market_presets.cover_url, gallery   listing images (https URLs only; uploads are deferred, D-M6)
--   h0_market_presets.based_on        remix credit (§13 #9)
--   h0_market_presets.reject_reason   shown to the author
--   h0_market_presets.submitted_at    queue order; the submit rate limit
--   h0_market_presets.deleted_at      the owner's delete: hidden, installs keep working
--   h0_market_preset_versions.verified_build/_by/_at   "Verified on H0rizon" (§13 #3), set by a moderator
--   h0_market_preset_versions.created_by
--   h0_market_preset_applications.version        the version string, for update checks
-- current_version = the newest *published* version (null until one is); the owner always sees the newest one.

CREATE TABLE h0_market_presets (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug text UNIQUE NOT NULL,
    publisher_uuid uuid NOT NULL,
    name text NOT NULL,
    summary text NOT NULL DEFAULT '',
    body text NOT NULL DEFAULT '',
    game text NOT NULL DEFAULT 'minecraft-java',
    kind text NOT NULL DEFAULT 'preset' CHECK (kind IN ('preset', 'bundle')),
    tags text[] NOT NULL DEFAULT '{}',
    visibility text NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'unlisted', 'public')),
    status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'pending', 'published', 'rejected', 'removed')),
    current_version uuid,
    downloads bigint NOT NULL DEFAULT 0,
    cover_url text,
    gallery jsonb NOT NULL DEFAULT '[]',
    based_on uuid,
    reject_reason text,
    submitted_at timestamptz,
    deleted_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX h0_market_presets_publisher_idx ON h0_market_presets (publisher_uuid);
CREATE INDEX h0_market_presets_listed_idx ON h0_market_presets (status, visibility) WHERE deleted_at IS NULL;

CREATE TABLE h0_market_preset_versions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    preset_id uuid NOT NULL REFERENCES h0_market_presets ON DELETE CASCADE,
    version text NOT NULL,
    manifest jsonb NOT NULL,                         -- h0preset/1, <= 256 KiB, validated by the extension
    manifest_sha256 text NOT NULL,
    changelog text NOT NULL DEFAULT '',
    status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'pending', 'published', 'rejected')),
    verified_build boolean NOT NULL DEFAULT false,
    verified_by uuid,
    verified_at timestamptz,
    created_by uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (preset_id, version)
);
CREATE INDEX h0_market_preset_versions_status_idx ON h0_market_preset_versions (status);

-- Which preset version an instance carries; an index of <root>/.h0/preset.json (the disk is authoritative).
CREATE TABLE h0_market_preset_applications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    server_uuid uuid NOT NULL,
    instance_slug text NOT NULL DEFAULT '',
    preset_id uuid NOT NULL,
    preset_version uuid NOT NULL,
    version text NOT NULL,
    applied_files jsonb NOT NULL,                    -- path -> {written, content, mode} sha256s
    job_id uuid,
    applied_by uuid NOT NULL,
    applied_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (server_uuid, instance_slug)
);
CREATE INDEX h0_market_preset_applications_preset_idx ON h0_market_preset_applications (preset_id);
