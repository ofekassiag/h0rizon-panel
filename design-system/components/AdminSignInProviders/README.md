Admin › Sign-in providers (OAuth / OpenID Connect), a provider and its role mapping.

- Sign-in providers (Discord, Google, GitHub or any OpenID Connect), a provider's settings and its role mapping (Edit mapping dialog).

**States:** Default, A provider, Edit mapping.

**Source:** captured from the live app with mocked data by `tools/ds-site/from-app.mjs` (D-047). The admin is the "Inset" shell (D-041) built on shadcn/ui and ReUI parts (D-038, D-039) restyled with design-system tokens; its styles are in `components/admin.css`, which the viewer loads after `bundle.css` (in the `components` layer, as in the app) for cards that say `css="admin"`. To change it, change the app and capture again; don't edit the preview by hand.
