# How Claude sessions work in this repo

The short rules are in [CLAUDE.md "How Claude works here"](../CLAUDE.md#how-claude-works-here). This page has the
why and the templates. Rules written in Markdown are guidance and can be missed in a long session. Rules that must
always hold are **hooks** in [`.claude/settings.json`](../.claude/settings.json).

## Sub-agents and models
Each sub-agent starts with a clean context. The main thread gets only its short report, so it stays small and isn't
biased by earlier guesses. The model is pinned in each agent's frontmatter.

| Agent | Model | Why this model | When |
|---|---|---|---|
| `scout` | haiku | Lookups need speed, not judgement. Cheapest. Skips CLAUDE.md. | "Where is X / who uses Y", before planning |
| `researcher` | sonnet | Reads sources carefully and tags each claim. Good cost to accuracy. Skips CLAUDE.md (its rules are inline). | Any fact not read this session: Calagopus, libraries, web |
| `verifier` | sonnet | Runs commands and compares the diff with the plan. Needs care, not deep design. Skips CLAUDE.md (its limits are inline). | After a plan with 3+ steps or a change to 3+ files, before done, commit or deploy |
| `reviewer` | opus | Finding subtle bugs needs the strongest model. Fresh eyes, no authoring bias. Loads CLAUDE.md: it checks the hard rules. | Extension, auth, permissions, deploy, instances or backups changes |
| main thread | session model | Design, edits, talking to the owner | Everything else |

Slash commands: `/research <question>` runs `researcher`, `/verify [plan or base]` runs `verifier`. Their
`context: fork` means "run in that sub-agent": it gets the skill text and arguments, not the conversation.
An agent with `omitClaudeMd: true` gets only its own file and the brief, so keep the rules it needs inline.
Independent agents run in parallel (one message, several calls). Parallel *writers* use `isolation: worktree`.
Remove a worktree once its branch is merged.

## What counts as a "long plan"
3 or more steps, or 3 or more files changed, or anything under `extension/` or `deploy/`. It ends with `verifier`.
If the verdict is FAIL, fix and verify again. Report the verifier's CHECKS block to the owner, not a summary.

## Briefing a sub-agent
Give facts, never your hypothesis. A researcher that is told the expected answer tends to confirm it.
Start every agent fresh, not as a fork: a fork copies the whole conversation (its tokens and its guesses) and
defeats the point of a clean context. The brief must therefore stand on its own.
```
Question: <one question>
Context: <paths, versions, what is already known *as verified facts* with sources>
Constraints: read-only; <limits>
Return: <format, length>
```
Verifier brief: the numbered plan steps plus the base commit (`git rev-parse HEAD` before you started).

## Not guessing
- Only state an endpoint, field, file, flag or command you read or ran in this session. Cite `path:line` or the URL.
- Doc claims are tagged **[Verified: source]**, **[Proposed]** or **[Unverified]** (hard rule 5).
- "I don't know" or "unverified" is a valid answer. A confident guess is not.
- Evidence is pasted output (exit code, the count line from the test run), never "tests pass".

## Keeping context small
- CLAUDE.md stays under about 200 lines and is a router. Topic rules live in `.claude/rules/` with `paths:`, so they
  load only when you touch those folders. Maintainer notes go in `<!-- -->`, which is stripped from context.
- Grep headings, then read the section you need. Read only the top entry of `docs/CHANGELOG.md` (older entries are
  in `docs/archive/`) and only the needed § of `REBUILD_PLAN.md`.
- `/clear` between unrelated tasks, `/compact <focus>` between phases of one task. Check with `/context`.
- Don't switch model or effort mid-session, and don't toggle MCP servers: each one invalidates the prompt cache.
- `@path` imports in CLAUDE.md load at startup and save nothing. Link instead.

## Hooks (enforced)
| Hook | Script | Effect |
|---|---|---|
| PreToolUse Edit/Write | `.claude/hooks/guard-paths.sh` | Blocks edits to `design-system/` and `/srv/h0rizon-panel/` |
| Stop | `.claude/hooks/stop-check.sh` | If TS in `web/` or `packages/` changed, runs `npm run typecheck`. On errors Claude can't finish until they're fixed (loop-guarded by `stop_hook_active`) |

Full tests, build and `cargo check` are too slow for every stop, so they stay with `verifier`.
Check the whole setup for contradictions with `/doctor prompt-audit`.
