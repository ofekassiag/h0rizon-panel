-- Marketplace "Trending this week" (owner 2026-11-29, D-046 phase 2): one row per day per trending candidate, so auto
-- Trending can rank by downloads gained over a week or a month and show how far each project moved. Written by the
-- marketplace home (at most once per cache period); rows older than 45 days are pruned on write.
CREATE TABLE IF NOT EXISTS h0_market_trend_days (
    day date NOT NULL,
    category text NOT NULL CHECK (length(category) <= 32),
    provider text NOT NULL CHECK (length(provider) <= 32),
    project_id text NOT NULL CHECK (length(project_id) <= 64),
    downloads bigint NOT NULL CHECK (downloads >= 0),
    rank_week integer,
    rank_month integer,
    PRIMARY KEY (category, provider, day, project_id)
);
CREATE INDEX IF NOT EXISTS h0_market_trend_days_day ON h0_market_trend_days (day);
