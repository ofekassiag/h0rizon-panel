Marketplace › My library (`/market/library`): everything you installed from the Marketplace, across your servers.

- Title with a one-line summary ("5 add-ons across 2 servers · 1 update ready · 1 flagged") and **Browse marketplace**.
- **KPI tiles** that filter the list: Installed, Updates, Security flags, My presets; each has a coloured top edge and icon, and the active one is ringed in accent.
- Tabs **Installed · History · My presets**, a segmented All / Updates / Flagged, a server select and a filter field.
- **Add-on cards:** icon, name, version chip (old → new when an update waits), kind and source chips, the servers (and instances) it is on; a flagged one has a red ring and a **Flagged** chip, an update an amber ring and **Update ready**; then **Open**.
- History is a timeline of installs, updates and presets applied; My presets shows mosaic preset cards.

**States:** Default.

**Source:** captured from the live app with mocked data by `tools/ds-site/from-app.mjs` (D-047). The markup is the app's own; its styles are in `components/market.css`, loaded after `bundle.css` (the card says `css="market"`). Everything is scoped under `.mkf` with `mf-` names, uses theme tokens only, and works in dark, light and charcoal. To change it, change the app and capture again; don't edit the preview by hand.
