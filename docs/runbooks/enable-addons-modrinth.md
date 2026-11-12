# Runbook: turn on Add-ons (Modrinth) — owner action #12

**Status:** Applied 2026-11-11 with the owner's approval (backup `/etc/caddy/Caddyfile.bak-20261111-193656`). [Verified: Add-ons shows real Modrinth results in a real browser]. It needs the owner's approval (CLAUDE.md rule 2).

The server **Add-ons** page (`frontend/src/features/addons/`) is already deployed. It stays in a "can't reach
Modrinth" state until the panel's Content-Security-Policy lets the browser call `https://api.modrinth.com`.
It needs no Calagopus, Wings or extension change.

## What changes
Only the `connect-src` directive of the `panel.ofekassiag.com` site in `/etc/caddy/Caddyfile`
(repo copy: `deploy/caddy/Caddyfile.current`, line with `Content-Security-Policy`):

```diff
- connect-src 'self' wss://panel.ofekassiag.com https://node.ofekassiag.com wss://node.ofekassiag.com;
+ connect-src 'self' wss://panel.ofekassiag.com https://node.ofekassiag.com wss://node.ofekassiag.com https://api.modrinth.com;
```

`img-src` already allows `https:`, so project icons load. Downloads don't go through the browser: Wings fetches
`https://cdn.modrinth.com/...` itself (`files/pull`), so `cdn.modrinth.com` does **not** need to be in the CSP.

## Steps
```bash
sudo cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.bak-$(date +%Y%m%d-%H%M%S)
sudo nano /etc/caddy/Caddyfile        # add https://api.modrinth.com to connect-src (panel. site only)
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
cp /etc/caddy/Caddyfile deploy/caddy/Caddyfile.current   # keep the repo copy in sync
```
Check: `curl -sI https://panel.ofekassiag.com/ | grep -i content-security-policy` shows `api.modrinth.com`.
Then open a server → Add-ons: the search box appears.

## Rollback
```bash
sudo cp /etc/caddy/Caddyfile.bak-<timestamp> /etc/caddy/Caddyfile && sudo systemctl reload caddy
```

## Security notes
- The browser contacts Modrinth directly, so Modrinth sees the visitor's IP and user agent. No panel cookies are sent:
  calls use `credentials: 'omit'`, and it's a different site anyway.
- What Wings is asked to download is restricted client-side to `https://cdn.modrinth.com` files with a safe
  file name and a SHA-512. After the download the SHA-512 is computed on the node (`files/fingerprint`) and the
  file is deleted on mismatch. Existing files are never overwritten.
- Wings can still pull any URL for someone holding `files.create` (that is core Calagopus behaviour); this
  change doesn't widen that.
