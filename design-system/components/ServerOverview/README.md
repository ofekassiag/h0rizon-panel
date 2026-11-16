The server's main page: header with identity, status, address and power; four stat tiles; the console with the usage chart under it; and a side column for software, players, uptime, when players are online, and recent events.

**Built from:** `.ov` page; `.ov-h` header (`.srvic` the server's own icon, else `MinecraftPanel.block` or a monogram, name, `.meta` software · node · live, StatusChip, `.addr` copy pill, `.pgrp` power group with Kill in `bad`, an IconButton for More); StatTiles; `.ov-g` grid with the console card `.con` (level Tabs with counts and status dots, filter, Share, A−/A+, the log, CommandInput with `kbd` hints), UsageChart; a 340px side column of `.kvl` Software rows, players `.pl` with pixel heads and `.slots`, UptimeBar (small), ActivityHeatmap (compact), and `.ev` recent events.

**Consumer provides:** server identity and the detected software (and where it was detected), the live socket state, stats and samples, log lines, players with UUIDs for skins, history points, and events from the activity log.

Changes from the live page:
- **Power is one group** (Start · Restart · Stop · Kill) next to the address, so the actions read as one control. Start is disabled while running; Kill is red text and always confirms.
- **Stat tiles carry context:** the limit inline ("of 4 GiB") and a sub-line. CPU and memory keep the live sparklines; uptime gains a 24-hour strip.
- **The console log fills the card** with no inner border. Level tabs show counts with status dots; text size moves into the ⋯ menu so the toolbar stays on one line.
- **The chart is taller** and gains a figures row (Online, CPU average, Memory peak, Player peak), legend toggles, an Offline band instead of a blank gap, and a right axis for players.
- **The side column** starts with the **Instance** card (the active instance: name, software and build, folder, jar, Java, content counts, the other instances with Switch), then **Health** (a HealthScore gauge with the top fixes; the whole card opens HealthScoreDialog), Players (with a slots bar for 3 / 20), Uptime, When players are online, and Recent events.
- Below 1280px the side column moves under the chart; on phones the power group becomes a menu button plus Start/Stop.
