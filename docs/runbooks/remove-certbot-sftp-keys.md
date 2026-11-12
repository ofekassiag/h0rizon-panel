# Runbook: remove leftover certbot; optionally SFTP key-only — owner action #9

**Status:** Part A (certbot) applied 2026-11-11 with the owner's approval; rpcbind was disabled too [Verified]. Part B (SFTP key-only) **skipped**: the only user has no SSH key yet, so it would lock the owner out of SFTP. Add a key in Account → SSH keys first. Root on the host; part B changes the Wings config.

## A. Leftover certbot (from the old Pelican setup)

### Facts [Verified: 2026-11-10]
- `certbot.timer` is still active, and `certbot.service` fails at each run:
  - `node.ofekassiag.com` and `ofekassiag.com` (standalone authenticator): *Could not bind TCP port 80*. Caddy owns :80.
  - `panel.ofekassiag.com` (nginx authenticator): *The requested nginx plugin does not appear to be installed*. That
    certificate expired on 2026-10-07.
- Nothing uses these certificates: Wings has `api.ssl.enabled: false`, nginx and apache are inactive, and no Caddy,
  nginx, apache or Wings config references `/etc/letsencrypt`. **Caddy issues and renews its own certificates** for
  panel., old. and node.
- No renewal hooks exist (`/etc/letsencrypt/renewal-hooks/*` are empty), so certbot never stops Caddy. Today it's
  noise (failed units, log lines) and an unused package, not an outage risk.

### Steps
```bash
sudo systemctl disable --now certbot.timer
sudo cp -a /etc/letsencrypt /root/letsencrypt.bak-$(date +%Y%m%d)    # keep a copy for a while
sudo apt-get purge certbot python3-certbot
sudo apt-get autoremove --purge
```
Optional after a few weeks: `sudo rm -rf /etc/letsencrypt /root/letsencrypt.bak-*`.

### Check
`systemctl list-timers | grep certbot` prints nothing. `curl -sI https://panel.ofekassiag.com | head -1` gives
`HTTP/2 200`. Check old. and node. the same way: Caddy is untouched.

### Rollback
`sudo apt-get install certbot`, then restore `/etc/letsencrypt` from the copy. Nothing depends on it.

## B. SFTP key-only (optional decision)

### Facts
- Wings SFTP (port 2022) currently accepts passwords: `system.sftp.disable_password_auth: false`, with
  `authentication_password_attempts: 3` [Verified: Wings config, 2026-11-10].
- The SFTP password is the user's panel password. Key-only stops password guessing against :2022 entirely.
- Users then need an SSH key in their account (H0rizon `/me?tab=ssh`, which also imports from GitHub or GitLab).
  Accounts with password login turned off already can't use SFTP passwords. H0rizon's Settings page explains this.

### Steps
1. Tell users first and make sure every account that uses SFTP has a key.
2. Back up and edit:
   ```bash
   sudo cp /etc/calagopus-wings/config.yml /etc/calagopus-wings/config.yml.bak-$(date +%Y%m%d-%H%M%S)
   sudo nano /etc/calagopus-wings/config.yml     # system.sftp.disable_password_auth: true
   sudo systemctl restart wings
   ```
   [Unverified] Whether restarting Wings interrupts running game servers. Calagopus Wings normally leaves the
   containers running, but do it at a quiet time.
3. Check: an SFTP client with a key connects. A password login is refused.

### Rollback
Restore the config backup and `sudo systemctl restart wings`.
