Admin › Infrastructure: mounts (with where they may be used), database hosts, devices and assets.

- Mounts: "Folders on a node that servers can see", with node folder → in-server path and access (read only, read and write), and where each may be used (a dialog); database hosts, devices and uploaded assets.

**States:** Default, Mount allowlist, Database hosts, Devices, Assets.

**Source:** captured from the live app with mocked data by `tools/ds-site/from-app.mjs` (D-047). The admin is the "Inset" shell (D-041) built on shadcn/ui and ReUI parts (D-038, D-039) restyled with design-system tokens; its styles are in `components/admin.css`, which the viewer loads after `bundle.css` (in the `components` layer, as in the app) for cards that say `css="admin"`. To change it, change the app and capture again; don't edit the preview by hand.
