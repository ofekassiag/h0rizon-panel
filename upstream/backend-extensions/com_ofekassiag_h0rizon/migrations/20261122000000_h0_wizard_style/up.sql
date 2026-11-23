-- Admin › Settings › Wizards: which software step the Create-server wizard shows (owner, 2026-11-22), panel-wide.
ALTER TABLE h0_settings ADD COLUMN IF NOT EXISTS create_wizard_style text NOT NULL DEFAULT 'sentence'
    CHECK (create_wizard_style IN ('sentence', 'map', 'catalog'));
