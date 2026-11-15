# Security findings (discovery, 2026-11-09)
All of these are owner decisions. Nothing has been changed.

| # | Finding | Risk | Recommendation |
|---|---|---|---|
| S1 | MariaDB on 0.0.0.0:3306, ufw allows 3306 | Remote brute-force on a leftover DB | Bind to 127.0.0.1 or remove mariadb; `ufw delete allow 3306` |
| S2 | ufw allows 8080/8443 but nothing public listens | Low today, a future footgun | Remove the rules |
| S3 | No automated backups of the DB, `APP_ENCRYPTION_KEY` and volumes | Data loss | Add `compose.with-db-backups.yml` (postgres-backup-local), a Wings backup schedule, and an off-host copy; store the key separately |
| S4 | Registration enabled plus planned self-serve creation | Resource abuse | Quotas, captcha, email verification, default quota 0 for new users |
| S5 | SFTP password auth and shell enabled | Credential stuffing | Consider key-only access, and rate limits (built in) |
| S6 | Leftover php-fpm, certbot, `~/pelican`, `/root/panel.tar.gz` | Attack surface, confusion | Remove after confirming they are unused |
| S7 | `text/plain` `files/write` + SameSite=Lax across sibling subdomains | A compromised `*.ofekassiag.com` sibling could CSRF file writes | Keep every subdomain trusted; add an Origin check at Caddy for state-changing `/api` requests on panel. |
| S8 | The DATABASE_URL password was printed once in a discovery tool output (local session only) | Low, local only | Optionally rotate the Postgres password |

## Status re-check (2026-11-11, read-only: `ss -ltn`, `ufw status`, `systemctl`, `dpkg -l`)
| # | Status | Evidence / next step |
|---|---|---|
| S1 | **Fixed** | MariaDB listens on `127.0.0.1:3306` only and ufw has no 3306 rule. Still installed and running for nothing (Pelican leftover): remove with S6. |
| S2 | **Fixed** | ufw allows only 22, 80, 443, 2022. |
| S3 | **Partly fixed** | Nightly DB + config backups since 2026-11-09 (`h0-backup.timer`). Off-host copies still missing: `docs/runbooks/offsite-backups.md` (owner action #8). |
| S4 | **Open** | Registration is on, captcha `none`, email verification not required; H0rizon now also offers sign-up natively. No self-serve server creation exists yet, so new accounts can only be invited to servers. Owner decision: turn on email verification and/or a captcha (H0rizon then sends sign-ups to old.). |
| S5 | **Open** | Wings `disable_password_auth: false`. Runbook part B: `docs/runbooks/remove-certbot-sftp-keys.md`. |
| S6 | **Partly open** | php8.3-fpm installed but inactive; `mariadb-server` running (localhost); certbot timer active and failing (unused); `~/pelican` and `/root/panel.tar.gz` (3.2 MB, 2026-10-03) still present. Certbot: runbook part A. The rest: back up then `apt-get purge mariadb-server php8.3-fpm` and remove the two leftovers, once confirmed unused. |
| S7 | Unchanged | Mitigation still valid; no sibling sites besides panel., old., node. |
| S8 | **Open** | `docs/runbooks/rotate-postgres-password.md` (owner action #7). |
| S9 (new) | Low | `rpcbind` listens on `0.0.0.0:111`/`[::]:111`; ufw blocks it. Not needed on this host: `sudo systemctl disable --now rpcbind.socket rpcbind`. |
| S10 (frontend) | **Clean** (2026-11-11) | Sink scan of the v1 `frontend/src` (retired; redo for the new app): no `innerHTML`/`eval`/`new Function`/`insertAdjacentHTML` except `Icon` (static built-in SVG table). Link `href`s from data are fixed-scheme (`sftp://…`) or pass `safeHref` (http(s)/mailto only, announcements). External links use `noopener noreferrer`. CSP blocks inline scripts, `data:` fonts and `blob:` images anyway. |
