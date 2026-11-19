---
name: verify
description: Runs the verifier sub-agent on the current changes (typecheck, lint, tests, build, plus cargo check for the extension) and checks each plan step against the diff.
context: fork
agent: verifier
argument-hint: [plan steps or base commit]
disable-model-invocation: true
---
Verify the current working-tree changes. Plan or base commit: $ARGUMENTS
If no plan was given, check the CHECKS section only and list what the diff changes.
