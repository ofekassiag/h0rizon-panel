Files › Browse: the server's files, laid out like MarketBrowse.

**Built from:** the Files header (Basic / Advanced, New folder, New file, the white **Upload**) and underline tabs → the path strip in Monocraft with Copy, Filter this folder, Refresh → the table (checkbox, folder icon or a type badge in Monocraft tinted by type, name, size and modified in Monocraft, **By** with a pixel head or the server, More; selected rows tinted) with a footer of counts and the sort → the drop zone → the floating selection bar (count in Monocraft, Download, Compress, Move, Delete in red). Side: **Storage** (one bar in neutral shades, never status colours, and a legend), **Quick access**, **Recent changes**, **SFTP** (host and username in Monocraft with Copy, Connect over SFTP).

**Look (D-048, 2026-11-30):** the Marketplace look (MarketplaceHome, MarketBrowse, MarketItemPage, MarketCreator, MarketJarStack) and the admin Create server wizard (AdminCreateServer): near-black page, hairline `w2` boxes with 12px corners, numbers, ids, versions and section kickers in **Monocraft**, pixel mosaics and pixel identicons (seeded by name, as the Marketplace draws them), software as their real jar logos, white primary buttons, tinted chips (`ok`, `wn`, `no`, `in`), kind pills with Monocraft counts, and section heads as a title plus a muted line.

**Consumer provides:** the listing (with who changed each file last), sort, selection, storage by kind, quick-access paths, recent file events, SFTP details, and handlers for open, rename, move, archive, delete and upload.

- Folders first. Double-click or Enter opens; text files open in Advanced or the Rename / edit Dialogs.
- Delete moves to the trash for 7 days and confirms with a Dialog naming the count.
- Switching to Advanced keeps the folder and selection.
- Under 1280px the side column moves under the listing. Phones: no Advanced switch (Advanced is desktop only), no drop zone and no Refresh (pull to refresh); the table keeps Name and ⋯; New folder and New file become icon buttons; the selection bar sits above the bottom bar with icons only.

**Source:** built by `tools/ds-site/server-pages.mjs` from `tools/ds-site/server/` (D-048); styles in `components/server.css` (every class prefixed `h0sv-`, so nothing collides with `bundle.css`), loaded for cards that say `css="server"`. Change the sources and build again; don't edit the preview by hand. The live app does not match this yet: building it is a separate task (see docs/DESIGN_GAPS.md).
