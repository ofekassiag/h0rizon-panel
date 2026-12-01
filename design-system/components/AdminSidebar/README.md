The Inset sidebar: the panel switcher, node health, Overview · Alerts · Activity, then Manage, H0rizon and Platform groups with counts, and the account; icons only with Ctrl B.

- Header: the panel switcher (name, "Admin · version").
- Node health card: node count with online, warning and offline dots and a bar.
- Overview, Alerts (dot when unread), Activity; then **Manage** (Servers, Users with counts, Infrastructure, Software, Backups), **H0rizon** (Marketplace with a pending count, Self-serve) and **Platform** (Settings, System). Groups with children have a chevron.
- The account at the bottom. `Ctrl` `B` (or the toggle in the top bar) collapses it to icons only; on phones it opens as a sheet.

**States:** Default, Icons only.

**Source:** captured from the live app with mocked data by `tools/ds-site/from-app.mjs` (D-047). The admin is the "Inset" shell (D-041) built on shadcn/ui and ReUI parts (D-038, D-039) restyled with design-system tokens; its styles are in `components/admin.css`, which the viewer loads after `bundle.css` (in the `components` layer, as in the app) for cards that say `css="admin"`. To change it, change the app and capture again; don't edit the preview by hand.
