---
paths:
  - "extension/**"
---
# Extension rules (`com.ofekassiag.h0rizon`)
- Start at [extension/README.md](../../extension/README.md). Add extension code only when Calagopus core can't do
  it (hard rule 6). H0rizon is a fork: don't change Calagopus core files in `upstream/` unless there is no other
  way, and list each change in `docs/FORK_PATCHES.md`. The compiled-in copy is `upstream/backend-extensions/`.
- Verify every trait, type and field against the `release-1.2.9` source in `/home/ubuntu/h0rizon-dev/`. Don't
  write from memory (hard rule 5). Crate versions match core.
- Naming: tables `h0_*`, routes `/h0rizon`, permissions `h0rizon.*`.
- `cargo check` is fine. **Building and installing the extension restarts the panel**: only with the owner's
  explicit approval in this conversation (hard rule 2). See `docs/runbooks/heavy-image-and-extension.md`.
- Any reinstall of a multi-instance server uses `truncate_directory: false` (hard rule 7).
- After an extension change, run the `reviewer` agent before committing.
