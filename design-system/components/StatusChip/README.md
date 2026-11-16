A chip that labels a server state, version or count; a status always pairs a dot with a word.

**Classes:** `.chip` (`w2`, `radius-lg`, `small` text), `.dot` with `.running` (`ok`), `.starting` (`warn`), `.error` (`bad`), plain (offline, `mute`). `kbd` for shortcut hints.

**Consumer provides:** the state word (Running, Starting, Offline, Crashed, Installing) or a short label (`1.21.4`, `Paper`).

- Never show a dot without its label; color alone carries no meaning.
- Green, amber and red appear nowhere else in the UI.
