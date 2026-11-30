The other Admin › Marketplace pages: what admins curate for everyone.

- **Featured** (`/manage/market/featured`): hand-picked projects at the top of the Marketplace home and its category pages, each with where it shows and a note.
- **Flags** (`/manage/market/flags`): warn about or block projects and versions (Malicious, Vulnerable, Deprecated) with a note; shown in Browse and My library.
- **Sources** (`/manage/market/sources`): Modrinth and Hangar (always on, no key) and CurseForge (needs an API key, stored encrypted and never shown again).
- **Badges** (`/manage/market/badges`), **Discover layout** (`/manage/market/layout`) and **Official presets** (`/manage/market/presets`).

**States:** Default (Featured), Flags, Sources, Badges, Discover layout, Official presets.

**Source:** captured from the live app with mocked data by `tools/ds-site/market.mjs` (D-047). The markup is the app's own; its styles are in `components/market.css`, loaded after `bundle.css` (the card says `css="market"`). Everything is scoped under `.mkf` with `mf-` names, uses theme tokens only, and works in dark, light and charcoal. To change it, change the app and capture again; don't edit the preview by hand.
