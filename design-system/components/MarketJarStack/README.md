The "Runs on" stack of server-software (jar) icons used in Browse, Compare and cards.

- At rest: the loader icons overlap in a small stack; the stack ring turns accent when it includes the open server's software.
- On hover or focus the icons fan out and a **deck** opens (portaled, glass): "Runs on n loaders", a **Fits <software>** chip, the loaders grouped by ecosystem (Plugins, Mods, Proxy, Vanilla), the server's own one marked **Yours**, and a footer hint.
- Hovering a loader shows its one-line description; clicking one in Browse filters by it.
- It replaces the browser's plain `title` tooltip, and is reachable by keyboard.

**States:** Default (deck open over Browse).

**Source:** captured from the live app with mocked data by `tools/ds-site/from-app.mjs` (D-047). The markup is the app's own; its styles are in `components/market.css`, loaded after `bundle.css` (the card says `css="market"`). Everything is scoped under `.mkf` with `mf-` names, uses theme tokens only, and works in dark, light and charcoal. To change it, change the app and capture again; don't edit the preview by hand.
