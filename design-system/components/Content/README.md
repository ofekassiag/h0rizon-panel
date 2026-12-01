Content: everything installed, with status, updates and dependencies, laid out like MarketBrowse.

**Built from:** the header (software with its jar logo, count and size; Upload jar, Check for updates and the white **Browse marketplace**) → kind pills (Plugins or Mods, Datapacks, Resource pack, Updates with a gold dot) → the filter bar (Add filter, Status and Source, Update all with its count) → the table (enable switch, pixel identicon, name with the version in Monocraft and a line, source chip with its logo, status chip: Loaded, Version mismatch, Errors since 12:03, Restart to load, Disabled; Update as "↑ 5.4.145", Up to date or How to fix; More; disabled rows fade). Side: a warn note when changes wait for a restart, **Health**, **Dependencies** (chips, a missing one in red), **Recently changed**.

**Look (D-048, 2026-11-30):** the Marketplace look (MarketplaceHome, MarketBrowse, MarketItemPage, MarketCreator, MarketJarStack) and the admin Create server wizard (AdminCreateServer): near-black page, hairline `w2` boxes with 12px corners, numbers, ids, versions and section kickers in **Monocraft**, pixel mosaics and pixel identicons (seeded by name, as the Marketplace draws them), software as their real jar logos, white primary buttons, tinted chips (`ok`, `wn`, `no`, `in`), kind pills with Monocraft counts, and section heads as a title plus a muted line.

**Consumer provides:** installed items with version, source, enabled state, load status from the boot log, available updates, the dependency graph, pending-restart changes and recent events.

- Turning a plugin off moves its jar to `plugins/.disabled`; it shows as Disabled and the restart Alert appears.
- Remove asks with a Dialog that lists dependants ("Shops and Warp Master need Vault").
- Update all opens a Dialog listing each version jump, with Back up first on.
- Phones: the table keeps the switch, name and ⋯; the side column moves under it.

**Source:** built by `tools/ds-site/server-pages.mjs` from `tools/ds-site/server/` (D-048); styles in `components/server.css` (every class prefixed `h0sv-`, so nothing collides with `bundle.css`), loaded for cards that say `css="server"`. Change the sources and build again; don't edit the preview by hand. The live app does not match this yet: building it is a separate task (see docs/DESIGN_GAPS.md).
