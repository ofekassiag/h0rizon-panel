A creator's page (`/market/creators/:provider/:id`): an H0rizon publisher or a Modrinth/Hangar author.

- Back, a pixel banner, the pixel avatar with a 44px name and a round verified badge, a meta row (projects · downloads · followers · source), Follow / Share / flag.
- Kind pills that filter their projects, with counts; projects as `.sc` cover cards (Installed, Install, New instance or View).
- An **About** panel on the side (bio, Joined, Projects, Most popular, Builds for, links); admins also get a panel to verify or hide an H0rizon publisher. Your own page swaps Follow for Edit profile.

**States:** Default.

**Source:** captured from the live app with mocked data by `tools/ds-site/from-app.mjs` (D-047). The markup is the app's own; its styles are in `components/market.css`, loaded after `bundle.css` (the card says `css="market"`). Everything is scoped under `.mkf` with `mf-` names, uses theme tokens only, and works in dark, light and charcoal. To change it, change the app and capture again; don't edit the preview by hand.
