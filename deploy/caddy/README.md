# Caddy: live config and rollback
- `Caddyfile.current`: copy of `/etc/caddy/Caddyfile` as deployed. Update this copy whenever the live file changes.
- **Live layout (since 2026-11-15, v1 retired):**

  | Site | Serves |
  |---|---|
  | `panel.` | Calagopus API and the other Calagopus paths (`/api`, `/openapi.json`, `/assets`, `/avatars`, `/publicdata`, `/wings-proxy`); stock-only paths redirect to old. with their path; **everything else redirects to `https://old.ofekassiag.com/`** |
  | `old.` | stock Calagopus UI |
  | `node.` | Wings |

## Bring a web app back on panel. (REBUILD_PLAN M1, owner approval)
Replace the final `handle { redir … }` in the panel. block with a static-site block like the v1 one (kept in
`/etc/caddy/Caddyfile.bak-20261115-202405` and `/home/ubuntu/h0rizon-v1/deploy/caddy/Caddyfile.v1-last-live`):
root `/srv/h0rizon-panel/current`, the CSP, cache headers, `try_files {path} /index.html`, `file_server`.
Back up the live file first, `caddy validate`, reload, then sync `Caddyfile.current`.

## Undo the v1 retirement (emergency only)
```bash
sudo cp /etc/caddy/Caddyfile.bak-20261115-202405 /etc/caddy/Caddyfile
sudo systemctl reload caddy
```
That serves the last v1 release again from `/srv/h0rizon-panel/current`.

## Verify after any change
```bash
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' https://panel.ofekassiag.com/
curl -s -o /dev/null -w '%{http_code}\n' https://panel.ofekassiag.com/api/settings          # expect 200
curl -s -o /dev/null -w '%{http_code}\n' -X POST -H 'Origin: https://evil.example' https://panel.ofekassiag.com/api/auth/login   # expect 403
```
