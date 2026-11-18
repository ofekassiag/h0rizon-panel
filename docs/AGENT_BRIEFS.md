# Agent briefs for plan.md

Paste one brief into a new Claude Code session in `/home/ubuntu/h0rizon-panel` (desktop app → New session, its own
worktree). The model is in brackets. **Start A first.** B–F can run beside it. G and H wait until A's branch is merged,
because they touch the same files. Section 6 (Hebrew, desktop, nodes) is planned with the owner first.

Every brief adds the same rules:
> Read `CLAUDE.md` and `plan.md` first. Hard rules: never touch the server Halevi (`a4ed0a21…`); never edit Calagopus,
> Wings, Caddy or Docker config, or install the extension, without the owner's OK in your session; never print secrets;
> verify every Calagopus endpoint against `curl -s http://127.0.0.1:8000/openapi.json`; run heavy commands with
> `nice -n 19` (live Minecraft servers share this host). Work on your own branch, commit with the Co-Authored-By line,
> push the branch, and **don't deploy**. Tick your items in `plan.md` and update FEATURES, CHANGELOG, STATUS and
> DESIGN_GAPS. Report what's done and what's unverified.

---

**A. Section 1: every server on the H0rizon egg** [Opus, high effort]
> Do `plan.md` §1 (1.1–1.8). Read `deploy/eggs/README.md`, `docs/HOW_IT_WORKS.md` §7 and the `canSwitch`/`allowed`
> logic in `web/src/features/settings/sectionsServer.tsx`.
> 1. Ask the owner before importing the egg, then test it on one throwaway server on real Wings.
> 2. Build the H0rizon egg as the default for new servers (admin Create server and self-serve).
> 3. Build "Move to H0rizon": backup, egg switch, root files into `instances/main/`, `.h0/active`, one reinstall
>    with `truncate_directory:false`, and a rollback.
> 4. Add the stock-egg message for users, remove "egg" from user-facing wording, and write the tests.
>
> Move only the test server.

**B. Section 2: clean up the gaps file** [Sonnet]
> Do `plan.md` §2. For each listed row, check the code (grep, read the component) and update `docs/DESIGN_GAPS.md`:
> built rows become "built (date)" with where it lives, and partly built rows get an accurate reason. Docs only, no
> code changes.

**C. Section 3: Home and shell** [Opus]
> Do the "Home and shell" and "Server overview" items in `plan.md` §3, including the stopped card's "0 / 20 players".
> Skip the [ext] items (brief F does them). Build to the design-system previews, and check
> `docs/DESIGN_SYSTEM_CATALOG.md` before any UI. Add Vitest + MSW tests and `tools/visual/app.mjs` checks at phone,
> desktop and 4K.

**D. Section 3: Files, Backups and Worlds** [Opus]
> Do the Files, Backups and Worlds items in `plan.md` §3, including "Imported from…". Same UI rules as brief C.

**E. Section 3: Content, Marketplace, Schedules, Setup and Notifications** [Opus]
> Do those groups' [build] items in `plan.md` §3. Use the existing extension v0.9 community routes for Reviews,
> Alternatives and Report (check `extension/README.md`). Same UI rules as brief C.

**F. Section 4 and the [ext] items: extension work** [Opus, high effort]
> Do every [ext] item in `plan.md` §3 and §4 except §4b (plugin items are deferred). Examples: player-count
> conditions for schedules, failed backup reasons, the owner name for shared servers, subuser last active, timed
> bans, one-off schedules, the setup notification, marketplace install activity, and a public node count.
> - Build and test in a scratch copy of the 1.2.9 workspace, as `extension/README.md` describes, and bump to v1.2.
> - Add the matching UI only where it's small. Otherwise leave a note for briefs C–E.
> - Ask the owner before installing.
> - Ask the owner about player-name history first (privacy).

**G. Section 3: Settings and Instances** [Opus] (after A is merged)
> Do the Settings and Instances items in `plan.md` §3. Same UI rules as brief C.

**H. Section 5: classic panel leftovers** [Opus] (after A is merged)
> Do `plan.md` §5: the database explorer (needs a database agent; check with the owner), backup groups, tunnels, and
> optionally the niche file routes.

**Merging:** when a branch is pushed, the owner (or this session) merges it into `main`, runs the tests and deploys
with `deploy/deploy-frontend.sh` after the owner's OK.
