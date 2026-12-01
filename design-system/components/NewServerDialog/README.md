Making a new server: **the same software step as InstanceWizard and the admin Create server wizard's step 5**, then name and place, then review, in the admin wizard's dialog frame.

**Built from:** the wizard dialog: a segmented progress bar, a Monocraft kicker (plan and "1 of 2 servers used"), "n of 3", the question in Fraunces with a muted hint, the body, and a footer with `↵ continue`, Cancel or Back and the white Continue / **Create server**.

**Steps:** 1 Software → 2 Name and place → 3 Review.
- **Software:** Software / Modpack / Preset and Upload zip; the jars grouped by type (Plugins, Mods, Vanilla, Proxy) as logo buttons, Waterfall struck through in gold (end of life); the pick as a big title with its version in accent; the version list (Releases / Snapshots, chips Latest, Your worlds, Long support, Can't open your worlds; snapshots carry Experimental and a warn note); the build; **What runs here** as chips.
- **Name and place:** the name field; Location as radio cards with the ping in Monocraft and a dot plus words ("closest to you", "Full · try later", disabled); From your plan; Start it when the install finishes. **Your pick** (mosaic strip, jar logo, version, type, Java, plan, Change software) sits on the right.
- **Review:** rows with Edit, the address in Monocraft with Copy, and an info note when this uses the last server on the plan.

**States:** Default (all three steps), Snapshots, Modded.

**Look (D-048, 2026-11-30):** the Marketplace look (MarketplaceHome, MarketBrowse, MarketItemPage, MarketCreator, MarketJarStack) and the admin Create server wizard (AdminCreateServer): near-black page, hairline `w2` boxes with 12px corners, numbers, ids, versions and section kickers in **Monocraft**, pixel mosaics and pixel identicons (seeded by name, as the Marketplace draws them), software as their real jar logos, white primary buttons, tinted chips (`ok`, `wn`, `no`, `in`), kind pills with Monocraft counts, and section heads as a title plus a muted line.

**Consumer provides:** the plan and quota, locations with ping and capacity, the software catalogue (shared with InstanceWizard and SoftwarePicker), name validation and the create handler. When the quota is used up, Continue on step 1 is disabled and the footer says why, with Upgrade.

- Create shows "Creating…" and stays disabled; one retry with the same idempotency key on a network failure.
- After Create, the server opens on SetupProgress until its first install finishes.

**Source:** built by `tools/ds-site/server-pages.mjs` from `tools/ds-site/server/` (D-048); styles in `components/server.css` (every class prefixed `h0sv-`, so nothing collides with `bundle.css`), loaded for cards that say `css="server"`. Change the sources and build again; don't edit the preview by hand. The live app does not match this yet: building it is a separate task (see docs/DESIGN_GAPS.md).
