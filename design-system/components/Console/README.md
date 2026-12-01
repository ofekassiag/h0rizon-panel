The server console: one near-black card holding the level pills, the log and the command line, the same on ServerOverview, the pop-out and phones.

**Built from:** a toolbar of kind pills with Monocraft counts and a status dot (All, Errors, Warnings, Info, Chat), Filter output, Share and More → the log in **Monocraft** (muted system lines, warnings gold, errors red, chat green) → the command line (`›` prompt in Minecraft green, history keys, a white send). It stays dark in the light theme.

**Look (D-048, 2026-11-30):** the Marketplace look (MarketplaceHome, MarketBrowse, MarketItemPage, MarketCreator, MarketJarStack) and the admin Create server wizard (AdminCreateServer): near-black page, hairline `w2` boxes with 12px corners, numbers, ids, versions and section kickers in **Monocraft**, pixel mosaics and pixel identicons (seeded by name, as the Marketplace draws them), software as their real jar logos, white primary buttons, tinted chips (`ok`, `wn`, `no`, `in`), kind pills with Monocraft counts, and section heads as a title plus a muted line.

**Consumer provides:** the socket state, log lines with their level, counts per level, and the command handler.

- The log is always left-to-right, even in Hebrew.
- Errors and warnings are colored text plus their level tab; the dot on a tab is never the only signal.
- Keeps at most 1 000 lines in view; older lines load on scroll-up. New lines don't yank the scroll when you've scrolled up (a "Jump to latest" chip appears instead).
- CommandInput only ever appears here (see CommandInput).

**Source:** built by `tools/ds-site/server-pages.mjs` from `tools/ds-site/server/` (D-048); styles in `components/server.css` (every class prefixed `h0sv-`, so nothing collides with `bundle.css`), loaded for cards that say `css="server"`. Change the sources and build again; don't edit the preview by hand. The live app does not match this yet: building it is a separate task (see docs/DESIGN_GAPS.md).
