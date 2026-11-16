A marketplace item page, laid out like the live H0rizon page: header with icon, title, summary and stats; tabs; the content on the left; an Install card, a Details card and secondary actions in a right column.

**Built from:** `.scr`, `.itm-h` (64px `.ptile`, `h2`, summary, meta row with the author link, downloads, rating, updated and a source chip), line Tabs (`.tline`: Overview, Gallery, Versions, Dependencies, Alternatives, Reviews), `.two` grid. Left: a gallery strip and `.prose` card (features, a commands table, a tip). Right (320px): Install card (Install into Select trigger, compatibility badge, version meta, a full-width white Install button, an "Open Survival" link), Details `.kvl` (category, runs on, Minecraft, license, published, project links), then outline Add to collection and Report.

**Consumer provides:** project data, sanitized description, gallery, versions, dependencies, the compat result for the chosen target, and the install handler (opens InstallDialog).

- The Install card always shows the verdict in words with an icon, and the fix when it is not compatible.
- Admin security flags show a `bad` Banner above the tabs and disable Install when the item is malicious.
