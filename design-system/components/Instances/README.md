Instances: one server, several installs side by side, exactly one running at a time.

**Built from:** the header (count, "one runs at a time", storage; Import and the white **New instance**) → the active instance as a MarketItemPage-style hero (mosaic, server icon, name, "Active · Running", jar logo, version, Java and folder in Monocraft; Files, Export as preset, More) with five Monocraft figures → **Other instances** as shelf cards (mosaic cover with a jar tag, pixel identicon, name, origin, Monocraft fact chips, and a white **Switch to**, or the reason in gold when it can't run) and a dashed New instance card. Side: **How switching works** (numbered), **Storage** in neutral shades, **Switch history**.

**Look (D-048, 2026-11-30):** the Marketplace look (MarketplaceHome, MarketBrowse, MarketItemPage, MarketCreator, MarketJarStack) and the admin Create server wizard (AdminCreateServer): near-black page, hairline `w2` boxes with 12px corners, numbers, ids, versions and section kickers in **Monocraft**, pixel mosaics and pixel identicons (seeded by name, as the Marketplace draws them), software as their real jar logos, white primary buttons, tinted chips (`ok`, `wn`, `no`, `in`), kind pills with Monocraft counts, and section heads as a title plus a muted line.

**Consumer provides:** instances (name, software, version, folder, size, counts, last ran, whether the plan can run it), the active one with live stats, storage, and switch events.

- Switch to opens the Switch instance Dialog (see ServerDialogs): what stops, what starts, the player warning and Back up first.
- Delete is only on inactive instances and asks for the name.
- Phones: cards stack; the active card's actions move under it.

**Source:** built by `tools/ds-site/server-pages.mjs` from `tools/ds-site/server/` (D-048); styles in `components/server.css` (every class prefixed `h0sv-`, so nothing collides with `bundle.css`), loaded for cards that say `css="server"`. Change the sources and build again; don't edit the preview by hand. The live app does not match this yet: building it is a separate task (see docs/DESIGN_GAPS.md).
