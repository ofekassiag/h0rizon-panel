Online history as segments, one per hour or day: green Online, amber Restarted, red Offline, and `w2` for no data. A legend gives each color its word.

**Built from:** `.ccard` and `MinecraftPanel.charts.uptime` (`.up`, `.up.sm` for tiles), with a `.ulg` legend; every segment has a title with its time and word.

**Consumer provides:** states per period, period titles, and the uptime percent.

- This is the only chart that uses status colors, because each segment *is* a status.
- Planned restarts count as Restarted, not Offline.
