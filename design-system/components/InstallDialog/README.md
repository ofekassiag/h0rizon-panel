Install one marketplace item into a server or instance, with the compatibility verdict and required dependencies.

**Built from:** Dialog `.rdlg-sm` (header: the item's cover-art tile, title, version · type · source, a meta row with downloads, rating and author; footer with Enter / Esc hints), an "Install into" Select (server › instance), `.ban` compatibility banner (`ok` compatible, `warn` needs dependencies or update available, `bad` not compatible, each with an icon and words), List rows with checkboxes for dependencies.

**Consumer provides:** item, chosen version, target list, the `checkCompat` result with reasons, dependencies, and the install handler.

- Not compatible: the primary turns into the fix ("Use 2.3.0 instead" or "Create a Fabric instance for it").
- Flagged-malicious items never reach this dialog.
