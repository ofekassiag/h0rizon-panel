The admin's create and edit dialogs: user, mount, database host, device, egg, import egg, egg repository, sign-in provider, backup storage, Wings connect and enroll.

- Create and edit dialogs share one shape: title, one-line description, fields with hints and errors under them, and Cancel plus one primary action.
- States: Create user (default), New mount, Add database host, New device, New egg, Import egg, New repository, New sign-in provider, Edit backup storage, Connect Wings, Enrollment command.

**States:** Default, New mount, Add database host, New device, New egg, Import egg, New repository, New sign-in provider, Edit backup storage, Connect Wings, Enrollment command.

**Source:** captured from the live app with mocked data by `tools/ds-site/from-app.mjs` (D-047). The admin is the "Inset" shell (D-041) built on shadcn/ui and ReUI parts (D-038, D-039) restyled with design-system tokens; its styles are in `components/admin.css`, which the viewer loads after `bundle.css` (in the `components` layer, as in the app) for cards that say `css="admin"`. To change it, change the app and capture again; don't edit the preview by hand.
