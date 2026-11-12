# Runbook: compress the H0rizon app files — owner action #14

**Status:** Applied 2026-11-11 (owner approval; backup `/etc/caddy/Caddyfile.bak-20261111-193438`). [Verified: entry script served `content-encoding: zstd`, 112 KB; COOP header live]. Correction: `/api` responses were already compressed by Calagopus itself, so the "API stays uncompressed" note below no longer describes the live state.

## Why [Verified: 2026-11-11]
The `panel.ofekassiag.com` site block has no `encode` directive, so the browser downloads the app uncompressed.
The entry script alone is **349,812 bytes** on the wire; gzipped it's about 105 KB (`gzip -c | wc -c` on the
deployed file), and the CSS and lazy page chunks compress just as well. Phones on mobile data see the difference
on every first load and after each deploy.

## Change
Only inside the **H0rizon SPA** `handle` (static files). API responses (`/api/*`) stay uncompressed on purpose: they
carry session-bound data, and compressing them adds a BREACH-style side channel for no real gain.

```diff
     # H0rizon SPA
     handle {
         root * /srv/h0rizon-panel/current
+        encode zstd gzip
         header {
             X-Frame-Options "DENY"
         }
```

## Steps
```bash
sudo cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.bak-$(date +%Y%m%d-%H%M%S)
sudo nano /etc/caddy/Caddyfile                 # add the encode line in the panel. SPA handle
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
cp /etc/caddy/Caddyfile /home/ubuntu/h0rizon-panel/deploy/caddy/Caddyfile.current   # keep the repo copy in sync
```

## Check
```bash
E=$(curl -s https://panel.ofekassiag.com/ | grep -o '/_h0/index-[A-Za-z0-9_-]*\.js' | head -1)
curl -sI -H 'Accept-Encoding: gzip' "https://panel.ofekassiag.com$E" | grep -i content-encoding   # gzip
curl -s -o /dev/null -w '%{size_download}\n' -H 'Accept-Encoding: gzip' "https://panel.ofekassiag.com$E"  # ~105000
curl -sI https://panel.ofekassiag.com/api/settings | grep -i content-encoding                       # nothing
```
Then open the panel: it should look and work the same.

## Rollback
`sudo cp /etc/caddy/Caddyfile.bak-<ts> /etc/caddy/Caddyfile && sudo systemctl reload caddy`.

## Optional later
Pre-compressed files (`file_server { precompressed zstd gzip }` with `.zst`/`.gz` written by the build) would save
Caddy the per-request CPU. Not worth it at this traffic level.

## Optional, same edit: one more security header
The panel. site already sends a strong CSP (`default-src 'self'`, `frame-ancestors 'none'`, `base-uri`,
`form-action`, `object-src 'none'`), HSTS, nosniff, `X-Frame-Options`, Permissions-Policy and Referrer-Policy
[Verified: `curl -sI`, 2026-11-11]. The one useful header missing is **Cross-Origin-Opener-Policy**, which cuts the
`window.opener` link to any cross-site window (a defence against tab-nabbing and cross-site leaks):
```diff
     header {
         Referrer-Policy           "same-origin"
+        Cross-Origin-Opener-Policy "same-origin"
```
H0rizon's pop-out console is same-origin, so it keeps working. External links already use `noopener`.
Check: `curl -sI https://panel.ofekassiag.com | grep -i cross-origin-opener`. Then open a server's
**Pop out** console once.
