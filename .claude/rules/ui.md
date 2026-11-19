---
paths:
  - "web/**"
  - "packages/ds/**"
  - "tools/visual/**"
---
# UI rules (owner, 2026-11-16)
- The design system in `design-system/` wins over every other UI source (D-022, D-026). Never edit it.
- Check [docs/DESIGN_SYSTEM_CATALOG.md](../../docs/DESIGN_SYSTEM_CATALOG.md) before building any UI: reuse what exists.
- Screens match their preview **one-to-one**, including what the preview's script draws (D-027). Compare with
  `node tools/visual/ref.mjs`. Everything left out goes in `docs/DESIGN_GAPS.md` with the reason.
- Apply **common sense** while copying: fix obvious preview flaws (an off-centre icon is centred) and list them
  under "Deliberate fixes" in DESIGN_GAPS.
- Use **motion**: sliding indicators on tabs, segmented controls and nav bars, gentle content transitions. Always
  honour `prefers-reduced-motion`.
- Pick-and-do flows are dialogs; browsing is pages.
- The public **Status, Terms and Privacy** pages must exist and stay accurate.
