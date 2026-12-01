The server's main page, laid out like MarketItemPage: a pixel-mosaic banner in the server's hue with the server icon overlapping it, then the stats, the console and usage, and a side column.

**Built from:** the hero (icon, name with the version in accent Monocraft, Running chip, the jar logo and software, node, players, the id chip; the address pill in Monocraft with Copy, the power group Start · Restart · Stop · Kill in red, More) → four kind tiles (a soft glow in the series colour, label with icon, a Monocraft value with its limit, then a live sparkline, a bar or uptime pips) → the Console card and **Usage and players** (Monocraft figures, legend chips, the chart with the offline gap hatched) → a 340px side: **Instance** (pixel icon, Active chip, folder, Java, content, others · Switch), **Health** (score in Monocraft, causes with points), **Players** (pixel heads, names in Monocraft, ping bars plus the number), **When players are online** (Minecraft-green heat map) and **Recent events**.

**Look (D-048, 2026-11-30):** the Marketplace look (MarketplaceHome, MarketBrowse, MarketItemPage, MarketCreator, MarketJarStack) and the admin Create server wizard (AdminCreateServer): near-black page, hairline `w2` boxes with 12px corners, numbers, ids, versions and section kickers in **Monocraft**, pixel mosaics and pixel identicons (seeded by name, as the Marketplace draws them), software as their real jar logos, white primary buttons, tinted chips (`ok`, `wn`, `no`, `in`), kind pills with Monocraft counts, and section heads as a title plus a muted line.

**Consumer provides:** server identity and the detected software (and where it was detected), the live socket state, stats and samples, log lines, players with UUIDs for skins, history points, and events from the activity log.

Changes from the live page:
- **Power is one group** (Start · Restart · Stop · Kill) next to the address, so the actions read as one control. Start is disabled while running; Kill is red text and always confirms.
- **Stat tiles carry context:** the limit inline ("of 4 GiB") and a sub-line. CPU and memory keep the live sparklines; uptime gains a 24-hour strip.
- **The console log fills the card** with no inner border. Level tabs show counts with status dots; text size moves into the ⋯ menu so the toolbar stays on one line.
- **The chart is taller** and gains a figures row (Online, CPU average, Memory peak, Player peak), legend toggles, an Offline band instead of a blank gap, and a right axis for players.
- **The side column** starts with the **Instance** card (the active instance: name, software and build, folder, jar, Java, content counts, the other instances with Switch), then **Health** (a HealthScore gauge with the top fixes; the whole card opens HealthScoreDialog), Players (with a slots bar for 3 / 20), Uptime, When players are online, and Recent events.
- Below 1280px the side column moves under the chart; on phones the power group becomes a menu button plus Start/Stop.

**Source:** built by `tools/ds-site/server-pages.mjs` from `tools/ds-site/server/` (D-048); styles in `components/server.css` (every class prefixed `h0sv-`, so nothing collides with `bundle.css`), loaded for cards that say `css="server"`. Change the sources and build again; don't edit the preview by hand. The live app does not match this yet: building it is a separate task (see docs/DESIGN_GAPS.md).
