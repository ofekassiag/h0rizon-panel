The server console, exactly as on ServerOverview: one card that holds the toolbar, the log and the command line, so there is a single console design everywhere (overview, pop-out, phone).

**Built from:** `.con.cmdb` → `.con-t` toolbar (level Tabs with counts and status dots: All, Errors, Warnings, Info, Chat; a SearchPill filter; outline Share; ⋯ menu with text size, timestamps, save log, clear) → `.term` log (`mono`, `.m` muted system lines, `.w` `warn`, `.e` `bad`; fills the card with no inner border) → `.cmd` CommandInput (`›` prompt, history keys, accent send).

**Consumer provides:** the socket state, log lines with their level, counts per level, and the command handler.

- The log is always left-to-right, even in Hebrew.
- Errors and warnings are colored text plus their level tab; the dot on a tab is never the only signal.
- Keeps at most 1 000 lines in view; older lines load on scroll-up. New lines don't yank the scroll when you've scrolled up (a "Jump to latest" chip appears instead).
- CommandInput only ever appears here (see CommandInput).
