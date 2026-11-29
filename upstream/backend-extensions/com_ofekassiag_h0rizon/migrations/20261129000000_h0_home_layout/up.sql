-- Home › Customize (owner, 2026-11-29): the Home layout an admin sets for everyone, panel-wide. NULL = the default.
-- {wide: [...], main: [...], side: [...], hidden: [...]} of section ids; the app drops ids it doesn't know.
ALTER TABLE h0_settings ADD COLUMN IF NOT EXISTS home_layout jsonb
    CHECK (home_layout IS NULL OR (jsonb_typeof(home_layout) = 'object' AND length(home_layout::text) <= 4096));
