Admin › Backups: backup storage targets, one target, and backup policies.

- "Where server backups are stored, and how the last 30 days went": targets with storage, success out of all runs and space used; **New target**; one target (Edit opens a dialog); backup policies.

**States:** Default, Backup storage, Policies.

**Source:** captured from the live app with mocked data by `tools/ds-site/from-app.mjs` (D-047). The admin is the "Inset" shell (D-041) built on shadcn/ui and ReUI parts (D-038, D-039) restyled with design-system tokens; its styles are in `components/admin.css`, which the viewer loads after `bundle.css` (in the `components` layer, as in the app) for cards that say `css="admin"`. To change it, change the app and capture again; don't edit the preview by hand.
