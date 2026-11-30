-- Disabled marketplace catalog sources (Modrinth, Hangar, CurseForge, SpigotMC, FTB, ATLauncher)
ALTER TABLE h0_settings ADD COLUMN IF NOT EXISTS disabled_sources text[] NOT NULL DEFAULT '{}';
