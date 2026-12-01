Players: who is online now, plus the whitelist, operators and bans, with a card for the selected player.

**Built from:** the header (Import list, the white **Add to whitelist**) → kind pills with Monocraft counts (Online, Whitelist, Operators, Banned, Everyone) and Find a player → a table (pixel head, name in Monocraft with an op chip, the UUID start, session, ping bars plus the number, world, playtime, More) and an info note → the player card: a mosaic strip, a large pixel head, the name in Monocraft, status and op chips, details, quick actions, Kick and a red Ban…

**Ping:** four bars, `ok` under 80 ms, `warn` 2 bars, `bad` 1 bar, always followed by the number, so it never relies on colour.

**Look (D-048, 2026-11-30):** the Marketplace look (MarketplaceHome, MarketBrowse, MarketItemPage, MarketCreator, MarketJarStack) and the admin Create server wizard (AdminCreateServer): near-black page, hairline `w2` boxes with 12px corners, numbers, ids, versions and section kickers in **Monocraft**, pixel mosaics and pixel identicons (seeded by name, as the Marketplace draws them), software as their real jar logos, white primary buttons, tinted chips (`ok`, `wn`, `no`, `in`), kind pills with Monocraft counts, and section heads as a title plus a muted line.

**Consumer provides:** players with UUIDs (for heads), session time, ping, world, playtime and op level; whitelist/ops/bans lists; and the actions the user's permissions allow.

- Whitelist and operator additions use the command-style Field; Ban opens the confirmation Dialog with a reason and duration.
- Offline tabs (Whitelist, Banned, Everyone) swap the Session and Ping columns for Last seen and Added by.
- On phones the table stacks and the side card becomes a bottom sheet when a row is tapped.

**Source:** built by `tools/ds-site/server-pages.mjs` from `tools/ds-site/server/` (D-048); styles in `components/server.css` (every class prefixed `h0sv-`, so nothing collides with `bundle.css`), loaded for cards that say `css="server"`. Change the sources and build again; don't edit the preview by hand. The live app does not match this yet: building it is a separate task (see docs/DESIGN_GAPS.md).
