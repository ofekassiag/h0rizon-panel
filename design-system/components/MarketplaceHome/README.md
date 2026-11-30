Marketplace › Discover (`/market`), the "Console + Storefront" home (D-046).

- **Marketplace bar** (every Marketplace page): title, tabs Discover · Browse · Collections n · Watching n · My library, a search with `/` and suggestions, and the **For <server>** target picker with its software chip in Monocraft.
- **Featured hero:** a pixel-mosaic slide per featured preset or add-on, the Minecraft-face kicker, a 56px title, meta, a compatibility chip and one white action; arrows and a pause button. Admins see a dashed banner with **Edit Discover**.
- **Kind tiles:** Plugins, Mods, Modpacks, Data packs, Resource packs, Presets and Worlds (soon), each with its count and a soft glow in the kind's hue.
- **Sections:** Popular for <software>, Trending this week (Minecraft face), the **Jars** strip (see MarketJarStack), Find by server software, Popular categories, Recommended for <server>, Creators to follow, Collections and Start fresh. Cards are `.sc` cover cards with a generated pixel cover.
- **Editing Discover** (admins): sections can be reordered, hidden and edited in place; **Add a section** opens a dialog.

**States:** Default, Editing Discover, Add a section.

**Source:** captured from the live app with mocked data by `tools/ds-site/from-app.mjs` (D-047). The markup is the app's own; its styles are in `components/market.css`, loaded after `bundle.css` (the card says `css="market"`). Everything is scoped under `.mkf` with `mf-` names, uses theme tokens only, and works in dark, light and charcoal. To change it, change the app and capture again; don't edit the preview by hand.
