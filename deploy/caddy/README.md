# Caddy: live config and rollback
- `Caddyfile.current`: copy of `/etc/caddy/Caddyfile` as deployed. Update this copy whenever the live file changes.
- **Live layout (since 2026-11-15, new app live, M1):**

  | Site | Serves |
  |---|---|
  | `panel.` | the new H0rizon app from `/srv/h0rizon-panel/current` + Calagopus paths (`/api`, `/openapi.json`, `/assets`, `/avatars`, `/publicdata`, `/wings-proxy`); classic `/auth/* /account/* /admin/* /server/*` links are answered by H0rizon (since 2026-11-18); only `/oobe` redirects to old. |
  | `old.` | stock Calagopus UI |
  | `node.` | Wings |

## Deploy or roll back the app (seconds, no Caddy reload)
```bash
/home/ubuntu/h0rizon-panel/deploy/deploy-frontend.sh
/home/ubuntu/h0rizon-panel/deploy/rollback-frontend.sh            # previous release
```

## Emergency: send panel. back to the classic panel
```bash
sudo cp /etc/caddy/Caddyfile.bak-20261115-211353 /etc/caddy/Caddyfile   # the redirect version
# undo only the 2026-11-18 removal of the classic-path redirect:
# sudo cp /etc/caddy/Caddyfile.bak-20261118-065922 /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

## Verify after any change
```bash
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' https://panel.ofekassiag.com/
curl -s -o /dev/null -w '%{http_code}\n' https://panel.ofekassiag.com/api/settings          # expect 200
curl -s -o /dev/null -w '%{http_code}\n' -X POST -H 'Origin: https://evil.example' https://panel.ofekassiag.com/api/auth/login   # expect 403
```
