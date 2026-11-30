Admin › Users: the user table with search, roles, two-step and status.

- "Everyone with an account, their role and the servers they own." A table of User, Email, Role, 2FA, Servers, Joined and status, with Filter; **Create user** opens a dialog (see AdminDialogs).

**States:** Default.

**Source:** captured from the live app with mocked data by `tools/ds-site/from-app.mjs` (D-047). The admin is the "Inset" shell (D-041) built on shadcn/ui and ReUI parts (D-038, D-039) restyled with design-system tokens; its styles are in `components/admin.css`, which the viewer loads after `bundle.css` (in the `components` layer, as in the app) for cards that say `css="admin"`. To change it, change the app and capture again; don't edit the preview by hand.
