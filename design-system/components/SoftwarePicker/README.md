The compact form of the shared software step, as a popover (opened from the Server jar select, Settings › Software and Change software).

**Built from:** the trigger (a field with the jar logo and the jar name in Monocraft) → a popover: on the left the type icons over the software list (jar logo, name, one line); on the right Find a version, Releases / Snapshots, version rows (version and date in Monocraft, chips Latest, Your worlds, Experimental, Can't open your worlds), the build with "You run #232"; a footer with what will change and a primary that names the result ("Use build 233", "Try snapshot 25w46a").

**States:** Default, Snapshots.

**Look (D-048, 2026-11-30):** the Marketplace look (MarketplaceHome, MarketBrowse, MarketItemPage, MarketCreator, MarketJarStack) and the admin Create server wizard (AdminCreateServer): near-black page, hairline `w2` boxes with 12px corners, numbers, ids, versions and section kickers in **Monocraft**, pixel mosaics and pixel identicons (seeded by name, as the Marketplace draws them), software as their real jar logos, white primary buttons, tinted chips (`ok`, `wn`, `no`, `in`), kind pills with Monocraft counts, and section heads as a title plus a muted line.

**Consumer provides:** software by type, versions per software (releases and snapshots) with dates, builds or loaders per version, what the server runs now, the worlds' saved version, and content support counts.

- The trigger is a Select (`.strig`) showing the current jar in `mono`.
- A version lower than the worlds were saved with shows "Can't open your worlds" and disables the primary.
- Picking a snapshot always makes a backup first and says so in the footer.
- Changing to another type (say Plugins → Modded) closes the picker and opens the Change software Dialog (ServerDialogs), because content won't carry over.
- Under 860px it opens as a bottom sheet; the filter stays on top and the software list becomes a sideways row.

**Source:** built by `tools/ds-site/server-pages.mjs` from `tools/ds-site/server/` (D-048); styles in `components/server.css` (every class prefixed `h0sv-`, so nothing collides with `bundle.css`), loaded for cards that say `css="server"`. Change the sources and build again; don't edit the preview by hand. The live app does not match this yet: building it is a separate task (see docs/DESIGN_GAPS.md).
