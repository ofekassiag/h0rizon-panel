The compact form of the **shared software step** (InstanceWizard and NewServerDialog use the full form). Opened from Settings › Software (Change software…), the Server jar Select, and the admin create-server flow. Same catalogue, same filter, same Releases / Snapshots tabs, same chips.

**Built from:** `.pop.swp` (glass menu surface, 640px) → `.swp-g`:
- `.swp-l2` left column: `.swp-f` **type filter** (Plugins, Modded, Vanilla, Proxy as icon tabs, like the wizard's rail) over the `.swp-l` software list for that type (24px letter tile, name, one line).
- `.swp-r`: Find a version and **Releases / Snapshots** tabs on every software; `.swp-v` version rows (version, date, chips: Latest, Your worlds, Experimental with an amber dot, Can't open your worlds with a red dot) with a check on the chosen one; `.swp-b` build or loader Select with a hint (what's installed, how many mods support it); `.swp-ft` with what will change and Cancel + the primary that names the result ("Use build 233", "Try snapshot 25w46a").

**Consumer provides:** software by type, versions per software (releases and snapshots) with dates, builds or loaders per version, what the server runs now, the worlds' saved version, and content support counts.

- The trigger is a Select (`.strig`) showing the current jar in `mono`.
- A version lower than the worlds were saved with shows "Can't open your worlds" and disables the primary.
- Picking a snapshot always makes a backup first and says so in the footer.
- Changing to another type (say Plugins → Modded) closes the picker and opens the Change software Dialog (ServerDialogs), because content won't carry over.
- Under 860px it opens as a bottom sheet; the filter stays on top and the software list becomes a sideways row.
