Ctrl K: one box to go anywhere or do anything. It searches servers, actions, players, files and the marketplace at once, previews the highlighted result, and switches into **console mode** with `>`.

**Built from:** `.cp2` (opaque `surf`, 22px radius, `shadow-float` over a scrim):
- `.cp2-in`: search icon, the input at 17px, Esc. In console mode a `.scope` chip names the server (click to change) and a `>` prefix in `accent-text`.
- `.cp2-tabs`: scopes with counts (All, Servers, Actions, Players, Files, Marketplace). Tab cycles them.
- `.cp2-b`: the `.cp2-l` listbox (`.ml` group labels; `.cp2-r` rows with a 28px tile: the server's monogram, an icon, or the player's head; the match in `mark` (bold + accent underline); a right side with status, kind or shortcut) and the `.cp2-p` **preview** for the highlighted result (for a server: status, software, players, address, node, a CPU sparkline in `chart-2`, and four quick actions).
- `.cp2-ft`: key hints, and the prefixes: `>` Console, `@` Players, `/` Files.

**Console mode** (`>`): completions for the server's software, then your history; Enter runs the command and opens the Console with the output.

**Consumer provides:** a search over servers, players, files and the marketplace; actions the user may run on the current server; the server's command list and history.

- Only actions the user may run are listed; verb first ("Restart skyblock").
- Enter runs the highlighted row; Tab shows its actions (or completes in console mode).
- Recent items show when the box is empty.
- Phone: full-screen sheet without the preview; prefixes stay.
