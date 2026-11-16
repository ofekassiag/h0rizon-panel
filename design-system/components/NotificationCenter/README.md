The bell in the NavBar opens this panel: crashes, invites, updates, finished backups and maintenance, newest first, with the one or two actions each needs right there.

**Classes:** `.pop.ntf` (the Menu's glass surface, 380px, no padding) → `.nh` header (title, Mark all as read, settings) → Tabs (`.tl.full`: All, Unread with a count, Mentions) → `.ng` day groups → `.ni` items (32px `.ic` tile, colored only for meaning: `.bad`, `.ok`, `.info`; title, one line, `time`, `.un` accent dot when unread, optional `.na` actions) → `.nf` footer. `.nemp` is the empty state. The bell shows the unread count in `.nb`.

**Consumer provides:** notifications (kind, title, one line, time, unread, target link, actions), the unread count, and mark-as-read.

- One line of detail, then act or open: the whole item links to its source (log, invite, item page).
- At most two actions per item; a white primary only when the action is the answer (Accept an invite).
- Opening the panel doesn't mark items read; reading one does, and Mark all as read is one click.
- On phones it opens as a full-height sheet.
