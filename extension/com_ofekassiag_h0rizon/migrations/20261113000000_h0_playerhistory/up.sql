-- H0rizon player history (ADR 0008). Additive only: no core table is altered. Counts only, no player names.
CREATE TABLE h0_player_samples (
    server_uuid uuid NOT NULL REFERENCES servers (uuid) ON DELETE CASCADE,
    bucket timestamp NOT NULL,                              -- start of a 5-minute bucket (UTC)
    players integer NOT NULL CHECK (players >= 0),          -- peak seen in the bucket
    max_players integer NOT NULL CHECK (max_players >= 0),
    PRIMARY KEY (server_uuid, bucket)
);
CREATE INDEX h0_player_samples_bucket_idx ON h0_player_samples (bucket);

-- One settings row; recording is ON by default (an admin can switch it off).
CREATE TABLE h0_settings (
    id boolean PRIMARY KEY DEFAULT true CHECK (id),
    player_history_enabled boolean NOT NULL DEFAULT true,
    updated timestamp NOT NULL DEFAULT now()
);
INSERT INTO h0_settings (id) VALUES (true);
