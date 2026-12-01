Admin › Announcements and one announcement.

- "Notes at the top of every page, or on the servers you pick": Status, Title (with Info/Warning level), Shows to, When; **New announcement**; one announcement's editor.

**States:** Default, An announcement.

**Source:** captured from the live app with mocked data by `tools/ds-site/from-app.mjs` (D-047). The admin is the "Inset" shell (D-041) built on shadcn/ui and ReUI parts (D-038, D-039) restyled with design-system tokens; its styles are in `components/admin.css`, which the viewer loads after `bundle.css` (in the `components` layer, as in the app) for cards that say `css="admin"`. To change it, change the app and capture again; don't edit the preview by hand.
