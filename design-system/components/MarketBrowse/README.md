Marketplace › Browse (`/market?category=plugin`): the "console" for finding add-ons.

- **Kind pills** across the top with counts. **Facet boxes** on the left: Views (Everything, Works on my server, Installed here, Watchlist, Updated this week), Server software grouped Plugins / Proxy with REC marks, Source (Modrinth, Hangar, SpigotMC), Category with include/exclude, Game version.
- **Filter bar:** Add filter (field, operator, value) makes removable chips, joined with AND/OR.
- **Results:** a table (or a card grid) with columns you choose and two densities: checkbox, expand, name with author and summary, **Verdict** (Works, Installed, Elsewhere, Needs …), **Runs on** (a JarStack), Minecraft range, Downloads bar, **Votes** (up/down with the score), and one action (Install, Installed, View).
- **Selection:** checking rows opens a bulk bar (Compare, Install one by one); **Compare** opens a side-by-side table.
- **Keyboard:** shortcuts to move, select, expand, compare and install, shown as Kbd under the table.
- Votes only: there are no star ratings or reviews anywhere in the Marketplace.

**States:** Default, Row details and selection, Compare, Add filter, Cards view.

**Source:** captured from the live app with mocked data by `tools/ds-site/from-app.mjs` (D-047). The markup is the app's own; its styles are in `components/market.css`, loaded after `bundle.css` (the card says `css="market"`). Everything is scoped under `.mkf` with `mf-` names, uses theme tokens only, and works in dark, light and charcoal. To change it, change the app and capture again; don't edit the preview by hand.
