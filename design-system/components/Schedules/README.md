Schedules: timed chains of steps with a 24-hour timeline, so you can see when things happen before they do. Creating and editing happen in dialogs.

**Built from:** the header (count, on, time zone, a red "1 failed today" chip; Run history and the white **New schedule**) → **Next 24 hours** (title in Monocraft): one lane per schedule in its own colour, single runs as squares with the time and action in Monocraft, repeating runs as ticks, the past dimmed, the quiet window hatched, **Now** a Minecraft-green line with a pill, paused lanes dashed; Coming up chips → kind pills with counts (All, Restarts, Backups, Commands, Paused) and Find a schedule → schedule cards: a colour edge, an icon tile, name, timing in words, the step chain as Monocraft chips joined by arrows, the last 5 runs as pips with words, the next run in Monocraft, a switch and More.

**Look (D-048, 2026-11-30):** the Marketplace look (MarketplaceHome, MarketBrowse, MarketItemPage, MarketCreator, MarketJarStack) and the admin Create server wizard (AdminCreateServer): near-black page, hairline `w2` boxes with 12px corners, numbers, ids, versions and section kickers in **Monocraft**, pixel mosaics and pixel identicons (seeded by name, as the Marketplace draws them), software as their real jar logos, white primary buttons, tinted chips (`ok`, `wn`, `no`, `in`), kind pills with Monocraft counts, and section heads as a title plus a muted line.

**Consumer provides:** schedules (name, colour slot, cron, time zone, enabled, steps, conditions), computed next runs, the last runs with results and logs, and players-by-hour for the quiet window.

- Timing is always in words first; cron is secondary and `mono`.
- The timeline runs left to right in every language, like charts.
- Status is never colour alone: runs show check / x icons and words; lane colours are identity only, never status.
- A failing step stops the chain; the row says which step and when until the next good run.
- Phone: timeline names shrink and labels drop to dots; rows stack (runs and next under the name); the dialogs become full-height sheets, and the editor's side column moves under the steps.

**Source:** built by `tools/ds-site/server-pages.mjs` from `tools/ds-site/server/` (D-048); styles in `components/server.css` (every class prefixed `h0sv-`, so nothing collides with `bundle.css`), loaded for cards that say `css="server"`. Change the sources and build again; don't edit the preview by hand. The live app does not match this yet: building it is a separate task (see docs/DESIGN_GAPS.md).
