Marketplace › Watching (`/market/watching`).

- The add-ons you watch as numbered rows: icon, name with the newest version the panel saw in blue, when it was checked, then **Changelog** and **Stop**.
- A new version of a watched add-on rings the bell (the `watch` notification).

**States:** Default.

**Source:** captured from the live app with mocked data by `tools/ds-site/from-app.mjs` (D-047). The markup is the app's own; its styles are in `components/market.css`, loaded after `bundle.css` (the card says `css="market"`). Everything is scoped under `.mkf` with `mf-` names, uses theme tokens only, and works in dark, light and charcoal. To change it, change the app and capture again; don't edit the preview by hand.
