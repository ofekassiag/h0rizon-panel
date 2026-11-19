#!/usr/bin/env bash
# PreToolUse hook (Edit/Write/MultiEdit/NotebookEdit): block edits to protected paths. Exit 2 = blocked.
input=$(cat)
path=$(printf '%s' "$input" | jq -r '.tool_input.file_path // .tool_input.notebook_path // empty')
[ -z "$path" ] && exit 0
case "$path" in
  */design-system/*|design-system/*)
    echo "Blocked: design-system/ is the owner's byte-exact zip (CLAUDE.md, D-022). Never edit it; record gaps in docs/DESIGN_GAPS.md." >&2
    exit 2 ;;
  /srv/h0rizon-panel/*)
    echo "Blocked: never hand-edit /srv/h0rizon-panel/ (CLAUDE.md rule 10). Deploy with deploy/deploy-frontend.sh." >&2
    exit 2 ;;
esac
exit 0
