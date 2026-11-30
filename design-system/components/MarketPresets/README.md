Marketplace › Presets (`/market?category=preset`) and publishing a server as a preset.

- Preset cards with a generated mosaic cover, name, author, what's inside ("9 plugins · 1 world"), software and installs, and one action.
- **Publish wizard** (a RichDialog, `.rdlg-xl`): a live card preview on the left, Steps on the right: capture the server (or one instance), name and summary, visibility, then submit; public presets go to review (AdminModeration).

**States:** Default, Publish wizard, Publish wizard step 2.

**Source:** captured from the live app with mocked data by `tools/ds-site/from-app.mjs` (D-047). The markup is the app's own; its styles are in `components/market.css`, loaded after `bundle.css` (the card says `css="market"`). Everything is scoped under `.mkf` with `mf-` names, uses theme tokens only, and works in dark, light and charcoal. To change it, change the app and capture again; don't edit the preview by hand.
