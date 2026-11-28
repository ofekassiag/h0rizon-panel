# Fork patches: what H0rizon changes in upstream Calagopus

`upstream/` is Calagopus panel **release-1.2.9** (tag commit `550027d1613d0f2d7c8abc48dd7f768bfed05c71`, MIT), copied
with `git archive release-1.2.9` from the read-only checkout in `/home/ubuntu/h0rizon-dev/calagopus-panel`
(2026-11-21). The aim is **no edits to upstream code**: only the files below differ from the tag, and each one is
what the upstream extension CLI itself would write.

| File in `upstream/` | Change | Why | Upstream equivalent |
|---|---|---|---|
| `backend-extensions/com_ofekassiag_h0rizon/` | added | the H0rizon extension, compiled in: a copy of `extension/com_ofekassiag_h0rizon/` (v1.5.0 since 2026-11-24, v1.4.0 2026-11-23, v1.3.0 2026-11-22, v1.2.0 2026-11-21; v1.1.0 before, byte-identical to the old installed zip) | `panel-rs extensions add <zip>` unpacks it here |
| `backend-extensions/internal-list/Cargo.toml` | one dependency line for the extension | registers the crate | `extensions resync` (`shared/src/extensions/distr.rs:935-1061`) |
| `backend-extensions/internal-list/src/lib.rs` | one `ConstructedExtension` entry; its `version` and `description` read `com_ofekassiag_h0rizon::VERSION` / `DESCRIPTION` (`env!("CARGO_PKG_*")` in the crate) instead of literals, so bumping `Cargo.toml` is enough (2026-11-21; it showed 1.1.0 while 1.2.0 ran). If `extensions resync` ever regenerates this file, it writes literals again: put the constants back | registers the extension at start-up | same generator |
| `Cargo.lock` | the `com_ofekassiag_h0rizon` package entry (and its name in the list's dependencies) | `--locked` builds | written by cargo on the first resolve |

Done at image build time, not committed (`deploy/image/Dockerfile`):
- `frontend/dist` is the H0rizon app build (`web/dist`); the stock frontend is never built or shipped.
  `frontend/public/translations/*.json` are copied to `dist/translations/` because the backend's language list
  (`shared/src/lib.rs` `FRONTEND_LANGUAGES`, used to validate the language setting) is read from there.
- `database/extension-migrations/com_ofekassiag_h0rizon/` is a copy of the extension's `migrations/`, because
  extension migrations are embedded from that folder at compile time (`embedded-assets/src/lib.rs`).

Behaviour that differs from the live `calagopus/panel:1.2.9-heavy` image (intended):
- The image sets `OCI_CONTAINER=official` and runs `panel-rs` directly, with no heavy supervisor. The admin
  extension-management routes therefore answer 501 (`shared/src/lib.rs:188`), and the system overview and telemetry
  report the container type as `official`. Extensions are compiled in now: a new extension version means a new
  image, not an upload.
- Nothing is read from `/app/...`. The binary needs only `/var/lib/calagopus` (`shared/src/settings/mod.rs:818`)
  and the log directory, which are the two mounts the live compose already has.

The extension's source of truth is `extension/com_ofekassiag_h0rizon/`. To ship a new version, copy it in
(`rsync -a --delete --exclude target extension/com_ofekassiag_h0rizon/ upstream/backend-extensions/com_ofekassiag_h0rizon/`),
set the same version in the `com_ofekassiag_h0rizon` entry of `upstream/Cargo.lock` (the build is `--locked`),
commit, and deploy with `deploy/deploy-panel.sh`. Unit tests: in `upstream/`,
`SQLX_OFFLINE=true ~/.cargo/bin/cargo test --locked -j 2 -p com_ofekassiag_h0rizon`.
**Drift (found 2026-11-28):** since the modpack work (ATLauncher, `pack.rs`) and extension 1.7 (networking), the
compiled copy in `upstream/backend-extensions/` is ahead of `extension/com_ofekassiag_h0rizon/`. Until the two are
brought back together, edit the compiled copy and do **not** run the rsync above (it would delete that work).

## Upgrading to a newer Calagopus release
1. In the read-only checkout, fetch the new tag; `git diff release-1.2.9 <new-tag> --stat` to see what changed.
2. Apply that diff to `upstream/` (`git -C <checkout> diff release-1.2.9 <new-tag> | git apply --directory=upstream`),
   keep the rows above, and update the tag and commit at the top of this file.
3. Rebuild (`deploy/image/build.sh`), run `deploy/image/check.sh <image>`, then deploy as usual.
