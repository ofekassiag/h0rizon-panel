The admin area (/manage) in the Inset shell, with the Overview dashboard: node health, what needs you, activity.

- The Inset shell: the sidebar on the left (see AdminSidebar), and a rounded inset page with a top bar (sidebar toggle, breadcrumb, Search with `Ctrl` `K`, Alerts with a count, Help).
- The Overview: Calagopus version and node count, **Needs attention** (open items with an action each: Open node, Open server, Open queue; Mark all read), then Users, Servers and Nodes tiles.

**States:** Default.

**Source:** captured from the live app with mocked data by `tools/ds-site/from-app.mjs` (D-047). The admin is the "Inset" shell (D-041) built on shadcn/ui and ReUI parts (D-038, D-039) restyled with design-system tokens; its styles are in `components/admin.css`, which the viewer loads after `bundle.css` (in the `components` layer, as in the app) for cards that say `css="admin"`. To change it, change the app and capture again; don't edit the preview by hand.
