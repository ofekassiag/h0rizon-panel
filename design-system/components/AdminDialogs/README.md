The admin dialog templates that the panel didn't have yet. All use the Dialog parts (icon tile header, ringed groups, divider footer with keyboard hints).

- **Picker (D3):** choose a user, node, egg, mount, device or preset. SearchPill, then `.pick-r` rows (avatar or icon, name, subtitle, meta, radio or Checkbox), a selection count in the footer.
- **Secret, reveal once (D6):** a node token or API key shown one time in a CodeBlock with Copy, a warn Alert, and an "I've saved it" Checkbox that enables Done. Entering a secret (SMTP password, OAuth secret, CurseForge key) uses a masked `.inp` and "Stored encrypted and never shown again".
- **Import (D7):** `.rtabs` Upload / Paste, `.trdrop` drop zone, then a preview `dl.sum` of what will be created and a warn Alert for conflicts.
- **Progress tray (D8):** `.tray` glass panel for bulk work (mass transfer, egg sync): title and count, minimise and close, an `accent` overall bar, and per-item rows with a Spinner, a check or an x and a reason. Minimised, it sits in the bottom-right corner over every admin page.
- **Typed confirm (D5)** is the Dialog's delete example; **Confirm (D4)** is its Stop example.
