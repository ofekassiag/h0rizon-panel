Admin settings page (template T3), shown for Settings › Email. Self-serve, node configuration and backup policies use the same parts.

**Built from:** page header → section `.acard`s (the Settings sections are sub-pages of Settings in AdminSidebar: General, Accounts & sign-up, Passkeys, Servers, Email, Sign-in providers, Announcements, Activity & privacy, Rate limits, Storage, Player history) (`.acard-h` title + description, then `.frow` field rows: `.fl2` label and helper on the left, `.ctl` control on the right) → `.savebar`.

**Field rows:** text (`.inp`), number with unit (`.ig2` with a trailing unit), toggle (Switch), select (`.strig`), segmented choice (`.tg.ol` radiogroup), **secret** (`.secret`: "Set" with a check or "Not set", Replace and Remove; the value is never shown), **cron** (`.ig2.mono` plus a `.cronp` plain-language preview: "Every day at 03:00"), duration, key-value list, translations, code.

**Consumer provides:** sections, fields with current values, validation, and save handlers.

- Secrets are write-only. Replace opens the Secret dialog; Remove asks first.
- Send test is a direct action (D4 confirm) and shows a Toast with the result.
- Phones: the section trigger reads Settings › Email; field rows stack.
