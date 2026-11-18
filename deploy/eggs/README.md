# Eggs

## h0rizon-minecraft — "H0rizon Minecraft (multi-instance)"
Several Minecraft installations in one server, one running at a time, managed from H0rizon → **Instances**.
Design: [ADR 0007](../../docs/decisions/0007-instances-on-core-files.md). Contract: header of `install.sh` and
the web app (v1: `h0rizon-v1/frontend/src/features/instances/model.ts`).

- `install.sh` — installation script (ash, `ghcr.io/ptero-eggs/installers:alpine`). Edit this, then run
  `python3 build.py` to regenerate `egg-h0rizon-minecraft.json` (Calagopus `ExportedNestEgg`).
- Tested 2026-11-12 in throwaway containers (not on Wings): Paper 1.21.4 build 232 installed with sha256 checked
  and Java 21 detected; a rerun with nothing queued is a no-op; the launcher refuses a missing/invalid active
  instance and a too-old Java, and starts the server in the instance folder up to the EULA check.
  2026-11-12, same way: Vanilla 26.3 (sha1, Java 25), Purpur 1.21.4 build 2416 (md5, Java 21) and Fabric 1.20.1
  loader 0.20.1 (Java 17) installed, queue file removed each time.
  Files are written as root by the installer; Wings chowns the server folder on the next start
  (`check_permissions_on_boot: true` on this node; wings server/mod.rs), as for every egg.
  [Unverified on Wings: needs the egg imported.]

### Owner steps (classic admin, old.ofekassiag.com) — not done yet
1. **Nests → (pick or create a nest, e.g. "Minecraft") → Eggs → Import**, upload `egg-h0rizon-minecraft.json`.
2. Create a **new** server with that egg (recommended for a first try; H0rizon's Create server preselects it). Move
   an existing server with H0rizon Admin › Servers › **Move to H0rizon** (backup, files into `instances/main/`, egg
   switch, non-truncating reinstall; **Move back** undoes it), not by changing its egg by hand: a bare egg switch
   leaves its files at the root, where the launcher doesn't look. The panel never moves `a4ed0a21` (Halevi).
3. On panel.ofekassiag.com open the server → **Instances** → **New instance**.
4. Never use **Reinstall with "delete all files"** or a **clean restore** on these servers in the classic UI: it
   wipes every instance. H0rizon (panel.) never offers either on instance servers; its Settings → Reinstall
   reinstalls the active instance instead.

Rollback: switch the server back to its old egg; nothing is deleted.
