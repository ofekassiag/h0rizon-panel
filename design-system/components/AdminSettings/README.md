Admin › Settings: email, servers, rate limits, storage, accounts, branding, email templates and players, each a form page with a save bar.

- Each section is a page of grouped cards: a group title and hint, then label/control rows (inputs, selects, switches), with a save bar when something changed.
- Sections: Email (the default), Servers, Rate limits, Storage, Accounts, Branding, Email templates, Players.

**States:** Default, Servers, Rate limits, Storage, Accounts, Branding, Email templates, Players.

**Source:** captured from the live app with mocked data by `tools/ds-site/from-app.mjs` (D-047). The admin is the "Inset" shell (D-041) built on shadcn/ui and ReUI parts (D-038, D-039) restyled with design-system tokens; its styles are in `components/admin.css`, which the viewer loads after `bundle.css` (in the `components` layer, as in the app) for cards that say `css="admin"`. To change it, change the app and capture again; don't edit the preview by hand.
