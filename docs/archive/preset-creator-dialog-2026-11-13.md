# Plan: preset creator dialog redesign (2026-11-13)

Owner request: make the "Save as preset" dialog (`frontend/src/features/market/presets/SavePresetDialog.tsx`) more
interesting, inspired by three references:

1. **Step list** (the "2-step verification" modal): a header bar (icon, title, close X) under a divider. Numbered
   step rows split by dividers, each with a bold title, a muted description and an inline control or action on the
   right. A tinted tips panel at the bottom with an icon and bullets.
2. **Hero and segments** (the "approve on your device" modal): a gradient hero banner at the top, a big title, a
   full-width segmented control, and content in an inset card.
3. **Media split** (the "'80s flashback" modal): a large preview on the left; title, description, options and the
   primary action on the right.

## Concept: "preset creator" = live preview on the left, steps on the right

Desktop size is about 920 px wide and at most 88dvh tall. The layout has two panes, as in reference 3.

### Left pane: live preview (references 2 and 3)
- **Hero banner**
  - A tall rounded block with a `--hero-a` → `--hero-b` gradient (tokens already exist). On top of it sits a
    "preview card" of the preset as it will look in the marketplace.
  - The card shows: the name (or "Untitled preset"), the summary (or a muted placeholder), and a software + version
    chip.
  - It also shows a kind badge ("Server preset" / "Starter bundle") and a visibility badge with an icon:
    `lock` Only me, `globe` Everyone, `copy` Link.
  - It updates live as the user types.
- **Contents**, under the hero, in an inset card (reference 2):
  - Before reading: a friendly empty state with an icon and "Read an instance to see what goes in". Skeleton rows
    hint at the content.
  - After reading, three compact groups with counts:
    - **Plugins & mods**: up to 6 titles, then "+N more"
    - **Settings**: property keys as chips
    - **Files**: paths in mono
  - "Not included" (unmatched) is a muted line with a tooltip/title listing the paths.
- On phones (≤ 640 px) the left pane stacks on top: a short hero, about 140 px, with the preview card. The contents
  card goes below the steps.

### Right pane: step list (reference 1)
- **Header bar:** a `store` icon in a small tinted circle, then "Create a preset" (`DialogTitle`), then the X.
  A divider is under it. Don't repeat the long description; it moves into the tips panel.
- **Step rows**, each in its own row split by `border-top: 1px solid var(--line)`.
  - On the left of each row is a **step badge**: a circle showing the number. It becomes a `check` when that step is
    done (ok tint) and a muted number when it's locked.
  - Each row has a bold title, a muted one-line description, and its control.
  1. **Pick the instance**: the `TargetPicker` (label "From").
  2. **Choose what goes in**:
     - a switch-style toggle row "Gameplay settings" (server.properties, never ports, RCON or passwords), keeping
       `input type=checkbox` semantics;
     - a **chip input** for config files: a text field plus an Add button (or Enter); each path becomes a removable
       chip; max 20; same validation as today; keep the textarea's paste behaviour by splitting on newlines.
     - The **"Read the instance"** button is right-aligned in this row, like reference 1's Verify. It shows
       "Reading…" while busy and "Read again" after a read.
  3. **Describe it** (locked until read: dimmed, `aria-disabled`, fields disabled, with "Read the instance first"):
     - Name and One-line summary inputs (keep these exact labels).
     - **Who can use it** becomes a full-width segmented control (reference 2), with three options:
       Only me / Anyone with the link / Everyone (reviewed).
     - **Kind** becomes a segmented control: Server preset / Starter bundle.
     - Tags become a chip input (lowercase, `^[a-z0-9-]{2,24}$`, max 8).
     - "Add a longer description" is a disclosure (`details`/`summary`) holding the markdown textarea.
- **Tips panel** (reference 1, bottom): a tinted box (`--w1` background, rounded) with a `shield` icon and the title
  "Before you share", plus bullets:
  - Worlds, player data and files you uploaded yourself are never included.
  - Passwords and keys in config files are flagged and must be removed.
  - Public presets are checked by a moderator first.

  When secrets were found the panel switches to a **warning** state: `--warn`/`--bad` tint, `role="alert"`, and the
  list of `path:line hint` items with the existing "edit the file, then read again" advice. Save stays disabled.

### Footer
Keep the `RichDialog` divider footer, right-aligned:
- **Cancel** (outline).
- The primary button: **Save**, or "Save and submit for review" when visibility is public. It stays disabled until
  read, name and summary are set, and there are no secrets.

On the left of the footer, a muted progress hint such as "Step 2 of 3".

## Implementation notes
- **`RichDialog` (`components/ui/RichDialog.tsx`):** extend it, don't fork.
  - Add an optional `icon?: IconName`, shown in a tinted circle before the title.
  - Add `size: 'xl'` (about 920 px).
  - Add `bodyClassName?: string`, so the creator can make the body a two-column grid with no padding.
  - Add `footerStart?: ReactNode`, a left-aligned area in the footer.
  - Existing callers must look unchanged.
- **New CSS** goes in `styles/panel.css`, prefixed `.pc-` (preset creator):
  - Use tokens only: `--hero-a`, `--hero-b`, `--surf`, `--card`, `--w1`/`--w2`/`--w3`, `--line`, `--text`,
    `--mute`, `--ok`, `--warn`, `--bad`, `--accent`, `--radius-*`, `--space-*`.
  - Dark and light themes both have to work.
  - Respect `prefers-reduced-motion` for any transition.
- **Components:** keep everything in `SavePresetDialog.tsx`. Small sub-components are fine (`StepRow`, `ChipInput`,
  `Segmented`, `PreviewCard`, `ContentsCard`, `TipsPanel`). `MetaFields` is still used by Edit preset in
  `PublishPage.tsx`: leave its API working, or move Edit preset to the same segmented controls if that's simple.
- **Accessibility:**
  - The segmented controls are `role="radiogroup"` with `role="radio"` and `aria-checked` buttons, plus arrow-key
    support.
  - Chips have remove buttons with `aria-label="Remove <path>"`.
  - The step badges are `aria-hidden`, and the step titles are `h3`.
  - Locked step 3 uses `aria-disabled` on the group and `disabled` on its inputs.
- **Rules:**
  - DS `Select` only, never a native `<select>`.
  - No `dangerouslySetInnerHTML`.
  - Biome must be clean.
  - No new npm packages.
  - Behaviour and API calls are unchanged: `capturePreset`, `createPreset`, `submitPreset` when public, the
    `onSaved(slug)` navigation, and secret detection that merges server `secrets` and `findSecrets`.
- **Tests:**
  - Keep `pages.test.tsx › saves an instance as a preset from a dialog` passing. It uses the button "Save as preset",
    the button "Read the instance", the label "One-line summary" and the button "Save".
  - Add tests for:
    - the chip input (add, remove, the 20 limit);
    - the locked step 3 before reading;
    - a public save calling submit;
    - the secrets warning disabling Save.
- **Visual check:**
  - `cd frontend && npm run build`, then `cd tools/visual && LD_LIBRARY_PATH="$PWD/.cache/debs/root/usr/lib/aarch64-linux-gnu" node local.mjs <outdir>`.
  - The shot `market-save-dialog` already opens the dialog. Add a shot after "Read the instance" (mock
    `…/presets/capture` in `local.mjs`), and one with a secret.
  - Look at the PNGs for dark and light at 1440 and 390 px. The check passes when axe is clean, there are no console
    errors and there is no horizontal overflow.
