-- H0rizon marketplace (plan.md §29, extension v0.5). Additive only: a nullable column on our own settings row.
-- The CurseForge API key is stored encrypted with the panel's APP_ENCRYPTION_KEY (base64), never returned in full.
ALTER TABLE h0_settings ADD COLUMN curseforge_api_key text;
