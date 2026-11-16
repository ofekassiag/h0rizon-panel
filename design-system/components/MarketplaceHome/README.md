The marketplace home: a storefront for finding things to install. A big featured hero, shelves of cover-art cards, preset bundles, then a browse area with filters and rich result rows.

**Built from:** `.mk3` page →
- `.mk3-top`: title, a large SearchPill (`/` focuses it), the **Install into** target (`.addr.tgt`, opens the shared Menu with servers and instances), outline My library and Publish preset.
- `.mk3-cats`: category pills with icons and counts (Discover, Plugins, Mods, Modpacks, Datapacks, Resource packs, Presets; Worlds disabled "soon"). The current pill is filled with `text` on `bg`.
- `.mk3-hero`: `.hero-main`, a 360px cover with kicker, 34px title, description, meta, the one white button (View preset) and compatibility, plus carousel dots; beside it `.hero-list`, the next four features (the current one has `w2` and a progress line that fills while it shows, 7 s each, paused on hover and under reduced motion).
- `.shelf`: a heading with a muted hint, ‹ › arrow buttons and See all, then a row of five `.gc` cards: a 132px cover with a type badge (and an Installed badge when the target has it), title, author, two-line description, compatibility, downloads and an Install button. Cards lift 2px on hover (not under reduced motion).
- Presets shelf: three `.pc` cards whose cover shows the plugins inside as mini tiles.
- `.mk3-br` browse: `.flt` filters (Category and Loader checkbox rows with counts, Minecraft version Select, an Only compatible switch) and `.res` results (search inside the category, Sort Select, `.brw` compact result rows, about 80px tall: 56px cover, title and author, a one-line description, then one line with tag chips, downloads, followers and last update; Install on the right), then a count and pager.

**Cover art (`.cov`):** generated from each project's hue (`--h`): a two-stop gradient with a soft highlight and a faint 16px block grid, white glyph. Real project icons or banners replace the glyph when the source has them. This is the one place hue colors are computed; text on covers is white and the hero button is white with dark text in every theme.

**Consumer provides:** the install target, categories with counts, the featured list, shelf feeds, preset bundles, filter facets, search results and the target's installed set (for badges and compatibility).

- Switching category or searching swaps only the content under the pills; the top row and pills stay mounted. A category page drops the hero and shelves and shows the browse area full height.
- Compatibility always shows for the target: green check "Works on 1.21.4", amber help "Needs Vault", red x "Fabric only" (then there is no Install button).
- **Modpacks** can't be added to a plugin server: their cards say "Installs as a new instance" (amber) and the button reads Set up, which opens InstanceWizard with the pack chosen.
- Install is the accent button; it opens InstallDialog. Cards and rows open MarketItemPage; an author name opens CreatorProfile.
- Phones: pills scroll, the hero drops its side list, shelves scroll sideways with cards at 72 %, filters move into a Filters sheet, result rows stack their stats under the text.
