Small dialogs for confirms and one-question prompts, built like DetailDialog and FileManagerAdvanced: a 44px icon tile beside the title, a muted line and a meta row under it, a context strip that says exactly where you are (path, server, node), the content in ringed groups, and a divider footer with keyboard hints on the left and Cancel plus one primary on the right.

**Classes:** `.pbox.rdlg.rdlg-sm` (440px, `surf`, 20px radius) → `.dd-hd` (`.dic` 44px tile: neutral, `.bad`, `.warn`, `.acc` tint the icon; or a server `.tile`; `.rdlg-ti` with `h2`, `p`, `.meta`) → optional `.rdlg-ctx` (a breadcrumb strip like the editor's `.ecrumb`: `card` fill, `w1` ring, `.cur` last item) → `.rdlg-body` (`dl.sum`, Alert, `.fl` / `.cfm` field, Checkbox row) → `.rdlg-ft` (`.rdlg-ft-start` with `.keys` hints, 36px buttons). Destructive primary: `.pbtn.dfill`. Motion: `dlgin` over a `.scrim`.

**Consumer provides:** an icon and tone, a title that names the thing, one line on scope, meta (size, node, players), the context path, the affected items, and the two actions.

- The tile tone follows the action: `bad` for delete, `warn` for kill or overwrite, neutral for rename and move, the server's own tile when the dialog is about one server.
- Show what is affected as a `dl.sum` list. People read lists faster than sentences.
- Delete asks for the name to be typed when it removes data for good; the primary stays disabled until it matches.
- The primary repeats the verb ("Delete server", "Kill", "Stop 3 servers"), never "OK" or "Yes".
- Keyboard hints in the footer are real: Enter submits, Esc cancels. Focus starts on the field, or on Cancel for destructive confirms.
