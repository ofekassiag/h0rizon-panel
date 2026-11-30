New instance on a server: the shared software step (as NewServerDialog and the admin wizard's step 5), then name, folder and what to copy, then review, in the admin wizard's dialog frame.

**Steps:**
- **Software:** the jar logos grouped by type, the big title with the version, Releases / Snapshots, build. Proxy adds **Connect servers** (the server's other instances, with a Lobby chip).
- **Name and folder:** name, folder with `/instances/` in Monocraft, **Copy from** the active instance as switch rows (worlds, plugins and configs, player lists, `server.properties`), **When it's ready** as radio cards (Keep Survival running / Switch to it). Your pick on the right.
- **Review:** rows with Edit and **What happens next**, the numbered install queue. The primary says **Create instance**.

**States:** Default (all three steps), Proxy.

**Look (D-048, 2026-11-30):** the Marketplace look (MarketplaceHome, MarketBrowse, MarketItemPage, MarketCreator, MarketJarStack) and the admin Create server wizard (AdminCreateServer): near-black page, hairline `w2` boxes with 12px corners, numbers, ids, versions and section kickers in **Monocraft**, pixel mosaics and pixel identicons (seeded by name, as the Marketplace draws them), software as their real jar logos, white primary buttons, tinted chips (`ok`, `wn`, `no`, `in`), kind pills with Monocraft counts, and section heads as a title plus a muted line.

**Consumer provides:** software per type with versions (releases and snapshots), builds or loaders, the server's other instances with their software and status (for Proxy and Copy from), existing folder slugs, free disk, and the create handler.

- Pick-and-do flow, so it's a Dialog, not a page.
- Status is never colour alone: "Experimental", "End of life", "Full · try later", "Lobby" are written out.
- Creating writes the instance and queues the install without stopping or wiping other instances.
- Phone: the type rail and Your pick become a row above the content; tiles go 2 across; the network becomes a 2-column grid without wires.
- Right to left: the rail moves to the right; version ids, folders and addresses stay left-to-right.

**Source:** built by `tools/ds-site/server-pages.mjs` from `tools/ds-site/server/` (D-048); styles in `components/server.css` (every class prefixed `h0sv-`, so nothing collides with `bundle.css`), loaded for cards that say `css="server"`. Change the sources and build again; don't edit the preview by hand. The live app does not match this yet: building it is a separate task (see docs/DESIGN_GAPS.md).
