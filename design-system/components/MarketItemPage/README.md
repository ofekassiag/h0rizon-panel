An add-on's page (`/market/:provider/:id`).

- **Header:** Back, a pixel banner, the 112px icon on a ring, the title with the newest version in blue, a meta row (kind, creator with a hover card, downloads, updated, tags) and **votes** on the right.
- **Tabs:** Overview (the description, cleaned and rendered as safe Markdown), Changelog (a version timeline with Release/Beta chips), Dependencies, Files.
- **Install box** (sticky, right): target picker, the verdict for that server, version picker, size, **Save** (to a collection, a popover), Share, Watch, Report, admin tools and details.
- **Installed together:** cover cards of what servers with this add-on also run.
- **Install** opens the install dialog with required dependencies ("Needs 1 dependency").

**States:** Default, Versions, Dependencies, Save to collection, Install.

**Source:** captured from the live app with mocked data by `tools/ds-site/from-app.mjs` (D-047). The markup is the app's own; its styles are in `components/market.css`, loaded after `bundle.css` (the card says `css="market"`). Everything is scoped under `.mkf` with `mf-` names, uses theme tokens only, and works in dark, light and charcoal. To change it, change the app and capture again; don't edit the preview by hand.
