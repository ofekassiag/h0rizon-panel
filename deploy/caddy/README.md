# Caddy: live config and rollback
- `Caddyfile.current`: copy of `/etc/caddy/Caddyfile` as deployed. Update this copy whenever the live file changes.
- **Live layout (since 2026-11-21, fork cutover, ADR 0009):**

  | Site | Serves |
  |---|---|
  | `panel.` | every path → the H0rizon panel on 127.0.0.1:8000 (the Calagopus 1.2.9 fork with the app built in). The backend sends the CSP on the app page; Caddy keeps HSTS, Referrer-Policy, COOP, Permissions-Policy, nosniff, the 128 MiB body limit, the CSRF Origin guard, and marks `/_h0/*` immutable. |
  | `old.` | 301 to the same path on panel. (nothing proxied: Wings' `remote` points at panel. since 2026-11-21; Wings config backup `/etc/calagopus-wings/config.yml.bak-20261121-151547`, Caddy backup `Caddyfile.bak-20261121-151639`). Delete this block once the old. DNS record is gone. |
  | `node.` | Wings |

## Deploy or roll back the panel (app and backend together)
```bash
/home/ubuntu/h0rizon-panel/deploy/deploy-panel.sh
/home/ubuntu/h0rizon-panel/deploy/rollback-panel.sh            # the image before the last deploy
```

## Emergency: back to the setup before the cutover
Static app files from `/srv/h0rizon-panel/current` (kept), stock UI on old., stock image:
```bash
sudo cp /etc/caddy/Caddyfile.bak-20261121-131220 /etc/caddy/Caddyfile
sudo systemctl reload caddy
/home/ubuntu/h0rizon-panel/deploy/rollback-panel.sh stock
```
Older: `Caddyfile.bak-20261115-211353` (the redirect version), `Caddyfile.bak-20261118-065922` (before the 2026-11-18
removal of the classic-path redirect).

## Verify after any change
```bash
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
curl -sI https://panel.ofekassiag.com/ | grep -i content-security-policy                     # the backend's CSP
curl -s -o /dev/null -w '%{http_code}\n' https://panel.ofekassiag.com/api/settings          # expect 200
curl -s -o /dev/null -w '%{http_code}\n' -X POST -H 'Origin: https://evil.example' https://panel.ofekassiag.com/api/auth/login   # expect 403
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' https://old.ofekassiag.com/server/abcd1234   # expect 301 to panel.
```
