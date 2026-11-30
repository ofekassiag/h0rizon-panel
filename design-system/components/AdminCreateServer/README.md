Create server: a seven-step wizard, one question per step (name, kind, owner, node, software, size, review), with Back and Enter to continue.

- A dialog with a segmented progress bar and "n of 7": one question per step, a large serif question, a hint, the answer, then Back, `↵` continue and **Continue**.
- Steps: 1 name, 2 kind (what does it run), 3 owner (search and pick), 4 node (where should it run), 5 software (Software / Modpack / Preset, the jars grouped by type with their logos, the pick as a big title with its version, a version timeline, build and Snapshots), 6 size (how big), 7 review (ready to create it?).

**States:** Default (step 1, name) and one state for each of steps 2 to 7.

**Source:** captured from the live app with mocked data by `tools/ds-site/from-app.mjs` (D-047). The admin is the "Inset" shell (D-041) built on shadcn/ui and ReUI parts (D-038, D-039) restyled with design-system tokens; its styles are in `components/admin.css`, which the viewer loads after `bundle.css` (in the `components` layer, as in the app) for cards that say `css="admin"`. To change it, change the app and capture again; don't edit the preview by hand.
