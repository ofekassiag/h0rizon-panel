Admin › Infrastructure › Nodes and a node: health, servers, allocations, backups, logs, databases, settings and its Wings configuration.

- Nodes as a list with health, location, Wings version and use.
- A node: header with status, Maintenance and Connect Wings; a CPU / Memory / Disk / Servers strip; tabs Overview (servers on it, details), Allocations, Backups, Databases, Logs, Settings and Configuration (its Wings config).

**States:** Default, A node, Settings, Allocations, Backups, Logs, Databases, Configuration.

**Source:** captured from the live app with mocked data by `tools/ds-site/from-app.mjs` (D-047). The admin is the "Inset" shell (D-041) built on shadcn/ui and ReUI parts (D-038, D-039) restyled with design-system tokens; its styles are in `components/admin.css`, which the viewer loads after `bundle.css` (in the `components` layer, as in the app) for cards that say `css="admin"`. To change it, change the app and capture again; don't edit the preview by hand.
