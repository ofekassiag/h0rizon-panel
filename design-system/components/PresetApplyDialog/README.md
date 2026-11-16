Install a preset: choose to replace the current instance or create a new one, see exactly what changes, then apply.

**Built from:** Dialog (header: the preset's gradient tile, title, target line, meta with author, plugins and worlds; footer with the Esc hint) with `.rtabs` (Replace this instance / New instance), `.pick` target tiles, diff chips `.df.add` / `.df.up` / `.df.rm` with counts, a warn Banner, and Toggles for "Back up first".

**Consumer provides:** the preset version, the target (server and instance), the computed diff (adds, updates, removes), and the apply handler.

- "Back up first" is on by default when replacing.
- Removals are listed by name; never apply removals silently.
- New instance tab shows the Name and Folder fields from InstanceWizard instead of the diff.
