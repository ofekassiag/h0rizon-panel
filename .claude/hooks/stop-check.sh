#!/usr/bin/env bash
# Stop hook: if TypeScript under web/ or packages/ changed (vs HEAD, incl. untracked), run typecheck.
# Exit 2 blocks Claude from finishing and sends the errors back. Full tests stay with the verifier agent.
input=$(cat)
[ "$(printf '%s' "$input" | jq -r '.stop_hook_active // false')" = "true" ] && exit 0
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0
changed=$( { git diff --name-only HEAD; git ls-files --others --exclude-standard; } 2>/dev/null \
  | grep -E '^(web|packages)/.*\.(ts|tsx)$' )
[ -z "$changed" ] && exit 0
if ! out=$(npm run typecheck --silent 2>&1); then
  {
    echo "Typecheck fails after your TypeScript changes. Fix it before finishing (last 40 lines):"
    printf '%s\n' "$out" | tail -40
  } >&2
  exit 2
fi
exit 0
