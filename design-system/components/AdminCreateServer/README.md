Create server: a seven-step wizard, one question per step (name, kind, owner, node, allocation, resources, review), with Back and Enter to continue.

- A dialog with a segmented progress bar and "n of 7": one question per step, a large serif question, a hint, the answer, then Back, `↵` continue and **Continue**.
- Steps: name, kind, owner (search and pick), node, allocation, resources, review.

**States:** Default, Step 2, Step 3, owner.

**Source:** captured from the live app with mocked data by `tools/ds-site/from-app.mjs` (D-047). The admin is the "Inset" shell (D-041) built on shadcn/ui and ReUI parts (D-038, D-039) restyled with design-system tokens; its styles are in `components/admin.css`, which the viewer loads after `bundle.css` (in the `components` layer, as in the app) for cards that say `css="admin"`. To change it, change the app and capture again; don't edit the preview by hand.
