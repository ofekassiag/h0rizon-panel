Admin search (Ctrl K) across servers, users, nodes and settings, and the Alerts popover from the top bar.

- `Ctrl` `K` opens one search across servers, users, nodes and settings, grouped, with keyboard navigation.
- The bell opens **Alerts**: unread first, Mark all read.

**States:** Default, Alerts.

**Source:** captured from the live app with mocked data by `tools/ds-site/from-app.mjs` (D-047). The admin is the "Inset" shell (D-041) built on shadcn/ui and ReUI parts (D-038, D-039) restyled with design-system tokens; its styles are in `components/admin.css`, which the viewer loads after `bundle.css` (in the `components` layer, as in the app) for cards that say `css="admin"`. To change it, change the app and capture again; don't edit the preview by hand.
