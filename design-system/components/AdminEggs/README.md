Admin › Software: eggs by nest, bulk select, an egg (settings, variables, files), egg repositories and egg configurations.

- **Nests & eggs**: eggs grouped by nest with author, images and servers; New nest, New egg, Import egg; bulk select.
- An egg: settings, variables (New variable dialog), files; egg repositories and the eggs in one (pick and install into a nest); egg configurations.

**States:** Default, Bulk select, An egg, Egg settings, New variable, Egg files, Repositories, Eggs in a repository, Egg configurations.

**Source:** captured from the live app with mocked data by `tools/ds-site/from-app.mjs` (D-047). The admin is the "Inset" shell (D-041) built on shadcn/ui and ReUI parts (D-038, D-039) restyled with design-system tokens; its styles are in `components/admin.css`, which the viewer loads after `bundle.css` (in the `components` layer, as in the app) for cards that say `css="admin"`. To change it, change the app and capture again; don't edit the preview by hand.
