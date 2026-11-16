Admin detail page (template T2), shown for a server: the Calagopus side and the H0rizon side as tabs on one page.

**Built from:** `.ahd` status header (48px `.tile`, `h2` with the status chip and flag `.atag`s, a `.meta` line with mono short id, owner, node and address; quick actions: power `.bgrp.ol`, Open in panel, ⋯) → `.astrip` key stats (CPU, Memory, Disk, Players, Uptime with `.mtr`) → `.tline` line tabs (Overview, Build & limits, Startup, Network, Databases, Backups, Instances, Content, Preset, then `More ▾` for Egg, Mounts & devices, Players, Logs, Activity, Settings) → tab content in a `.ag2` grid: main cards (H0rizon summary with preset drift, owner / node / egg cards, recent activity) and a side `dl.kvl` facts list → `.danger` Danger zone (on the Settings tab) → `.savebar` sticky save bar when a tab has unsaved changes.

**Consumer provides:** the server, live stats (or last-seen values when the node is offline), the tab list for this server type, and handlers.

- Danger zone rows: title, one line on what happens, an outline red button that opens a typed-confirm Dialog. Delete is always last.
- The save bar rises in (`selup`) on the first change: "Unsaved changes · 2 fields", Discard, Save. Switching tab with unsaved changes asks first.
- Offline node: an Alert above the strip, stats grey with "last seen".
