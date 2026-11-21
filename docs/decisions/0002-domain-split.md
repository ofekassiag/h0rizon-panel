# ADR 0002: Stock UI on old.ofekassiag.com, new UI on panel.ofekassiag.com
Status: Accepted · Date: 2026-11-09 · **Superseded in part by [ADR 0009](0009-fork.md) (2026-11-21): H0rizon is now a fork of the Calagopus panel, with the app built in.**

## Context
- The stock UI is served at panel.ofekassiag.com today.
- The owner wants panel.ofekassiag.com for the new UI and old.ofekassiag.com for the existing one.
- Calagopus supports `app.url` plus `app.additional_urls`, resolved per request (`url_for_host`). [Verified: shared/src/settings/app.rs]
- Wings `remote` is a single URL, `https://panel.ofekassiag.com`.

## Decision
1. Add a Caddy site `old.ofekassiag.com` that proxies everything to :8000.
2. Add `https://old.ofekassiag.com` to Additional URLs.
3. Add it to Wings `allowed_origins`.
4. Keep `app.url = https://panel.ofekassiag.com` and keep Wings `remote` pointed at panel.ofekassiag.com. Its `/api/remote/*` stays proxied there.

## Consequences
- Sessions are per host, so users log in separately on each domain.
- Emails and OAuth callbacks use the primary URL. The SPA must therefore implement Calagopus' link paths (password reset, email verification), or the owner has to temporarily make old. the primary URL until it does.

## Rollback
Remove the old. site and the Additional URL. Nothing else depends on them.
