Admin › a server: header, power, the Calagopus and H0rizon sides as tabs on one page, and the danger zone.

- Header: avatar, name, status and kind badges, id, owner, node and location, address; Restart / Stop with a menu, Open in panel, more.
- Resource strip: CPU, Memory, Disk, Network, Uptime.
- Tabs: Overview, Build & limits, Startup, Network, Backups, Instances, Content, Preset, and More (Databases, Egg, Mounts & devices, Players, Install log, Activity).
- Overview: usage chart, owner (Change owner opens a picker dialog), node, egg, details, and the **Danger zone** (Suspend, Transfer, Clear state, Delete).

**States:** Default, Network, Backups, Content, Preset, Databases, Egg, Mounts & devices, Activity, Change owner.

**Source:** captured from the live app with mocked data by `tools/ds-site/from-app.mjs` (D-047). The admin is the "Inset" shell (D-041) built on shadcn/ui and ReUI parts (D-038, D-039) restyled with design-system tokens; its styles are in `components/admin.css`, which the viewer loads after `bundle.css` (in the `components` layer, as in the app) for cards that say `css="admin"`. To change it, change the app and capture again; don't edit the preview by hand.
