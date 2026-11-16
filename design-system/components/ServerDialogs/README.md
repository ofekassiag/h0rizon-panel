The dialogs behind the server's big actions, all built on Dialog (icon tile, title, one line, meta; body in ringed groups; footer with keys, Cancel and one primary that names the action).

- **Reinstall** (from Settings › Danger zone): `warn` refresh tile; a radio list Keep my files (default) / Wipe everything first; Back up first on; a warn Alert with the downtime and players online. Choosing Wipe turns the primary into a red "Wipe and reinstall" and asks for the server name.
- **Switch instance** (from Instances): the target's hue tile; a `dl.sum` of what stops, what starts and the address that stays; Back up first on.
- **Change software** (after SoftwarePicker): the new software's tile; the jar change in `mono`; compatibility as Item rows (plugins, worlds); an info Alert that the old jar is kept for 7 days.

- **Create database** (from Settings › Databases): `acc` tile; the name with the server's prefix; the host as a radio list (engine, version, location; hosts in maintenance disabled with the time); Connections from (`%` or an address). The password is generated and shown once afterwards.

**Consumer provides:** the server, live player count, the instance or software chosen, compatibility results and backup slots.

- Primary verbs match the button that opened them: Reinstall, Switch instance, Change software.
- Every one of them offers Back up first and leaves it on.
