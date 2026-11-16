The admin create-server flow (dialog template D2, stepper), shown on step 3, Placement. Add node, backup policy and node maintenance use the same stepper.

**Built from:** Dialog header (`.dd-hd` with an `.acc` tile, title, subtitle, meta) → `.wzst` Steps (Start from, Owner, Placement, Software, Limits, Review) → `.rdlg-body` (location `.tg.ol` radiogroup; node rows `.pick-r[role=radio]` with free memory and disk `.mtr` meters and a Maintenance chip on disabled nodes; primary allocation Select; "+ Extra allocation") → divider footer with the step count, Back and Continue.

**Consumer provides:** locations, nodes with capacity and state, allocations per node, and the values from earlier steps (shown in Review, each step editable from there).

- Step 1 suggests the H0rizon multi-instance egg and offers a preset.
- Limits come prefilled from the egg or the self-serve plan.
- After Create, the dialog turns into progress rows (install started → done / failed) and links to the new server.
