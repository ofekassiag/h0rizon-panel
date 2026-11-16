# Project Overview: H0rizon Panel

## Vision
H0rizon Panel is a polished, OLED-dark game-server hosting panel, Minecraft first. It is **one product** built on
the Calagopus API and one extension, not a second hosting system. Its look and behaviour come from the design system
artifact (D-022).

## Scope
One new web app that does everything the stock Calagopus UI does (user and admin side) plus the H0rizon features
(instances, Minecraft pages, marketplace, self-serve, health, notifications…), then the same app as a Tauri desktop
app, then remote and user-owned local nodes. Full list and order: [REBUILD_PLAN.md](../REBUILD_PLAN.md).

**Non-goals:** replacing Calagopus or Wings, a separate backend service, a second user or permission system,
billing, changing core Calagopus tables or source.

## Architecture at a glance
```mermaid
flowchart LR
  B[Browser] -->|https| C[Caddy]
  C -->|panel. /api/*| P[Calagopus Panel :8000<br/>+ extension com.ofekassiag.h0rizon v0.9]
  C -->|panel. other paths| R[new H0rizon app, static files<br/>unbuilt pages hand off to old.]
  C -->|old. *| P
  C -->|node.ofekassiag.com| W[Wings :8080]
  P --> DB[(Postgres)]
  P --> V[(Valkey)]
  P <--> W
  W --> D[Docker game containers]
```
Since M1 (2026-11-15) panel. serves the new app as static files, same origin as `/api`.

## Phases
| Phase | What | State |
|---|---|---|
| v1 (2026-11-09 → 2026-11-15) | first H0rizon SPA | **retired** 2026-11-15; code in `/home/ubuntu/h0rizon-v1/` |
| Backend | extension v0.1 → v0.9 | installed (v0.9) |
| 1 Web | new app, milestones M0–M11 | M0–M1 done and live, M2 built, M3 next |
| 2 Desktop | Tauri v2 app (D-M1…D-M4) | planned |
| 3 Nodes | remote node onboarding; user-owned Windows nodes (N-M1…N-M5) | planned, local nodes later |

## Key documents
- [REBUILD_PLAN.md](../REBUILD_PLAN.md): the plan
- [HOW_IT_WORKS.md](HOW_IT_WORKS.md): how the system works
- [STATUS.md](STATUS.md): one-page status for the owner
- [FEATURES.md](FEATURES.md): what the new app does
- [PITFALLS.md](PITFALLS.md): lessons learned
- [SOURCE_OF_TRUTH.md](SOURCE_OF_TRUTH.md): facts and decisions
- [decisions/](decisions/): ADRs · [runbooks/](runbooks/): owner procedures · [CHANGELOG.md](CHANGELOG.md)

## Glossary
See [SOURCE_OF_TRUTH.md §5](SOURCE_OF_TRUTH.md#5-glossary).
