The Players page: who is online now, plus the whitelist, operators and bans, with a detail card for the selected player.

**Built from:** AppShell with the NavBar on Players → `.pgh` page header (title, one-line summary, outline Import list, one white Add to whitelist) → Tabs (`.tl` with counts: Online, Whitelist, Operators, Banned, Everyone) and a SearchPill → `.two2` grid: Table (`.acard.atb`; `.who2` pixel head, name, op chip and mono UUID; session, ping, world, playtime, row menu) and an Alert; the side `.pcard` (48px head, status chip, details list, quick actions, Kick and a red Ban… that confirms).

**Ping:** `.png` signal bars (4 steps) with `ok` 3–4 bars under 80 ms, `warn` 2 bars, `bad` 1 bar, always followed by the number, so it never relies on color.

**Consumer provides:** players with UUIDs (for heads), session time, ping, world, playtime and op level; whitelist/ops/bans lists; and the actions the user's permissions allow.

- Whitelist and operator additions use the command-style Field; Ban opens the confirmation Dialog with a reason and duration.
- Offline tabs (Whitelist, Banned, Everyone) swap the Session and Ping columns for Last seen and Added by.
- On phones the table stacks and the side card becomes a bottom sheet when a row is tapped.
