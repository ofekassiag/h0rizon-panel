The account menu, opened from the avatar: in the admin sidebar's account row and from the account button in the panel. One menu, two endings: the panel shows **Admin area** for admins; admin shows **Classic admin** and **Back to panel**.

**Built from:** the shared Menu rows (`.pop` + `.r`, 32px, 16px icons, shortcut `kbd`s on the right, `›` for submenus) on a **solid** `surf` surface (`.acm`, 264px, `line` ring, `shadow-float`), because it opens over busy navigation where glass would show the rows through. A `.hd` header (avatar, name, role · session) sits over a hairline.

**Rows:** Profile · Inbox (red dot when unread) · Account settings (Ctrl ,) · Appearance › (Dark, Light, Charcoal, Match system) · then Support ›, Documentation ›, and the area switch · then Log out.

**Consumer provides:** the person, unread state, whether they are an admin, and handlers.

- Opens upward from a bottom trigger and downward from a top one; Esc closes and returns focus to the trigger.
- Log out asks nothing; it ends the session and shows LoginPage.
- Phones: the same rows in a bottom sheet.
