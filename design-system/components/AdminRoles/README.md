Admin › Roles: roles with their member and permission counts.

- "Bundles of admin and server permissions you give to people." A table of Name, People, Admin and Server permission counts and Two-step; **New role**. A role opens its page with the PermissionMatrix.

**States:** Default.

**Source:** captured from the live app with mocked data by `tools/ds-site/from-app.mjs` (D-047). The admin is the "Inset" shell (D-041) built on shadcn/ui and ReUI parts (D-038, D-039) restyled with design-system tokens; its styles are in `components/admin.css`, which the viewer loads after `bundle.css` (in the `components` layer, as in the app) for cards that say `css="admin"`. To change it, change the app and capture again; don't edit the preview by hand.
