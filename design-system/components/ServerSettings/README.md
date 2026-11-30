Settings: every server-level choice on one page with a sticky index, like the Browse filter panel.

**Built from:** the header (software with its jar logo, node and id in Monocraft; Export settings) → the index (Monocraft group labels Server, Resources, Behaviour, Danger) → sections as boxes of label-and-control rows: **General** (name, icon, message of the day with a live Minecraft-coloured preview in Monocraft), **Software** (jar logo, version, where it was found, a gold "Build 233 is out" chip and Update; Server jar; Keep builds up to date; Change software…), **Startup** (the command on a dark panel in Monocraft with variables in blue, the resolved command, variables with their values), **Danger zone** in red (Reinstall, Delete).

**Look (D-048, 2026-11-30):** the Marketplace look (MarketplaceHome, MarketBrowse, MarketItemPage, MarketCreator, MarketJarStack) and the admin Create server wizard (AdminCreateServer): near-black page, hairline `w2` boxes with 12px corners, numbers, ids, versions and section kickers in **Monocraft**, pixel mosaics and pixel identicons (seeded by name, as the Marketplace draws them), software as their real jar logos, white primary buttons, tinted chips (`ok`, `wn`, `no`, `in`), kind pills with Monocraft counts, and section heads as a title plus a muted line.

**Consumer provides:** server identity, detected software and builds, jars in the folder, the startup template and variables (with which are editable), parsed config keys per file, Java versions, plan limits, ports, automation flags, and the handlers.

- The index highlights the section in view; clicking scrolls to it. On phones the index becomes a Select at the top.
- Changes that need a restart say so in the save bar after saving ("Restart to apply").
- Everything Calagopus offers per server has a home here: startup and Docker image, databases, network and firewall, mounts, auto-start and auto-kill, trash, SFTP, sub-users, reinstall.

**Source:** built by `tools/ds-site/server-pages.mjs` from `tools/ds-site/server/` (D-048); styles in `components/server.css` (every class prefixed `h0sv-`, so nothing collides with `bundle.css`), loaded for cards that say `css="server"`. Change the sources and build again; don't edit the preview by hand. The live app does not match this yet: building it is a separate task (see docs/DESIGN_GAPS.md).
