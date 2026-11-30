Marketplace › Collections (`/market/collections`) and a collection's page.

- Your collections and the public ones as cards with an icon mosaic, owner and item count; a dashed **New collection** card.
- A collection's page: its mosaic, name and description, Delete or Make a copy, Share, Follow, **Install n, one by one**, and its add-ons as numbered rows with an optional note in quotes, Install and remove.

**States:** Default, A collection.

**Source:** captured from the live app with mocked data by `tools/ds-site/from-app.mjs` (D-047). The markup is the app's own; its styles are in `components/market.css`, loaded after `bundle.css` (the card says `css="market"`). Everything is scoped under `.mkf` with `mf-` names, uses theme tokens only, and works in dark, light and charcoal. To change it, change the app and capture again; don't edit the preview by hand.
