# Caddy: live config and rollback
- `Caddyfile.current`: copy of `/etc/caddy/Caddyfile` as deployed. Update this copy whenever the live file changes.
- **Live layout:**

  | Site | Serves |
  |---|---|
  | `panel.` | SPA from `/srv/h0rizon-panel/current` + Calagopus API proxy |
  | `old.` | stock Calagopus UI |
  | `node.` | Wings |

## Deploy or roll back the SPA (seconds, no Caddy reload needed)
```bash
/home/ubuntu/h0rizon-panel/deploy/deploy-frontend.sh
/home/ubuntu/h0rizon-panel/deploy/rollback-frontend.sh            # previous release
/home/ubuntu/h0rizon-panel/deploy/rollback-frontend.sh <release>  # specific one (ls /srv/h0rizon-panel/releases)
```

## Full rollback to the stock UI on panel. (undo the cutover)
```bash
sudo cp /srv/backups/config-20261109-171558/Caddyfile.before-cutover-* /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

## Verify after any change
```bash
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
curl -sI https://panel.ofekassiag.com/ | grep -i content-security
curl -s -o /dev/null -w '%{http_code}\n' -X POST -H 'Origin: https://evil.example' https://panel.ofekassiag.com/api/auth/login   # expect 403
```
