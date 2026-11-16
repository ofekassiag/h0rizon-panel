Marketplace moderation: a **queue page** in the admin shell, and a **review dialog** you move through with the keyboard.

**Queue page** (Admin › Marketplace › Moderation, in the AdminSidebar shell) → `.mq`:
- `.ahd` header: title, meta (waiting, oldest), outline Rules and the one white **Start reviewing** (opens the dialog on the oldest item).
- `.mq-k` four figures: Waiting, Reports open, Decided this week, Average wait (with the goal).
- `.tline` tabs with counts (Queue, Reports, Flagged, Decided) and Find.
- `.acard.atb.mq-t` table: the item (gradient tile, name, version change, kind), the publisher with their record ("3 presets · 0 rejected", "First item", "trusted"), submitted, **signals** as `.atag`s (reports, added plugins, New publisher, Unknown jar, Asks for op, Checks passed), a status chip, and Review (white on the selected row).

**Review dialog** (Dialog `.rdlg-xl` → `.mrv`):
- Left: the MarketCard **as it will look**, the screenshots, **Automatic checks** (`.mrv-ck`: secrets stripped, jars match known releases, world size, test start; each with a check / ? / x icon and the detail in words), and **What changed** since the last version (`.mrv-df` chips: + added, − removed, ↻ updated, edited configs).
- Right: the **publisher** card (avatar, joined, 2FA, items / approved / rejected, a ⋯ menu where Ban publisher lives), reports as an Alert, **Decision** radio cards (Approve, Approve with a warning, Hide, Reject; each says what happens), and the note to the publisher with **quick reasons** as chips.
- Footer: position ("1 of 7") and keys (J next, K previous, A approve), outline **Skip** and the white primary that follows the decision ("Approve and next", "Reject and next").

**Consumer provides:** the queue with signals, each item's files and diff, check results, publisher history, reports, and the decision handler.

- Moderation values: pending · approved · rejected · hidden; flags: warning · malicious (malicious disables Install for everyone).
- Warning, Hide and Reject need a note; the publisher sees it.
- Status is never colour alone: checks and decisions pair an icon with words.
- Phone: the table keeps the item and Review; the dialog stacks the right column under the left.
