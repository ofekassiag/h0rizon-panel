# Runbook: copy backups off this host — owner action #8

**Status:** **Not to be applied (owner decision 2026-11-11).** The owner doesn't want a hard-coded host backup
job: off-site storage is configured from the panel instead (classic admin → Storage → Backup Configurations, attached
to the node), and is left blank until the owner sets it up. This page stays as background on what is backed up where.

## What exists today [Verified: 2026-11-10]
- `h0-backup.timer` runs `/usr/local/sbin/h0-backup.sh` daily (~04:30 UTC): a Postgres dump of the panel
  (`pg_dump -Fc`) and a tarball of `compose.yml`, the Wings config and the Caddyfile, into `/srv/backups/calagopus`
  (root-only, 14 days kept; 1.3 MB on 2026-11-10). Source: `deploy/backup/h0-backup.sh`.
- **Everything is on the same disk as the panel and the game servers.** A lost disk or deleted VM loses the backups too.
- The config tarball contains **`APP_ENCRYPTION_KEY`** and the Wings token. Without the key, encrypted columns in the
  database dump (TOTP seeds, node tokens, database-host, backup-storage and OAuth credentials [Verified: `decrypt`
  calls in shared/src/models @ release-1.2.9]) can't be read, so it must be kept, but it must **never leave the host
  unencrypted**.
- Game-server files are not in this backup. They are covered by Calagopus server backups (Backups page; the
  "Backup every 6 h" schedule template), which Wings stores locally too unless a remote backup configuration is set.

## Recommendation
Use **restic** (encrypted before upload, deduplicated, with retention) to an S3-compatible bucket. On this Oracle
Cloud host, Oracle Object Storage (S3-compatible API) is the obvious choice. Backblaze B2 and Cloudflare R2 work the same way.

## Steps
1. Create a bucket and an access key limited to that bucket (provider console). Turn on bucket versioning or object
   lock if offered, so a compromised host can't wipe old snapshots.
2. Install restic: `sudo apt-get install restic`.
3. Store the secrets root-only (never in the repo):
   ```bash
   sudo install -d -m 700 /etc/h0-offsite
   sudo tee /etc/h0-offsite/env >/dev/null <<'ENV'
   RESTIC_REPOSITORY=s3:https://<endpoint>/<bucket>/h0rizon
   AWS_ACCESS_KEY_ID=<key id>
   AWS_SECRET_ACCESS_KEY=<secret>
   RESTIC_PASSWORD_FILE=/etc/h0-offsite/restic-password
   ENV
   sudo sh -c 'openssl rand -base64 48 > /etc/h0-offsite/restic-password'
   sudo chmod 600 /etc/h0-offsite/*
   ```
   **Copy the restic password somewhere safe off the host (a password manager).** Without it the snapshots can't be
   restored.
4. Initialise and take a first snapshot:
   ```bash
   sudo bash -c 'set -a; . /etc/h0-offsite/env; restic init && restic backup /srv/backups/calagopus'
   ```
5. Run it after each nightly dump: add to the end of `/usr/local/sbin/h0-backup.sh` (and keep the repo copy
   `deploy/backup/h0-backup.sh` in sync):
   ```bash
   if [ -r /etc/h0-offsite/env ]; then
     ( set -a; . /etc/h0-offsite/env; set +a
       restic backup --quiet /srv/backups/calagopus &&
       restic forget --quiet --prune --keep-daily 14 --keep-weekly 8 --keep-monthly 6 ) \
       || echo "h0-backup: offsite copy FAILED" >&2
   fi
   ```
6. Optional: game-server backups off-host. In the classic admin, add a remote (S3) backup configuration and assign
   it to the node or servers, so Calagopus server backups go to object storage instead of the local disk.

## Check
```bash
sudo bash -c 'set -a; . /etc/h0-offsite/env; restic snapshots && restic check'
journalctl -u h0-backup.service --since today --no-pager | tail
```
Do a test restore once: `restic restore latest --target /tmp/h0-restore-test`, then
`pg_restore --list /tmp/h0-restore-test/srv/backups/calagopus/db/<newest>.dump | head`, and delete the test folder.

## Rollback
Remove the block from the backup script. The bucket and snapshots can stay (they're encrypted) or be deleted in the
provider console.
