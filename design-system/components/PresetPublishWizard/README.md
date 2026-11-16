Publish a server preset to the marketplace: a live MarketCard preview on the left, the steps on the right (Details → Contents → Review → Submitted). Same header, body and footer as every other dialog.

**Built from:** Dialog header on `.rdlg-xl` (`acc` upload tile, title, subtitle, meta with the source instance, software and server), `.split` body (`.lp` preview with a MarketCard `.card.mk2`, `.rp` with Steps and the step content), `.fl` fields, Segmented for visibility, List rows with Switches and Required / Optional chips, `dl.sum` for review, `.rdlg-ft` with the step count.

**Consumer provides:** the source instance (software, version, detected plugins/mods, config files, worlds), the publisher's name, categories, and the submit handler. The preview updates as the person types.

- Details: name (3–48), one-line summary (≤120), category, visibility (Public / Unlisted), version (`1.0.0`).
- Contents: each detected item is a row with a switch and a Required / Optional chip; worlds are off by default and show their size; secrets (ops, whitelist, rcon fields) are always stripped and listed as such.
- Review: summary rows and a warn Alert that public presets are reviewed before they appear.
- Submitted: status chip "Pending review", one line, and a Done button.
