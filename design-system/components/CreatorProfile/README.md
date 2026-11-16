A marketplace author's public page: who they are and everything they publish (plugins, presets, worlds, modpacks, datapacks). Opened from any author name in the marketplace, from MarketItemPage, or from your own account menu (My profile).

**Built from:** `.cpf` page →
- `.cpf-ban` banner (a `.cov` in the author's hue, or their uploaded banner) with `.cpf-hd` overlapping it: a 112px rounded-square `.cpf-av` avatar ringed in `bg`, name `h2` with a **Verified** chip (`.vf`, accent-text check) for checked publishers, `@handle · joined` line, and actions: **Follow** (the one white button), Share, ⋯ (Report).
- `.cpf-bio`: bio (two lines max on the page, full text in About) with `.cpf-links` (website, Discord, GitHub, donate) and `.cpf-st` stats strip: Projects, Downloads, Followers, Installs on this panel.
- `.cpf-tabs` line tabs with counts: All, Plugins, Presets, Worlds, Modpacks, Datapacks (only kinds they publish), plus a Sort Select on the right.
- `.cpf-g` grid: main column with a `.cpf-pin` **pinned project** (cover, kicker, title, description, meta with downloads and rating, Install / View), then a 3-up grid of the same `.gc` cards as MarketplaceHome; side column with About (`.kvl`: member since, location, languages, licence), Organisation members, and Recent releases (`.ev` rows with version and time).

**Consumer provides:** the profile (name, handle, avatar, banner, bio, links, verified flag), counts and totals, the project list per kind, the pinned project, recent releases, and whether the viewer follows them. Your own profile swaps Follow for **Edit profile** and adds a Drafts tab.

- Cards show compatibility with your current Install into target, exactly as on MarketplaceHome.
- Switching tabs swaps only the grid; banner, header and side column stay.
- Report opens a RichDialog with a reason and note; it goes to the marketplace moderation queue.
- Phones: banner 120px, avatar 80px, Follow fills the row, stats and tabs scroll sideways, one card per row.
